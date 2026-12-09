/**
 * 🎰 3D 圣诞星愿扭蛋工坊（Gacha 剧场）状态管理与图鉴持久化。
 *
 * - 数据持久化位置：浏览器 `localStorage` 独立键 `starlight_island_gacha_v1`（保存已收集图鉴与连抽保底计数），
 *   绝不干扰主岛 5 个契约存储键；
 * - 内置温柔保底机制（连续 3 次未出 SSR，第 4 次必触发「金光变色反转」保底送 SSR）；
 * - 集齐 10/10 全部运势后自动解锁第 11 张隐藏终极签「永不散场的头号搭档」！
 */

import { create } from 'zustand';
import { syncRecordGachaSpin } from '../api/islandDbClient';
import type { GachaProgressPayload } from '../api/islandDbClient';
import { giftConfig } from '../config/giftConfig';

export type GachaFortune = (typeof giftConfig.fortunes)[number];

export interface ExtendedFortune extends GachaFortune {
  dos: string;
  donts: string;
  stars: number;
  isHiddenGrand?: boolean;
}

export type GachaStage =
  | 'intro'
  | 'idle'
  | 'cranking'
  | 'dispensing'
  | 'capsule_ready'
  | 'popping'
  | 'revealed';

const GACHA_STORAGE_KEY = 'starlight_island_gacha_v1';

const FORTUNE_EXTRAS: Record<string, { dos: string; donts: string; stars: number }> = {
  'fortune-rice-king': { dos: '立刻约一顿热腾腾的火锅', donts: '委屈自己吃草减肥', stars: 5 },
  'fortune-koi': { dos: '顺手买张刮刮乐试手气', donts: '怀疑自己的欧皇体质', stars: 5 },
  'fortune-wish-express': { dos: '把心愿大声说给星空听', donts: '把好点子藏进草稿箱', stars: 5 },
  'fortune-sleep-champion': { dos: '十点半准时钻进暖被窝', donts: '躺床上刷手机到两点', stars: 4 },
  'fortune-idea-fountain': { dos: '散步时随手记下突发灵感', donts: '对着空白屏幕干瞪眼', stars: 4 },
  'fortune-social-lucky': { dos: '去群里发个表情包热场', donts: '复盘三年前说错的半句话', stars: 4 },
  'fortune-weather-child': { dos: '挑个晴天出门晒太阳拍照', donts: '没带伞就跟乌云硬刚', stars: 4 },
  'fortune-steady-happy': { dos: '给自己点一杯加芋圆的热奶茶', donts: '跟没意义的小事内耗', stars: 4 },
  'fortune-wallet-heal': { dos: '买件早就心动的冬日小礼物', donts: '凑满减买一堆用不上的东西', stars: 4 },
  'fortune-cat-dog': { dos: '路过小猫小狗顺手打个招呼', donts: '忘了夸自己今天也很棒', stars: 4 },
};

export const GRAND_HIDDEN_FORTUNE: ExtendedFortune = {
  id: 'fortune-grand-partner-2027',
  title: '永不散场的头号搭档',
  rarity: 'SSR',
  poem: '十签尽收囊中，星河为你让路。2027 无论晴雨风雪，你的头号好朋友永远在线候场。',
  luckyItem: '全年无限次火锅与深夜专线',
  accentColor: '#FFE08A',
  dos: '把 2027 过成自己最喜欢的样子',
  donts: '遇到难过的时候一个人硬扛',
  stars: 5,
  isHiddenGrand: true,
};

export function enrichFortune(f: GachaFortune): ExtendedFortune {
  const extra = FORTUNE_EXTRAS[f.id] ?? {
    dos: '开开心心吃顿好的',
    donts: '深夜胡思乱想',
    stars: 4,
  };
  return { ...f, ...extra };
}

interface PersistedGachaData {
  collectedIds: string[];
  pityCounter: number;
  totalSpins: number;
  grandUnlocked: boolean;
}

