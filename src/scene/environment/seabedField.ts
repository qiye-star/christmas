/**
 * 连续海床高度场（spec §2.2 / §2.3）。
 *
 * 26 × 26 的圆角方形果冻水盒内，海床、四座岛丘与岸线浅滩统一由同一个
 * 连续高度函数 `terrainHeightAt(x, z)` 定义：
 * - 圆角方形边界由 `sdRoundBox` 与 `blockRadiusAt` 精确裁切；
 * - 岛丘顶部严格对齐 `pathGraph` 7 大地标的海拔，保证建筑、旅人稳稳踩雪；
 * - 水面基准 `WATER_LEVEL = -0.15`，Tier 1 雪滩高出水面 0.35；
 * - 高度图以 RGBA8 双通道 16-bit 编码存入 `DataTexture`，并在 shader 中
 *   手动双线性采样，绕过移动端 `OES_texture_float_linear` 兼容性问题。
 */

import * as THREE from 'three';
import { PATH_NODES } from '../navigation/pathGraph';

export const BLOCK_SIZE = 26.0;
export const BLOCK_HALF = BLOCK_SIZE / 2;
export const BLOCK_RADIUS = 2.4;
export const BLOCK_BOTTOM = -4.8;
export const WATER_LEVEL = -0.15;

export const TERRAIN_TEX_N = 160;
export const TERRAIN_RINGS = 108;
export const TERRAIN_SEGMENTS = 220;
export const TERRAIN_MIN_HEIGHT = -6.0;
export const TERRAIN_MAX_HEIGHT = 5.2;

export const WALL_SEGMENTS = 320;

