/**
 * 3D 午夜极光信笺驿站（Postbox 剧场）实时状态与回信持久化。
 *
 * - 连接 3D WebGL 舞台（`PostboxStage3D`）与悬浮交互层（`PostboxScene`）；
 * - 持久化「寄给 2027 的回信」（含心情邮戳与自定义落款）至独立 localStorage 键，不干扰主岛 5 个契约键。
 */

import { create } from 'zustand';
import { syncUpsertPostboxReply } from '../api/islandDbClient';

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
  senderName?: string;
  moodLabel?: string;
  emailSent?: boolean;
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
  waxPullProgress: number; // 0..1 实时拖动拉扯 3D 蜡封张力
  mood: PostboxMood;
  replayToken: number;
  sealShatterToken: number;
  sealShatterTarget: 'open' | 'secret';
  letterJumpToken: number;
  letterJumpTarget: 'open' | 'secret';
  chainShatterToken: number;
  paperPlaneToken: number;
  replyDeliverToken: number;
  cameraShakeToken: number;
  cameraShakeStrength: number;
  replies: PostboxReply[];

  resetForEnter: () => void;
  setStage: (stage: PostboxStage) => void;
  markIntroDone: () => void;
  setWaxPullProgress: (progress: number) => void;
  setMood: (mood: PostboxMood) => void;
  triggerReplay: () => void;
  triggerSealShatter: (target: 'open' | 'secret') => void;
  triggerLetterJump: (target: 'open' | 'secret') => void;
  triggerChainShatter: () => void;
  triggerStampAndPlane: (target: 'open' | 'secret') => void;
  triggerCameraShake: (strength?: number) => void;
  deliverReply: (input: { text: string; senderName?: string; moodLabel?: string }) => PostboxReply;
  markReplyEmailSent: (id: string, sent: boolean) => void;
  hydrateFromDatabase: (replies: PostboxReply[]) => void;
}

export const usePostboxTheaterStore = create<PostboxTheaterState>((set, get) => ({
  stage: 'intro',
  introDone: false,
  openUnsealed: false,
  secretUnsealed: false,
  stampedOpen: false,
  stampedSecret: false,
  waxPullProgress: 0,
  mood: 'neutral',
  replayToken: 0,
  sealShatterToken: 0,
  sealShatterTarget: 'open',
  letterJumpToken: 0,
  letterJumpTarget: 'open',
  chainShatterToken: 0,
  paperPlaneToken: 0,
  replyDeliverToken: 0,
  cameraShakeToken: 0,
  cameraShakeStrength: 0.08,
  replies: readReplies(),

  resetForEnter: () =>
    set((s) => ({
      stage: 'intro',
      introDone: false,
      waxPullProgress: 0,
      mood: 'neutral',
      replayToken: s.replayToken + 1,
    })),

  setStage: (stage) =>
    set({
      stage,
      waxPullProgress: 0,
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

  setWaxPullProgress: (progress) =>
    set({ waxPullProgress: Math.max(0, Math.min(1, progress)) }),

  setMood: (mood) => set({ mood }),

  triggerReplay: () =>
    set((s) => ({
      stage: 'intro',
      introDone: false,
      openUnsealed: false,
      secretUnsealed: false,
      waxPullProgress: 0,
      mood: 'neutral',
      replayToken: s.replayToken + 1,
    })),

  triggerSealShatter: (target) =>
    set((s) => ({
      sealShatterToken: s.sealShatterToken + 1,
      sealShatterTarget: target,
      waxPullProgress: 0,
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

  triggerCameraShake: (strength = 0.09) =>
    set((s) => ({
      cameraShakeToken: s.cameraShakeToken + 1,
      cameraShakeStrength: strength,
    })),

  deliverReply: ({ text, senderName, moodLabel }) => {
    const item: PostboxReply = {
      id: `reply_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      text: text.trim(),
      senderName: senderName?.trim() || undefined,
      moodLabel: moodLabel?.trim() || undefined,
      emailSent: false,
      createdAt: Date.now(),
    };
    const next = [item, ...get().replies].slice(0, 20);
    saveReplies(next);
    syncUpsertPostboxReply(item);
    set((s) => ({
      replies: next,
      replyDeliverToken: s.replyDeliverToken + 1,
    }));
    return item;
  },

  markReplyEmailSent: (id, sent) => {
    const next = get().replies.map((item) => (item.id === id ? { ...item, emailSent: sent } : item));
    saveReplies(next);
    const updated = next.find((item) => item.id === id);
    if (updated) syncUpsertPostboxReply(updated);
    set({ replies: next });
  },

  hydrateFromDatabase: (replies) => {
    const clean = Array.isArray(replies) ? replies.slice(0, 20) : [];
    saveReplies(clean);
    set({ replies: clean });
  },
}));
