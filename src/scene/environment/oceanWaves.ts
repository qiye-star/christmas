/**
 * CPU / GPU 同源强劲海浪模型（3 层 Trochoidal Gerstner 涌浪）。
 *
 * - `OCEAN_WAVE_GLSL` 供 `JellySea` 顶面 (`WATER_VERTEX`) 与四面透明水墙 (`WALL_VERTEX`)
 *   共享调用，确保果冻水盒的透明立面顶缘与海面大浪 100% 严丝合缝同步涌动；
 * - `sampleOceanWaveAt(x, z, time)` 供 CPU 端浮冰小企鹅与纸船实时采样浪高与坡度，
 *   实现真实的随浪起伏与摇晃冲浪效果。
 */

export interface OceanWaveSample {
  /** 相对 WATER_LEVEL 的垂直浪高偏移 */
  y: number;
  /** ∂y / ∂x，用于计算浮物沿 X 轴俯仰倾斜 */
  slopeX: number;
  /** ∂y / ∂z，用于计算浮物沿 Z 轴横滚倾斜 */
  slopeZ: number;
}

interface GerstnerLayer {
  dx: number;
  dz: number;
  wavelength: number;
  steepness: number;
  amp: number;
  speed: number;
}

function makeDir(x: number, z: number): [number, number] {
  const len = Math.hypot(x, z) || 1;
  return [x / len, z / len];
}

const [d1x, d1z] = makeDir(0.82, 0.57);
const [d2x, d2z] = makeDir(-0.62, 0.78);
const [d3x, d3z] = makeDir(0.28, -0.96);

export const OCEAN_WAVE_LAYERS: readonly GerstnerLayer[] = [
  // 主强劲涌浪：滚滚横扫整个 26×26 果冻海，肉眼清晰可见的大起伏浪峰
  { dx: d1x, dz: d1z, wavelength: 9.6, steepness: 0.58, amp: 0.135, speed: 2.05 },
  // 交叉翻涌浪：制造海面立体波峰交错与拍岸节奏
  { dx: d2x, dz: d2z, wavelength: 6.4, steepness: 0.5, amp: 0.088, speed: 1.78 },
  // 碎浪锐峰：赋予浪尖灵动尖峭感与果冻弹性张力
  { dx: d3x, dz: d3z, wavelength: 4.1, steepness: 0.42, amp: 0.052, speed: 2.35 },
];

const TWO_PI = Math.PI * 2;

/**
 * 采样 `(x, z)` 处在 `time` 时刻的强劲大浪高度与法向坡度。
 * 与 `OCEAN_WAVE_GLSL` 保持严格同源公式。
 */
export function sampleOceanWaveAt(x: number, z: number, time: number): OceanWaveSample {
  let y = 0;
  let slopeX = 0;
  let slopeZ = 0;

  for (let i = 0; i < OCEAN_WAVE_LAYERS.length; i += 1) {
    const layer = OCEAN_WAVE_LAYERS[i];
    const k = TWO_PI / layer.wavelength;
    const phase = k * (layer.dx * x + layer.dz * z) - layer.speed * time;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    // 轻度尖峰塑形：让波峰更饱满陡峭、波谷更宽阔柔和
    const sharpened = s + 0.16 * (s * s - 0.5);
    y += layer.amp * sharpened;
    const dslope = k * layer.amp * c * (1 + 0.32 * s);
    slopeX += layer.dx * dslope;
    slopeZ += layer.dz * dslope;
  }

  return { y, slopeX, slopeZ };
}

/**
 * GLSL 共享 3 层强劲 Gerstner 大浪函数（供 WATER_VERTEX 与 WALL_VERTEX 共用）。
 */
export const OCEAN_WAVE_GLSL = /* glsl */ `
  void addGerstnerLayer(
    vec2 p,
    float t,
    vec2 dir,
    float wavelength,
    float steepness,
    float amp,
    float speed,
    float horizMask,
    inout vec3 disp,
    inout vec2 gradXZ
  ) {
    float k = 6.2831853 / wavelength;
    float phase = k * dot(dir, p) - speed * t;
    float s = sin(phase);
    float c = cos(phase);
    float q = steepness * amp;
    disp.x += dir.x * q * c * horizMask;
    disp.z += dir.y * q * c * horizMask;
    // 尖峰塑形：浪顶更俏丽、浪谷更柔和
    disp.y += amp * (s + 0.16 * (s * s - 0.5));
    float dslope = k * amp * c * (1.0 + 0.32 * s);
    gradXZ += dir * dslope;
  }

  void evalOceanSwell(
    vec2 p,
    float t,
    float horizMask,
    out vec3 disp,
    out vec2 gradXZ
  ) {
    disp = vec3(0.0);
    gradXZ = vec2(0.0);
    addGerstnerLayer(p, t, normalize(vec2(0.82, 0.57)), 9.6, 0.58, 0.135, 2.05, horizMask, disp, gradXZ);
    addGerstnerLayer(p, t, normalize(vec2(-0.62, 0.78)), 6.4, 0.50, 0.088, 1.78, horizMask, disp, gradXZ);
    addGerstnerLayer(p, t, normalize(vec2(0.28, -0.96)), 4.1, 0.42, 0.052, 2.35, horizMask, disp, gradXZ);
  }
`;
