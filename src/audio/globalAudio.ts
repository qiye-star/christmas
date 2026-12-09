/**
 * 全局声音总线与极轻柔「冬夜星境氛围音」（Web Audio 零外部依赖）。
 *
 * - 统一管理全站（果冻星岛 Hub + 7 大独立剧场）的静音状态，持久化至 localStorage；
 * - 未静音状态下，首次交互自动唤醒轻柔的冬夜极光和弦氛围垫音 + 偶发星铃微响，
 *   并随平安夜（圣诞暖音） / 跨年（星海微光）模式平滑变调；
 * - 一键全局静音后立即关闭所有氛围音、圣诞树交响星铃与剧场交互音效。
 */

import type { AtmosphereMode } from '../state/useIslandStore';

interface AudioWindow extends Window {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

const MUTED_STORAGE_KEY = 'starlight_island_sound_muted_v1';

let globalMuted = readInitialMuted();
let ambientCtx: AudioContext | null = null;
let ambientMasterGain: GainNode | null = null;
let ambientTimer: number | null = null;
let ambientRunning = false;
let ambientMode: AtmosphereMode = 'christmas';
let ambientStep = 0;

const muteListeners = new Set<(muted: boolean) => void>();

function readInitialMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // 隐私模式静默降级
  }
}

export function isGlobalAudioMuted(): boolean {
  return globalMuted;
}

export function subscribeGlobalAudioMuted(listener: (muted: boolean) => void): () => void {
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}

function getAmbientCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (ambientCtx && ambientCtx.state !== 'closed') return ambientCtx;
  try {
    const Ctor = (window as AudioWindow).AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Ctor) return null;
    ambientCtx = new Ctor();
    ambientMasterGain = ambientCtx.createGain();
    ambientMasterGain.gain.setValueAtTime(globalMuted ? 0.0001 : 0.24, ambientCtx.currentTime);
    ambientMasterGain.connect(ambientCtx.destination);
    return ambientCtx;
  } catch {
    return null;
  }
}

const CHRISTMAS_CHORDS: ReadonlyArray<readonly number[]> = [
  [261.63, 329.63, 392.0, 523.25], // Cmaj
  [220.0, 261.63, 329.63, 493.88], // Am9
  [174.61, 220.0, 261.63, 392.0], // Fmaj9
  [196.0, 246.94, 293.66, 392.0], // Gmaj
];

const NEWYEAR_CHORDS: ReadonlyArray<readonly number[]> = [
  [293.66, 369.99, 440.0, 587.33], // Dmaj
  [246.94, 293.66, 369.99, 523.25], // Bm
  [196.0, 246.94, 293.66, 440.0], // Gmaj9
  [220.0, 277.18, 329.63, 440.0], // Amaj
];

function scheduleSoftPadChord(): void {
  if (globalMuted || !ambientRunning) return;
  const ctx = getAmbientCtx();
  const master = ambientMasterGain;
  if (!ctx || !master || ctx.state !== 'running') return;

  try {
    const chords = ambientMode === 'christmas' ? CHRISTMAS_CHORDS : NEWYEAR_CHORDS;
    const chord = chords[ambientStep % chords.length];
    ambientStep += 1;

    const now = ctx.currentTime + 0.05;
    const dur = 5.6;

    // 极轻柔的低通正弦星夜暖垫和弦
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();

      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(720, now);

      const peak = idx === 0 ? 0.032 : 0.017;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 1.8);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(filter);
      filter.connect(env);
      env.connect(master);

      osc.start(now);
      osc.stop(now + dur + 0.08);
    });

    // 偶发高音水晶八音盒轻音（点缀静谧感，绝不喧宾夺主）
    if (ambientStep % 2 === 1) {
      const chimeFreq = chord[chord.length - 1] * 2;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(chimeFreq, now + 1.4);
      env.gain.setValueAtTime(0.0001, now + 1.4);
      env.gain.linearRampToValueAtTime(0.022, now + 1.43);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
      osc.connect(env);
      env.connect(master);
      osc.start(now + 1.4);
      osc.stop(now + 3.25);
    }
  } catch {
    // 静默降级
  }
}

export function startGlobalAmbient(mode: AtmosphereMode = 'christmas'): void {
  ambientMode = mode;
  if (globalMuted) return;
  const ctx = getAmbientCtx();
  if (!ctx) return;

  const beginLoop = () => {
    if (globalMuted) return;
    if (ambientMasterGain && ambientCtx) {
      const now = ambientCtx.currentTime;
      ambientMasterGain.gain.cancelScheduledValues(now);
      ambientMasterGain.gain.setTargetAtTime(0.24, now, 0.25);
    }
    if (!ambientRunning) {
      ambientRunning = true;
      scheduleSoftPadChord();
      ambientTimer = window.setInterval(scheduleSoftPadChord, 4600);
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(beginLoop)
      .catch(() => {
        // 自动播放限制时等待用户下一次交互再唤醒
      });
  } else {
    beginLoop();
  }
}

export function updateGlobalAmbientMode(mode: AtmosphereMode): void {
  ambientMode = mode;
}

export function stopGlobalAmbient(): void {
  ambientRunning = false;
  if (ambientTimer !== null) {
    window.clearInterval(ambientTimer);
    ambientTimer = null;
  }
  if (ambientMasterGain && ambientCtx && ambientCtx.state !== 'closed') {
    try {
      const now = ambientCtx.currentTime;
      ambientMasterGain.gain.cancelScheduledValues(now);
      ambientMasterGain.gain.setTargetAtTime(0.0001, now, 0.08);
    } catch {
      // 忽略
    }
  }
}

export function setGlobalAudioMuted(muted: boolean): void {
  if (globalMuted === muted) return;
  globalMuted = muted;
  writeMuted(muted);
  if (muted) {
    stopGlobalAmbient();
  } else {
    startGlobalAmbient(ambientMode);
  }
  muteListeners.forEach((fn) => fn(muted));
}
