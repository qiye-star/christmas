/**
 * 真·立体果冻海（spec §2.2，140×140 丝滑高斯波动 + 3层 Gerstner 涌浪 + 拍岸蕾丝白沫 + 物理水花溅射）。
 *
 * - 顶面 `NearSea`：140×140 高细分曲面，CPU 求解 160×160 各向同性 9 点拉普拉斯浅水波动方程
 *   （高斯钟形核注入 + 柔和二次弹性回弹），配合顶点 9 邻域平滑法线与片元 C¹ 9 邻域 B 样条法线，
 *   消除一切锯齿与碎裂高光；叠加 3 层方向性 Gerstner 涌浪与周期性拍岸蕾丝泡沫；
 * - 物理抛物线岸线水花（`ShoreSplashes` `InstancedMesh` 140 颗晶莹水珠）：
 *   随涌浪节律沿 `SHORE_SPLASH_POINTS` 自然腾起，并在点击/搅波触岸时激起活泼水花；
 * - 手机端智能手势区分：开阔海面轻点（< 12px）触发丝滑涟漪 + 水滴啵声 + 水花溅射；
 *   海面拖曳平滑搅浪并临时锁定旋转；岛屿/天空处拖曳自由旋转相机零冲突；
 * - 宝石级通透色阶（浅滩 alpha 0.07 → 深海 0.38 → 菲涅尔边缘 0.82）+ 清晰海床焦散与水柱侧壁。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { createDampedPalette, dampPalette } from './palette';
import {
  drainSeaDrops,
  drainShoreSplashes,
  injectSeaDisturbance,
  playWaterPlop,
  seaRippleSignal,
  triggerSeaRipple,
  triggerShoreSplash,
} from './seaRipple';
import type { SeaDrop, ShoreSplashEvent } from './seaRipple';
import {
  BLOCK_BOTTOM,
  BLOCK_HALF,
  BLOCK_RADIUS,
  BLOCK_SIZE,
  SHORE_SPLASH_POINTS,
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
import { OCEAN_WAVE_GLSL, sampleOceanWaveAt } from './oceanWaves';
import { hubRuntime } from '../hubRuntime';
import UnderwaterLife from './UnderwaterLife';

const SEA_GRID = 160;
const SURFACE_SEGMENTS = 140;
const SEA_HEIGHT_MIN = -0.68;
const SEA_HEIGHT_MAX = 0.68;
const SEA_HEIGHT_SPAN = SEA_HEIGHT_MAX - SEA_HEIGHT_MIN;
const SEA_WAVE_CLAMP = 0.58;
const FIXED_STEP = 1 / 60;
const WHITE = new THREE.Color('#FFFFFF');

const SPLASH_POOL_SIZE = 260;
const SPLASH_GRAVITY = 10.6;
const TAP_DRAG_THRESHOLD_PX = 12;

/* ------------------------------------------------------------------ */
/* 160x160 丝滑高斯波动高度场仿真（各向同性 9 点拉普拉斯）                */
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
        } else if (depth < 0.42) {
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
        shoreDamp[idx] = 0.976;
      } else if (mask === 2) {
        shoreDamp[idx] = 0.989;
      } else {
        shoreDamp[idx] = 0.9948;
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

  // 初始两道轻柔果冻呼吸波
  addDropToSim(sim, 8.2, -1.6, 0.028, 1.05);
  addDropToSim(sim, -8.4, 6.2, 0.024, 0.98);
  packHeightTexture(sim);
  return sim;
}

/**
 * 宽柔和的高斯钟形核（radius = 4.2..6.0 网格单元）+ 柔和二次弹性环回弹，
 * 避免单格硬脉冲引发网格锯齿与高频碎裂高光。
 */
function addDropToSim(
  sim: SeaSimState,
  x: number,
  z: number,
  impulseDelta: number,
  radius: number,
): void {
  const u = x / BLOCK_SIZE + 0.5;
  const v = z / BLOCK_SIZE + 0.5;
  const cx = u * (SEA_GRID - 1);
  const cz = v * (SEA_GRID - 1);
  const rawCellR = (radius / BLOCK_SIZE) * (SEA_GRID - 1);
  const cellR = THREE.MathUtils.clamp(rawCellR, 4.2, 6.0);
  const ixCenter = Math.round(cx);
  const izCenter = Math.round(cz);
  const outerFactor = 2.15;
  const reach = Math.ceil(cellR * outerFactor);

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

      const normDist = Math.hypot(dx + (ixCenter - cx), dz + (izCenter - cz)) / cellR;
      if (normDist >= outerFactor) {
        continue;
      }

      // 主高斯钟形脉冲 + 温柔二次弹性环波肩
      const bell = Math.exp(-normDist * normDist * 2.55);
      const reboundRing = Math.exp(-Math.pow((normDist - 1.12) / 0.44, 2)) * 0.24;
      const edgeTaper =
        normDist > 1.55
          ? 1 - THREE.MathUtils.smoothstep(normDist, 1.55, outerFactor)
          : 1;
      const kernel = (bell - reboundRing) * edgeTaper;

      const shoalScale = mask === 2 ? 0.62 : 1.0;
      const nextHeight = sim.h[idx] + impulseDelta * 0.32 * kernel * shoalScale;
      sim.h[idx] =
        nextHeight > SEA_WAVE_CLAMP
          ? SEA_WAVE_CLAMP
          : nextHeight < -SEA_WAVE_CLAMP
            ? -SEA_WAVE_CLAMP
            : nextHeight;
      sim.v[idx] += impulseDelta * 0.48 * kernel * shoalScale;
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
      // 各向同性 9 点拉普拉斯（0.20 四邻 + 0.05 对角）+ Neumann 零通量反射，圆润无棱角
      const hL = cellMask[idx - 1] <= 1 ? hc : h[idx - 1];
      const hR = cellMask[idx + 1] <= 1 ? hc : h[idx + 1];
      const hD = cellMask[idx - SEA_GRID] <= 1 ? hc : h[idx - SEA_GRID];
      const hU = cellMask[idx + SEA_GRID] <= 1 ? hc : h[idx + SEA_GRID];
      const hDL = cellMask[idx - SEA_GRID - 1] <= 1 ? hc : h[idx - SEA_GRID - 1];
      const hDR = cellMask[idx - SEA_GRID + 1] <= 1 ? hc : h[idx - SEA_GRID + 1];
      const hUL = cellMask[idx + SEA_GRID - 1] <= 1 ? hc : h[idx + SEA_GRID - 1];
      const hUR = cellMask[idx + SEA_GRID + 1] <= 1 ? hc : h[idx + SEA_GRID + 1];

      const avg = (hL + hR + hD + hU) * 0.2 + (hDL + hDR + hUL + hUR) * 0.05;
      const vel = (v[idx] + (avg - hc) * 0.29) * shoreDamp[idx];
      v[idx] = vel;

      // 极轻微空间粘性平滑，维持果冻表面奶油般温润质感
      const smoothed = hc * 0.992 + avg * 0.008;
      const nextH = (smoothed + vel) * 0.9992;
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
    const energy = Math.min(255, Math.round(Math.abs(v[idx]) * 2200));
    const offset = idx * 4;
    texData[offset] = (encoded >> 8) & 0xff;
    texData[offset + 1] = encoded & 0xff;
    texData[offset + 2] = energy;
    texData[offset + 3] = 255;
  }
}

