/**
 * 岛屿持久化状态（spec §5.2）。
 *
 * 四个本地存储键与 spec 严格一致，分别保存愿望、核销券、密信解锁与已探索地标。
 * 采用 zustand + 手动 localStorage 同步，避免单个 persist key 无法满足多键契约。
 */

import { create } from 'zustand';
import {
  syncDeleteWish,
  syncIslandProfilePatch,
  syncUpsertWish,
} from '../api/islandDbClient';
import type { IslandProfilePayload } from '../api/islandDbClient';
import { isGlobalAudioMuted, setGlobalAudioMuted } from '../audio/globalAudio';
import { giftConfig } from '../config/giftConfig';
import type { LandmarkId, NodeId, Waypoint } from '../scene/navigation/pathGraph';
import { LANDMARK_IDS, PATH_NODES, findPath } from '../scene/navigation/pathGraph';

/** §5.2 持久化存储键名。 */
export const STORAGE_KEYS = {
  wishes: 'starlight_island_wishes_v1',
  redeemed: 'starlight_island_redeemed_v1',
  secret: 'starlight_island_secret_v1',
  visited: 'starlight_island_visited_v1',
  bottle: 'starlight_island_bottle_v1',
} as const;

export type AppErrorCode =
  | 'WEBGL_UNSUPPORTED'
  | 'AUDIO_BLOCKED'
  | 'MOTION_DENIED'
  | 'SECRET_EMPTY'
  | 'SECRET_MISMATCH'
  | 'EXPORT_FAILED'
  | 'MODEL_LOAD_FAILED'
  | 'VIDEO_LOAD_FAILED';

/** 运行时枚举，便于 UI 与测试统一校验错误码集合。 */
export const APP_ERROR_CODES: readonly AppErrorCode[] = [
  'WEBGL_UNSUPPORTED',
  'AUDIO_BLOCKED',
  'MOTION_DENIED',
  'SECRET_EMPTY',
  'SECRET_MISMATCH',
  'EXPORT_FAILED',
  'MODEL_LOAD_FAILED',
  'VIDEO_LOAD_FAILED',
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
  hiddenBottleFound: boolean;
}

/** §2.1 双模式氛围。 */
export type AtmosphereMode = 'christmas' | 'newyear';

/** §4.1 三层晶洞气象模式。 */
export type WeatherMode = 'normal' | 'aurora_burst' | 'meteor_shower';

/** §3.3 三层视角快捷切换：全景 / 透视海底 / 晶洞底座。 */
export type CameraLayerPreset = 'overview' | 'underwater' | 'underside';

export interface TreeQuote {
  id: string;
  tag: string;
  text: string;
  color: string;
}

/** 运行时非持久化寻路状态；五个 localStorage 键完全不受影响。 */
export interface IslandRuntimeState {
  currentNodeId: NodeId;
  targetNodeId: LandmarkId | null;
  walkNodePath: NodeId[];
  walkWaypoints: Waypoint[];
  walkRevision: number;
  isWalking: boolean;
  soundMuted: boolean;
  pureViewMode: boolean;
  bridgeRotated: boolean;
  atmosphereMode: AtmosphereMode;
  weatherMode: WeatherMode;
  cameraLayer: CameraLayerPreset;
  /** 三层视角切换信号计数：CameraRig 监听变化后平滑切换机位。 */
  cameraLayerSignal: number;
  focusedLandmark: LandmarkId | null;
  activeModal: LandmarkId | null;
  hiddenBottleModalOpen: boolean;
  introDone: boolean;
  travelerQuip: string | null;
  navigationNotice: string | null;
  /** 「回到全景」信号计数：CameraRig 监听其变化后平滑飞回默认机位。 */
  overviewSignal: number;
  /** 实时音频能量（0..1，由 T-09 八音盒/播放机更新，驱动粒子律动）。 */
  audioLevel: number;
  /** 圣诞树「星云炸裂 → 重组」触发信号。 */
  treeNebulaSignal: number;
  /** 3D 环绕拍立得照片星环显示开关。 */
  polaroidRingVisible: boolean;
  /** 当前展示的圣诞树挂饰金句气泡。 */
  activeTreeQuote: TreeQuote | null;
  /** 当前全屏独立剧场（null 表示处于 3D 果冻海大地图 Hub）。 */
  activeScene: LandmarkId | null;
  /** Hub -> 全屏剧场星光转场遮罩状态。 */
  sceneTransitioning: boolean;
}

