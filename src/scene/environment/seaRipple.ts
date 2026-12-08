/**
 * 果冻海波动、拍岸水花与水滴声效共享信号（模块级，不进入 Zustand，避免逐帧重渲染）。
 *
 * - `triggerSeaRipple`：点击海面或提灯旅人走近东岸 `lake` 时触发，
 *   同时更新表面波光起点并向 `seaSim` 物理高度场注入波源 + 惊散附近水底生物 + 触发岸线溅射；
 * - `injectSeaDisturbance`：海面拖曳 / 外部扰动入口，向 `seaSim` 队列推送物理波浪，
 *   并刷新 `seaScatterSignal` 供 `UnderwaterLife` 实时计算 4.0 单位内鱼群/水母避让；
 * - `triggerShoreSplash` / `drainShoreSplashes`：向 `JellySea` 物理抛物线水珠系统推送拍岸/点击水花；
 * - `playWaterPlop`：零依赖轻量 Web Audio 水滴啵声合成器（首次用户交互后启用，140ms 限流）。
 */

export interface SeaRippleSignal {
  x: number;
  z: number;
  /** 与 JellySea 的 uTime 同一时钟（R3F Canvas 全局 clock）。 */
  time: number;
}

export interface SeaScatterSignal {
  x: number;
  z: number;
  /** 扰动强度（典型范围 0.2 ~ 1.2）。 */
  strength: number;
  /** 波源半径（世界单位）。 */
  radius: number;
  /** 最近一次触发时的时钟时间（未传入则保留上一已知时间）。 */
  time: number;
  /** 单调递增序号，供水下生物检测新脉冲。 */
  seq: number;
}

export interface SeaDrop {
  x: number;
  z: number;
  /** 归一化扰动强度（0.2 ~ 1.5）。 */
  strength: number;
  /** 注入半径（世界单位）。 */
  radius: number;
}

export interface ShoreSplashEvent {
  x: number;
  z: number;
  /** 归一化水花强度（0.2 ~ 1.5）。 */
  intensity: number;
}

const MAX_PENDING_DROPS = 32;
const MAX_PENDING_SPLASHES = 24;
const PLOP_COOLDOWN_MS = 140;

const pendingDrops: SeaDrop[] = [];
const pendingSplashes: ShoreSplashEvent[] = [];
let lastKnownClockTime = 0;

export const seaRippleSignal: { current: SeaRippleSignal } = {
  current: { x: 8.4, z: -0.8, time: -1000 },
};

export const seaScatterSignal: { current: SeaScatterSignal } = {
  current: { x: 8.4, z: -0.8, strength: 0, radius: 0.8, time: -1000, seq: 0 },
};

/**
 * 向 2D 浅水波高度场与水下生物同时注入一次扰动。
 * @param x 世界 X 坐标
 * @param z 世界 Z 坐标
 * @param strength 归一化强度（默认 0.65，建议范围 0.15 ~ 1.4）
 * @param radius 波源半径（默认 0.82 世界单位）
 * @param elapsedTime 可选 R3F clock 时间
 */
export function injectSeaDisturbance(
  x: number,
  z: number,
  strength = 0.65,
  radius = 0.82,
  elapsedTime?: number,
): void {
  if (typeof elapsedTime === 'number' && Number.isFinite(elapsedTime)) {
    lastKnownClockTime = elapsedTime;
  }

  const clampedStrength = Math.max(0.05, Math.min(1.5, strength));
  const clampedRadius = Math.max(0.3, Math.min(2.4, radius));

  if (pendingDrops.length >= MAX_PENDING_DROPS) {
    pendingDrops.shift();
  }
  pendingDrops.push({
    x,
    z,
    strength: clampedStrength,
    radius: clampedRadius,
  });

  if (clampedStrength >= 0.18) {
    seaScatterSignal.current.x = x;
    seaScatterSignal.current.z = z;
    seaScatterSignal.current.strength = clampedStrength;
    seaScatterSignal.current.radius = clampedRadius;
    seaScatterSignal.current.time = lastKnownClockTime;
    seaScatterSignal.current.seq += 1;
  }
}

/**
 * 触发一次岸边或水面的物理抛物线水花溅射事件。
 */
export function triggerShoreSplash(x: number, z: number, intensity = 1.0): void {
  const clampedIntensity = Math.max(0.15, Math.min(1.5, intensity));
  if (pendingSplashes.length >= MAX_PENDING_SPLASHES) {
    pendingSplashes.shift();
  }
  pendingSplashes.push({
    x,
    z,
    intensity: clampedIntensity,
  });
}

/**
 * 触发一次带表面涟漪高光、生物惊散与近岸水花的完整水波事件（保留原有签名）。
 */
export function triggerSeaRipple(x: number, z: number, elapsedTime: number): void {
  lastKnownClockTime = elapsedTime;
  seaRippleSignal.current.x = x;
  seaRippleSignal.current.z = z;
  seaRippleSignal.current.time = elapsedTime;
  injectSeaDisturbance(x, z, 0.88, 0.96, elapsedTime);
  triggerShoreSplash(x, z, 0.9);
}

/**
 * 由 `JellySea` 每帧调用，取出并清空待注入 `seaSim` 的波源队列。
 */