/* ------------------------------------------------------------------ */
/* 物理抛物线岸线水花溅射系统（140 颗高光水珠）                          */
/* ------------------------------------------------------------------ */

interface SplashDroplet {
  active: boolean;
  x0: number;
  y0: number;
  z0: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  baseScale: number;
}

function createSplashPool(): SplashDroplet[] {
  return Array.from({ length: SPLASH_POOL_SIZE }, () => ({
    active: false,
    x0: 0,
    y0: WATER_LEVEL,
    z0: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 0.6,
    baseScale: 1,
  }));
}

function ShoreSplashes({
  dropletColor,
  dropletEmissive,
}: {
  dropletColor: THREE.Color;
  dropletEmissive: THREE.Color;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const poolRef = useRef<SplashDroplet[]>(createSplashPool());
  const cursorRef = useRef(0);
  const anchorCooldowns = useMemo(
    () => new Float32Array(SHORE_SPLASH_POINTS.length),
    [],
  );
  const pendingSplashScratch = useMemo<ShoreSplashEvent[]>(() => [], []);

  const geometry = useMemo(() => new THREE.SphereGeometry(0.058, 7, 5), []);
  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#F6FFFF',
        emissive: '#C4FFF8',
        emissiveIntensity: 0.92,
        roughness: 0.05,
        metalness: 0.04,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMatrix = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  const spawnDroplet = (
    x: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    baseScale: number,
  ) => {
    const pool = poolRef.current;
    let slot = pool[cursorRef.current];
    for (let probe = 0; probe < SPLASH_POOL_SIZE; probe += 1) {
      const idx = (cursorRef.current + probe) % SPLASH_POOL_SIZE;
      if (!pool[idx].active) {
        slot = pool[idx];
        cursorRef.current = (idx + 1) % SPLASH_POOL_SIZE;
        break;
      }
    }
    if (slot.active) {
      cursorRef.current = (cursorRef.current + 1) % SPLASH_POOL_SIZE;
    }

    slot.active = true;
    slot.x0 = x;
    slot.y0 = WATER_LEVEL + 0.08;
    slot.z0 = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = life;
    slot.baseScale = baseScale;
  };

  const emitShoreBurst = (
    anchorX: number,
    anchorZ: number,
    nx: number,
    nz: number,
    count: number,
    power: number,
  ) => {
    const tx = -nz;
    const tz = nx;
    for (let i = 0; i < count; i += 1) {
      const spread = (Math.random() - 0.5) * 1.15;
      const forward = (0.55 + Math.random() * 1.35) * power;
      const side = spread * 0.85 * power;
      const vx = nx * forward + tx * side;
      const vz = nz * forward + tz * side;
      const vy = (2.15 + Math.random() * 2.1) * power;
      const life = THREE.MathUtils.clamp((2 * vy) / SPLASH_GRAVITY + 0.08, 0.42, 0.92);
      spawnDroplet(
        anchorX + nx * 0.08 + tx * (Math.random() - 0.5) * 0.42,
        anchorZ + nz * 0.08 + tz * (Math.random() - 0.5) * 0.42,
        vx,
        vy,
        vz,
        life,
        (0.75 + Math.random() * 0.95) * Math.min(1.55, 0.85 + power * 0.42),
      );
    }
  };

  const emitOpenWaterCrown = (x: number, z: number, count: number, power: number) => {
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const radial = (0.58 + Math.random() * 0.95) * power;
      const vy = (2.35 + Math.random() * 1.65) * power;
      const life = THREE.MathUtils.clamp((2 * vy) / SPLASH_GRAVITY + 0.06, 0.4, 0.85);
      spawnDroplet(
        x + Math.cos(angle) * 0.12,
        z + Math.sin(angle) * 0.12,
        Math.cos(angle) * radial,
        vy,
        Math.sin(angle) * radial,
        life,
        0.92 + Math.random() * 0.72,
      );
    }
  };

  useFrame((state, delta) => {
    if (hubRuntime.paused) {
      return;
    }
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }

    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.06);

    material.color.copy(dropletColor);
    material.emissive.copy(dropletEmissive);

    // 1. 强劲大浪拍岸节律自动喷溅：实时同步大浪峰到达每个礁岸点
    for (let i = 0; i < SHORE_SPLASH_POINTS.length; i += 1) {
      if (anchorCooldowns[i] > 0) {
        anchorCooldowns[i] -= safeDelta;
        continue;
      }
      const pt = SHORE_SPLASH_POINTS[i];
      const wave = sampleOceanWaveAt(pt.x, pt.z, elapsed);
      if (wave.y > 0.115) {
        anchorCooldowns[i] = 0.72 + (i % 4) * 0.22;
        const energy = THREE.MathUtils.clamp((wave.y - 0.09) * 5.2, 0.85, 1.38);
        emitShoreBurst(pt.x, pt.z, pt.nx, pt.nz, 6 + (i % 4), energy);
      }
    }

    // 2. 用户点击 / 拖曳 / 摇晃纸船触发的强劲即时水花事件
    drainShoreSplashes(pendingSplashScratch);
    for (let s = 0; s < pendingSplashScratch.length; s += 1) {
      const ev = pendingSplashScratch[s];
      let nearestIdx = -1;
      let nearestDist = Infinity;
      for (let i = 0; i < SHORE_SPLASH_POINTS.length; i += 1) {
        const pt = SHORE_SPLASH_POINTS[i];
        const dist = Math.hypot(pt.x - ev.x, pt.z - ev.z);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestIdx = i;
        }
      }

      if (nearestIdx >= 0 && nearestDist < 5.2) {
        const anchor = SHORE_SPLASH_POINTS[nearestIdx];
        const count = Math.round(11 + ev.intensity * 8);
        emitShoreBurst(
          anchor.x,
          anchor.z,
          anchor.nx,
          anchor.nz,
          count,
          1.12 + ev.intensity * 0.42,
        );
      }
      if (ev.intensity >= 0.55) {
        emitOpenWaterCrown(ev.x, ev.z, 12, 0.96 + ev.intensity * 0.36);
      }
    }

    // 3. 更新物理抛物线运动并写入 InstancedMesh 矩阵
    const pool = poolRef.current;
    for (let i = 0; i < SPLASH_POOL_SIZE; i += 1) {
      const drop = pool[i];
      if (!drop.active) {
        scratchPos.set(0, WATER_LEVEL - 5, 0);
        scratchScale.set(0, 0, 0);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        mesh.setMatrixAt(i, scratchMatrix);
        continue;
      }

      drop.age += safeDelta;
      const t = drop.age;
      const y = drop.y0 + drop.vy * t - 0.5 * SPLASH_GRAVITY * t * t;
      if (t >= drop.life || y < WATER_LEVEL - 0.04) {
        drop.active = false;
        scratchPos.set(0, WATER_LEVEL - 5, 0);
        scratchScale.set(0, 0, 0);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        mesh.setMatrixAt(i, scratchMatrix);
        continue;
      }

      const progress = t / drop.life;
      const popIn = Math.min(1, t / 0.065);
      const fadeOut = Math.pow(Math.max(0, 1 - progress), 0.58);
      const s = drop.baseScale * popIn * fadeOut;

      scratchPos.set(drop.x0 + drop.vx * t, y, drop.z0 + drop.vz * t);
      // 垂直方向略微拉伸，呈现灵动晶莹水滴轮廓
      const vyNow = drop.vy - SPLASH_GRAVITY * t;
      const stretchY = 1 + Math.min(0.45, Math.abs(vyNow) * 0.14);
      scratchScale.set(s, s * stretchY, s);
      scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
      mesh.setMatrixAt(i, scratchMatrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, SPLASH_POOL_SIZE]}
      frustumCulled={false}
      renderOrder={5}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 水下柔和丁达尔光束（UnderwaterGodRays）                                */
