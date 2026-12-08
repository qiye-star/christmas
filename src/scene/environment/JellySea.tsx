/**
 * 真·立体果冻海（spec §2.2，1:1 移植 `island-jelly` 物理高度场）。
 *
 * - 顶面 `NearSea`：CPU 实时求解 160×160 2D 浅水波动方程（`h`, `hNext`, `v`），
 *   带雪岛海岸线与圆角玻璃壁反射/阻尼，RGBA8 双字节 16-bit 编码上传 `uHeight`
 *   （`NearestFilter` + Shader 手动双线性插值，移动端 WebGL2 零扩展依赖）；
 * - 指针直接拖曳/轻触海面：支持 `onPointerDown` / `onPointerMove` 实时搅动果冻海波浪，
 *   并在拖曳期间临时锁定 OrbitControls 旋转，同步通过 `seaRipple.ts` 惊散附近水下鱼群与水母；
 * - 侧面 `WaterWall`、上下 `BlockRim` / `BlockBottomRim`、`Caustics` 及圣诞⇄跨年平滑过渡完整保留。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { createDampedPalette, dampPalette } from './palette';
import {
  drainSeaDrops,
  injectSeaDisturbance,
  seaRippleSignal,
} from './seaRipple';
import type { SeaDrop } from './seaRipple';
import {
  BLOCK_BOTTOM,
  BLOCK_HALF,
  BLOCK_RADIUS,
  BLOCK_SIZE,
  TERRAIN_SAMPLE_GLSL,
  WATER_LEVEL,
  blockSDF,
  createCausticGeometry,
  createCurtainGeometry,
  createSeabedTerrainGeometry,
  createTerrainTexture,
  createTerrainUniforms,
  terrainHeightAt,
} from './seabedField';
import UnderwaterLife from './UnderwaterLife';

const SEA_GRID = 160;
const SURFACE_SEGMENTS = 128;
const SEA_HEIGHT_MIN = -0.45;
const SEA_HEIGHT_MAX = 0.45;
const SEA_HEIGHT_SPAN = SEA_HEIGHT_MAX - SEA_HEIGHT_MIN;
const SEA_WAVE_CLAMP = 0.36;
const FIXED_STEP = 1 / 60;
const WHITE = new THREE.Color('#FFFFFF');

/* ------------------------------------------------------------------ */
/* 160x160 浅水波动高度场仿真                                           */
/* ------------------------------------------------------------------ */

interface SeaSimState {
  h: Float32Array;
  hNext: Float32Array;
  v: Float32Array;
  /** 0 = 盒外/壁界，1 = 岛岸陆地，2 = 浅滩阻尼带，3 = 开阔深水。 */
  cellMask: Uint8Array;
  shoreDamp: Float32Array;
  openWaterCells: Int32Array;
  texData: Uint8Array<ArrayBuffer>;
  acc: number;
  ambientTimer: number;
}

function createSeaSimState(): SeaSimState {
  const count = SEA_GRID * SEA_GRID;
  const h = new Float32Array(count);
  const hNext = new Float32Array(count);
  const v = new Float32Array(count);
  const cellMask = new Uint8Array(count);
  const shoreDamp = new Float32Array(count);
  const openList: number[] = [];
  const texData = new Uint8Array(count * 4);

  for (let iz = 0; iz < SEA_GRID; iz += 1) {
    const z = -BLOCK_HALF + (iz / (SEA_GRID - 1)) * BLOCK_SIZE;
    for (let ix = 0; ix < SEA_GRID; ix += 1) {
      const x = -BLOCK_HALF + (ix / (SEA_GRID - 1)) * BLOCK_SIZE;
      const idx = iz * SEA_GRID + ix;

      const atOuterRim =
        ix === 0 ||
        ix === SEA_GRID - 1 ||
        iz === 0 ||
        iz === SEA_GRID - 1 ||
        blockSDF(x, z, 0.04) > 0;

      if (atOuterRim) {
        cellMask[idx] = 0;
      } else {
        const depth = WATER_LEVEL - terrainHeightAt(x, z);
        if (depth <= 0.015) {
          cellMask[idx] = 1;
        } else if (depth < 0.36) {
          cellMask[idx] = 2;
        } else {
          cellMask[idx] = 3;
          if (blockSDF(x, z, 0.95) < 0 && depth > 0.55) {
            openList.push(idx);
          }
        }
      }
    }
  }

  for (let iz = 1; iz < SEA_GRID - 1; iz += 1) {
    const row = iz * SEA_GRID;
    for (let ix = 1; ix < SEA_GRID - 1; ix += 1) {
      const idx = row + ix;
      const mask = cellMask[idx];
      if (mask <= 1) {
        shoreDamp[idx] = 0;
        continue;
      }
      const touchesBoundary =
        cellMask[idx - 1] <= 1 ||
        cellMask[idx + 1] <= 1 ||
        cellMask[idx - SEA_GRID] <= 1 ||
        cellMask[idx + SEA_GRID] <= 1;

      if (touchesBoundary) {
        shoreDamp[idx] = 0.974;
      } else if (mask === 2) {
        shoreDamp[idx] = 0.988;
      } else {
        shoreDamp[idx] = 0.9945;
      }
    }
  }

  const sim: SeaSimState = {
    h,
    hNext,
    v,
    cellMask,
    shoreDamp,
    openWaterCells: Int32Array.from(openList),
    texData,
    acc: 0,
    ambientTimer: 0.9,
  };

  // 初始两道轻柔呼吸波，让开场水面立刻带有真实果冻起伏
  addDropToSim(sim, 8.2, -1.6, 0.032, 1.05);
  addDropToSim(sim, -8.4, 6.2, 0.026, 0.95);
  packHeightTexture(sim);
  return sim;
}

