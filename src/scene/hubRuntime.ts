/**
 * 主岛 3D 运行时轻量共享桥（零 React 重渲染开销）。
 *
 * - `paused`: 进入全屏 3D 剧场时置为 true，主岛所有重计算 `useFrame` 提前 return，
 *   配合 `<group visible={!isTreeTheater}>` 实现 0% GPU、0% CPU 休眠与 <1ms 无卡顿瞬切回岛；
 * - `snowDepth`: 随雪花飘落实时累积的积雪厚度（0.08 → 1.0，约 45 秒渐满），驱动地面/松树/雪堆/小雪人实时生长；
 * - `snowShakeSeq`: 用户一键扫雪或戳雪人时递增，触发雪雾抖落并重置积雪。
 */

export const hubRuntime = {
  paused: false,
  /** 进入圣诞树前的俯冲推近标志 */
  enteringTreeDive: false,
  /** 退出圣诞树返回主岛时的丝滑拉远回撤运镜触发计数 */
  returnPullbackSeq: 0,
  /** 实时积雪堆积进度 0..1 */
  snowDepth: 0.14,
  /** 扫雪 / 抖雪信号计数 */
  snowShakeSeq: 0,
};

export function triggerSnowSweep(): void {
  hubRuntime.snowDepth = 0.04;
  hubRuntime.snowShakeSeq += 1;
}
