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

interface AudioWindow extends Window {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

let sfxCtx: AudioContext | null = null;
let musicBoxTimer: number | null = null;
let musicBoxStep = 0;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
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

/** 扭蛋开壳 / 抽中运势和弦。 */
export function playGachaRevealSfx(isSsr: boolean): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    const notes = isSsr ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      playBellTone(ctx, now + i * 0.065, freq, isSsr ? 0.1 : 0.08, 1.15, 'sine');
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

/** 蜡封逐渐撕开 + 信封盖缓掀微光音效。 */
export function playWaxSealCrackSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    // 渐进撕蜡细碎声（0.0–0.65s）
    [0, 0.14, 0.28, 0.44, 0.58].forEach((offset, idx) => {
      playBellTone(ctx, now + offset, 210 + idx * 45, 0.055 + idx * 0.008, 0.085, 'triangle');
    });
    // 蜡封完全撕离、信封盖缓缓掀开时的温柔星铃上行（0.65–1.35s）
    playBellTone(ctx, now + 0.68, 587.33, 0.08, 0.95, 'sine');
    playBellTone(ctx, now + 0.84, 880, 0.085, 1.15, 'sine');
    playBellTone(ctx, now + 1.02, 1174.66, 0.075, 1.35, 'sine');
  } catch {
    // 静默降级
  }
}

/** 邮筒开场飞信星光和弦。 */
export function playPostboxIntroSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.02;
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, i) => {
      playBellTone(ctx, now + 0.45 + i * 0.16, freq, 0.065, 1.25, 'sine');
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

/** 冰湖水波 / 孔明灯升空清脆水星音。 */
export function playLakeLanternSfx(): void {
  const ctx = getCtx();
  if (!ctx) return;
  wakeCtx(ctx);
  try {
    const now = ctx.currentTime + 0.01;
    playBellTone(ctx, now, 587.33, 0.075, 1.0, 'sine');
    playBellTone(ctx, now + 0.1, 880, 0.085, 1.25, 'sine');
    playBellTone(ctx, now + 0.22, 1318.51, 0.07, 1.5, 'sine');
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
