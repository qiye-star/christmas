/**
 * 圣诞树全屏剧场 Web Audio 合成音效（零外部音频依赖）。
 *
 * - Phase 1 (0–1.8s)：上行五声音阶八音盒 / 竖琴琶音（C5 -> G6），贴合光束螺旋冲顶；
 * - Phase 2 (1.8s)：清脆水晶星铃和弦（C6 + G6 + C7 泛音），同步顶星五角星绽放；
 * - Phase 3 (2.5–4.5s)：轻柔下行星光碎铃，伴随松叶粒子层层苏醒；
 * - 支持轻触树身触发单音星铃回响与静音安全中止。
 */

import { isGlobalAudioMuted } from './globalAudio';

interface AudioWindow extends Window {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

const NOTE_FREQ = {
  C3: 130.81,
  G3: 196.0,
  C4: 261.63,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  G5: 783.99,
  A5: 880.0,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  G6: 1567.98,
  A6: 1760.0,
  C7: 2093.0,
} as const;

const PHASE1_ARP: ReadonlyArray<{ time: number; freq: number; gain: number; decay: number }> = [
  { time: 0.14, freq: NOTE_FREQ.C5, gain: 0.15, decay: 1.35 },
  { time: 0.56, freq: NOTE_FREQ.D5, gain: 0.14, decay: 1.25 },
  { time: 0.92, freq: NOTE_FREQ.E5, gain: 0.15, decay: 1.25 },
  { time: 1.28, freq: NOTE_FREQ.G5, gain: 0.15, decay: 1.3 },
  { time: 1.64, freq: NOTE_FREQ.A5, gain: 0.16, decay: 1.35 },
  { time: 2.0, freq: NOTE_FREQ.C6, gain: 0.17, decay: 1.4 },
  { time: 2.36, freq: NOTE_FREQ.D6, gain: 0.17, decay: 1.45 },
  { time: 2.74, freq: NOTE_FREQ.E6, gain: 0.18, decay: 1.45 },
  // 3.12s 终音后在 3.38–3.60s 留出 0.22s 戏剧性「屏息真空静音」，3.60s 瞬间爆发交响低音！
  { time: 3.12, freq: NOTE_FREQ.G6, gain: 0.2, decay: 0.28 },
];

const PHASE2_CHORD: ReadonlyArray<{ time: number; freq: number; gain: number; decay: number }> = [
  { time: 3.6, freq: NOTE_FREQ.C6, gain: 0.23, decay: 2.85 },
  { time: 3.63, freq: NOTE_FREQ.G6, gain: 0.19, decay: 3.0 },
  { time: 3.67, freq: NOTE_FREQ.C7, gain: 0.16, decay: 3.15 },
];

const PHASE2_SYMPHONY_BASS: ReadonlyArray<{ time: number; freq: number; gain: number; duration: number }> = [
  { time: 3.6, freq: NOTE_FREQ.C3, gain: 0.22, duration: 3.8 },
  { time: 3.62, freq: NOTE_FREQ.G3, gain: 0.16, duration: 3.5 },
  { time: 3.64, freq: NOTE_FREQ.C4, gain: 0.13, duration: 3.2 },
];

const PHASE3_SPARKLES: ReadonlyArray<{ time: number; freq: number; gain: number; decay: number }> = [
  { time: 4.82, freq: NOTE_FREQ.G6, gain: 0.085, decay: 1.25 },
  { time: 5.16, freq: NOTE_FREQ.E6, gain: 0.08, decay: 1.3 },
  { time: 5.5, freq: NOTE_FREQ.D6, gain: 0.075, decay: 1.3 },
  { time: 5.84, freq: NOTE_FREQ.C6, gain: 0.08, decay: 1.35 },
  { time: 6.18, freq: NOTE_FREQ.A5, gain: 0.07, decay: 1.4 },
  { time: 6.52, freq: NOTE_FREQ.G5, gain: 0.07, decay: 1.45 },
  { time: 6.86, freq: NOTE_FREQ.E5, gain: 0.065, decay: 1.5 },
  { time: 7.2, freq: NOTE_FREQ.C6, gain: 0.075, decay: 1.7 },
  { time: 7.56, freq: NOTE_FREQ.G6, gain: 0.065, decay: 1.9 },
];

const TAP_CHIME_MOTIFS: ReadonlyArray<readonly number[]> = [
  [NOTE_FREQ.E6, NOTE_FREQ.G6, NOTE_FREQ.C7],
  [NOTE_FREQ.D6, NOTE_FREQ.G6, NOTE_FREQ.A6],
  [NOTE_FREQ.C6, NOTE_FREQ.E6, NOTE_FREQ.G6],
  [NOTE_FREQ.G5, NOTE_FREQ.D6, NOTE_FREQ.G6],
];

let sharedCtx: AudioContext | null = null;
let activeBus: GainNode | null = null;
let sequenceGeneration = 0;
let tapMotifIndex = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (sharedCtx && sharedCtx.state !== 'closed') {
    return sharedCtx;
  }
  try {
    const audioWin = window as AudioWindow;
    const Ctor = audioWin.AudioContext ?? audioWin.webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

function resumeContextSafely(ctx: AudioContext): void {
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // 自动播放策略拦截时静默等待下一次用户手势。
      });
    }
  } catch {
    // 忽略异常环境报错。
  }
}