function addDropToSim(
  sim: SeaSimState,
  x: number,
  z: number,
  heightDelta: number,
  radius: number,
): void {
  const u = x / BLOCK_SIZE + 0.5;
  const v = z / BLOCK_SIZE + 0.5;
  const cx = u * (SEA_GRID - 1);
  const cz = v * (SEA_GRID - 1);
  const cellR = Math.max(1.2, (radius / BLOCK_SIZE) * (SEA_GRID - 1));
  const ixCenter = Math.round(cx);
  const izCenter = Math.round(cz);
  const reach = Math.ceil(cellR);

  for (let dz = -reach; dz <= reach; dz += 1) {
    const gz = izCenter + dz;
    if (gz < 1 || gz >= SEA_GRID - 1) {
      continue;
    }
    const row = gz * SEA_GRID;
    for (let dx = -reach; dx <= reach; dx += 1) {
      const gx = ixCenter + dx;
      if (gx < 1 || gx >= SEA_GRID - 1) {
        continue;
      }
      const idx = row + gx;
      const mask = sim.cellMask[idx];
      if (mask <= 1) {
        continue;
      }
      const dist = Math.hypot(dx, dz) / cellR;
      if (dist >= 1) {
        continue;
      }
      const falloff = Math.cos(dist * Math.PI * 0.5);
      const weight = falloff * falloff;
      const shoalScale = mask === 2 ? 0.65 : 1.0;
      const nextHeight = sim.h[idx] + heightDelta * weight * shoalScale;
      sim.h[idx] =
        nextHeight > SEA_WAVE_CLAMP
          ? SEA_WAVE_CLAMP
          : nextHeight < -SEA_WAVE_CLAMP
            ? -SEA_WAVE_CLAMP
            : nextHeight;
      sim.v[idx] += heightDelta * 0.45 * weight * shoalScale;
    }
  }
}

function stepSeaSim(sim: SeaSimState): void {
  const { h, hNext, v, cellMask, shoreDamp } = sim;

  for (let iz = 1; iz < SEA_GRID - 1; iz += 1) {
    const row = iz * SEA_GRID;
    for (let ix = 1; ix < SEA_GRID - 1; ix += 1) {
      const idx = row + ix;
      if (cellMask[idx] <= 1) {
        hNext[idx] = 0;
        v[idx] = 0;
        continue;
      }
      const hc = h[idx];
      // 岛岸与圆角玻璃壁采用零通量反射条件（Neumann 反射 + 边界阻尼）
      const hL = cellMask[idx - 1] <= 1 ? hc : h[idx - 1];
      const hR = cellMask[idx + 1] <= 1 ? hc : h[idx + 1];
      const hD = cellMask[idx - SEA_GRID] <= 1 ? hc : h[idx - SEA_GRID];
      const hU = cellMask[idx + SEA_GRID] <= 1 ? hc : h[idx + SEA_GRID];
      const avg = (hL + hR + hD + hU) * 0.25;

      const vel = (v[idx] + (avg - hc) * 0.34) * shoreDamp[idx];
      v[idx] = vel;
      const nextH = (hc + vel) * 0.9992;
      hNext[idx] =
        nextH > SEA_WAVE_CLAMP
          ? SEA_WAVE_CLAMP
          : nextH < -SEA_WAVE_CLAMP
            ? -SEA_WAVE_CLAMP
            : nextH;
    }
  }

  sim.h = hNext;
  sim.hNext = h;
}

