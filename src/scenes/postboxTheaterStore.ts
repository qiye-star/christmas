/**
 * 3D 午夜极光信笺驿站（Postbox 剧场）实时状态与回信持久化。
 *
 * - 连接 3D WebGL 舞台（`PostboxStage3D`）与悬浮交互层（`PostboxScene`）；
 * - 持久化「寄给 2027 的回信」至独立 localStorage 键，不干扰主岛 5 个契约键。
 */

import { create } from 'zustand';

export type PostboxStage =
  | 'intro'
  | 'choose'
  | 'inspect_open'
  | 'inspect_secret'
  | 'reading_open'
  | 'reading_secret'
  | 'reply';

export type PostboxMood = 'neutral' | 'snow_slow' | 'meteor' | 'warm_glow';

export interface PostboxReply {
  id: string;
  text: string;
  createdAt: number;
}

const REPLIES_STORAGE_KEY = 'starlight_island_postbox_replies_v1';

function readReplies(): PostboxReply[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REPLIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PostboxReply =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as PostboxReply).id === 'string' &&
        typeof (item as PostboxReply).text === 'string' &&
        typeof (item as PostboxReply).createdAt === 'number',
    );
  } catch {
    return [];
  }
}

function saveReplies(replies: PostboxReply[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(REPLIES_STORAGE_KEY, JSON.stringify(replies));
  } catch {
    // 隐私模式静默降级
  }
}

interface PostboxTheaterState {
  stage: PostboxStage;
  introDone: boolean;
  openUnsealed: boolean;
  secretUnsealed: boolean;
  stampedOpen: boolean;
  stampedSecret: boolean;
  sliceProgress: number; // 0..1 指尖沿封口金线划开进度
  mood: PostboxMood;
  replayToken: number;
  sealShatterToken: number;
  sealShatterTarget: 'open' | 'secret';
  sealInitialSlice: number;
  letterJumpToken: number;
  letterJumpTarget: 'open' | 'secret';
  chainShatterToken: number;
  paperPlaneToken: number;
  replyDeliverToken: number;
  replies: PostboxReply[];

  resetForEnter: () => void;
  setStage: (stage: PostboxStage) => void;
  markIntroDone: () => void;
  setSliceProgress: (progress: number) => void;
  setMood: (mood: PostboxMood) => void;
  triggerReplay: () => void;
  triggerSealShatter: (target: 'open' | 'secret', initialSlice?: number) => void;
  triggerLetterJump: (target: 'open' | 'secret') => void;
  triggerChainShatter: () => void;
  triggerStampAndPlane: (target: 'open' | 'secret') => void;
  deliverReply: (text: string) => PostboxReply;
}

export const usePostboxTheaterStore = create<PostboxTheaterState>((set, get) => ({
  stage: 'intro',
  introDone: false,
  openUnsealed: false,
  secretUnsealed: false,
  stampedOpen: false,
  stampedSecret: false,
  sliceProgress: 0,
  mood: 'neutral',
  replayToken: 0,
  sealShatterToken: 0,
  sealShatterTarget: 'open',
  sealInitialSlice: 0,
  letterJumpToken: 0,
  letterJumpTarget: 'open',
  chainShatterToken: 0,
  paperPlaneToken: 0,
  replyDeliverToken: 0,
  replies: readReplies(),

  resetForEnter: () =>
    set((s) => ({
      stage: 'intro',
      introDone: false,
      sliceProgress: 0,
      mood: 'neutral',
      replayToken: s.replayToken + 1,
    })),

  setStage: (stage) =>
    set({
      stage,
      sliceProgress: 0,
      ...(stage !== 'reading_open' && stage !== 'reading_secret' ? { mood: 'neutral' } : {}),
    }),

  markIntroDone: () => {
    if (!get().introDone) {
      set((s) => ({
        introDone: true,
        stage: s.stage === 'intro' ? 'choose' : s.stage,
      }));
    }
  },

  setSliceProgress: (progress) =>
    set({ sliceProgress: Math.max(0, Math.min(1, progress)) }),

  setMood: (mood) => set({ mood }),

  triggerReplay: () =>
    set((s) => ({
      stage: 'intro',
      introDone: false,
      openUnsealed: false,
      secretUnsealed: false,
      sliceProgress: 0,
      mood: 'neutral',
      replayToken: s.replayToken + 1,
    })),

  triggerSealShatter: (target, initialSlice = 0) =>
    set((s) => ({
      sealShatterToken: s.sealShatterToken + 1,
      sealShatterTarget: target,
      sealInitialSlice: Math.max(0, Math.min(1, initialSlice)),
      openUnsealed: target === 'open' ? true : s.openUnsealed,
      secretUnsealed: target === 'secret' ? true : s.secretUnsealed,
    })),

  triggerLetterJump: (target) =>
    set((s) => ({
      letterJumpToken: s.letterJumpToken + 1,
      letterJumpTarget: target,
    })),

  triggerChainShatter: () =>
    set((s) => ({
      chainShatterToken: s.chainShatterToken + 1,
    })),

  triggerStampAndPlane: (target) =>
    set((s) => ({
      stampedOpen: target === 'open' ? true : s.stampedOpen,
      stampedSecret: target === 'secret' ? true : s.stampedSecret,
      paperPlaneToken: s.paperPlaneToken + 1,
      mood: 'warm_glow',
    })),

  deliverReply: (text) => {
    const item: PostboxReply = {
      id: `reply_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      text: text.trim(),
      createdAt: Date.now(),
    };
    const next = [item, ...get().replies].slice(0, 20);
    saveReplies(next);
    set((s) => ({
      replies: next,
      replyDeliverToken: s.replyDeliverToken + 1,
    }));
    return item;
  },
}));