/** 在点击手势内提前解锁单一 AudioContext，防止移动端异步转场时被拦截。 */
export function unlockTreeAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  resumeContextSafely(ctx);
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    const silent = ctx.createGain();
    silent.gain.value = 0;
    source.buffer = buffer;
    source.connect(silent);
    silent.connect(ctx.destination);
    source.start(0);
  } catch {
    // 忽略无音频输出环境。
  }
}

/** 平滑收束并释放当前正在调度的圣诞树音序总线。 */
export function stopTreeChime(): void {
  sequenceGeneration += 1;
  const bus = activeBus;
  activeBus = null;
  if (!bus || !sharedCtx || sharedCtx.state === 'closed') {
    return;
  }
  try {
    const now = sharedCtx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    window.setTimeout(() => {
      try {
        bus.disconnect();
      } catch {
        // 忽略已断开节点。
      }
    }, 60);
  } catch {
    try {
      bus.disconnect();
    } catch {
      // 忽略异常断开。
    }
  }
}

function scheduleHarpTone(
  ctx: AudioContext,
  destination: AudioNode,
  startAt: number,
  freq: number,
  peakGain: number,
  decaySec: number,
  bellShimmer = false,
): void {
  const oscMain = ctx.createOscillator();
  const oscHarmonic = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const envMain = ctx.createGain();
  const envHarmonic = ctx.createGain();

  oscMain.type = 'sine';
  oscMain.frequency.setValueAtTime(freq, startAt);

  oscHarmonic.type = 'triangle';
  oscHarmonic.frequency.setValueAtTime(freq * 2, startAt);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(7200, freq * 3.8), startAt);
  filter.frequency.exponentialRampToValueAtTime(Math.max(1200, freq * 1.4), startAt + decaySec);

  envMain.gain.setValueAtTime(0.0001, startAt);
  envMain.gain.linearRampToValueAtTime(peakGain, startAt + 0.009);
  envMain.gain.exponentialRampToValueAtTime(0.0001, startAt + decaySec);

  envHarmonic.gain.setValueAtTime(0.0001, startAt);
  envHarmonic.gain.linearRampToValueAtTime(peakGain * (bellShimmer ? 0.28 : 0.16), startAt + 0.006);
  envHarmonic.gain.exponentialRampToValueAtTime(0.0001, startAt + decaySec * 0.45);

  oscMain.connect(envMain);
  oscHarmonic.connect(envHarmonic);
  envMain.connect(filter);
  envHarmonic.connect(filter);
  filter.connect(destination);

  oscMain.start(startAt);
  oscHarmonic.start(startAt);
  oscMain.stop(startAt + decaySec + 0.05);
  oscHarmonic.stop(startAt + decaySec * 0.5 + 0.05);

  if (bellShimmer) {
    const oscBell = ctx.createOscillator();
    const envBell = ctx.createGain();
    oscBell.type = 'sine';
    oscBell.frequency.setValueAtTime(freq * 3, startAt);
    envBell.gain.setValueAtTime(0.0001, startAt);
    envBell.gain.linearRampToValueAtTime(peakGain * 0.12, startAt + 0.005);
    envBell.gain.exponentialRampToValueAtTime(0.0001, startAt + decaySec * 0.65);
    oscBell.connect(envBell);
    envBell.connect(destination);
    oscBell.start(startAt);
    oscBell.stop(startAt + decaySec * 0.7 + 0.05);
  }
}

function scheduleSymphonyPadTone(
  ctx: AudioContext,
  destination: AudioNode,
  startAt: number,
  freq: number,
  peakGain: number,
  durationSec: number,
): void {
  const oscSub = ctx.createOscillator();
  const oscWarm = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  oscSub.type = 'sine';
  oscSub.frequency.setValueAtTime(freq, startAt);

  oscWarm.type = 'sawtooth';
  oscWarm.frequency.setValueAtTime(freq, startAt);
  oscWarm.detune.setValueAtTime(5, startAt);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(freq * 2.8, startAt);
  filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.35), startAt + durationSec);
  filter.Q.setValueAtTime(0.9, startAt);

  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(peakGain, startAt + 0.085);
  env.gain.exponentialRampToValueAtTime(peakGain * 0.52, startAt + durationSec * 0.45);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  const warmGain = ctx.createGain();
  warmGain.gain.setValueAtTime(0.28, startAt);

  oscSub.connect(env);
  oscWarm.connect(warmGain);
  warmGain.connect(env);
  env.connect(filter);
  filter.connect(destination);

  oscSub.start(startAt);
  oscWarm.start(startAt);
  oscSub.stop(startAt + durationSec + 0.06);
  oscWarm.stop(startAt + durationSec + 0.06);
}

