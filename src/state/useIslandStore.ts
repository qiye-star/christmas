/**
 * 岛屿持久化状态（spec §5.2）。
 *
 * 四个本地存储键与 spec 严格一致，分别保存愿望、核销券、密信解锁与已探索地标。
 * 采用 zustand + 手动 localStorage 同步，避免单个 persist key 无法满足多键契约。
 */

import { create } from 'zustand';
import { giftConfig } from '../config/giftConfig';
import type { LandmarkId } from '../scene/navigation/pathGraph';
import { LANDMARK_IDS } from '../scene/navigation/pathGraph';

/** §5.2 持久化存储键名。 */
export const STORAGE_KEYS = {
  wishes: 'starlight_island_wishes_v1',
  redeemed: 'starlight_island_redeemed_v1',
  secret: 'starlight_island_secret_v1',
  visited: 'starlight_island_visited_v1',
} as const;

export type AppErrorCode =
  | 'WEBGL_UNSUPPORTED'
  | 'AUDIO_BLOCKED'
  | 'MOTION_DENIED'
  | 'SECRET_EMPTY'
  | 'SECRET_MISMATCH'
  | 'EXPORT_FAILED';

/** 运行时枚举，便于 UI 与测试统一校验错误码集合。 */
export const APP_ERROR_CODES: readonly AppErrorCode[] = [
  'WEBGL_UNSUPPORTED',
  'AUDIO_BLOCKED',
  'MOTION_DENIED',
  'SECRET_EMPTY',
  'SECRET_MISMATCH',
  'EXPORT_FAILED',
];

export interface WishLantern {
  id: string;
  author: string;
  text: string;
  color: string;
  createdAt: number;
  seed: number;
}

export type NewWishInput = Pick<WishLantern, 'author' | 'text' | 'color'>;

export type SecretAnswerCheck =
  | { ok: true }
  | { ok: false; errorCode: 'SECRET_EMPTY' | 'SECRET_MISMATCH' };

export interface SecretUnlockState {
  secretUnlocked: boolean;
  demoMidnightMode: boolean;
}

export interface PersistedIslandState {
  wishes: WishLantern[];
  redeemedCouponIds: string[];
  secretUnlocked: boolean;
  visitedLandmarks: LandmarkId[];
}

export interface IslandState extends PersistedIslandState {
  demoMidnightMode: boolean;
  addWish: (input: NewWishInput) => WishLantern;
  removeWish: (id: string) => void;
  redeemCoupon: (couponId: string) => void;
  unlockSecret: () => void;
  markVisited: (landmark: LandmarkId) => void;
  setDemoMidnightMode: (enabled: boolean) => void;
  isSecretLetterUnlocked: (nowMs?: number) => boolean;
  hydrateFromStorage: () => void;
  resetAll: () => void;
}

/* ------------------------------------------------------------------ */
/* 纯校验函数                                                          */
/* ------------------------------------------------------------------ */

/**
 * §5.2 暗号校验：输入与候选答案均执行 trim().toLowerCase() 后全等比对。
 * 空输入（含纯空白）返回 SECRET_EMPTY，不匹配返回 SECRET_MISMATCH。
 */
export function verifySecretAnswer(input: string, acceptedAnswers: string[]): SecretAnswerCheck {
  const normalized = input.trim().toLowerCase();
  if (normalized.length === 0) {
    return { ok: false, errorCode: 'SECRET_EMPTY' };
  }

  const matched = acceptedAnswers.some((answer) => answer.trim().toLowerCase() === normalized);
  if (!matched) {
    return { ok: false, errorCode: 'SECRET_MISMATCH' };
  }

  return { ok: true };
}

/**
 * §5.2 密信解锁：手动暗号解锁、零点演示模式、真实跨年时间三者任一满足即解锁。
 * nowMs 可注入，方便单元测试与倒计时演示。
 */
export function isSecretLetterUnlocked(
  state: SecretUnlockState,
  nowMs: number = Date.now(),
): boolean {
  if (state.secretUnlocked || state.demoMidnightMode) {
    return true;
  }

  const targetMs = Date.parse(giftConfig.newYearTargetIso);
  return Number.isFinite(targetMs) && nowMs >= targetMs;
}

/* ------------------------------------------------------------------ */
/* localStorage 读写                                                   */
/* ------------------------------------------------------------------ */

function getStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  try {
    return getStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): void {
  try {
    getStorage()?.setItem(key, value);
  } catch {
    // 隐私模式下 localStorage 可能不可写，静默降级为内存态。
  }
}

function removeRaw(key: string): void {
  try {
    getStorage()?.removeItem(key);
  } catch {
    // 同上，忽略不可用存储。
  }
}

