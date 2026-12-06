/**
 * 果冻海涟漪信号（模块级，不进入 Zustand，避免逐帧重渲染）。
 *
 * 点击海面、或提灯旅人走近东岸 `lake` 时写入；JellySea 每帧读取并刷新
 * Shader 的 uRippleOrigin / uRippleTime。
 */

export interface SeaRippleSignal {
  x: number;
  z: number;
  /** 与 JellySea 的 uTime 同一时钟（R3F Canvas 全局 clock）。 */
  time: number;
}

export const seaRippleSignal: { current: SeaRippleSignal } = {
  current: { x: 8.4, z: -0.8, time: -1000 },
};

export function triggerSeaRipple(x: number, z: number, elapsedTime: number): void {
  seaRippleSignal.current.x = x;
  seaRippleSignal.current.z = z;
  seaRippleSignal.current.time = elapsedTime;
}