function packHeightTexture(sim: SeaSimState): void {
  const { h, v, texData } = sim;
  const invSpan = 1 / SEA_HEIGHT_SPAN;

  for (let idx = 0; idx < h.length; idx += 1) {
    let normalized = (h[idx] - SEA_HEIGHT_MIN) * invSpan;
    if (normalized < 0) normalized = 0;
    else if (normalized > 1) normalized = 1;

    const encoded = Math.round(normalized * 65535);
    const energy = Math.min(255, Math.round(Math.abs(v[idx]) * 2400));
    const offset = idx * 4;
    texData[offset] = (encoded >> 8) & 0xff;
    texData[offset + 1] = encoded & 0xff;
    texData[offset + 2] = energy;
    texData[offset + 3] = 255;
  }
}

/* ------------------------------------------------------------------ */
/* 几何体构造                                                          */
/* ------------------------------------------------------------------ */

function createWaterSurfaceGeometry(): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(
    BLOCK_SIZE,
    BLOCK_SIZE,
    SURFACE_SEGMENTS,
    SURFACE_SEGMENTS,
  );
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function createWaterWallGeometry(): THREE.BufferGeometry {
  return createCurtainGeometry({
    rows: 12,
    inset: 0.018,
    top: () => WATER_LEVEL + 0.015,
    bottom: (x, z) => terrainHeightAt(x, z) - 0.02,
  });
}

function appendRoundedRect(path: THREE.Shape | THREE.Path, size: number, radius: number): void {
  const half = size / 2;
  const x = -half;
  const y = -half;
  path.moveTo(x + radius, y);
  path.lineTo(x + size - radius, y);
  path.quadraticCurveTo(x + size, y, x + size, y + radius);
  path.lineTo(x + size, y + size - radius);
  path.quadraticCurveTo(x + size, y + size, x + size - radius, y + size);
  path.lineTo(x + radius, y + size);
  path.quadraticCurveTo(x, y + size, x, y + size - radius);
  path.lineTo(x, y + radius);
  path.quadraticCurveTo(x, y, x + radius, y);
}

function createBlockRimGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  appendRoundedRect(shape, BLOCK_SIZE, BLOCK_RADIUS);
  const hole = new THREE.Path();
  appendRoundedRect(hole, BLOCK_SIZE - 0.16, BLOCK_RADIUS - 0.08);
  shape.holes.push(hole);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 1,
    curveSegments: 32,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/* ------------------------------------------------------------------ */
/* Shader                                                              */
/* ------------------------------------------------------------------ */

const HEIGHT_SAMPLE_GLSL = /* glsl */ `
  uniform sampler2D uHeight;
  uniform float uHeightTexels;
  uniform float uSimMin;
  uniform float uSimSpan;
  uniform float uBlockSize;

  vec2 decodeHeightSample(vec4 texel) {
    float encoded = (texel.r * 65280.0 + texel.g * 255.0) / 65535.0;
    return vec2(uSimMin + encoded * uSimSpan, texel.b);
  }

  vec2 sampleSimField(vec2 worldXZ) {
    vec2 uv = clamp(worldXZ / uBlockSize + 0.5, 0.0, 1.0);
    vec2 st = uv * (uHeightTexels - 1.0);
    vec2 base = floor(st);
    vec2 f = fract(st);
    float last = uHeightTexels - 1.0;
    vec2 t00 = clamp(base, vec2(0.0), vec2(last));
    vec2 t11 = clamp(base + 1.0, vec2(0.0), vec2(last));
    vec2 t10 = vec2(t11.x, t00.y);
    vec2 t01 = vec2(t00.x, t11.y);
    float inv = 1.0 / uHeightTexels;
    vec2 s00 = decodeHeightSample(texture2D(uHeight, (t00 + 0.5) * inv));
    vec2 s10 = decodeHeightSample(texture2D(uHeight, (t10 + 0.5) * inv));
    vec2 s01 = decodeHeightSample(texture2D(uHeight, (t01 + 0.5) * inv));
    vec2 s11 = decodeHeightSample(texture2D(uHeight, (t11 + 0.5) * inv));
    return mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
  }
`;