function parseJson(raw: string | null): unknown {
  if (raw === null) {
    return null;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isWishLantern(value: unknown): value is WishLantern {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.author === 'string' &&
    typeof value.text === 'string' &&
    typeof value.color === 'string' &&
    typeof value.createdAt === 'number' &&
    typeof value.seed === 'number'
  );
}

const LANDMARK_ID_SET: ReadonlySet<string> = new Set(LANDMARK_IDS);

function isLandmarkId(value: unknown): value is LandmarkId {
  return typeof value === 'string' && LANDMARK_ID_SET.has(value);
}

/** 从四个存储键读取并清洗持久化数据。 */
export function readPersistedIslandState(): PersistedIslandState {
  const wishesRaw = parseJson(readRaw(STORAGE_KEYS.wishes));
  const wishes = Array.isArray(wishesRaw) ? wishesRaw.filter(isWishLantern) : [];

  const redeemedRaw = parseJson(readRaw(STORAGE_KEYS.redeemed));
  const redeemedCouponIds = Array.isArray(redeemedRaw)
    ? Array.from(new Set(redeemedRaw.filter((item): item is string => typeof item === 'string')))
    : [];

  const secretUnlocked = readRaw(STORAGE_KEYS.secret) === '1';

  const visitedRaw = parseJson(readRaw(STORAGE_KEYS.visited));
  const visitedLandmarks = Array.isArray(visitedRaw)
    ? Array.from(new Set(visitedRaw.filter(isLandmarkId)))
    : [];

  return { wishes, redeemedCouponIds, secretUnlocked, visitedLandmarks };
}

function persistWishes(wishes: WishLantern[]): void {
  writeRaw(STORAGE_KEYS.wishes, JSON.stringify(wishes));
}

function persistRedeemed(ids: string[]): void {
  writeRaw(STORAGE_KEYS.redeemed, JSON.stringify(ids));
}

function persistSecret(unlocked: boolean): void {
  writeRaw(STORAGE_KEYS.secret, unlocked ? '1' : '0');
}

function persistVisited(ids: LandmarkId[]): void {
  writeRaw(STORAGE_KEYS.visited, JSON.stringify(ids));
}

function createId(prefix: string): string {
  const globalCrypto = typeof crypto !== 'undefined' ? crypto : undefined;
  if (globalCrypto && typeof globalCrypto.randomUUID === 'function') {
    return `${prefix}_${globalCrypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

const initialPersisted = readPersistedIslandState();

export const useIslandStore = create<IslandState>((set, get) => ({
  wishes: initialPersisted.wishes,
  redeemedCouponIds: initialPersisted.redeemedCouponIds,
  secretUnlocked: initialPersisted.secretUnlocked,
  visitedLandmarks: initialPersisted.visitedLandmarks,
  demoMidnightMode: false,

  addWish: (input) => {
    const wish: WishLantern = {
      id: createId('wish'),
      author: input.author.trim() || giftConfig.recipient.nickname,
      text: input.text.trim(),
      color: input.color,
      createdAt: Date.now(),
      seed: Math.floor(Math.random() * 1_000_000),
    };

    set((state) => ({ wishes: [...state.wishes, wish] }));
    return wish;
  },

  removeWish: (id) => {
    set((state) => ({ wishes: state.wishes.filter((wish) => wish.id !== id) }));
  },

  redeemCoupon: (couponId) => {
    if (get().redeemedCouponIds.includes(couponId)) {
      return;
    }
    set((state) => ({ redeemedCouponIds: [...state.redeemedCouponIds, couponId] }));
  },

  unlockSecret: () => {
    if (!get().secretUnlocked) {
      set({ secretUnlocked: true });
    }
  },

  markVisited: (landmark) => {
    if (get().visitedLandmarks.includes(landmark)) {
      return;
    }
    set((state) => ({ visitedLandmarks: [...state.visitedLandmarks, landmark] }));
  },

  setDemoMidnightMode: (enabled) => {
    set({ demoMidnightMode: enabled });
  },

  isSecretLetterUnlocked: (nowMs = Date.now()) => isSecretLetterUnlocked(get(), nowMs),

  hydrateFromStorage: () => {
    set(readPersistedIslandState());
  },

  resetAll: () => {
    set({
      wishes: [],
      redeemedCouponIds: [],
      secretUnlocked: false,
      visitedLandmarks: [],
      demoMidnightMode: false,
    });
    removeRaw(STORAGE_KEYS.wishes);
    removeRaw(STORAGE_KEYS.redeemed);
    removeRaw(STORAGE_KEYS.secret);
    removeRaw(STORAGE_KEYS.visited);
  },
}));

if (getStorage()) {
  useIslandStore.subscribe((state, previousState) => {
    if (state.wishes !== previousState.wishes) {
      persistWishes(state.wishes);
    }
    if (state.redeemedCouponIds !== previousState.redeemedCouponIds) {
      persistRedeemed(state.redeemedCouponIds);
    }
    if (state.secretUnlocked !== previousState.secretUnlocked) {
      persistSecret(state.secretUnlocked);
    }
    if (state.visitedLandmarks !== previousState.visitedLandmarks) {
      persistVisited(state.visitedLandmarks);
    }
  });
}