function readGachaStorage(): PersistedGachaData {
  if (typeof window === 'undefined') {
    return { collectedIds: [], pityCounter: 0, totalSpins: 0, grandUnlocked: false };
  }
  try {
    const raw = window.localStorage.getItem(GACHA_STORAGE_KEY);
    if (!raw) return { collectedIds: [], pityCounter: 0, totalSpins: 0, grandUnlocked: false };
    const parsed = JSON.parse(raw) as Partial<PersistedGachaData>;
    const validIds = new Set(giftConfig.fortunes.map((f) => f.id));
    const collectedIds = Array.isArray(parsed.collectedIds)
      ? Array.from(new Set(parsed.collectedIds.filter((id): id is string => typeof id === 'string' && validIds.has(id))))
      : [];
    return {
      collectedIds,
      pityCounter: typeof parsed.pityCounter === 'number' && parsed.pityCounter >= 0 ? parsed.pityCounter : 0,
      totalSpins: typeof parsed.totalSpins === 'number' && parsed.totalSpins >= 0 ? parsed.totalSpins : 0,
      grandUnlocked: Boolean(parsed.grandUnlocked) || collectedIds.length >= giftConfig.fortunes.length,
    };
  } catch {
    return { collectedIds: [], pityCounter: 0, totalSpins: 0, grandUnlocked: false };
  }
}

function saveGachaStorage(data: PersistedGachaData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GACHA_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 隐私模式静默降级
  }
}

interface GachaTheaterState {
  stage: GachaStage;
  crankProgress: number; // 0..1 实时拧动发条进度
  shellPullProgress: number; // 0..1 实时拉裂扭蛋壳进度
  activeFortune: ExtendedFortune | null;
  isSsrFakeout: boolean; // SSR 时触发「假动作金光反转」演出
  ssrUpgraded: boolean; // 反转完成变金标记
  collectedIds: string[];
  pityCounter: number;
  totalSpins: number;
  grandUnlocked: boolean;
  justUnlockedGrand: boolean;
  replayToken: number;
  knockToken: number;
  leverBounceToken: number;
  dispenseToken: number;
  popToken: number;
  cameraShakeToken: number;
  cameraShakeStrength: number;
  orbitYaw: number;

  resetForEnter: () => void;
  setStage: (stage: GachaStage) => void;
  setCrankProgress: (progress: number) => void;
  setShellPullProgress: (progress: number) => void;
  setOrbitYaw: (yaw: number) => void;
  markSsrUpgraded: () => void;
  triggerReplay: () => void;
  triggerDomeKnock: () => void;
  triggerLeverBounce: () => void;
  triggerCameraShake: (strength?: number) => void;
  commitSpinAndDispense: () => ExtendedFortune;
  triggerShellPop: () => void;
  openCollectionFortune: (fortune: ExtendedFortune) => void;
  dismissGrandBanner: () => void;
  resetForNextSpin: () => void;
  hydrateFromDatabase: (progress: GachaProgressPayload) => void;
}

const initialPersisted = readGachaStorage();