/** 播放与三阶段生长编排同步的圣诞树竖琴琶音 + 真空屏息 + 交响低音共鸣 + 顶星铃音 + 散落星铃。 */
export function playTreeGrowthSequenceSound(muted = false): void {
  stopTreeChime();
  if (muted || isGlobalAudioMuted()) {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  resumeContextSafely(ctx);

  const generation = sequenceGeneration;
  try {
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.75, ctx.currentTime);
    bus.connect(ctx.destination);
    activeBus = bus;

    const baseTime = ctx.currentTime + 0.03;

    for (const note of PHASE1_ARP) {
      if (generation !== sequenceGeneration) {
        return;
      }
      scheduleHarpTone(ctx, bus, baseTime + note.time, note.freq, note.gain, note.decay, false);
    }

    for (const bass of PHASE2_SYMPHONY_BASS) {
      if (generation !== sequenceGeneration) {
        return;
      }
      scheduleSymphonyPadTone(ctx, bus, baseTime + bass.time, bass.freq, bass.gain, bass.duration);
    }

    for (const bell of PHASE2_CHORD) {
      if (generation !== sequenceGeneration) {
        return;
      }
      scheduleHarpTone(ctx, bus, baseTime + bell.time, bell.freq, bell.gain, bell.decay, true);
    }

    for (const sparkle of PHASE3_SPARKLES) {
      if (generation !== sequenceGeneration) {
        return;
      }
      scheduleHarpTone(
        ctx,
        bus,
        baseTime + sparkle.time,
        sparkle.freq,
        sparkle.gain,
        sparkle.decay,
        true,
      );
    }
  } catch {
    // 若浏览器阻止发声，保持静默且不抛出未捕获异常。
  }
}

/** 轻触树身时播放的一串轻盈水晶星光和弦。 */
export function playStarSparkleChime(muted = false): void {
  if (muted || isGlobalAudioMuted()) {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  resumeContextSafely(ctx);

  try {
    const motif = TAP_CHIME_MOTIFS[tapMotifIndex % TAP_CHIME_MOTIFS.length];
    tapMotifIndex += 1;
    const now = ctx.currentTime + 0.01;

    motif.forEach((freq, index) => {
      scheduleHarpTone(ctx, ctx.destination, now + index * 0.055, freq, 0.11 - index * 0.015, 1.3, true);
    });
  } catch {
    // 静默降级。
  }
}

/** 放飞许愿孔明灯时的温暖上行五度和弦。 */
export function playLanternReleaseChime(muted = false): void {
  if (muted || isGlobalAudioMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  resumeContextSafely(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    scheduleHarpTone(ctx, ctx.destination, now, NOTE_FREQ.G5, 0.11, 1.5, false);
    scheduleHarpTone(ctx, ctx.destination, now + 0.09, NOTE_FREQ.D6, 0.12, 1.7, true);
    scheduleHarpTone(ctx, ctx.destination, now + 0.2, NOTE_FREQ.G6, 0.095, 2.0, true);
  } catch {
    // 静默降级。
  }
}

/** 长按蓄力时的轻柔晶莹上行共鸣音。 */
export function playChargeBuildChime(muted = false): void {
  if (muted || isGlobalAudioMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  resumeContextSafely(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    scheduleHarpTone(ctx, ctx.destination, now, NOTE_FREQ.C6, 0.075, 0.9, false);
    scheduleHarpTone(ctx, ctx.destination, now + 0.18, NOTE_FREQ.E6, 0.085, 0.95, true);
    scheduleHarpTone(ctx, ctx.destination, now + 0.36, NOTE_FREQ.G6, 0.095, 1.0, true);
  } catch {
    // 静默降级。
  }
}

/** 长按松手触发许愿烟花与 6 颗流星雨时的璀璨星瀑和弦。 */
export function playFireworkBurstChime(muted = false): void {
  if (muted || isGlobalAudioMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  resumeContextSafely(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    const notes = [
      NOTE_FREQ.C6,
      NOTE_FREQ.E6,
      NOTE_FREQ.G6,
      NOTE_FREQ.A6,
      NOTE_FREQ.C7,
      NOTE_FREQ.G6,
    ];
    notes.forEach((freq, idx) => {
      scheduleHarpTone(
        ctx,
        ctx.destination,
        now + idx * 0.048,
        freq,
        0.14 - idx * 0.012,
        2.1 + idx * 0.12,
        true,
      );
    });
  } catch {
    // 静默降级。
  }
}
