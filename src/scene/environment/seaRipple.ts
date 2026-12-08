/**
 * 果冻海波动与生物惊散共享信号（模块级，不进入 Zustand，避免逐帧重渲染）。
 *
 * - `triggerSeaRipple`：点击海面或提灯旅人走近东岸 `lake` 时触发，
 *   同时更新表面波光起点并向 `seaSim` 物理高度场注入波源 + 惊散附近水底生物；
 * - `injectSeaDisturbance`：海面拖曳 / 外部扰动入口，向 `seaSim` 队列推送物理波浪，
 *   并刷新 `seaScatterSignal` 供 `UnderwaterLife` 实时计算 4.0 单位内鱼群/水母避让。
 */

export interface SeaRippleSignal {
  x: number;
  z: number;
  /** 与 JellySea 的 uTime 同一时钟（R3F Canvas 全局 clock）。 */
  time: number;
}

export interface SeaScatterSignal {
  x: number;
  z: number;
  /** 扰动强度（典型范围 0.2 ~ 1.2）。 */
  strength: number;
  /** 波源半径（世界单位）。 */
  radius: number;
  /** 最近一次触发时的时钟时间（未传入则保留上一已知时间）。 */
  time: number;
  /** 单调递增序号，供水下生物检测新脉冲。 */
  seq: number;
}

export interface SeaDrop {
  x: number;
  z: number;
  /** 归一化扰动强度（0.2 ~ 1.5）。 */
  strength: number;
  /** 注入半径（世界单位）。 */
  radius: number;
}

const MAX_PENDING_DROPS = 32;
const pendingDrops: SeaDrop[] = [];
let lastKnownClockTime = 0;

export const seaRippleSignal: { current: SeaRippleSignal } = {
  current: { x: 8.4, z: -0.8, time: -1000 },
};

export const seaScatterSignal: { current: SeaScatterSignal } = {
  current: { x: 8.4, z: -0.8, strength: 0, radius: 0.8, time: -1000, seq: 0 },
};

/**
 * 向 2D 浅水波高度场与水下生物同时注入一次扰动。
 * @param x 世界 X 坐标
 * @param z 世界 Z 坐标
 * @param strength 归一化强度（默认 0.65，建议范围 0.15 ~ 1.4）
 * @param radius 波源半径（默认 0.82 世界单位）
 * @param elapsedTime 可选 R3F clock 时间
 */
export function injectSeaDisturbance(
  x: number,
  z: number,
  strength = 0.65,
  radius = 0.82,
  elapsedTime?: number,
): void {
  if (typeof elapsedTime === 'number' && Number.isFinite(elapsedTime)) {
    lastKnownClockTime = elapsedTime;
  }

  const clampedStrength = Math.max(0.05, Math.min(1.5, strength));
  const clampedRadius = Math.max(0.3, Math.min(2.4, radius));

  if (pendingDrops.length >= MAX_PENDING_DROPS) {
    pendingDrops.shift();
  }
  pendingDrops.push({
    x,
    z,
    strength: clampedStrength,
    radius: clampedRadius,
  });

  if (clampedStrength >= 0.18) {
    seaScatterSignal.current.x = x;
    seaScatterSignal.current.z = z;
    seaScatterSignal.current.strength = clampedStrength;
    seaScatterSignal.current.radius = clampedRadius;
    seaScatterSignal.current.time = lastKnownClockTime;
    seaScatterSignal.current.seq += 1;
  }
}

/**
 * 触发一次带表面涟漪高光与生物惊散的完整水波事件（保留原有签名）。
 */
export function triggerSeaRipple(x: number, z: number, elapsedTime: number): void {
  lastKnownClockTime = elapsedTime;
  seaRippleSignal.current.x = x;
  seaRippleSignal.current.z = z;
  seaRippleSignal.current.time = elapsedTime;
  injectSeaDisturbance(x, z, 0.88, 0.92, elapsedTime);
}

/**
 * 由 `JellySea` 每帧调用，取出并清空待注入 `seaSim` 的波源队列。
 */
export function drainSeaDrops(target: SeaDrop[] = []): SeaDrop[] {
  target.length = 0;
  for (let index = 0; index < pendingDrops.length; index += 1) {
    target.push(pendingDrops[index]);
  }
  pendingDrops.length = 0;
  return target;
}
