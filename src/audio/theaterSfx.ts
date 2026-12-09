/**
 * 全屏六大剧场轻量 Web Audio 交互音效工具（零外部依赖，静默安全降级）。
 *
 * - 扭蛋摇柄咔哒 & 开蛋璀璨星音
 * - 孔明灯暖光升空和弦
 * - 萌宠呼噜 / 开心铃音 & 兑换券盖章音
 * - 火漆启封脆响 & 密信解锁光音
 * - 烟花升空哨音与绽放低频爆裂音
 * - 暖光木屋双曲八音盒柔和旋律循环（冬日八音盒 / 零点以后）
 */

import { isGlobalAudioMuted } from './globalAudio';

interface AudioWindow extends Window {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

let sfxCtx: AudioContext | null = null;
let musicBoxTimer: number | null = null;
let musicBoxStep = 0;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined' || isGlobalAudioMuted()) return null;
  if (sfxCtx && sfxCtx.state !== 'closed') return sfxCtx;
  try {
    const Ctor = (window as AudioWindow).AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Ctor) return null;
    sfxCtx = new Ctor();
    return sfxCtx;
  } catch {
    return null;
  }
}

function wakeCtx(ctx: AudioContext): void {
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // 静默忽略
  }
}

function playBellTone(
  ctx: AudioContext,
  startAt: number,
  freq: number,
  gain = 0.09,
  decay = 0.9,
  type: OscillatorType = 'sine',
): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);

  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(gain, startAt + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + decay);

  osc.connect(env);
  env.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + decay + 0.04);
}

/** 扭蛋机摇柄咔哒机械声。 */
export function playGachaCrankSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    [0, 0.11, 0.22, 0.34].forEach((offset, idx) => {
      playBellTone(ctx, now + offset, 310 + idx * 55, 0.06, 0.08, 'triangle');
    });
  } catch {
    // 静默降级
  }
}

/** 扭蛋机史诗星穹圣殿开场和弦与星风启动声。 */
export function playGachaCoinDropSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    // 深空浑天星环低鸣 + 逐级星钟亮起
    playBellTone(ctx, now + 0.04, 196.0, 0.095, 1.4, 'sine');
    playBellTone(ctx, now + 0.35, 392.0, 0.065, 1.1, 'sine');
    playBellTone(ctx, now + 0.62, 587.33, 0.072, 1.15, 'sine');
    playBellTone(ctx, now + 0.9, 880.0, 0.082, 1.3, 'triangle');
    playBellTone(ctx, now + 1.15, 1318.51, 0.078, 1.45, 'sine');
  } catch {
    // 静默降级
  }
}

/** 亲手拉下拉杆时的逐格机械棘轮咔嗒声。 */
export function playGachaRatchetTickSfx(progress: number): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.005;
    const freq = 320 + Math.max(0, Math.min(1, progress)) * 420;
    playBellTone(ctx, now, freq, 0.07, 0.055, 'triangle');
    playBellTone(ctx, now + 0.022, freq * 1.55, 0.036, 0.075, 'sine');
  } catch {
    // 静默降级
  }
}

/** 拉杆拉到底锁定“咔嚓” + 落蛋洞漩涡吸入 + 透明玻璃管滚落脆响。 */
export function playGachaLeverLockSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.008;
    // 0.0s: 重金属拉杆锁底咔嚓
    playBellTone(ctx, now, 185, 0.14, 0.11, 'triangle');
    playBellTone(ctx, now + 0.035, 740, 0.075, 0.25, 'sine');
    // 0.18s: 洞口光圈开启吸力上扬
    playBellTone(ctx, now + 0.18, 440, 0.06, 0.32, 'sine');
    playBellTone(ctx, now + 0.32, 659.25, 0.065, 0.36, 'sine');
    // 0.68s–1.60s: 彩蛋坠入外置透明水晶管道连续轻敲滚落 + 1.66s/1.92s 取蛋盘双连弹跳
    playBellTone(ctx, now + 0.72, 987.77, 0.072, 0.16, 'triangle');
    playBellTone(ctx, now + 1.05, 1174.66, 0.078, 0.18, 'triangle');
    playBellTone(ctx, now + 1.38, 880.0, 0.088, 0.22, 'sine');
    playBellTone(ctx, now + 1.66, 523.25, 0.125, 0.24, 'triangle');
    playBellTone(ctx, now + 1.92, 659.25, 0.09, 0.22, 'triangle');
  } catch {
    // 静默降级
  }
}

