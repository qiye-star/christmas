/**
 * ❄️ 3D 极光冰湖 · 千灯星海剧场状态管理。
 *
 * - 负责管理开场运镜重播、选中主心愿灯、3D 放灯点火升空演出、湖面 3D 物理交互水波队列、
 *   「千灯齐明」星风浪潮以及自由环视偏航角；
 * - 愿望灯正文数据继续统一托管在 `useIslandStore.wishes`（自动同步至 SQLite `wish_lanterns` 表）。
 */

import { create } from 'zustand';

export interface LakeWishItem {
  id: string;
  author: string;
  text: string;
  color: string;
  seed: number;
  isSeed?: boolean;
  isNew?: boolean;
}

export interface LakeWaveRipple {
  x: number;
  z: number;
  bornAt: number;
  strength: number;
}

export interface LaunchingLanternState {
  id: string;
  color: string;
  author: string;
  text: string;
  startedAt: number; // performance.now() ms
}

interface LakeTheaterState {
  introDone: boolean;
  replayToken: number;
  selectedWish: LakeWishItem | null;
  launchingLantern: LaunchingLanternState | null;
  grandWaveToken: number;
  grandWaveActiveUntil: number; // performance.now() ms
  cameraYaw: number; // -0.65 .. 0.65 rad 自由轻滑环视湖景
  ripples: LakeWaveRipple[]; // 最多保留 8 道最新物理水波传给 GLSL 水体 Shader

  resetForEnter: () => void;
  markIntroDone: () => void;
  triggerReplay: () => void;
  selectWish: (wish: LakeWishItem | null) => void;
  startLanternLaunch: (item: { id: string; color: string; author: string; text: string }) => void;
  clearLanternLaunch: () => void;
  triggerGrandWave: () => void;
  setCameraYaw: (yaw: number) => void;
  addWaterRipple: (x: number, z: number, strength?: number) => void;
}

const MAX_RIPPLES = 8;

export const useLakeTheaterStore = create<LakeTheaterState>((set) => ({
  introDone: false,
  replayToken: 0,
  selectedWish: null,
  launchingLantern: null,
  grandWaveToken: 0,
  grandWaveActiveUntil: 0,
  cameraYaw: 0,
  ripples: [],

  resetForEnter: () =>
    set((s) => ({
      introDone: false,
      replayToken: s.replayToken + 1,
      selectedWish: null,
      launchingLantern: null,
      cameraYaw: 0,
      ripples: [],
    })),

  markIntroDone: () => set({ introDone: true }),

  triggerReplay: () =>
    set((s) => ({
      introDone: false,
      replayToken: s.replayToken + 1,
      selectedWish: null,
      launchingLantern: null,
      cameraYaw: 0,
    })),

  selectWish: (wish) => set({ selectedWish: wish }),

  startLanternLaunch: (item) =>
    set({
      launchingLantern: {
        ...item,
        startedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      },
      selectedWish: null,
    }),

  clearLanternLaunch: () => set({ launchingLantern: null }),

  triggerGrandWave: () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    set((s) => ({
      grandWaveToken: s.grandWaveToken + 1,
      grandWaveActiveUntil: now + 12500,
    }));
  },

  setCameraYaw: (yaw) => set({ cameraYaw: Math.max(-0.68, Math.min(0.68, yaw)) }),

  addWaterRipple: (x, z, strength = 1.0) => {
    const nowSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : Date.now() * 0.001;
    set((s) => {
      const next = [...s.ripples, { x, z, bornAt: nowSec, strength }];
      if (next.length > MAX_RIPPLES) next.splice(0, next.length - MAX_RIPPLES);
      return { ripples: next };
    });
  },
}));