export function smoothstep(min: number, max: number, value: number): number {
  const t = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 圆角方形有符号距离场，负值位于方块内部。 */
export function blockSDF(x: number, z: number, inset = 0): number {
  const half = BLOCK_HALF - inset;
  const radius = BLOCK_RADIUS - inset;
  const qx = Math.abs(x) - half + radius;
  const qz = Math.abs(z) - half + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - radius;
}

const blockRadiusCache = new Float32Array(2048).fill(-1);

/** 极角方向到圆角方形边界的半径（用于地形 / 侧壁 / 水体网格）。 */
export function blockRadiusAt(theta: number): number {
  const turn = Math.PI * 2;
  const angle = ((theta % turn) + turn) % turn;
  const index = Math.round((angle / turn) * 2048) % 2048;
  const cached = blockRadiusCache[index];
  if (cached > 0) {
    return cached;
  }

  const dx = Math.cos(theta);
  const dz = Math.sin(theta);
  let low = 0;
  let high = BLOCK_HALF * 1.5;
  for (let step = 0; step < 28; step += 1) {
    const mid = (low + high) * 0.5;
    if (blockSDF(dx * mid, dz * mid) <= 0) {
      low = mid;
    } else {
      high = mid;
    }
  }
  blockRadiusCache[index] = low;
  return low;
}

/** 边界外法线（由 SDF 梯度求得），供侧壁法线与光照使用。 */
export function blockNormalAt(x: number, z: number): { x: number; z: number } {
  const epsilon = 0.012;
  const nx = blockSDF(x + epsilon, z) - blockSDF(x - epsilon, z);
  const nz = blockSDF(x, z + epsilon) - blockSDF(x, z - epsilon);
  const length = Math.hypot(nx, nz) || 1;
  return { x: nx / length, z: nz / length };
}

/* ------------------------------------------------------------------ */
/* 岛丘参数：三座隆起台地覆盖 7 大地标                                  */
/* ------------------------------------------------------------------ */

interface IslandMound {
  centerX: number;
  centerZ: number;
  top: number;
  inner: number;
  outer: number;
  stretchX: number;
  stretchZ: number;
}

const MOUNDS: IslandMound[] = [
  // Tier 1 南岸入口邮筒雪岛
  { centerX: 0.0, centerZ: 8.2, top: 0.2, inner: 2.3, outer: 4.1, stretchX: 1.15, stretchZ: 0.95 },
  // Tier 1 东南扭蛋雪岛（与冰湖木栈道之间留出大片果冻海泄湖）
  { centerX: 6.2, centerZ: 5.8, top: 0.2, inner: 1.8, outer: 3.4, stretchX: 1.0, stretchZ: 1.0 },
  // Tier 2 中央：圣诞树主岛
  { centerX: 0.1, centerZ: -0.6, top: 2.2, inner: 2.8, outer: 4.3, stretchX: 1.0, stretchZ: 1.1 },
  // Tier 2 西翼：木屋 / 萌宠岛（与中央岛之间留出果冻海峡，供木拱桥凌空跨越）
  { centerX: -6.9, centerZ: -1.6, top: 2.2, inner: 2.6, outer: 4.0, stretchX: 1.0, stretchZ: 1.38 },
  // Tier 3 北崖星穹台
  { centerX: 0, centerZ: -10.2, top: 4.8, inner: 2.4, outer: 3.7, stretchX: 1.1, stretchZ: 0.95 },
];

/** 悬空过渡点只抚平台阶落脚处，桥转轴保持悬空，不做地形抬升。 */
const FLATTEN_POINTS: Array<{ x: number; z: number; y: number; inner: number; outer: number }> = [
  ...Object.values(PATH_NODES)
    .filter((node) => node.isLandmark)
    .map((node) => ({
      x: node.position[0],
      z: node.position[2],
      y: node.position[1],
      inner: 0.55,
      outer: 1.2,
    })),
  { x: 0, z: 4.6, y: 1.1, inner: 0.45, outer: 1.1 },
  // 石阶上段：把中央岛丘切出一道与台阶轨迹完全贴合的雪阶凹槽
  { x: 0, z: 3.7, y: 1.35, inner: 0.7, outer: 1.7 },
  { x: 0, z: 2.9, y: 1.6, inner: 0.7, outer: 1.7 },
  { x: 0, z: 2.0, y: 1.85, inner: 0.7, outer: 1.7 },
  { x: 0, z: 1.1, y: 2.05, inner: 0.7, outer: 1.7 },
];

function seabedBase(x: number, z: number): number {
  const distance = Math.hypot(x * 0.88, z * 0.88);
  const deep = smoothstep(3.5, 13.5, distance);
  const swell = Math.sin(x * 0.55 + z * 0.37 + 1.3) * 0.05;
  const ripple = Math.sin(x * 1.15 - z * 0.83 - 0.6) * 0.03;
  return -0.65 - 2.75 * deep + swell + ripple;
}

function moundHeight(x: number, z: number, mound: IslandMound): number {
  const dx = (x - mound.centerX) / mound.stretchX;
  const dz = (z - mound.centerZ) / mound.stretchZ;
  const distance = Math.hypot(dx, dz);
  if (distance >= mound.outer) {
    return Number.NEGATIVE_INFINITY;
  }
  if (distance <= mound.inner) {
    return mound.top;
  }
  return mound.top * (1 - smoothstep(mound.inner, mound.outer, distance));
}

/**
 * 连续地形高度：海床基底 → 岛丘隆起 → 雪坡细纹 → 地标落脚台地抚平。
 * 在 7 大地标坐标处返回值与 `pathGraph` 海拔完全一致。
 */
export function terrainHeightAt(x: number, z: number): number {
  let height = seabedBase(x, z);

  for (const mound of MOUNDS) {
    height = Math.max(height, moundHeight(x, z, mound));
  }

  const dune =
    Math.sin(x * 0.62 + z * 0.48) * Math.sin(x * 0.21 - z * 0.55) * 0.035 +
    Math.sin(x * 1.7 + z * 1.1) * 0.014;
  height += dune * (height > WATER_LEVEL ? 1 : 0.45);

  for (const pad of FLATTEN_POINTS) {
    const distance = Math.hypot(x - pad.x, z - pad.z);
    if (distance >= pad.outer) {
      continue;
    }
    const weight = 1 - smoothstep(pad.inner, pad.outer, distance);
    height = height * (1 - weight) + pad.y * weight;
  }

  return height;
}

/** 局部坡度，用于地形顶点色区分陡坡岩壁与缓坡积雪。 */
function terrainSlopeAt(x: number, z: number): number {
  const epsilon = 0.12;
  const h = terrainHeightAt(x, z);
  const hx = terrainHeightAt(x + epsilon, z);
  const hz = terrainHeightAt(x, z + epsilon);
  return Math.hypot(hx - h, hz - h) / epsilon;
}

/* ------------------------------------------------------------------ */
/* 高度图：RGBA8 双通道 16-bit 编码（移动端安全）                        */
/* ------------------------------------------------------------------ */

/**
 * 数据排布：R 为高 8 位、G 为低 8 位、A = 255。
 * 使用 `NearestFilter` + shader 手动双线性采样，避免线性过滤对字节通道
 * 插值造成的解码跳变，也无需任何浮点纹理扩展。
 */
export function createTerrainTexture(): THREE.DataTexture {
  const data = new Uint8Array(TERRAIN_TEX_N * TERRAIN_TEX_N * 4);
  const span = TERRAIN_MAX_HEIGHT - TERRAIN_MIN_HEIGHT;

  for (let iz = 0; iz < TERRAIN_TEX_N; iz += 1) {
    const z = -BLOCK_HALF + (iz / (TERRAIN_TEX_N - 1)) * BLOCK_SIZE;
    for (let ix = 0; ix < TERRAIN_TEX_N; ix += 1) {
      const x = -BLOCK_HALF + (ix / (TERRAIN_TEX_N - 1)) * BLOCK_SIZE;
      const height = terrainHeightAt(x, z);
      const normalized = THREE.MathUtils.clamp(
        (height - TERRAIN_MIN_HEIGHT) / span,
        0,
        1,
      );
      const encoded = Math.round(normalized * 65535);
      const offset = (iz * TERRAIN_TEX_N + ix) * 4;
      data[offset] = (encoded >> 8) & 0xff;
      data[offset + 1] = encoded & 0xff;
      data[offset + 2] = 0;
      data[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(
    data,
    TERRAIN_TEX_N,
    TERRAIN_TEX_N,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** 水面 / 焦散 / 侧壁共用的 GLSL 地形采样代码。 */
export const TERRAIN_SAMPLE_GLSL = /* glsl */ `
  uniform sampler2D uTerrain;
  uniform float uTerrainTexels;
  uniform float uTerrainMin;
  uniform float uTerrainSpan;
  uniform float uBlockSize;
  uniform float uBlockHalf;
  uniform float uBlockRadius;
  uniform float uWaterLevel;

  float decodeTerrain(vec4 texel) {
    float encoded = (texel.r * 65280.0 + texel.g * 255.0) / 65535.0;
    return uTerrainMin + encoded * uTerrainSpan;
  }

  float sampleTerrain(vec2 worldXZ) {
    vec2 uv = worldXZ / uBlockSize + 0.5;
    vec2 st = uv * uTerrainTexels - 0.5;
    vec2 base = floor(st);
    vec2 fraction = fract(st);
    float last = uTerrainTexels - 1.0;
    vec2 t00 = clamp(base, vec2(0.0), vec2(last));
    vec2 t11 = clamp(base + 1.0, vec2(0.0), vec2(last));
    vec2 t10 = vec2(t11.x, t00.y);
    vec2 t01 = vec2(t00.x, t11.y);
    vec2 inv = vec2(1.0 / uTerrainTexels);
    float h00 = decodeTerrain(texture2D(uTerrain, (t00 + 0.5) * inv));
    float h10 = decodeTerrain(texture2D(uTerrain, (t10 + 0.5) * inv));
    float h01 = decodeTerrain(texture2D(uTerrain, (t01 + 0.5) * inv));
    float h11 = decodeTerrain(texture2D(uTerrain, (t11 + 0.5) * inv));
    return mix(mix(h00, h10, fraction.x), mix(h01, h11, fraction.x), fraction.y);
  }

  float sdRoundBox(vec2 p, vec2 halfSize, float radius) {
    vec2 q = abs(p) - halfSize + radius;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
  }
`;

export function createTerrainUniforms(terrain: THREE.DataTexture) {
  return {
    uTerrain: { value: terrain },
    uTerrainTexels: { value: TERRAIN_TEX_N },
    uTerrainMin: { value: TERRAIN_MIN_HEIGHT },
    uTerrainSpan: { value: TERRAIN_MAX_HEIGHT - TERRAIN_MIN_HEIGHT },
    uBlockSize: { value: BLOCK_SIZE },
    uBlockHalf: { value: BLOCK_HALF },
    uBlockRadius: { value: BLOCK_RADIUS },
    uWaterLevel: { value: WATER_LEVEL },
  };
}

/* ------------------------------------------------------------------ */
/* 地形几何与顶点色                                                     */
/* ------------------------------------------------------------------ */

const SNOW = new THREE.Color('#F2F7FC');
const SNOW_SHADE = new THREE.Color('#D7E8F6');
const WET_ICE = new THREE.Color('#CBE9F2'); // pearl ice-sand
const ICE_REEF = new THREE.Color('#58A8C2'); // luminous aqua reef
const DEEP_BLUE = new THREE.Color('#194468'); // clear deep cobalt
const STAR_SAND = new THREE.Color('#9AE9F5');
const ROCK_BLUE = new THREE.Color('#4B6D8C');

const colorScratch = new THREE.Color();

function terrainColorAt(
  height: number,
  slope: number,
  angle: number,
  out: THREE.Color,
): void {
  const shimmer = 0.5 + 0.5 * Math.sin(angle * 9 + height * 4.1);
  if (height < WATER_LEVEL) {
    const depth = WATER_LEVEL - height;
    if (depth < 0.65) {
      out.copy(WET_ICE).lerp(ICE_REEF, smoothstep(0, 0.65, depth));
    } else if (depth < 2.25) {
      out.copy(ICE_REEF).lerp(DEEP_BLUE, smoothstep(0.65, 2.25, depth));
    } else {
      out.copy(DEEP_BLUE).lerp(STAR_SAND, 0.16 + shimmer * 0.16);
    }
  } else {
    const shore = 1 - smoothstep(WATER_LEVEL, WATER_LEVEL + 0.5, height);
    out.copy(SNOW).lerp(WET_ICE, shore * 0.65);
    if (slope > 1.15) {
      out.lerp(ROCK_BLUE, Math.min(1, (slope - 1.15) * 0.7));
    }
    out.lerp(SNOW_SHADE, shimmer * 0.12);
  }
  out.multiplyScalar(0.98 + shimmer * 0.06);
}

/**
 * 连续海床 + 岛丘网格：极坐标环形细分，边界严格贴合圆角方形。
 */
export function createSeabedTerrainGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let ring = 0; ring <= TERRAIN_RINGS; ring += 1) {
    const t = ring / TERRAIN_RINGS;
    for (let segment = 0; segment <= TERRAIN_SEGMENTS; segment += 1) {
      const angle = (segment / TERRAIN_SEGMENTS) * Math.PI * 2;
      const radius = blockRadiusAt(angle) * t;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const height = terrainHeightAt(x, z);
      positions.push(x, height, z);
      terrainColorAt(height, terrainSlopeAt(x, z), angle, colorScratch);
      colors.push(colorScratch.r, colorScratch.g, colorScratch.b);
    }
  }

  const stride = TERRAIN_SEGMENTS + 1;
  for (let ring = 0; ring < TERRAIN_RINGS; ring += 1) {
    for (let segment = 0; segment < TERRAIN_SEGMENTS; segment += 1) {
      const a = ring * stride + segment;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** 焦散网格：复制地形并抬高 0.025，完全贴合水下坡面。 */
export function createCausticGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = source.clone();
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) {
    position.setY(index, position.getY(index) + 0.025);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* 侧壁帘幕（水柱 / 冰岩地层共用）                                      */
/* ------------------------------------------------------------------ */

export interface CurtainOptions {
  rows: number;
  inset: number;
  top: (x: number, z: number) => number;
  bottom: (x: number, z: number) => number;
  segments?: number;
}

/**
 * 沿圆角方形边界生成垂直帘幕网格。
 * 额外属性：`aTerrainY` 为每列顶面高度，`aColumn` 为该列总厚度。
 */
export function createCurtainGeometry(options: CurtainOptions): THREE.BufferGeometry {
  const segments = options.segments ?? WALL_SEGMENTS;
  const rows = Math.max(2, options.rows);
  const positions: number[] = [];
  const normals: number[] = [];
  const terrainYs: number[] = [];
  const columns: number[] = [];
  const indices: number[] = [];

  for (let segment = 0; segment <= segments; segment += 1) {
    const angle = (segment / segments) * Math.PI * 2;
    const radius = blockRadiusAt(angle) - options.inset;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const normal = blockNormalAt(x, z);
    const top = options.top(x, z);
    const bottom = options.bottom(x, z);
    const column = Math.max(0.02, top - bottom);

    for (let row = 0; row <= rows; row += 1) {
      const t = row / rows;
      const y = top + (bottom - top) * t;
      positions.push(x, y, z);
      normals.push(normal.x, 0, normal.z);
      terrainYs.push(top);
      columns.push(column);
    }
  }

  for (let segment = 0; segment < segments; segment += 1) {
    for (let row = 0; row < rows; row += 1) {
      const a = segment * (rows + 1) + row;
      const b = a + 1;
      const c = (segment + 1) * (rows + 1) + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aTerrainY', new THREE.Float32BufferAttribute(terrainYs, 1));
  geometry.setAttribute('aColumn', new THREE.Float32BufferAttribute(columns, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* 岸线与栈道木桩拍岸水花锚点（20–24 个）                                 */
/* ------------------------------------------------------------------ */

export interface ShoreSplashPoint {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

function terrainSeaNormalAt(x: number, z: number): { nx: number; nz: number } {
  const radius = 0.26;
  let gx = 0;
  let gz = 0;
  for (let k = 0; k < 8; k += 1) {
    const angle = (k / 8) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const h = terrainHeightAt(x + dx * radius, z + dz * radius);
    gx -= h * dx;
    gz -= h * dz;
  }
  const length = Math.hypot(gx, gz) || 1;
  return { nx: gx / length, nz: gz / length };
}

function collectMoundShoreCandidates(mound: IslandMound): ShoreSplashPoint[] {
  const candidates: ShoreSplashPoint[] = [];
  const rays = 36;
  const maxR = Math.max(mound.stretchX, mound.stretchZ) * (mound.outer + 1.4);

  for (let i = 0; i < rays; i += 1) {
    const angle = (i / rays) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);

    let prevR = 1.2;
    let prevH = terrainHeightAt(mound.centerX + dx * prevR, mound.centerZ + dz * prevR);
    let hitR = -1;

    for (let r = 1.45; r <= maxR; r += 0.22) {
      const h = terrainHeightAt(mound.centerX + dx * r, mound.centerZ + dz * r);
      if (prevH >= WATER_LEVEL && h < WATER_LEVEL) {
        let lo = prevR;
        let hi = r;
        for (let step = 0; step < 12; step += 1) {
          const mid = (lo + hi) * 0.5;
          const midH = terrainHeightAt(mound.centerX + dx * mid, mound.centerZ + dz * mid);
          if (midH >= WATER_LEVEL) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        hitR = (lo + hi) * 0.5;
        break;
      }
      prevR = r;
      prevH = h;
    }

    if (hitR < 0) {
      continue;
    }

    const x = mound.centerX + dx * hitR;
    const z = mound.centerZ + dz * hitR;
    if (blockSDF(x, z, 0.55) >= 0) {
      continue;
    }

    const { nx, nz } = terrainSeaNormalAt(x, z);
    // 确保内侧 (-n) 确实是岛岸雪坡，外侧 (+n) 确实进入开阔海水
    if (
      terrainHeightAt(x - nx * 0.28, z - nz * 0.28) < WATER_LEVEL - 0.05 ||
      terrainHeightAt(x + nx * 0.38, z + nz * 0.38) >= WATER_LEVEL - 0.05
    ) {
      continue;
    }
    candidates.push({ x: x + nx * 0.1, z: z + nz * 0.1, nx, nz });
  }

  return candidates;
}

const PIER_SPLASH_CANDIDATES: ReadonlyArray<ShoreSplashPoint> = [
  { x: 9.7, z: -0.58, nx: 0.28, nz: 0.96 },
  { x: 10.6, z: -1.92, nx: 0.36, nz: -0.93 },
  { x: 11.48, z: -1.18, nx: 0.98, nz: 0.19 },
  { x: 8.15, z: 2.38, nx: 0.88, nz: -0.47 },
];

function computeShoreSplashPoints(): ShoreSplashPoint[] {
  const TARGET_TOTAL = 22;
  const selected: ShoreSplashPoint[] = [];

  const minDistanceToSelected = (x: number, z: number): number => {
    if (selected.length === 0) return Infinity;
    let best = Infinity;
    for (const item of selected) {
      const d = Math.hypot(item.x - x, item.z - z);
      if (d < best) best = d;
    }
    return best;
  };

  // 先纳入栈道木桩与东岸码头旁的水花点
  for (const pier of PIER_SPLASH_CANDIDATES) {
    if (
      blockSDF(pier.x, pier.z, 0.55) < 0 &&
      terrainHeightAt(pier.x, pier.z) < WATER_LEVEL - 0.04 &&
      minDistanceToSelected(pier.x, pier.z) >= 1.15
    ) {
      const len = Math.hypot(pier.nx, pier.nz) || 1;
      selected.push({
        x: pier.x,
        z: pier.z,
        nx: pier.nx / len,
        nz: pier.nz / len,
      });
    }
  }

  // 汇总全部岛丘有效岸线候选点，按最远点采样均布选足 22 个锚点
  const pool: ShoreSplashPoint[] = [];
  for (const mound of MOUNDS) {
    pool.push(...collectMoundShoreCandidates(mound));
  }

  while (selected.length < TARGET_TOTAL && pool.length > 0) {
    let bestIdx = -1;
    let bestDist = -1;
    for (let i = 0; i < pool.length; i += 1) {
      const candidate = pool[i];
      const d = minDistanceToSelected(candidate.x, candidate.z);
      if (d > bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestDist < 0.7) {
      break;
    }
    selected.push(pool[bestIdx]);
    pool.splice(bestIdx, 1);
  }

  return selected;
}

export const SHORE_SPLASH_POINTS: ReadonlyArray<ShoreSplashPoint> = computeShoreSplashPoints();