/* ------------------------------------------------------------------ */

const GOD_RAY_SPOTS: Array<{ x: number; z: number; tiltX: number; tiltZ: number; scale: number; phase: number }> = [
  { x: -8.6, z: 6.4, tiltX: 0.24, tiltZ: -0.18, scale: 1.05, phase: 0.2 },
  { x: 9.2, z: 7.4, tiltX: 0.2, tiltZ: -0.22, scale: 1.15, phase: 1.5 },
  { x: 9.6, z: -5.8, tiltX: 0.22, tiltZ: -0.16, scale: 1.0, phase: 2.8 },
  { x: -9.8, z: -6.8, tiltX: 0.25, tiltZ: -0.2, scale: 0.95, phase: 4.1 },
  { x: 4.2, z: -8.8, tiltX: 0.18, tiltZ: -0.24, scale: 1.08, phase: 5.2 },
  { x: -4.2, z: 9.4, tiltX: 0.22, tiltZ: -0.19, scale: 0.92, phase: 3.4 },
];

const GOD_RAY_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GOD_RAY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    float vertical = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
    float edge = pow(sin(vUv.x * 3.14159265), 1.8);
    float shimmer = 0.62 + 0.38 * sin(uTime * 1.15 + vUv.x * 6.283 + vUv.y * 3.0);
    float alpha = vertical * edge * shimmer * 0.085;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function UnderwaterGodRays({ color }: { color: THREE.Color }) {
  const groupRef = useRef<THREE.Group>(null);
  const geometry = useMemo(() => new THREE.CylinderGeometry(0.42, 1.38, 3.1, 14, 1, true), []);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#B8FFF4') },
    }),
    [],
  );
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: GOD_RAY_VERTEX,
        fragmentShader: GOD_RAY_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [uniforms],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state) => {
    if (hubRuntime.paused) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    uniforms.uTime.value = elapsed;
    (uniforms.uColor.value as THREE.Color).copy(color);
    const group = groupRef.current;
    if (group) {
      group.children.forEach((child, idx) => {
        const spot = GOD_RAY_SPOTS[idx];
        if (!spot) return;
        child.rotation.x = spot.tiltX + Math.sin(elapsed * 0.55 + spot.phase) * 0.04;
        child.rotation.z = spot.tiltZ + Math.cos(elapsed * 0.48 + spot.phase) * 0.04;
      });
    }
  });

  return (
    <group ref={groupRef}>
      {GOD_RAY_SPOTS.map((spot, idx) => (
        <mesh
          key={`god-ray-${idx}`}
          geometry={geometry}
          material={material}
          position={[spot.x, WATER_LEVEL - 1.62, spot.z]}
          rotation={[spot.tiltX, idx * 0.8, spot.tiltZ]}
          scale={[spot.scale, 1, spot.scale]}
          renderOrder={2}
          frustumCulled={false}
        />
      ))}
    </group>
  );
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
/* Shader（9 邻域平滑高度采样 + 3 层 Gerstner 涌浪 + 拍岸蕾丝泡沫）     */
/* ------------------------------------------------------------------ */