/** 断桥引导文案（spec §3.2）。 */
export const NAVIGATION_NOTICE_BRIDGE_BLOCKED =
  '水晶星桥还停在 90° 方向——点亮旋转齿轮，让它接通北崖观景台。';

/**
 * 旅人实时坐标（每帧由 Traveler 写入）。
 * 使用模块级可变对象而非 store，避免 60fps 重渲染；路灯与相机按需读取。
 */
export interface TravelerRuntimePosition {
  x: number;
  y: number;
  z: number;
}

export const travelerRuntimePosition: TravelerRuntimePosition = {
  x: PATH_NODES.postbox.position[0],
  y: PATH_NODES.postbox.position[1],
  z: PATH_NODES.postbox.position[2],
};

export interface IslandState extends PersistedIslandState, IslandRuntimeState {
  demoMidnightMode: boolean;
  addWish: (input: NewWishInput) => WishLantern;
  removeWish: (id: string) => void;
  redeemCoupon: (couponId: string) => void;
  unlockSecret: () => void;
  markVisited: (landmark: LandmarkId) => void;
  setDemoMidnightMode: (enabled: boolean) => void;
  isSecretLetterUnlocked: (nowMs?: number) => boolean;
  hydrateFromStorage: () => void;
  hydrateFromDatabase: (profile: IslandProfilePayload, wishes: WishLantern[]) => void;
  resetAll: () => void;

  /* 运行时寻路与氛围（spec §2 / §3 / §4.1） */
  setBridgeRotated: (rotated: boolean) => void;
  toggleBridgeRotated: () => void;
  setAtmosphereMode: (mode: AtmosphereMode) => void;
  toggleAtmosphereMode: () => void;
  cycleWeatherMode: () => void;
  setCameraLayer: (layer: CameraLayerPreset) => void;
  requestJourney: (landmark: LandmarkId) => void;
  completeWalk: () => void;
  setFocusedLandmark: (landmark: LandmarkId | null) => void;
  openLandmarkModal: (landmark: LandmarkId) => void;
  closeLandmarkModal: () => void;
  discoverHiddenBottle: () => void;
  closeHiddenBottleModal: () => void;
  markIntroDone: () => void;
  triggerTravelerQuip: () => void;
  clearTravelerQuip: () => void;
  returnToOverview: () => void;
  dismissNavigationNotice: () => void;
  setAudioLevel: (level: number) => void;
  triggerTreeNebulaBurst: () => void;
  togglePolaroidRing: () => void;
  showTreeQuote: (quoteId?: string) => void;
  clearTreeQuote: () => void;
  enterScene: (landmark: LandmarkId) => void;
  exitScene: () => void;
  setSceneTransitioning: (transitioning: boolean) => void;
  setSoundMuted: (muted: boolean) => void;
  toggleSoundMuted: () => void;
  setPureViewMode: (pure: boolean) => void;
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

/** 从五个存储键读取并清洗持久化数据。 */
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

  const hiddenBottleFound = readRaw(STORAGE_KEYS.bottle) === '1';