/** 拉杆半途松手时的清脆弹簧回弹音。 */
export function playGachaLeverSnapBackSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.005;
    playBellTone(ctx, now, 420, 0.07, 0.12, 'triangle');
    playBellTone(ctx, now + 0.055, 620, 0.055, 0.16, 'sine');
  } catch {
    // 静默降级
  }
}

/** 轻拍玻璃球仓时 22 颗扭蛋球清脆弹跳碰撞声。 */
export function playGachaGlassKnockSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.005;
    playBellTone(ctx, now, 280, 0.09, 0.07, 'sine');
    [0.04, 0.09, 0.16, 0.24].forEach((offset, idx) => {
      playBellTone(ctx, now + offset, 520 + idx * 145 + Math.random() * 60, 0.045, 0.12, 'triangle');
    });
  } catch {
    // 静默降级
  }
}

/** SSR 隐藏球「假动作变金升级」极光彩虹反转音效。 */
export function playGachaSsrUpgradeSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0].forEach((freq, i) => {
      playBellTone(ctx, now + i * 0.048, freq, 0.088, 1.35, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 扭蛋开壳 / 抽中运势和弦。 */
export function playGachaRevealSfx(isSsr: boolean): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    // 清脆“啵”一声裂壳感
    playBellTone(ctx, now, 240, 0.14, 0.1, 'triangle');
    playBellTone(ctx, now + 0.04, 480, 0.09, 0.14, 'sine');
    const notes = isSsr
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      playBellTone(ctx, now + 0.08 + i * 0.06, freq, isSsr ? 0.105 : 0.082, 1.25, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 萌宠互动轻快双音铃声。 */
export function playPetHappySfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    playBellTone(ctx, now, 659.25, 0.08, 0.35, 'sine');
    playBellTone(ctx, now + 0.09, 880, 0.09, 0.55, 'sine');
    playBellTone(ctx, now + 0.18, 1174.66, 0.07, 0.7, 'triangle');
  } catch {
    // 静默降级
  }
}

/** 兑换券核销盖章脆响 + 确认叮咚。 */
export function playCouponStampSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    playBellTone(ctx, now, 165, 0.14, 0.12, 'triangle');
    playBellTone(ctx, now + 0.07, 783.99, 0.08, 0.48, 'sine');
    playBellTone(ctx, now + 0.16, 1046.5, 0.09, 0.75, 'sine');
  } catch {
    // 静默降级
  }
}