const HEIGHT_SAMPLE_GLSL = /* glsl */ `
  uniform sampler2D uHeight;
  uniform float uHeightTexels;
  uniform float uSimMin;
  uniform float uSimSpan;

  float decodeHeightOnly(vec4 texel) {
    float encoded = (texel.r * 65280.0 + texel.g * 255.0) / 65535.0;
    return uSimMin + encoded * uSimSpan;
  }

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

  /**
   * 9 邻域 C¹ 二次 B 样条平滑滤波（(-1,0), (+1,0), (0,-1), (0,+1) + 对角 + 中心），
   * 返回 vec3(smoothHeight, dH/dx, dH/dz)，彻底消除跨网格法线跳变与镜面高光锯齿。
   */
  vec3 sampleSim9BSpline(vec2 worldXZ) {
    vec2 uv = clamp(worldXZ / uBlockSize + 0.5, 0.0, 1.0);
    float last = uHeightTexels - 1.0;
    vec2 st = uv * last + 0.5;
    vec2 base = floor(st);
    vec2 f = fract(st);
    float inv = 1.0 / uHeightTexels;

    vec3 wx = vec3(
      0.5 * (1.0 - f.x) * (1.0 - f.x),
      0.5 + f.x - f.x * f.x,
      0.5 * f.x * f.x
    );
    vec3 wy = vec3(
      0.5 * (1.0 - f.y) * (1.0 - f.y),
      0.5 + f.y - f.y * f.y,
      0.5 * f.y * f.y
    );
    vec3 dwx = vec3(-(1.0 - f.x), 1.0 - 2.0 * f.x, f.x);
    vec3 dwy = vec3(-(1.0 - f.y), 1.0 - 2.0 * f.y, f.y);

    float ix0 = clamp(base.x - 1.0, 0.0, last);
    float ix1 = clamp(base.x, 0.0, last);
    float ix2 = clamp(base.x + 1.0, 0.0, last);
    float iy0 = clamp(base.y - 1.0, 0.0, last);
    float iy1 = clamp(base.y, 0.0, last);
    float iy2 = clamp(base.y + 1.0, 0.0, last);

    float h00 = decodeHeightOnly(texture2D(uHeight, (vec2(ix0, iy0) + 0.5) * inv));
    float h10 = decodeHeightOnly(texture2D(uHeight, (vec2(ix1, iy0) + 0.5) * inv));
    float h20 = decodeHeightOnly(texture2D(uHeight, (vec2(ix2, iy0) + 0.5) * inv));

    float h01 = decodeHeightOnly(texture2D(uHeight, (vec2(ix0, iy1) + 0.5) * inv));
    float h11 = decodeHeightOnly(texture2D(uHeight, (vec2(ix1, iy1) + 0.5) * inv));
    float h21 = decodeHeightOnly(texture2D(uHeight, (vec2(ix2, iy1) + 0.5) * inv));

    float h02 = decodeHeightOnly(texture2D(uHeight, (vec2(ix0, iy2) + 0.5) * inv));
    float h12 = decodeHeightOnly(texture2D(uHeight, (vec2(ix1, iy2) + 0.5) * inv));
    float h22 = decodeHeightOnly(texture2D(uHeight, (vec2(ix2, iy2) + 0.5) * inv));

    float row0 = h00 * wx.x + h10 * wx.y + h20 * wx.z;
    float row1 = h01 * wx.x + h11 * wx.y + h21 * wx.z;
    float row2 = h02 * wx.x + h12 * wx.y + h22 * wx.z;

    float drow0 = h00 * dwx.x + h10 * dwx.y + h20 * dwx.z;
    float drow1 = h01 * dwx.x + h11 * dwx.y + h21 * dwx.z;
    float drow2 = h02 * dwx.x + h12 * dwx.y + h22 * dwx.z;

    float cellScale = last / uBlockSize;
    float hVal = row0 * wy.x + row1 * wy.y + row2 * wy.z;
    float dhdx = (drow0 * wy.x + drow1 * wy.y + drow2 * wy.z) * cellScale;
    float dhdz = (row0 * dwy.x + row1 * dwy.y + row2 * dwy.z) * cellScale;
    return vec3(hVal, dhdx, dhdz);
  }
`;

