/**
 * 全屏 3D 圣诞树剧场轻状态桥（连接单 Canvas 内的 3D 舞台与极简悬浮 HUD）。
 *
 * - 默认主题「樱花粉金」（sakura）；
 * - 支持星海散开/凝聚、电影大片巡航、3 种灯光秀模式（戳顶星切换）、
 *   放飞许愿孔明灯、长按蓄力许愿烟花+流星雨与轻触星尘涟漪。
 */

import { create } from 'zustand';

export type TreeThemeId = 'sakura' | 'emerald' | 'sapphire';
export type TreeLightMode = 'breathe' | 'spiral_wave' | 'aurora_prism';

export const LIGHT_MODE_ORDER: readonly TreeLightMode[] = [
  'breathe',
  'spiral_wave',
  'aurora_prism',
];

export const LIGHT_MODE_LABEL: Record<TreeLightMode, string> = {
  breathe: '温柔星呼吸',
  spiral_wave: '螺旋流光波',
  aurora_prism: '极光幻彩浪',
};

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
  auroraA: string;
  auroraB: string;
}

export const TREE_THEMES: Record<TreeThemeId, TreeThemeSpec> = {
  sakura: {
    id: 'sakura',
    label: '樱花粉金',
    swatch: ['#FF6BB5', '#FFE296'],
    accentCss: '#FF92CA',
    bgColor: '#070312',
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
    auroraA: '#FF6BB8',
    auroraB: '#8E6CFF',
  },
  emerald: {
    id: 'emerald',
    label: '翡翠鎏金',
    swatch: ['#34E89E', '#FFE082'],
    accentCss: '#52FFB8',
    bgColor: '#030A12',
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
    auroraA: '#4FFFB0',
    auroraB: '#6E9CFF',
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
    auroraA: '#5CD6FF',
    auroraB: '#A27BFF',
  },
};

export const TREE_THEME_ORDER: readonly TreeThemeId[] = ['sakura', 'emerald', 'sapphire'];

interface TreeTheaterState {
  themeId: TreeThemeId;
  lightMode: TreeLightMode;
  scattered: boolean;
  autoCamera: boolean;
  phaseReady: boolean;
  charging: boolean;
  replayToken: number;
  rippleToken: number;
  lanternToken: number;
  fireworkToken: number;
  starFlareToken: number;
  setThemeId: (id: TreeThemeId) => void;
  cycleLightMode: () => TreeLightMode;
  toggleScattered: () => void;
  setAutoCamera: (enabled: boolean) => void;
  setPhaseReady: (ready: boolean) => void;
  setCharging: (charging: boolean) => void;
  triggerReplay: () => void;
  triggerRipple: () => void;
  triggerLantern: () => void;
  triggerFirework: () => void;
  triggerStarClick: () => TreeLightMode;
  resetForEnter: () => void;
}

export const useTreeTheaterStore = create<TreeTheaterState>((set, get) => ({
  themeId: 'sakura',
  lightMode: 'breathe',
  scattered: false,
  autoCamera: true,
  phaseReady: false,
  charging: false,
  replayToken: 0,
  rippleToken: 0,
  lanternToken: 0,
  fireworkToken: 0,
  starFlareToken: 0,

  setThemeId: (id) => set({ themeId: id }),
  cycleLightMode: () => {
    const idx = LIGHT_MODE_ORDER.indexOf(get().lightMode);
    const next = LIGHT_MODE_ORDER[(idx + 1) % LIGHT_MODE_ORDER.length];
    set({ lightMode: next });
    return next;
  },
  toggleScattered: () => set((state) => ({ scattered: !state.scattered })),
  setAutoCamera: (enabled) => set({ autoCamera: enabled }),
  setPhaseReady: (ready) => set({ phaseReady: ready }),
  setCharging: (charging) => set({ charging }),
  triggerReplay: () =>
    set((state) => ({
      scattered: false,
      autoCamera: true,
      phaseReady: false,
      charging: false,
      replayToken: state.replayToken + 1,
    })),
  triggerRipple: () => set((state) => ({ rippleToken: state.rippleToken + 1 })),
  triggerLantern: () => set((state) => ({ lanternToken: state.lanternToken + 1 })),
  triggerFirework: () =>
    set((state) => ({
      charging: false,
      fireworkToken: state.fireworkToken + 1,
    })),
  triggerStarClick: () => {
    const idx = LIGHT_MODE_ORDER.indexOf(get().lightMode);
    const next = LIGHT_MODE_ORDER[(idx + 1) % LIGHT_MODE_ORDER.length];
    set((state) => ({
      lightMode: next,
      starFlareToken: state.starFlareToken + 1,
    }));
    return next;
  },
  resetForEnter: () =>
    set((state) => ({
      scattered: false,
      autoCamera: true,
      phaseReady: false,
      charging: false,
      replayToken: state.replayToken + 1,
    })),
}));