/** 拖动拉满瞬间触发：短促终段裂响（0–0.12s）→ 3D 爆裂低频冲击（0.14s）→ 信封盖缓掀竖琴上行（0.62s）。 */
export function playWaxSealCrackSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    // 终段极限裂响
    playBellTone(ctx, now, 620, 0.065, 0.08, 'triangle');
    playBellTone(ctx, now + 0.07, 860, 0.075, 0.08, 'triangle');

    // 0.14s：蜡封 16 块 3D 爆裂低频冲击 + 晶碎星爆
    const boomAt = now + 0.14;
    const dur = 0.42;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, boomAt);
    filter.Q.setValueAtTime(0.9, boomAt);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.19, boomAt);
    nGain.gain.exponentialRampToValueAtTime(0.0001, boomAt + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(boomAt);

    playBellTone(ctx, boomAt, 130, 0.18, 0.28, 'sine');
    [783.99, 1046.5, 1318.51, 1567.98, 2093.0].forEach((freq, i) => {
      playBellTone(ctx, boomAt + 0.02 + i * 0.045, freq, 0.08, 0.95, 'sine');
    });

    // 0.65–1.25s：信封盖优雅掀开、高定信笺跃出时的温暖竖琴上行
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, i) => {
      playBellTone(ctx, now + 0.65 + i * 0.11, freq, 0.072, 1.35, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 邮筒 4.2s 电影大片开场音效：北极星门扉苏醒 → 光柱贯顶冲击 → 螺旋金带托信升空。 */
export function playPostboxIntroSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.02;
    // 0.0–1.25s：星辉门扉渐亮低鸣 + 逐级星铃蓄能
    playBellTone(ctx, now + 0.05, 196.0, 0.09, 1.35, 'sine');
    [392.0, 493.88, 587.33, 783.99].forEach((freq, i) => {
      playBellTone(ctx, now + 0.25 + i * 0.24, freq, 0.052, 1.0, 'sine');
    });

    // 1.32s：极光圣柱直击邮筒冲击波（低音共鸣 + 双星辉）
    const impactAt = now + 1.32;
    playBellTone(ctx, impactAt, 146.83, 0.16, 0.55, 'triangle');
    playBellTone(ctx, impactAt + 0.02, 587.33, 0.095, 1.5, 'sine');
    playBellTone(ctx, impactAt + 0.08, 1174.66, 0.085, 1.65, 'sine');

    // 1.68–3.05s：螺旋金带托起双信封优雅舒展
    [523.25, 659.25, 783.99, 987.77, 1318.51, 1567.98].forEach((freq, i) => {
      playBellTone(ctx, now + 1.68 + i * 0.19, freq, 0.068, 1.45, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 指尖沿封口金线划开时的清脆微晶火花音（音高随进度递增）。 */
export function playEnvelopeSliceTickSfx(progress: number): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const freq = 640 + Math.max(0, Math.min(1, progress)) * 780;
    playBellTone(ctx, ctx.currentTime + 0.005, freq, 0.036, 0.14, 'triangle');
  } catch {
    // 静默降级
  }
}

/** 午夜蓝信封星尘锁链绷断爆裂星海音效。 */
export function playChainBreakSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    playBellTone(ctx, now, 190, 0.13, 0.14, 'sawtooth');
    [783.99, 1046.5, 1318.51, 1567.98, 2093.0].forEach((freq, i) => {
      playBellTone(ctx, now + 0.05 + i * 0.055, freq, 0.085, 1.25, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 盖下「已签收邮戳」重章落地 + 纸飞机起飞星瀑音。 */
export function playStampReceiptAndPlaneSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    playBellTone(ctx, now, 145, 0.16, 0.14, 'triangle');
    playBellTone(ctx, now + 0.06, 290, 0.08, 0.12, 'triangle');
    [523.25, 659.25, 783.99, 987.77, 1318.51, 1567.98].forEach((freq, i) => {
      playBellTone(ctx, now + 0.22 + i * 0.08, freq, 0.075, 1.4, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 回信三段音效：放入信封（0.2s）→ 盖蜡封口（0.95s）→ 弧线飞入 3D 邮筒叮咚落箱（1.95s）。 */
export function playReplyDropSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    // 纸张滑入信封轻音
    playBellTone(ctx, now + 0.22, 523.25, 0.055, 0.45, 'sine');
    playBellTone(ctx, now + 0.36, 659.25, 0.06, 0.5, 'sine');
    // 盖章封蜡轻咚
    playBellTone(ctx, now + 0.95, 175, 0.12, 0.11, 'triangle');
    playBellTone(ctx, now + 1.02, 783.99, 0.07, 0.6, 'sine');
    // 精准落入邮筒投信口叮咚
    playBellTone(ctx, now + 1.92, 880, 0.1, 0.95, 'sine');
    playBellTone(ctx, now + 2.06, 1318.51, 0.1, 1.45, 'sine');
  } catch {
    // 静默降级
  }
}

/** 冰湖水波轻触清脆空灵水星音。 */
export function playLakeLanternSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    const base = 587.33 * (0.94 + Math.random() * 0.14);
    playBellTone(ctx, now, base, 0.068, 0.95, 'sine');
    playBellTone(ctx, now + 0.09, base * 1.5, 0.072, 1.25, 'sine');
    playBellTone(ctx, now + 0.2, base * 2.0, 0.055, 1.45, 'sine');
  } catch {
    // 静默降级
  }
}

/** 极光冰湖贴水低掠电影开场空灵冰晶和弦。 */
export function playLakeIntroSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.02;
    playBellTone(ctx, now + 0.05, 220.0, 0.085, 1.8, 'sine');
    [440.0, 554.37, 659.25, 880.0, 1108.73].forEach((freq, i) => {
      playBellTone(ctx, now + 0.25 + i * 0.22, freq, 0.058, 1.6, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 3D 孔明灯点火腾空仪式音效（柔焰燃起 + 暖光竖琴上行）。 */
export function playLakeLanternIgniteSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    // 柔焰“呼”一声点亮热气流
    const dur = 0.52;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      const u = i / len;
      const env = Math.sin(u * Math.PI) * (1 - u * 0.45);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.25);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // 升空温暖五声竖琴和弦
    [392.0, 523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, i) => {
      playBellTone(ctx, now + 0.14 + i * 0.13, freq, 0.075, 1.65, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 「千灯齐明」星湖浪潮宏大暖金星风和声。 */
export function playLakeGrandWaveSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    playBellTone(ctx, now, 196.0, 0.11, 2.2, 'sine');
    [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98].forEach((freq, i) => {
      playBellTone(ctx, now + 0.08 + i * 0.11, freq, 0.072, 2.0, 'sine');
    });
  } catch {
    // 静默降级
  }
}

/** 烟花绽放柔和低频爆裂 + 碎星闪烁。 */
export function playFireworkPopSfx(grand = false): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    // 白噪声滤波模拟远空礼花绽放
    const duration = grand ? 0.65 : 0.36;
    const sampleRate = ctx.sampleRate;
    const len = Math.floor(sampleRate * duration);
    const buf = ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      const env = Math.pow(1 - i / len, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(grand ? 420 : 580, now);
    filter.Q.setValueAtTime(0.85, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(grand ? 0.18 : 0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    if (grand) {
      playBellTone(ctx, now + 0.05, 1046.5, 0.08, 1.3, 'sine');
      playBellTone(ctx, now + 0.14, 1567.98, 0.065, 1.4, 'sine');
    }
  } catch {
    // 静默降级
  }
}

/** 暖光木屋小火车 / 汽笛轻响。 */
export function playSkyTrainWhistleSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    playBellTone(ctx, now, 587.33, 0.065, 0.38, 'triangle');
    playBellTone(ctx, now + 0.02, 739.99, 0.05, 0.38, 'sine');
    playBellTone(ctx, now + 0.22, 587.33, 0.06, 0.55, 'triangle');
    playBellTone(ctx, now + 0.24, 880, 0.05, 0.55, 'sine');
  } catch {
    // 静默降级
  }
}

const CABIN_MELODIES: Record<'jingle' | 'auld' | 'starlight', readonly number[]> = {
  jingle: [659.25, 659.25, 659.25, 0, 659.25, 659.25, 659.25, 0, 659.25, 783.99, 523.25, 587.33, 659.25, 0, 0, 0],
  auld: [392.0, 523.25, 523.25, 523.25, 659.25, 587.33, 523.25, 587.33, 659.25, 523.25, 523.25, 659.25, 783.99, 880.0, 0, 0],
  starlight: [523.25, 659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 587.33],
};

/** 停止木屋八音盒循环。 */
export function stopCabinMusicBox(): void {
  if (musicBoxTimer !== null) {
    window.clearInterval(musicBoxTimer);
    musicBoxTimer = null;
  }
}

/** 启动木屋柔和八音盒旋律循环。 */
export function startCabinMusicBox(preset: 'jingle' | 'auld' | 'starlight'): void {
  stopCabinMusicBox();
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  musicBoxStep = 0;
  const notes = CABIN_MELODIES[preset];

  const tick = () => {
    const activeCtx = getCtx();
    if (!activeCtx) return;
    const freq = notes[musicBoxStep % notes.length];
    musicBoxStep += 1;
    if (freq > 0) {
      try {
        playBellTone(activeCtx, activeCtx.currentTime + 0.01, freq, 0.055, 0.72, 'sine');
      } catch {
        // 静默忽略
      }
    }
  };

  tick();
  musicBoxTimer = window.setInterval(tick, 440);
}