const WATER_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uBlockSize;
  uniform float uBlockHalf;
  uniform float uBlockRadius;

  ${HEIGHT_SAMPLE_GLSL}
  ${OCEAN_WAVE_GLSL}

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vHeight;
  varying float vGerstnerHeight;
  varying float vSimHeight;
  varying float vSimEnergy;

  float sdRoundBoxV(vec2 p, vec2 halfSize, float radius) {
    vec2 q = abs(p) - halfSize + radius;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
  }

  void main() {
    vec2 p = position.xz;

    // 盒边平滑抑制横向拉扯，确保水面边缘严丝合缝贴合透明水墙，但保留垂直大浪起伏
    float border = sdRoundBoxV(p, vec2(uBlockHalf - 0.08), uBlockRadius - 0.05);
    float horizMask = smoothstep(-0.08, -1.35, border);

    // 3 层强劲滚动 Gerstner 大浪（与侧壁、浮冰、纸船 100% 同源）
    vec3 gerstnerDisp;
    vec2 gerstnerGrad;
    evalOceanSwell(p, uTime, horizMask, gerstnerDisp, gerstnerGrad);

    // 顶点 9 邻域平滑高斯采样（(-1,0), (+1,0), (0,-1), (0,+1) + 对角 + 中心）
    float e = 0.22;
    vec2 sC  = sampleSimField(p);
    float sL  = sampleSimField(p + vec2(-e,  0.0)).x;
    float sR  = sampleSimField(p + vec2( e,  0.0)).x;
    float sD  = sampleSimField(p + vec2( 0.0, -e)).x;
    float sU  = sampleSimField(p + vec2( 0.0,  e)).x;
    float sDL = sampleSimField(p + vec2(-e, -e)).x;
    float sDR = sampleSimField(p + vec2( e, -e)).x;
    float sUL = sampleSimField(p + vec2(-e,  e)).x;
    float sUR = sampleSimField(p + vec2( e,  e)).x;

    float simSmooth = (sC.x * 4.0 + (sL + sR + sD + sU) * 2.0 + (sDL + sDR + sUL + sUR)) / 16.0;
    float simHx = ((sR - sL) * 2.0 + (sDR - sDL) + (sUR - sUL)) / (8.0 * e);
    float simHz = ((sU - sD) * 2.0 + (sUL - sDL) + (sUR - sDR)) / (8.0 * e);

    float totalHeight = simSmooth + gerstnerDisp.y;
    vec3 displaced = vec3(
      position.x + gerstnerDisp.x,
      position.y + totalHeight,
      position.z + gerstnerDisp.z
    );

    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPosition.xyz;
    vHeight = totalHeight;
    vGerstnerHeight = gerstnerDisp.y;
    vSimHeight = simSmooth;
    vSimEnergy = sC.y;

    float hx = simHx + gerstnerGrad.x * 0.78;
    float hz = simHz + gerstnerGrad.y * 0.78;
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
  uniform vec3 uAuroraPrimary;
  uniform vec3 uAuroraSecondary;
  uniform vec3 uSunColor;
  uniform vec3 uLightDir;
  uniform vec2 uRippleOrigin;
  uniform float uRippleTime;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vHeight;
  varying float vGerstnerHeight;
  varying float vSimHeight;
  varying float vSimEnergy;

  ${TERRAIN_SAMPLE_GLSL}
  ${HEIGHT_SAMPLE_GLSL}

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
    float dynamicWaterY = uWaterLevel + vHeight;
    float depth = max(0.0, dynamicWaterY - groundY);
    float land = 1.0 - smoothstep(dynamicWaterY - 0.04, dynamicWaterY + 0.03, groundY);
    if (land < 0.01) discard;

    // 片元级 9 邻域 C¹ B 样条平滑法线 + 大浪斜面法线混合
    vec3 sim9 = sampleSim9BSpline(p);
    vec3 baseNormal = normalize(vec3(
      vNormalW.x * 0.72 - sim9.y * 0.68,
      1.0,
      vNormalW.z * 0.72 - sim9.z * 0.68
    ));

    vec3 detail = vec3(
      sin(p.x * 1.9 + uTime * 1.15) * 0.022
        + sin(p.y * 2.4 - uTime * 0.95 + p.x * 0.7) * 0.014,
      0.0,
      cos(p.y * 2.1 - uTime * 1.05) * 0.022
        + cos(p.x * 2.6 + uTime * 0.85 + p.y * 0.6) * 0.013
    );
    detail.x += (noise2(p * 2.4 + vec2(uTime * 0.16, -uTime * 0.12)) - 0.5) * 0.024;
    detail.z += (noise2(p * 2.4 + vec2(7.1, 2.3) + vec2(-uTime * 0.14, uTime * 0.15)) - 0.5) * 0.024;

    vec3 N = normalize(baseNormal + detail);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = max(dot(N, V), 0.0);
    float F = 0.03 + 0.97 * pow(1.0 - ndv, 4.6);

    // 清亮夜空 + 双色极光倒影
    vec3 R = reflect(-V, N);
    vec3 skyRef = mix(uSkyHorizon, uSkyTop, smoothstep(-0.04, 0.68, R.y));
    float auroraBand = smoothstep(0.05, 0.55, R.y) * (1.0 - smoothstep(0.45, 0.88, R.y));
    float auroraWave = 0.5 + 0.5 * sin(R.x * 4.2 + R.z * 3.1 + uTime * 0.35);
    vec3 auroraTint = mix(uAuroraPrimary, uAuroraSecondary, auroraWave);
    skyRef += auroraTint * auroraBand * 0.34;

    vec3 L = normalize(uLightDir);
    float sunGlow = pow(max(dot(R, L), 0.0), 190.0);
    skyRef += uSunColor * sunGlow * 0.95;
    skyRef += uSunColor * pow(max(dot(R, L), 0.0), 20.0) * 0.14;
    skyRef += mix(uShallowColor, uFoamColor, 0.45) * pow(1.0 - abs(R.y), 6.0) * 0.24;

    // 宝石级通透色阶：薄荷冰透 -> 蒂芙尼青绿 / 蜜桃玫瑰 -> 星海琉璃
    float dt = smoothstep(0.0, 2.75, depth);
    vec3 color = mix(uShallowColor, uDeepColor, dt);
    color = mix(color, uSssColor, (1.0 - smoothstep(0.0, 0.65, depth)) * 0.32);
    color = mix(color, skyRef, clamp(F * 0.62 + 0.06, 0.0, 0.82));

    // 果冻大浪波峰强烈次表面散射透光与涟漪微光
    float waveCrest = smoothstep(0.05, 0.22, max(vSimHeight, sim9.x) + max(0.0, vGerstnerHeight) * 0.95);
    color += uSssColor * waveCrest * 0.34;
    color += mix(uShallowColor, uFoamColor, 0.6) * vSimEnergy * 0.22;

    // 丝滑布丁镜面高光：pow(dot(N, H), 190)
    vec3 H = normalize(L + V);
    float specular =
      pow(max(dot(N, H), 0.0), 190.0) * 2.55 +
      pow(max(dot(N, H), 0.0), 26.0) * 0.14;
    color += uSunColor * specular;

    // 1) 强劲拍岸翻卷白浪带（depth < 0.88 浪涌直冲礁岸 + 退潮蕾丝泡沫）
    float shoreMask = 1.0 - smoothstep(0.02, 0.88, depth);
    float surgePush = max(0.0, vGerstnerHeight) * 4.2;
    float shoreWobble = noise2(p * 3.4 + vec2(uTime * 0.24, -uTime * 0.2)) * 2.35;
    float washWave = sin(depth * 13.5 - uTime * 3.1 + shoreWobble - surgePush);
    float washWave2 = sin(depth * 24.0 - uTime * 4.2 + shoreWobble * 1.4);
    float laceNoise = noise2(p * 8.8 + vec2(-uTime * 0.28, uTime * 0.24));
    float laceMask = smoothstep(0.28, 0.74, laceNoise);

    float primaryWash = smoothstep(0.12, 0.84, washWave) * (0.52 + 0.48 * laceMask);
    float thinLace = smoothstep(0.58, 0.94, washWave2) * laceMask * 0.65;
    float beachRim = (1.0 - smoothstep(0.0, 0.22, depth)) * smoothstep(0.2, 0.68, noise2(p * 6.8 + uTime * 0.24));
    float shoreFoam = clamp((primaryWash * 0.95 + thinLace + beachRim * 1.05) * shoreMask, 0.0, 1.0);

    // 2) 大浪波峰翻卷白帽（Whitecaps）
    float crestSignal = smoothstep(0.09, 0.23, vGerstnerHeight + max(0.0, sim9.x) * 1.15);
    float crestFoam = crestSignal * smoothstep(0.28, 0.76, noise2(p * 7.2 + vec2(uTime * 0.35, -uTime * 0.26))) * 0.74;

    float foam = clamp(shoreFoam + crestFoam, 0.0, 1.0);
    color = mix(color, uFoamColor, foam * (0.68 + uAtmosphereMix * 0.1));

    // 点击扩散涟漪微光
    float rippleGlow = 0.0;
    float rippleElapsed = uTime - uRippleTime;
    if (rippleElapsed > 0.0 && rippleElapsed < 4.5) {
      float ringDistance = distance(p, uRippleOrigin);
      float ring = sin(ringDistance * 2.4 - rippleElapsed * 5.2);
      rippleGlow =
        smoothstep(0.5, 1.0, ring) *
        exp(-rippleElapsed * 0.72) *
        exp(-ringDistance * 0.11);
    }
    color += mix(uShallowColor, uFoamColor, 0.65) * rippleGlow * 0.46;

    float blockFoam = smoothstep(-0.14, 0.0, border);
    color = mix(color, uFoamColor, blockFoam * 0.24);

    // 晶莹透亮果冻透明度：浅滩 0.06 -> 深海 0.34 -> 菲涅尔掠射 0.80 -> 白浪翻涌 0.94
    float baseAlpha = mix(0.06, 0.34, smoothstep(0.32, 2.75, depth));
    float alpha = mix(baseAlpha, 0.80, clamp(F * 0.80, 0.0, 1.0));
    alpha = mix(alpha, 0.94, foam * 0.62);
    alpha = clamp(alpha, 0.06, 0.94);

    gl_FragColor = vec4(color, alpha * blockEdge * land);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WALL_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uWaterLevel;

  attribute float aTerrainY;
  attribute float aColumn;

  ${OCEAN_WAVE_GLSL}

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vColumn;
  varying float vWaveTopY;
  varying float vTopWeight;

  void main() {
    float topWeight = clamp(1.0 - (aTerrainY - position.y) / max(aColumn, 0.05), 0.0, 1.0);
    vec3 swellDisp;
    vec2 swellGrad;
    evalOceanSwell(position.xz, uTime, 0.0, swellDisp, swellGrad);

    vec3 displaced = position;
    displaced.y += swellDisp.y * topWeight;

    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vColumn = aColumn;
    vWaveTopY = uWaterLevel + swellDisp.y + 0.015;
    vTopWeight = topWeight;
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
  varying float vWaveTopY;
  varying float vTopWeight;

  void main() {
    float distFromTop = vWaveTopY - vWorldPos.y;
    if (distFromTop < 0.0) discard;

    float columnMix = smoothstep(0.2, 3.0, vColumn);
    float depthRatio = clamp(distFromTop / max(vColumn, 0.05), 0.0, 1.0);

    // 剔透宝石果冻切面色阶：水面清亮冰蓝/粉晶 -> 晶莹蒂芙尼/紫罗兰 -> 澄澈深海蓝宝石
    vec3 topCrystal = mix(uShallowColor, uSssColor, 0.36);
    vec3 midJewel = mix(uShallowColor, uDeepColor, 0.42);
    vec3 color = mix(topCrystal, midJewel, smoothstep(0.0, 0.42, depthRatio));
    color = mix(color, uDeepColor, smoothstep(0.36, 1.0, depthRatio) * 0.84);

    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - abs(dot(N, V)), 3.2);
    color += uSssColor * fresnel * 0.34;
    color = mix(color, uSkyTop, fresnel * 0.08);

    // 侧壁水下斜射波纹折射微光
    float causticBand =
      0.5 + 0.5 * sin(vWorldPos.y * 8.5 + vWorldPos.x * 1.15 + vWorldPos.z * 0.9 - uTime * 1.85);
    color += uSssColor * pow(causticBand, 6.0) * (1.0 - depthRatio * 0.65) * 0.18;

    // 随大浪实时起伏的顶部玻璃弯月高光线（Meniscus Rim）
    float meniscus = smoothstep(0.11, 0.0, distFromTop);
    float meniscusCore = smoothstep(0.04, 0.0, distFromTop);
    color = mix(color, uFoamColor, meniscus * 0.72);
    color += uSssColor * meniscusCore * 0.55;

    // 极清透果冻立面透明度：正面仅 0.08..0.22 清晰透视海底生态，边缘与浪尖高光晶莹立现
    float baseAlpha = mix(0.08, 0.23, smoothstep(0.05, 0.85, depthRatio)) * mix(0.76, 1.05, columnMix);
    float alpha = baseAlpha + fresnel * 0.28 + meniscus * 0.48 + meniscusCore * 0.24;
    alpha = mix(alpha, alpha + 0.04, uAtmosphereMix * 0.3);
    gl_FragColor = vec4(color, clamp(alpha, 0.075, 0.88));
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
    return pow(max(0.0, 1.0 - v * 0.33), 3.6);
  }

  void main() {
    float depth = uWaterLevel - vGroundY;
    if (depth < 0.01) discard;
    float c1 = caustic(vWorldPos.xz * 2.9, uTime * 0.32);
    float c2 = caustic(vWorldPos.xz * 4.2 + vec2(3.7, -2.1), -uTime * 0.24);
    float c = c1 * 0.72 + c2 * 0.38;
    float fade = smoothstep(0.0, 0.16, depth) * (1.0 - smoothstep(2.8, 3.8, depth));
    vec3 color = mix(uCoolColor, uWarmColor, uAtmosphereMix * 0.52);
    gl_FragColor = vec4(color * c * fade * 0.22, 1.0);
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
  const splashDropletColor = useMemo(() => new THREE.Color('#F2FFFE'), []);
  const splashDropletEmissive = useMemo(() => new THREE.Color('#B8FFF4'), []);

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
      uAuroraPrimary: { value: new THREE.Color() },
      uAuroraSecondary: { value: new THREE.Color() },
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
      uCoolColor: { value: new THREE.Color('#B8FFF4') },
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

  const bottomRimMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#9CF4E8',
        roughness: 0.16,
        metalness: 0,
        transparent: true,
        opacity: 0.48,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.1,
        depthWrite: false,
      }),
    [],
  );

  const pendingDropScratch = useMemo<SeaDrop[]>(() => [], []);

  const dragStateRef = useRef({
    active: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    maxDragPx: 0,
    stirred: false,
    downX: 0,
    downZ: 0,
    lastX: 0,
    lastZ: 0,
    lastTimeMs: 0,
    lastSplashMs: 0,
    lastHoverMs: 0,
    lastHoverX: 0,
    lastHoverZ: 0,
  });

  const controlsRef = useRef(controls);
  useEffect(() => {
    controlsRef.current = controls;
  }, [controls]);

  useEffect(() => {
    const finishPointerGesture = (event: PointerEvent, allowTap: boolean) => {
      const drag = dragStateRef.current;
      if (!drag.active) {
        return;
      }
      if (drag.pointerId !== -1 && event.pointerId !== drag.pointerId) {
        return;
      }

      const movedPx = Math.max(
        drag.maxDragPx,
        Math.hypot(event.clientX - drag.startClientX, event.clientY - drag.startClientY),
      );
      const shouldFireTap = allowTap && movedPx < TAP_DRAG_THRESHOLD_PX && !drag.stirred;
      const tapX = drag.downX;
      const tapZ = drag.downZ;

      drag.active = false;
      drag.pointerId = -1;
      drag.stirred = false;

      const ctrl = controlsRef.current;
      if (ctrl && 'enableRotate' in ctrl) {
        ctrl.enableRotate = true;
      }

      if (shouldFireTap) {
        const elapsed = surfaceUniforms.uTime.value as number;
        triggerSeaRipple(tapX, tapZ, elapsed);
        playWaterPlop(0.9);
      }
    };

    const onWindowPointerUp = (event: PointerEvent) => {
      finishPointerGesture(event, true);
    };

    const onWindowPointerCancel = (event: PointerEvent) => {
      finishPointerGesture(event, false);
    };

    // 双指捏合缩放时立刻让出旋转锁
    const onWindowPointerDown = (event: PointerEvent) => {
      const drag = dragStateRef.current;
      if (drag.active && event.pointerId !== drag.pointerId) {
        drag.active = false;
        drag.pointerId = -1;
        drag.stirred = false;
        const ctrl = controlsRef.current;
        if (ctrl && 'enableRotate' in ctrl) {
          ctrl.enableRotate = true;
        }
      }
    };

    window.addEventListener('pointerdown', onWindowPointerDown, { passive: true });
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    return () => {
      window.removeEventListener('pointerdown', onWindowPointerDown);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
      const drag = dragStateRef.current;
      drag.active = false;
      drag.pointerId = -1;
      const ctrl = controlsRef.current;
      if (ctrl && 'enableRotate' in ctrl) {
        ctrl.enableRotate = true;
      }
    };
  }, [surfaceUniforms]);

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
    bottomRimMaterial,
  ]);

  useFrame((state, delta) => {
    if (hubRuntime.paused) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);
    const mix = dampPalette(palette, atmosphereMode, safeDelta, 1.55);

    // 1. 消费外部/拖拽波源队列，注入强劲高斯核大浪高度场
    drainSeaDrops(pendingDropScratch);
    for (let index = 0; index < pendingDropScratch.length; index += 1) {
      const drop = pendingDropScratch[index];
      const impulseDelta = 0.055 + drop.strength * 0.165;
      addDropToSim(seaSim, drop.x, drop.z, impulseDelta, drop.radius * 1.15);
    }

    // 2. 持续轻柔环境微浪，无人操作时果冻海依然柔和呼吸
    seaSim.ambientTimer -= safeDelta;
    if (seaSim.ambientTimer <= 0) {
      seaSim.ambientTimer = 1.05 + Math.random() * 1.2;
      const openCount = seaSim.openWaterCells.length;
      if (openCount > 0) {
        const cellIdx = seaSim.openWaterCells[Math.floor(Math.random() * openCount)];
        const ix = cellIdx % SEA_GRID;
        const iz = Math.floor(cellIdx / SEA_GRID);
        const ax = -BLOCK_HALF + (ix / (SEA_GRID - 1)) * BLOCK_SIZE;
        const az = -BLOCK_HALF + (iz / (SEA_GRID - 1)) * BLOCK_SIZE;
        addDropToSim(
          seaSim,
          ax,
          az,
          0.032 + Math.random() * 0.028,
          1.05 + Math.random() * 0.35,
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
    (surfaceUniforms.uAuroraPrimary.value as THREE.Color).copy(palette.auroraPrimary);
    (surfaceUniforms.uAuroraSecondary.value as THREE.Color).copy(palette.auroraSecondary);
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

    splashDropletColor.copy(palette.foam).lerp(WHITE, 0.35);
    splashDropletEmissive.copy(palette.jellySss);

    bottomRimMaterial.color.copy(palette.jellySss).lerp(WHITE, 0.15);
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
    drag.startClientX = event.nativeEvent.clientX;
    drag.startClientY = event.nativeEvent.clientY;
    drag.maxDragPx = 0;
    drag.stirred = false;
    drag.downX = x;
    drag.downZ = z;
    drag.lastX = x;
    drag.lastZ = z;
    drag.lastTimeMs = now;

    if (controls && 'enableRotate' in controls) {
      controls.enableRotate = false;
    }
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

      const movedPx = Math.hypot(
        event.nativeEvent.clientX - drag.startClientX,
        event.nativeEvent.clientY - drag.startClientY,
      );
      if (movedPx > drag.maxDragPx) {
        drag.maxDragPx = movedPx;
      }

      if (drag.maxDragPx < TAP_DRAG_THRESHOLD_PX) {
        return;
      }

      if (blockSDF(x, z, 0.04) > 0 || terrainHeightAt(x, z) > WATER_LEVEL - 0.02) {
        return;
      }
      event.stopPropagation();

      if (!drag.stirred) {
        drag.stirred = true;
        seaRippleSignal.current.x = x;
        seaRippleSignal.current.z = z;
        seaRippleSignal.current.time = elapsed;
        injectSeaDisturbance(drag.downX, drag.downZ, 0.72, 0.94, elapsed);
        playWaterPlop(0.75);
      }

      const dist = Math.hypot(x - drag.lastX, z - drag.lastZ);
      const dtMs = now - drag.lastTimeMs;
      if (dist >= 0.24 || dtMs >= 46) {
        if (dist > 0.65) {
          injectSeaDisturbance(
            (drag.lastX + x) * 0.5,
            (drag.lastZ + z) * 0.5,
            0.48,
            0.86,
            elapsed,
          );
        }
        injectSeaDisturbance(x, z, 0.66, 0.92, elapsed);
        playWaterPlop(0.54);

        const depth = WATER_LEVEL - terrainHeightAt(x, z);
        if (depth < 0.95 && now - drag.lastSplashMs > 180) {
          triggerShoreSplash(x, z, 0.68);
          drag.lastSplashMs = now;
        }

        drag.lastX = x;
        drag.lastZ = z;
        drag.lastTimeMs = now;
      }
      return;
    }

    // 桌面端无按键轻滑开阔海面时补细腻微涟漪（不锁相机、不惊散鱼群）
    if (
      event.nativeEvent.buttons === 0 &&
      event.nativeEvent.pointerType === 'mouse' &&
      now - drag.lastHoverMs > 120 &&
      isVisibleWaterHit(event)
    ) {
      const hoverDist = Math.hypot(x - drag.lastHoverX, z - drag.lastHoverZ);
      if (hoverDist >= 0.35) {
        injectSeaDisturbance(x, z, 0.14, 0.72, elapsed);
        drag.lastHoverMs = now;
        drag.lastHoverX = x;
        drag.lastHoverZ = z;
      }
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
      />

      <ShoreSplashes
        dropletColor={splashDropletColor}
        dropletEmissive={splashDropletEmissive}
      />

      <UnderwaterGodRays color={splashDropletEmissive} />

      <mesh
        geometry={wallGeometry}
        material={wallMaterial}
        renderOrder={3}
        frustumCulled={false}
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
