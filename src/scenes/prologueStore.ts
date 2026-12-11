/**
 * 🎄 圣诞水晶球序幕状态机（参考 ektogamat/christmas-threejs，MIT）。
 *
 * 阶段流转：
 *   outside  → 球外赏球（自动缓旋 + 轻滑旋转）
 *   diving   → 点击后 1.8s 破玻璃俯冲（原版 power3.inOut z:3→0.1 + FOV 65→95）
 *   inside   → 球内 epic 全景世界驻留（烟花 + 花体祝福 + 星门渐亮）
 *   warping  → 冲入星门，暖金星尘白纱吞没画面
 *   done     → 交棒主岛高空俯冲开场，序幕层卸载
 */

import { create } from 'zustand';
import { hubRuntime } from '../scene/hubRuntime';

export type ProloguePhase = 'outside' | 'diving' | 'inside' | 'warping' | 'done';

interface PrologueState {
  phase: ProloguePhase;
  /** ?v=xxx 直达剧场或已看过序幕时直接跳过 */
  skipped: boolean;
  beginDive: () => void;
  setPhase: (phase: ProloguePhase) => void;
  skip: () => void;
  finish: () => void;
}

export const usePrologueStore = create<PrologueState>((set, get) => ({
  phase: 'outside',
  skipped: false,

  beginDive: () => {
    if (get().phase !== 'outside' || get().skipped) return;
    set({ phase: 'diving' });
  },

  setPhase: (phase) => set({ phase }),

  skip: () => {
    hubRuntime.paused = false;
    set({ skipped: true, phase: 'done' });
  },

  finish: () => {
    // 交棒主岛：解除休眠，CameraRig 从白纱中开始高空俯冲开场
    hubRuntime.paused = false;
    set({ phase: 'done' });
  },
}));
