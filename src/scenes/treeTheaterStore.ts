/**
 * 全屏 3D 圣诞树剧场轻状态桥（连接单 Canvas 内的 3D 舞台与顶部/底部毛玻璃 HUD）。
 * 默认主题为「樱花粉金」（sakura），支持星海散开/凝聚、电影巡航切换、重播运镜与轻触星尘涟漪。
 */

import { create } from 'zustand';

export type TreeThemeId = 'sakura' | 'emerald' | 'sapphire';

export interface TreeThemeSpec {
  id: TreeThemeId;
  label: string;
  swatch: [string, string];
  accentCss: string;
  bgColor: string;
  foliageDeep: string;
  foliageMid: string;
  foliageLight: string;
  foliageTip: string;
  ribbonGold: string;
  ribbonAccent: string;
  starCore: string;
  starGlow: string;
  ornaments: [string, string, string, string];
  groundColor: string;
}

export const TREE_THEMES: Record<TreeThemeId, TreeThemeSpec> = {
  sakura: {
    id: 'sakura',
    label: '樱花粉金',
    swatch: ['#FF6BB5', '#FFE296'],
    accentCss: '#FF92CA',
    bgColor: '#090311',
    foliageDeep: '#7A1952',
    foliageMid: '#FF5BA8',
    foliageLight: '#FFA8D8',
    foliageTip: '#FFF2F9',
    ribbonGold: '#FFE394',
    ribbonAccent: '#FF70BE',
    starCore: '#FFF2C8',
    starGlow: '#FFB4DC',
    ornaments: ['#FFE08C', '#FF5BA8', '#FFF4FA', '#FFA6D5'],
    groundColor: '#FF8BC6',
  },
  emerald: {
    id: 'emerald',
    label: '翡翠鎏金',
    swatch: ['#34E89E', '#FFE082'],
    accentCss: '#52FFB8',
    bgColor: '#030A10',
    foliageDeep: '#0B4A38',
    foliageMid: '#1BB57D',
    foliageLight: '#5CF2B8',
    foliageTip: '#E6FFF6',
    ribbonGold: '#FFE28A',
    ribbonAccent: '#68FFD0',
    starCore: '#FFF6D0',
    starGlow: '#FFD97A',
    ornaments: ['#FFE082', '#FF6B8E', '#74F2CE', '#FFF6EA'],
    groundColor: '#66F0BE',
  },
  sapphire: {
    id: 'sapphire',
    label: '冰雪琉璃',
    swatch: ['#66CFFF', '#F0F9FF'],
    accentCss: '#84DEFF',
    bgColor: '#030816',
    foliageDeep: '#103B78',
    foliageMid: '#2D86E8',
    foliageLight: '#7DD4FF',
    foliageTip: '#F2FAFF',
    ribbonGold: '#E8F7FF',
    ribbonAccent: '#80D8FF',
    starCore: '#FFFFFF',
    starGlow: '#9CE4FF',
    ornaments: ['#FFFFFF', '#72E6FF', '#C2B2FF', '#FFE8A8'],
    groundColor: '#76D4FF',
  },
};

export const TREE_THEME_ORDER: readonly TreeThemeId[] = ['sakura', 'emerald', 'sapphire'];

interface TreeTheaterState {
  themeId: TreeThemeId;
  scattered: boolean;
  autoCamera: boolean;
  phaseReady: boolean;
  replayToken: number;
  rippleToken: number;
  setThemeId: (id: TreeThemeId) => void;
  toggleScattered: () => void;
  setAutoCamera: (enabled: boolean) => void;
  setPhaseReady: (ready: boolean) => void;
  triggerReplay: () => void;
  triggerRipple: () => void;
  resetForEnter: () => void;
}

export const useTreeTheaterStore = create<TreeTheaterState>((set) => ({
  themeId: 'sakura',
  scattered: false,
  autoCamera: true,
  phaseReady: false,
  replayToken: 0,
  rippleToken: 0,

  setThemeId: (id) => set({ themeId: id }),
  toggleScattered: () => set((state) => ({ scattered: !state.scattered })),
  setAutoCamera: (enabled) => set({ autoCamera: enabled }),
  setPhaseReady: (ready) => set({ phaseReady: ready }),
  triggerReplay: () =>
    set((state) => ({
      scattered: false,
      autoCamera: true,
      phaseReady: false,
      replayToken: state.replayToken + 1,
    })),
  triggerRipple: () => set((state) => ({ rippleToken: state.rippleToken + 1 })),
  resetForEnter: () =>
    set((state) => ({
      scattered: false,
      autoCamera: true,
      phaseReady: false,
      replayToken: state.replayToken + 1,
    })),
}));