const WATER_VERTEX = /* glsl */ `
  uniform float uTime;

  ${HEIGHT_SAMPLE_GLSL}

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vHeight;
  varying float vSimHeight;
  varying float vSimEnergy;

  float baseWave(vec2 p, float t) {
    return sin(p.x * 0.44 + t * 0.72) * 0.015
         + sin(p.y * 0.62 - t * 0.58) * 0.012
         + sin((p.x * 0.75 + p.y * 1.05) + t * 0.92) * 0.008
         + sin((p.x * 1.45 - p.y * 0.65) - t * 1.25) * 0.005;
  }

  void main() {
    vec2 p = position.xz;
    vec2 field = sampleSimField(p);
    float sim = field.x;
    float base = baseWave(p, uTime);
    float height = sim + base;

    float e = 0.19;
    float simL = sampleSimField(p - vec2(e, 0.0)).x;
    float simR = sampleSimField(p + vec2(e, 0.0)).x;
    float simD = sampleSimField(p - vec2(0.0, e)).x;
    float simU = sampleSimField(p + vec2(0.0, e)).x;

    // 远景涌浪法线保持克制，突出物理波动方程本身的细腻浪纹
    float baseN = 0.24;
    float baseL = baseWave(p - vec2(e, 0.0), uTime) * baseN;
    float baseR = baseWave(p + vec2(e, 0.0), uTime) * baseN;
    float baseD = baseWave(p - vec2(0.0, e), uTime) * baseN;
    float baseU = baseWave(p + vec2(0.0, e), uTime) * baseN;

    float hx = ((simR - simL) + (baseR - baseL)) / (2.0 * e);
    float hz = ((simU - simD) + (baseU - baseD)) / (2.0 * e);

    vec3 displaced = vec3(position.x, position.y + height, position.z);
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPosition.xyz;
    vHeight = height;
    vSimHeight = sim;
    vSimEnergy = field.y;
    vNormalW = normalize(vec3(-hx, 1.0, -hz));
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAtmosphereMix;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSssColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uLightDir;
  uniform vec2 uRippleOrigin;
  uniform float uRippleTime;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vHeight;
  varying float vSimHeight;
  varying float vSimEnergy;

  ${TERRAIN_SAMPLE_GLSL}

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float border = sdRoundBox(p, vec2(uBlockHalf - 0.08), uBlockRadius - 0.05);
    if (border > 0.0) discard;
    float blockEdge = smoothstep(0.0, -0.03, border);

    float groundY = sampleTerrain(p);
    float depth = max(0.0, uWaterLevel - groundY);
    float land = 1.0 - smoothstep(uWaterLevel - 0.03, uWaterLevel + 0.02, groundY);
    if (land < 0.01) discard;

    vec3 detail = vec3(
      sin(p.x * 2.5 + uTime * 1.35) * 0.042
        + sin(p.y * 3.3 - uTime * 1.1 + p.x * 0.9) * 0.022,
      0.0,
      cos(p.y * 2.8 - uTime * 1.2) * 0.042
        + cos(p.x * 3.7 + uTime * 0.9 + p.y * 0.7) * 0.020
    );
    float fine =
      sin(p.x * 7.4 + p.y * 5.4 - uTime * 2.2) * 0.010 +
      sin(p.x * 8.8 - p.y * 6.8 + uTime * 1.9) * 0.007;
    detail.x += fine;
    detail.z += fine * 0.8;
    detail.x += (noise2(p * 3.0 + vec2(uTime * 0.2, -uTime * 0.15)) - 0.5) * 0.048;
    detail.z += (noise2(p * 3.0 + vec2(7.1, 2.3) + vec2(-uTime * 0.17, uTime * 0.19)) - 0.5) * 0.048;

    vec3 N = normalize(vNormalW + detail);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = max(dot(N, V), 0.0);
    float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

    vec3 R = reflect(-V, N);
    vec3 skyRef = mix(uSkyHorizon, uSkyTop, smoothstep(-0.02, 0.72, R.y));
    vec3 L = normalize(uLightDir);
    float sunGlow = pow(max(dot(R, L), 0.0), 220.0);
    skyRef += uSunColor * sunGlow * 0.9;
    skyRef += uSunColor * pow(max(dot(R, L), 0.0), 22.0) * 0.14;
    skyRef += mix(uShallowColor, uFoamColor, 0.4) * pow(1.0 - abs(R.y), 6.0) * 0.2;

    float dt = smoothstep(0.0, 2.9, depth);
    vec3 color = mix(uShallowColor, uDeepColor, dt);
    color = mix(color, uSssColor, (1.0 - smoothstep(0.0, 0.5, depth)) * 0.22);
    color = mix(color, skyRef, clamp(F * 0.68 + 0.04, 0.0, 0.84));

    // 果冻水波峰次表面透光与波纹星点微光
    float waveCrest = smoothstep(0.018, 0.075, vSimHeight);
    color += uSssColor * waveCrest * 0.18;
    color += mix(uShallowColor, uFoamColor, 0.5) * vSimEnergy * 0.16;

    vec3 H = normalize(L + V);
    float specular =
      pow(max(dot(N, H), 0.0), 260.0) * 2.4 +
      pow(max(dot(N, H), 0.0), 30.0) * 0.08 +
      pow(max(dot(N, H), 0.0), 12.0) * 0.05;
    color += uSunColor * specular;

    float shoreBand = 1.0 - smoothstep(0.02, 0.24, depth);
    float foamNoise = noise2(p * 8.2 + vec2(uTime * 0.18, -uTime * 0.12));
    float foam = shoreBand * smoothstep(0.56, 0.82, foamNoise) * 0.72;
    float crest = smoothstep(0.036, 0.095, vHeight);
    foam += crest * smoothstep(0.42, 0.8, noise2(p * 10.5 + uTime * 0.25)) * 0.38;
    foam = clamp(foam, 0.0, 1.0);
    color = mix(color, uFoamColor, foam * (0.34 + uAtmosphereMix * 0.06));

    float rippleGlow = 0.0;
    float rippleElapsed = uTime - uRippleTime;
    if (rippleElapsed > 0.0 && rippleElapsed < 4.5) {
      float ringDistance = distance(p, uRippleOrigin);
      float ring = sin(ringDistance * 2.8 - rippleElapsed * 5.2);
      rippleGlow =
        smoothstep(0.55, 1.0, ring) *
        exp(-rippleElapsed * 0.85) *
        exp(-ringDistance * 0.12);
    }
    color += mix(uShallowColor, uFoamColor, 0.5) * rippleGlow * 0.32;

    float blockFoam = smoothstep(-0.12, 0.0, border);
    color = mix(color, uFoamColor, blockFoam * 0.08);

    float alpha = mix(0.10, 0.44, smoothstep(0.0, 2.8, depth));
    alpha = mix(alpha, 0.85, F * 0.62);
    alpha = mix(alpha, 0.92, foam * 0.35);
    alpha = clamp(alpha, 0.10, 0.92);

    gl_FragColor = vec4(color, alpha * blockEdge * land);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WALL_VERTEX = /* glsl */ `
  attribute float aColumn;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vColumn;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vColumn = aColumn;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WALL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uWaterLevel;
  uniform float uAtmosphereMix;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSssColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkyTop;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vColumn;

  void main() {
    if (vWorldPos.y > uWaterLevel) discard;

    float columnMix = smoothstep(0.18, 2.9, vColumn);
    float depthRatio = clamp((uWaterLevel - vWorldPos.y) / max(vColumn, 0.01), 0.0, 1.0);
    vec3 color = mix(uShallowColor, uSssColor, 0.22 + depthRatio * 0.18);
    color = mix(color, uDeepColor, smoothstep(0.24, 1.0, depthRatio) * 0.85);
    color = mix(uShallowColor, color, 0.32 + columnMix * 0.6);

    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - abs(dot(N, V)), 3.0);
    color = mix(color, uSkyTop, fresnel * 0.2);

    float shimmer =
      0.5 + 0.5 * sin(vWorldPos.y * 19.0 + uTime * 1.2 + vWorldPos.x * 0.7);
    color += mix(uShallowColor, uFoamColor, 0.4) * pow(shimmer, 9.0) * 0.08;

    float alpha = mix(0.10, 0.30, columnMix) * mix(0.85, 1.15, depthRatio);
    alpha = mix(alpha, alpha + 0.13, fresnel);
    alpha = mix(alpha, alpha + 0.08, uAtmosphereMix * 0.3);
    gl_FragColor = vec4(color, clamp(alpha, 0.08, 0.58));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const CAUSTIC_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vGroundY;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vGroundY = position.y - 0.025;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const CAUSTIC_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAtmosphereMix;
  uniform float uWaterLevel;
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;

  varying vec3 vWorldPos;
  varying float vGroundY;

  float caustic(vec2 p, float t) {
    vec2 q = p;
    q.x += sin(q.y * 1.6 + t * 0.55) * 0.35;
    q.y += cos(q.x * 1.25 - t * 0.45) * 0.35;
    float a = sin(q.x * 2.4 + t * 0.8) + sin(q.y * 2.8 - t * 0.7);
    float b = sin((q.x + q.y) * 2.0 + t * 0.65) + sin((q.x - q.y) * 2.2 - t * 0.55);
    float v = abs(a) + abs(b);
    return pow(max(0.0, 1.0 - v * 0.33), 4.0);
  }

  void main() {
    float depth = uWaterLevel - vGroundY;
    if (depth < 0.01) discard;
    float c = caustic(vWorldPos.xz * 3.0, uTime * 0.3);
    float fade = smoothstep(0.0, 0.18, depth) * (1.0 - smoothstep(2.6, 3.6, depth));
    vec3 color = mix(uCoolColor, uWarmColor, uAtmosphereMix * 0.5);
    gl_FragColor = vec4(color * c * fade * 0.13, 1.0);
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 组件                                                                */
/* ------------------------------------------------------------------ */

export default function JellySea() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const controls = useThree(
    (state) => state.controls as ({ enableRotate?: boolean } & object) | null,
  );
  const palette = useMemo(createDampedPalette, []);

  const seaSim = useMemo(createSeaSimState, []);
  const heightTexture = useMemo(() => {
    const texture = new THREE.DataTexture(
      seaSim.texData,
      SEA_GRID,
      SEA_GRID,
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
  }, [seaSim]);

  const terrainTexture = useMemo(createTerrainTexture, []);
  const terrainGeometry = useMemo(createSeabedTerrainGeometry, []);
  const causticGeometry = useMemo(
    () => createCausticGeometry(terrainGeometry),
    [terrainGeometry],
  );
  const surfaceGeometry = useMemo(createWaterSurfaceGeometry, []);
  const wallGeometry = useMemo(createWaterWallGeometry, []);
  const rimGeometry = useMemo(createBlockRimGeometry, []);

  const surfaceUniforms = useMemo(() => {
    return {
      ...createTerrainUniforms(terrainTexture),
      uHeight: { value: heightTexture },
      uHeightTexels: { value: SEA_GRID },
      uSimMin: { value: SEA_HEIGHT_MIN },
      uSimSpan: { value: SEA_HEIGHT_SPAN },
      uTime: { value: 0 },
      uAtmosphereMix: { value: 0 },
      uDeepColor: { value: new THREE.Color() },
      uShallowColor: { value: new THREE.Color() },
      uSssColor: { value: new THREE.Color() },
      uFoamColor: { value: new THREE.Color() },
      uSkyTop: { value: new THREE.Color() },
      uSkyHorizon: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uLightDir: { value: new THREE.Vector3(0.42, 0.78, 0.46).normalize() },
      uRippleOrigin: { value: new THREE.Vector2(8.4, -0.8) },
      uRippleTime: { value: -1000 },
    };
  }, [terrainTexture, heightTexture]);

  const wallUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWaterLevel: { value: WATER_LEVEL },
      uAtmosphereMix: { value: 0 },
      uDeepColor: { value: new THREE.Color() },
      uShallowColor: { value: new THREE.Color() },
      uSssColor: { value: new THREE.Color() },
      uFoamColor: { value: new THREE.Color() },
      uSkyTop: { value: new THREE.Color() },
    }),
    [],
  );

  const causticUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAtmosphereMix: { value: 0 },
      uWaterLevel: { value: WATER_LEVEL },
      uCoolColor: { value: new THREE.Color('#9EFFEB') },
      uWarmColor: { value: new THREE.Color('#FFD875') },
    }),
    [],
  );

  const surfaceMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: surfaceUniforms,
        vertexShader: WATER_VERTEX,
        fragmentShader: WATER_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      }),
    [surfaceUniforms],
  );

  const wallMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: wallUniforms,
        vertexShader: WALL_VERTEX,
        fragmentShader: WALL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      }),
    [wallUniforms],
  );

  const causticMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: causticUniforms,
        vertexShader: CAUSTIC_VERTEX,
        fragmentShader: CAUSTIC_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [causticUniforms],
  );

  const rimMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#DDF8F2',
        roughness: 0.16,
        metalness: 0,
        transparent: true,
        opacity: 0.62,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.15,
        depthWrite: false,
      }),
    [],
  );

  const bottomRimMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#8FE4D8',
        roughness: 0.18,
        metalness: 0,
        transparent: true,
        opacity: 0.46,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.05,
        depthWrite: false,
      }),
    [],
  );

  const pendingDropScratch = useMemo<SeaDrop[]>(() => [], []);

  const dragStateRef = useRef({
    active: false,
    pointerId: -1,
    lastX: 0,
    lastZ: 0,
    lastTimeMs: 0,
    lastHoverMs: 0,
    lastHoverX: 0,
    lastHoverZ: 0,
  });

  const controlsRef = useRef(controls);
  useEffect(() => {
    controlsRef.current = controls;
  }, [controls]);

  useEffect(() => {
    const releaseDrag = () => {
      if (!dragStateRef.current.active) {
        return;
      }
      dragStateRef.current.active = false;
      dragStateRef.current.pointerId = -1;
      const ctrl = controlsRef.current;
      if (ctrl && 'enableRotate' in ctrl) {
        ctrl.enableRotate = true;
      }
    };

    window.addEventListener('pointerup', releaseDrag);
    window.addEventListener('pointercancel', releaseDrag);
    return () => {
      window.removeEventListener('pointerup', releaseDrag);
      window.removeEventListener('pointercancel', releaseDrag);
      releaseDrag();
    };
  }, []);

  useEffect(() => {
    return () => {
      heightTexture.dispose();
      terrainTexture.dispose();
      terrainGeometry.dispose();
      causticGeometry.dispose();
      surfaceGeometry.dispose();
      wallGeometry.dispose();
      rimGeometry.dispose();
      surfaceMaterial.dispose();
      wallMaterial.dispose();
      causticMaterial.dispose();
      rimMaterial.dispose();
      bottomRimMaterial.dispose();
    };
  }, [
    heightTexture,
    terrainTexture,
    terrainGeometry,
    causticGeometry,
    surfaceGeometry,
    wallGeometry,
    rimGeometry,
    surfaceMaterial,
    wallMaterial,
    causticMaterial,
    rimMaterial,
    bottomRimMaterial,
  ]);

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);
    const mix = dampPalette(palette, atmosphereMode, safeDelta, 1.55);

    // 1. 消费外部/拖拽波源队列，注入物理高度场
    drainSeaDrops(pendingDropScratch);
    for (let index = 0; index < pendingDropScratch.length; index += 1) {
      const drop = pendingDropScratch[index];
      const heightDelta = 0.022 + drop.strength * 0.088;
      addDropToSim(seaSim, drop.x, drop.z, heightDelta, drop.radius);
    }

    // 2. 持续轻柔环境微浪，使无人操作时果冻海依然微微呼吸
    seaSim.ambientTimer -= safeDelta;
    if (seaSim.ambientTimer <= 0) {
      seaSim.ambientTimer = 1.45 + Math.random() * 1.95;
      const openCount = seaSim.openWaterCells.length;
      if (openCount > 0) {
        const cellIdx =
          seaSim.openWaterCells[Math.floor(Math.random() * openCount)];
        const ix = cellIdx % SEA_GRID;
        const iz = Math.floor(cellIdx / SEA_GRID);
        const ax = -BLOCK_HALF + (ix / (SEA_GRID - 1)) * BLOCK_SIZE;
        const az = -BLOCK_HALF + (iz / (SEA_GRID - 1)) * BLOCK_SIZE;
        addDropToSim(
          seaSim,
          ax,
          az,
          0.018 + Math.random() * 0.018,
          0.85 + Math.random() * 0.35,
        );
      }
    }

    // 3. 固定步长求解浅水波动方程并编码回 RGBA8 DataTexture
    seaSim.acc = Math.min(seaSim.acc + safeDelta, 0.06);
    let stepped = false;
    while (seaSim.acc >= FIXED_STEP) {
      stepSeaSim(seaSim);
      seaSim.acc -= FIXED_STEP;
      stepped = true;
    }
    if (stepped || pendingDropScratch.length > 0) {
      packHeightTexture(seaSim);
      heightTexture.needsUpdate = true;
    }

    const ripple = seaRippleSignal.current;
    surfaceUniforms.uTime.value = elapsed;
    surfaceUniforms.uAtmosphereMix.value = mix;
    (surfaceUniforms.uDeepColor.value as THREE.Color).copy(palette.jellyDeep);
    (surfaceUniforms.uShallowColor.value as THREE.Color).copy(palette.jellyShallow);
    (surfaceUniforms.uSssColor.value as THREE.Color).copy(palette.jellySss);
    (surfaceUniforms.uFoamColor.value as THREE.Color).copy(palette.foam);
    (surfaceUniforms.uSkyTop.value as THREE.Color).copy(palette.skyTop);
    (surfaceUniforms.uSkyHorizon.value as THREE.Color).copy(palette.skyHorizon);
    (surfaceUniforms.uSunColor.value as THREE.Color).copy(palette.warmAccent);
    (surfaceUniforms.uRippleOrigin.value as THREE.Vector2).set(ripple.x, ripple.z);
    surfaceUniforms.uRippleTime.value = ripple.time;

    wallUniforms.uTime.value = elapsed;
    wallUniforms.uAtmosphereMix.value = mix;
    (wallUniforms.uDeepColor.value as THREE.Color).copy(palette.jellyDeep);
    (wallUniforms.uShallowColor.value as THREE.Color).copy(palette.jellyShallow);
    (wallUniforms.uSssColor.value as THREE.Color).copy(palette.jellySss);
    (wallUniforms.uFoamColor.value as THREE.Color).copy(palette.foam);
    (wallUniforms.uSkyTop.value as THREE.Color).copy(palette.skyTop);

    causticUniforms.uTime.value = elapsed;
    causticUniforms.uAtmosphereMix.value = mix;
    (causticUniforms.uCoolColor.value as THREE.Color).copy(palette.jellySss);
    (causticUniforms.uWarmColor.value as THREE.Color).copy(palette.warmAccent);

    rimMaterial.color.copy(palette.foam).lerp(WHITE, 0.35);
  });

  const isVisibleWaterHit = (event: ThreeEvent<PointerEvent>): boolean => {
    const { x, z } = event.point;
    if (blockSDF(x, z, 0.06) > 0) {
      return false;
    }
    if (terrainHeightAt(x, z) > WATER_LEVEL - 0.04) {
      return false;
    }
    const firstSolid = event.intersections.find(
      (hit) =>
        hit.object instanceof THREE.Mesh &&
        (hit.object.material as THREE.Material | undefined)?.blending !==
          THREE.AdditiveBlending,
    );
    return !firstSolid || firstSolid.object === event.object;
  };

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) {
      return;
    }
    if (event.nativeEvent.pointerType === 'touch' && !event.nativeEvent.isPrimary) {
      return;
    }
    if (!isVisibleWaterHit(event)) {
      return;
    }

    event.stopPropagation();
    const { x, z } = event.point;
    const now = performance.now();
    const drag = dragStateRef.current;
    drag.active = true;
    drag.pointerId = event.pointerId;
    drag.lastX = x;
    drag.lastZ = z;
    drag.lastTimeMs = now;

    if (controls && 'enableRotate' in controls) {
      controls.enableRotate = false;
    }

    const elapsed = surfaceUniforms.uTime.value as number;
    seaRippleSignal.current.x = x;
    seaRippleSignal.current.z = z;
    seaRippleSignal.current.time = elapsed;
    injectSeaDisturbance(x, z, 0.95, 0.92, elapsed);
  };

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    const { x, z } = event.point;
    const now = performance.now();
    const drag = dragStateRef.current;
    const elapsed = surfaceUniforms.uTime.value as number;

    if (drag.active) {
      if (event.pointerId !== drag.pointerId) {
        return;
      }
      if (blockSDF(x, z, 0.04) > 0 || terrainHeightAt(x, z) > WATER_LEVEL - 0.02) {
        return;
      }
      event.stopPropagation();

      const dist = Math.hypot(x - drag.lastX, z - drag.lastZ);
      const dtMs = now - drag.lastTimeMs;
      if (dist >= 0.28 || dtMs >= 52) {
        if (dist > 0.72) {
          injectSeaDisturbance(
            (drag.lastX + x) * 0.5,
            (drag.lastZ + z) * 0.5,
            0.46,
            0.74,
            elapsed,
          );
        }
        injectSeaDisturbance(x, z, 0.64, 0.82, elapsed);
        drag.lastX = x;
        drag.lastZ = z;
        drag.lastTimeMs = now;
      }
      return;
    }

    // 桌面鼠标轻滑海面时补一点细微涟漪（不锁相机、不惊散鱼群）
    if (
      event.nativeEvent.buttons === 0 &&
      event.nativeEvent.pointerType === 'mouse' &&
      now - drag.lastHoverMs > 120 &&
      isVisibleWaterHit(event)
    ) {
      const hoverDist = Math.hypot(x - drag.lastHoverX, z - drag.lastHoverZ);
      if (hoverDist >= 0.35) {
        injectSeaDisturbance(x, z, 0.14, 0.58, elapsed);
        drag.lastHoverMs = now;
        drag.lastHoverX = x;
        drag.lastHoverZ = z;
      }
    }
  };

  const handlePointerUp = () => {
    if (!dragStateRef.current.active) {
      return;
    }
    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = -1;
    if (controls && 'enableRotate' in controls) {
      controls.enableRotate = true;
    }
  };

  return (
    <group>
      <mesh
        geometry={causticGeometry}
        material={causticMaterial}
        renderOrder={1}
        frustumCulled={false}
      />

      <UnderwaterLife />

      <mesh
        geometry={surfaceGeometry}
        material={surfaceMaterial}
        position={[0, WATER_LEVEL, 0]}
        renderOrder={4}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      />

      <mesh
        geometry={wallGeometry}
        material={wallMaterial}
        renderOrder={3}
        frustumCulled={false}
      />

      <mesh
        geometry={rimGeometry}
        material={rimMaterial}
        position={[0, WATER_LEVEL - 0.03, 0]}
        renderOrder={5}
      />
      <mesh
        geometry={rimGeometry}
        material={bottomRimMaterial}
        position={[0, BLOCK_BOTTOM, 0]}
        renderOrder={5}
      />
    </group>
  );
}