  return { wishes, redeemedCouponIds, secretUnlocked, visitedLandmarks, hiddenBottleFound };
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

function persistBottle(found: boolean): void {
  writeRaw(STORAGE_KEYS.bottle, found ? '1' : '0');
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

const WEATHER_CYCLE: readonly WeatherMode[] = [
  'normal',
  'aurora_burst',
  'meteor_shower',
];

const initialPersisted = readPersistedIslandState();

const initialRuntime: IslandRuntimeState = {
  currentNodeId: 'postbox',
  targetNodeId: null,
  walkNodePath: [],
  walkWaypoints: [],
  walkRevision: 0,
  isWalking: false,
  soundMuted: isGlobalAudioMuted(),
  pureViewMode: false,
  bridgeRotated: false,
  atmosphereMode: 'christmas',
  weatherMode: 'normal',
  cameraLayer: 'overview',
  cameraLayerSignal: 0,
  focusedLandmark: null,
  activeModal: null,
  hiddenBottleModalOpen: false,
  introDone: false,
  travelerQuip: null,
  navigationNotice: null,
  overviewSignal: 0,
  audioLevel: 0,
  treeNebulaSignal: 0,
  polaroidRingVisible: true,
  activeTreeQuote: null,
  activeScene: null,
  sceneTransitioning: false,
};

export const useIslandStore = create<IslandState>((set, get) => ({
  wishes: initialPersisted.wishes,
  redeemedCouponIds: initialPersisted.redeemedCouponIds,
  secretUnlocked: initialPersisted.secretUnlocked,
  visitedLandmarks: initialPersisted.visitedLandmarks,
  hiddenBottleFound: initialPersisted.hiddenBottleFound,
  demoMidnightMode: false,
  ...initialRuntime,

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
    syncUpsertWish(wish);
    return wish;
  },

  removeWish: (id) => {
    set((state) => ({ wishes: state.wishes.filter((wish) => wish.id !== id) }));
    syncDeleteWish(id);
  },

  redeemCoupon: (couponId) => {
    if (get().redeemedCouponIds.includes(couponId)) {
      return;
    }
    const next = [...get().redeemedCouponIds, couponId];
    set({ redeemedCouponIds: next });
    syncIslandProfilePatch({ redeemedCouponIds: next });
  },

  unlockSecret: () => {
    if (!get().secretUnlocked) {
      set({ secretUnlocked: true });
      syncIslandProfilePatch({ secretUnlocked: true });
    }
  },

  markVisited: (landmark) => {
    if (get().visitedLandmarks.includes(landmark)) {
      return;
    }
    const next = [...get().visitedLandmarks, landmark];
    set({ visitedLandmarks: next });
    syncIslandProfilePatch({ visitedLandmarks: next });
  },

  setDemoMidnightMode: (enabled) => {
    set({ demoMidnightMode: enabled });
  },

  isSecretLetterUnlocked: (nowMs = Date.now()) => isSecretLetterUnlocked(get(), nowMs),

  hydrateFromStorage: () => {
    set(readPersistedIslandState());
  },

  hydrateFromDatabase: (profile, wishes) => {
    const validVisited = Array.from(new Set(profile.visitedLandmarks.filter(isLandmarkId)));
    const validCoupons = Array.from(new Set(profile.redeemedCouponIds));
    const validWishes = Array.isArray(wishes) ? wishes.filter(isWishLantern) : [];
    setGlobalAudioMuted(Boolean(profile.soundMuted));
    set({
      visitedLandmarks: validVisited,
      redeemedCouponIds: validCoupons,
      secretUnlocked: Boolean(profile.secretUnlocked),
      hiddenBottleFound: Boolean(profile.hiddenBottleFound),
      soundMuted: Boolean(profile.soundMuted),
      wishes: validWishes,
    });
  },

  /* ---------------------------------------------------------------- */
  /* 运行时寻路与氛围                                                   */
  /* ---------------------------------------------------------------- */

  setBridgeRotated: (rotated) => {
    set({
      bridgeRotated: rotated,
      introDone: true,
      navigationNotice: rotated
        ? '星桥已接通，北崖观景台为你亮灯。'
        : NAVIGATION_NOTICE_BRIDGE_BLOCKED,
    });
  },

  toggleBridgeRotated: () => {
    get().setBridgeRotated(!get().bridgeRotated);
  },

  setAtmosphereMode: (mode) => {
    set({ atmosphereMode: mode, introDone: true });
  },

  toggleAtmosphereMode: () => {
    set({
      atmosphereMode: get().atmosphereMode === 'christmas' ? 'newyear' : 'christmas',
      introDone: true,
    });
  },

  cycleWeatherMode: () => {
    const current = get().weatherMode;
    const index = WEATHER_CYCLE.indexOf(current);
    const next = WEATHER_CYCLE[(index + 1) % WEATHER_CYCLE.length];
    set({ weatherMode: next, introDone: true });
  },

  /**
   * 切换全景 / 透视海底 / 晶洞底座三层视角。
   * 主动切入新视角时收起地标特写与弹窗，把镜头控制权交还 CameraRig。
   */
  setCameraLayer: (layer) => {
    set((state) => ({
      cameraLayer: layer,
      cameraLayerSignal: state.cameraLayerSignal + 1,
      focusedLandmark: null,
      activeModal: null,
      introDone: true,
    }));
  },

  /**
   * 点击地标：以当前节点（或行走中的实时位置）为起点计算路径并启动/丝滑改道。
   * 行走途中再次点击任意其他地标，会从当前 3D 实时坐标平滑转向新目标，无需等待！
   */
  requestJourney: (landmark) => {
    const state = get();

    if (state.isWalking) {
      if (state.targetNodeId === landmark) {
        return;
      }

      const curPos: Waypoint = [
        travelerRuntimePosition.x,
        travelerRuntimePosition.y,
        travelerRuntimePosition.z,
      ];
      const allNodes = Object.values(PATH_NODES);
      let nearestNode: NodeId = state.currentNodeId;
      let nearestDistSq = Number.POSITIVE_INFINITY;

      for (const node of allNodes) {
        if (!state.bridgeRotated && node.id === 'observatory' && state.currentNodeId !== 'observatory') {
          continue;
        }
        const dx = node.position[0] - curPos[0];
        const dy = node.position[1] - curPos[1];
        const dz = node.position[2] - curPos[2];
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearestNode = node.id;
        }
      }

      const result = findPath(nearestNode, landmark, state.bridgeRotated);
      if (result.waypoints.length === 0) {
        set({ navigationNotice: '这条雪路暂时无法抵达，换一个地标试试吧。', introDone: true });
        return;
      }

      const nextWaypoints: Waypoint[] = [...result.waypoints];
      // 若离第 0 个节点极近或已在第 0->1 段前进方向上，直接从当前实时位置平滑接入下一路径点，避免回头折返
      if (nextWaypoints.length >= 2) {
        const p0 = nextWaypoints[0];
        const p1 = nextWaypoints[1];
        const v01x = p1[0] - p0[0];
        const v01z = p1[2] - p0[2];
        const v0cx = curPos[0] - p0[0];
        const v0cz = curPos[2] - p0[2];
        const segLenSq = v01x * v01x + v01z * v01z;
        const proj = segLenSq > 0.001 ? (v0cx * v01x + v0cz * v01z) / segLenSq : 0;
        if (proj > 0.08 && proj < 0.95) {
          nextWaypoints.shift();
        }
      }

      const firstWp = nextWaypoints[0];
      const distToFirst = firstWp
        ? Math.hypot(firstWp[0] - curPos[0], firstWp[1] - curPos[1], firstWp[2] - curPos[2])
        : 0;
      if (!firstWp || distToFirst > 0.14) {
        nextWaypoints.unshift(curPos);
      }

      set({
        targetNodeId: landmark,
        walkNodePath: result.nodePath,
        walkWaypoints: nextWaypoints,
        walkRevision: state.walkRevision + 1,
        isWalking: true,
        focusedLandmark: null,
        activeModal: null,
        navigationNotice: result.blockedByBridge ? NAVIGATION_NOTICE_BRIDGE_BLOCKED : null,
        introDone: true,
      });
      return;
    }

    if (state.currentNodeId === landmark) {
      get().markVisited(landmark);
      set({
        targetNodeId: null,
        walkNodePath: [],
        walkWaypoints: [],
        isWalking: false,
        focusedLandmark: landmark,
        activeModal: landmark,
        navigationNotice: null,
        introDone: true,
      });
      return;
    }

    const result = findPath(state.currentNodeId, landmark, state.bridgeRotated);
    if (result.waypoints.length === 0) {
      set({ navigationNotice: '这条雪路暂时无法抵达，换一个地标试试吧。', introDone: true });
      return;
    }

    const shouldReturnToOverview =
      state.focusedLandmark !== null || state.activeModal !== null;

    set({
      targetNodeId: landmark,
      walkNodePath: result.nodePath,
      walkWaypoints: result.waypoints,
      walkRevision: state.walkRevision + 1,
      isWalking: true,
      focusedLandmark: null,
      activeModal: null,
      navigationNotice: result.blockedByBridge ? NAVIGATION_NOTICE_BRIDGE_BLOCKED : null,
      overviewSignal: shouldReturnToOverview ? state.overviewSignal + 1 : state.overviewSignal,
      introDone: true,
    });
  },

  /** 旅人抵达最后一个 waypoint：记录探索、打开 Look-Dev 预览或保留断桥提示。 */
  completeWalk: () => {
    const state = get();
    const reachedNode =
      state.walkNodePath.length > 0
        ? state.walkNodePath[state.walkNodePath.length - 1]
        : state.currentNodeId;
    const reachedLandmark = LANDMARK_ID_SET.has(reachedNode)
      ? (reachedNode as LandmarkId)
      : null;
    const arrived = reachedLandmark !== null && reachedNode === state.targetNodeId;
    const navigationNotice = arrived
      ? null
      : state.bridgeRotated
        ? null
        : NAVIGATION_NOTICE_BRIDGE_BLOCKED;

    set({
      currentNodeId: reachedNode,
      targetNodeId: null,
      walkNodePath: [],
      walkWaypoints: [],
      isWalking: false,
      navigationNotice,
      ...(arrived && reachedLandmark
        ? { focusedLandmark: reachedLandmark, activeModal: reachedLandmark }
        : {}),
    });

    if (arrived && reachedLandmark) {
      get().markVisited(reachedLandmark);
    }
  },

  setFocusedLandmark: (landmark) => {
    set({ focusedLandmark: landmark });
  },

  openLandmarkModal: (landmark) => {
    get().markVisited(landmark);
    set({ focusedLandmark: landmark, activeModal: landmark, introDone: true });
  },

  closeLandmarkModal: () => {
    set({ activeModal: null });
  },

  discoverHiddenBottle: () => {
    set({
      hiddenBottleFound: true,
      hiddenBottleModalOpen: true,
      introDone: true,
    });
    syncIslandProfilePatch({ hiddenBottleFound: true });
  },

  closeHiddenBottleModal: () => {
    set({ hiddenBottleModalOpen: false });
  },

  markIntroDone: () => {
    if (!get().introDone) {
      set({ introDone: true });
    }
  },

  triggerTravelerQuip: () => {
    const quips = giftConfig.travelerQuips;
    if (quips.length === 0) {
      return;
    }
    const current = get().travelerQuip;
    const candidates = quips.length > 1 ? quips.filter((item) => item !== current) : quips;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    set({ travelerQuip: picked, introDone: true });
  },

  clearTravelerQuip: () => {
    set({ travelerQuip: null });
  },

  returnToOverview: () => {
    set((state) => ({
      cameraLayer: 'overview',
      cameraLayerSignal: state.cameraLayerSignal + 1,
      focusedLandmark: null,
      activeModal: null,
      introDone: true,
      overviewSignal: state.overviewSignal + 1,
    }));
  },

  dismissNavigationNotice: () => {
    set({ navigationNotice: null });
  },

  setAudioLevel: (level) => {
    const clamped = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
    set({ audioLevel: clamped });
  },

  triggerTreeNebulaBurst: () => {
    set((state) => ({
      treeNebulaSignal: state.treeNebulaSignal + 1,
      introDone: true,
    }));
  },

  togglePolaroidRing: () => {
    set((state) => ({
      polaroidRingVisible: !state.polaroidRingVisible,
      introDone: true,
    }));
  },

  showTreeQuote: (quoteId) => {
    const quotes = giftConfig.treeQuotes;
    if (quotes.length === 0) {
      return;
    }
    if (quoteId !== undefined) {
      const matched = quotes.find((item) => item.id === quoteId);
      if (matched) {
        set({ activeTreeQuote: { ...matched }, introDone: true });
      }
      return;
    }
    const currentId = get().activeTreeQuote?.id;
    const candidates = quotes.length > 1 ? quotes.filter((item) => item.id !== currentId) : quotes;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    set({ activeTreeQuote: { ...picked }, introDone: true });
  },

  clearTreeQuote: () => {
    set({ activeTreeQuote: null });
  },

  enterScene: (landmark) => {
    get().markVisited(landmark);
    set({
      activeScene: landmark,
      sceneTransitioning: false,
      activeModal: null,
      navigationNotice: null,
      introDone: true,
    });
  },

  exitScene: () => {
    set((state) => ({
      activeScene: null,
      sceneTransitioning: false,
      activeModal: null,
      focusedLandmark: null,
      cameraLayer: 'overview',
      overviewSignal: state.overviewSignal + 1,
      introDone: true,
    }));
  },

  setSceneTransitioning: (transitioning) => {
    set({ sceneTransitioning: transitioning });
  },

  setSoundMuted: (muted) => {
    setGlobalAudioMuted(muted);
    set({ soundMuted: muted });
    syncIslandProfilePatch({ soundMuted: muted });
  },

  toggleSoundMuted: () => {
    const next = !get().soundMuted;
    setGlobalAudioMuted(next);
    set({ soundMuted: next });
    syncIslandProfilePatch({ soundMuted: next });
  },

  setPureViewMode: (pure) => {
    set({ pureViewMode: pure });
  },

  resetAll: () => {
    set({
      wishes: [],
      redeemedCouponIds: [],
      secretUnlocked: false,
      visitedLandmarks: [],
      hiddenBottleFound: false,
      demoMidnightMode: false,
      ...initialRuntime,
    });
    travelerRuntimePosition.x = PATH_NODES.postbox.position[0];
    travelerRuntimePosition.y = PATH_NODES.postbox.position[1];
    travelerRuntimePosition.z = PATH_NODES.postbox.position[2];
    removeRaw(STORAGE_KEYS.wishes);
    removeRaw(STORAGE_KEYS.redeemed);
    removeRaw(STORAGE_KEYS.secret);
    removeRaw(STORAGE_KEYS.visited);
    removeRaw(STORAGE_KEYS.bottle);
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
    if (state.hiddenBottleFound !== previousState.hiddenBottleFound) {
      persistBottle(state.hiddenBottleFound);
    }
  });
}