export function drainSeaDrops(target: SeaDrop[] = []): SeaDrop[] {
  target.length = 0;
  for (let index = 0; index < pendingDrops.length; index += 1) {
    target.push(pendingDrops[index]);
  }
  pendingDrops.length = 0;
  return target;
}

/**
 * 由 `JellySea` 每帧调用，取出并清空待生成的物理水花事件队列。
 */
export function drainShoreSplashes(target: ShoreSplashEvent[] = []): ShoreSplashEvent[] {
  target.length = 0;
  for (let index = 0; index < pendingSplashes.length; index += 1) {
    target.push(pendingSplashes[index]);
  }
  pendingSplashes.length = 0;
  return target;
}

/* ------------------------------------------------------------------ */
/* 零依赖轻量 Web Audio 水滴音效合成器                                    */
/* ------------------------------------------------------------------ */

let sharedAudioCtx: AudioContext | null = null;
let userGestureUnlocked = false;
let gestureListenerInstalled = false;
let lastPlopTimestampMs = -Infinity;

function ensureGestureListeners(): void {
  if (gestureListenerInstalled || typeof window === 'undefined') {
    return;
  }
  gestureListenerInstalled = true;
  const markUnlocked = () => {
    userGestureUnlocked = true;
  };
  try {
    window.addEventListener('pointerdown', markUnlocked, { capture: true, passive: true });
    window.addEventListener('touchstart', markUnlocked, { capture: true, passive: true });
    window.addEventListener('keydown', markUnlocked, { capture: true, passive: true });
  } catch {
    // 忽略受限环境事件注册异常
  }
}

ensureGestureListeners();

function hasNavigatorUserActivation(): boolean {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    const activation = (nav as { userActivation?: { hasBeenActive?: boolean } } | undefined)
      ?.userActivation;
    return Boolean(activation?.hasBeenActive);
  } catch {
    return false;
  }
}

function scheduleWaterPlopNodes(ctx: AudioContext, strength: number): void {
  const now = ctx.currentTime;
  const pitchJitter = 0.94 + Math.random() * 0.12;
  const gainScale = 0.45 + strength * 0.55;

  // 主水滴共鸣扫频：520Hz -> 860Hz
  const dropOsc = ctx.createOscillator();
  const dropGain = ctx.createGain();
  dropOsc.type = 'sine';
  dropOsc.frequency.setValueAtTime(520 * pitchJitter, now);
  dropOsc.frequency.exponentialRampToValueAtTime(860 * pitchJitter, now + 0.088);

  dropGain.gain.setValueAtTime(0.0001, now);
  dropGain.gain.linearRampToValueAtTime(0.052 * gainScale, now + 0.009);
  dropGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.118);

  dropOsc.connect(dropGain);
  dropGain.connect(ctx.destination);
  dropOsc.onended = () => {
    try {
      dropOsc.disconnect();
      dropGain.disconnect();
    } catch {
      // 忽略已释放节点异常
    }
  };
  dropOsc.start(now);
  dropOsc.stop(now + 0.125);

  // 轻柔气泡回弹点缀
  const bubbleStart = now + 0.046;
  const bubbleOsc = ctx.createOscillator();
  const bubbleGain = ctx.createGain();
  bubbleOsc.type = 'sine';
  bubbleOsc.frequency.setValueAtTime(920 * pitchJitter, bubbleStart);
  bubbleOsc.frequency.exponentialRampToValueAtTime(1320 * pitchJitter, bubbleStart + 0.048);

  bubbleGain.gain.setValueAtTime(0.0001, bubbleStart);
  bubbleGain.gain.linearRampToValueAtTime(0.02 * gainScale, bubbleStart + 0.006);
  bubbleGain.gain.exponentialRampToValueAtTime(0.0001, bubbleStart + 0.062);

  bubbleOsc.connect(bubbleGain);
  bubbleGain.connect(ctx.destination);
  bubbleOsc.onended = () => {
    try {
      bubbleOsc.disconnect();
      bubbleGain.disconnect();
    } catch {
      // 忽略已释放节点异常
    }
  };
  bubbleOsc.start(bubbleStart);
  bubbleOsc.stop(bubbleStart + 0.068);
}

/**
 * 播放清脆柔和的水滴啵声（520Hz -> 860Hz 扫频 + 微型气泡回弹）。
 * 仅在检测到用户交互后发声，且限制为至多每 140ms 一次。
 */
export function playWaterPlop(strength = 0.7): void {
  if (typeof window === 'undefined') {
    return;
  }
  ensureGestureListeners();
  if (!userGestureUnlocked && !hasNavigatorUserActivation()) {
    return;
  }

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (nowMs - lastPlopTimestampMs < PLOP_COOLDOWN_MS) {
    return;
  }
  lastPlopTimestampMs = nowMs;

  const clampedStrength = Math.max(0.1, Math.min(1.2, strength));

  try {
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return;
    }

    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            scheduleWaterPlopNodes(ctx, clampedStrength);
          }
        })
        .catch(() => {
          // 自动播放受限时静默忽略
        });
      return;
    }

    if (ctx.state === 'running') {
      scheduleWaterPlopNodes(ctx, clampedStrength);
    }
  } catch {
    // Web Audio 不可用时静默降级
  }
}