export const useGachaTheaterStore = create<GachaTheaterState>((set, get) => ({
  stage: 'intro',
  crankProgress: 0,
  shellPullProgress: 0,
  activeFortune: null,
  isSsrFakeout: false,
  ssrUpgraded: false,
  collectedIds: initialPersisted.collectedIds,
  pityCounter: initialPersisted.pityCounter,
  totalSpins: initialPersisted.totalSpins,
  grandUnlocked: initialPersisted.grandUnlocked,
  justUnlockedGrand: false,
  replayToken: 0,
  knockToken: 0,
  leverBounceToken: 0,
  dispenseToken: 0,
  popToken: 0,
  cameraShakeToken: 0,
  cameraShakeStrength: 0.08,
  orbitYaw: 0,

  resetForEnter: () =>
    set((s) => ({
      stage: 'intro',
      crankProgress: 0,
      shellPullProgress: 0,
      orbitYaw: 0,
      activeFortune: null,
      isSsrFakeout: false,
      ssrUpgraded: false,
      justUnlockedGrand: false,
      replayToken: s.replayToken + 1,
    })),

  setStage: (stage) => set({ stage }),

  setCrankProgress: (progress) =>
    set({ crankProgress: Math.max(0, Math.min(1, progress)) }),

  setShellPullProgress: (progress) =>
    set({ shellPullProgress: Math.max(0, Math.min(1, progress)) }),

  setOrbitYaw: (yaw) =>
    set({ orbitYaw: Math.max(-0.65, Math.min(0.65, yaw)) }),

  markSsrUpgraded: () => set({ ssrUpgraded: true }),

  triggerReplay: () =>
    set((s) => ({
      stage: 'intro',
      crankProgress: 0,
      shellPullProgress: 0,
      orbitYaw: 0,
      activeFortune: null,
      isSsrFakeout: false,
      ssrUpgraded: false,
      replayToken: s.replayToken + 1,
    })),

  triggerDomeKnock: () =>
    set((s) => ({
      knockToken: s.knockToken + 1,
    })),

  triggerLeverBounce: () =>
    set((s) => ({
      leverBounceToken: s.leverBounceToken + 1,
    })),

  triggerCameraShake: (strength = 0.08) =>
    set((s) => ({
      cameraShakeToken: s.cameraShakeToken + 1,
      cameraShakeStrength: strength,
    })),

  commitSpinAndDispense: () => {
    const state = get();
    const pool = giftConfig.fortunes;
    const ssrPool = pool.filter((f) => f.rarity === 'SSR');
    const uncollectedSsr = ssrPool.filter((f) => !state.collectedIds.includes(f.id));
    const uncollectedAll = pool.filter((f) => !state.collectedIds.includes(f.id));

    let pickedRaw: GachaFortune;
    // 温柔保底：连续 3 抽未出 SSR 时，第 4 抽必出 SSR（优先未收集的 SSR）
    if (state.pityCounter >= 3) {
      const ssrCandidates = uncollectedSsr.length > 0 ? uncollectedSsr : ssrPool;
      pickedRaw = ssrCandidates[Math.floor(Math.random() * ssrCandidates.length)];
    } else if (uncollectedAll.length > 0 && Math.random() < 0.82) {
      pickedRaw = uncollectedAll[Math.floor(Math.random() * uncollectedAll.length)];
    } else {
      pickedRaw = pool[Math.floor(Math.random() * pool.length)];
    }

    const fortune = enrichFortune(pickedRaw);
    const isSsr = fortune.rarity === 'SSR';
    const nextCollected = state.collectedIds.includes(fortune.id)
      ? state.collectedIds
      : [...state.collectedIds, fortune.id];
    const nextPity = isSsr ? 0 : state.pityCounter + 1;
    const nextTotal = state.totalSpins + 1;
    const newlyCompletedAll =
      !state.grandUnlocked && nextCollected.length >= giftConfig.fortunes.length;
    const nextGrandUnlocked = state.grandUnlocked || newlyCompletedAll;

    saveGachaStorage({
      collectedIds: nextCollected,
      pityCounter: nextPity,
      totalSpins: nextTotal,
      grandUnlocked: nextGrandUnlocked,
    });
    syncRecordGachaSpin({
      fortuneId: fortune.id,
      rarity: fortune.rarity,
      title: fortune.title,
      collectedIds: nextCollected,
      pityCounter: nextPity,
      totalSpins: nextTotal,
      grandUnlocked: nextGrandUnlocked,
      createdAt: Date.now(),
    });

    set((s) => ({
      stage: 'dispensing',
      crankProgress: 1,
      shellPullProgress: 0,
      activeFortune: fortune,
      isSsrFakeout: isSsr,
      ssrUpgraded: false,
      collectedIds: nextCollected,
      pityCounter: nextPity,
      totalSpins: nextTotal,
      grandUnlocked: nextGrandUnlocked,
      justUnlockedGrand: newlyCompletedAll,
      dispenseToken: s.dispenseToken + 1,
    }));

    return fortune;
  },

  triggerShellPop: () =>
    set((s) => ({
      stage: 'popping',
      shellPullProgress: 0,
      popToken: s.popToken + 1,
    })),

  openCollectionFortune: (fortune) =>
    set({
      activeFortune: fortune,
      stage: 'revealed',
      isSsrFakeout: false,
      ssrUpgraded: fortune.rarity === 'SSR',
    }),

  dismissGrandBanner: () => set({ justUnlockedGrand: false }),

  resetForNextSpin: () =>
    set({
      stage: 'idle',
      crankProgress: 0,
      shellPullProgress: 0,
      activeFortune: null,
      isSsrFakeout: false,
      ssrUpgraded: false,
    }),

  hydrateFromDatabase: (progress) => {
    const validIds = new Set(giftConfig.fortunes.map((f) => f.id));
    const collectedIds = Array.from(
      new Set((progress.collectedIds ?? []).filter((id) => validIds.has(id))),
    );
    const data = {
      collectedIds,
      pityCounter: Math.max(0, progress.pityCounter ?? 0),
      totalSpins: Math.max(0, progress.totalSpins ?? 0),
      grandUnlocked: Boolean(progress.grandUnlocked) || collectedIds.length >= giftConfig.fortunes.length,
    };
    saveGachaStorage(data);
    set(data);
  },
}));
