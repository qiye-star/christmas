/**
 * 🔭 跨年观星台全屏剧场（T-08）。
 *
 * - 60fps 全屏高精粒子烟花与星空字引擎：
 *   - 点击或滑动屏幕任意处发射高空礼花（菊花/星环/粉金柳/双层心芒）；
 *   - 实时倒计时指向 `giftConfig.newYearTargetIso`（2027-01-01 00:00:00）；
 *   - 一键「✨ 提前演练零点」：触发 3-2-1 震撼倒数 → 全屏烟花齐射 → 高空粒子礼花拼出璀璨 `HAPPY 2027` 星空大字，
 *     同时开启 `demoMidnightMode` 解锁极光邮筒隐藏密信！
 * - 自动探测 `/videos/finale-2027.mp4`（T-16 完成后自动亮出「播放跨年短片」按钮）。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Film, Sparkles, X } from 'lucide-react';
import { playFireworkPopSfx } from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore } from '../state/useIslandStore';
import TheaterShell from './TheaterShell';

interface Shell {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  grand?: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  age: number;
  life: number;
  gravity: number;
  drag: number;
}

const PALETTES = ['#FFD875', '#FF8EC7', '#7CE7CF', '#C29DFF', '#FFA96B', '#FFF5C8'];

function formatCountdown(msLeft: number): { days: string; hours: string; mins: string; secs: string } {
  const clamped = Math.max(0, Math.floor(msLeft / 1000));
  const days = Math.floor(clamped / 86400);
  const hours = Math.floor((clamped % 86400) / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    mins: String(mins).padStart(2, '0'),
    secs: String(secs).padStart(2, '0'),
  };
}

/** 从离屏 Canvas 采样「HAPPY 2027」粒子坐标，用于零点烟花星空大字绽放。 */
function sampleTextPoints(text: string, width: number, centerY: number): Array<{ x: number; y: number }> {
  const off = document.createElement('canvas');
  const cw = Math.min(540, Math.max(300, Math.floor(width * 0.92)));
  const ch = 120;
  off.width = cw;
  off.height = ch;
  const ctx = off.getContext('2d');
  if (!ctx) return [];

  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = '#FFFFFF';
  const fontSize = Math.max(38, Math.min(68, Math.floor(cw / 7.8)));
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cw / 2, ch / 2);

  const img = ctx.getImageData(0, 0, cw, ch).data;
  const pts: Array<{ x: number; y: number }> = [];
  const step = cw > 420 ? 5 : 4;
  const offsetX = (width - cw) / 2;
  const offsetY = centerY - ch / 2;

  for (let y = 0; y < ch; y += step) {
    for (let x = 0; x < cw; x += step) {
      const alpha = img[(y * cw + x) * 4 + 3];
      if (alpha > 150) {
        pts.push({ x: offsetX + x, y: offsetY + y });
      }
    }
  }
  return pts;
}

export default function ObservatoryScene() {
  const demoMidnightMode = useIslandStore((state) => state.demoMidnightMode);
  const setDemoMidnightMode = useIslandStore((state) => state.setDemoMidnightMode);
  const setAtmosphereMode = useIslandStore((state) => state.setAtmosphereMode);

  const [msLeft, setMsLeft] = useState(() =>
    Math.max(0, Date.parse(giftConfig.newYearTargetIso) - Date.now()),
  );
  const [countdownOverlay, setCountdownOverlay] = useState<number | null>(null);
  const [celebrated, setCelebrated] = useState(demoMidnightMode);
  const [fireworkCount, setFireworkCount] = useState(0);
  const [finaleVideoReady, setFinaleVideoReady] = useState(false);
  const [showFinaleVideo, setShowFinaleVideo] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shellsRef = useRef<Shell[]>([]);
  const sparksRef = useRef<Spark[]>([]);
  const timersRef = useRef<number[]>([]);

  // 探测 T-16 跨年终章短片是否就绪
  useEffect(() => {
    let cancelled = false;
    const probe = async () => {
      try {
        const res = await fetch(giftConfig.videos.finaleUrl, { method: 'HEAD' });
        const ct = res.headers.get('content-type') ?? '';
        if (!cancelled && res.ok && ct.startsWith('video/')) {
          setFinaleVideoReady(true);
        }
      } catch {
        // 静默忽略
      }
    };
    void probe();
    return () => {
      cancelled = true;
    };
  }, []);

  // 每秒刷新真实跨年倒计时
  useEffect(() => {
    const target = Date.parse(giftConfig.newYearTargetIso);
    const id = window.setInterval(() => {
      const diff = Math.max(0, target - Date.now());
      setMsLeft(diff);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const burstAt = useCallback((x: number, y: number, color: string, grand = false) => {
    const sparks = sparksRef.current;
    const count = grand ? 115 : 74;
    const ringStyle = Math.random() < 0.25;
    for (let i = 0; i < count; i += 1) {
      const angle = ringStyle ? (i / count) * Math.PI * 2 : Math.random() * Math.PI * 2;
      const speed = ringStyle
        ? (grand ? 175 : 130) + (Math.random() - 0.5) * 18
        : (38 + Math.random() * (grand ? 195 : 145));
      sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: i % 5 === 0 ? '#FFF9E2' : color,
        size: (grand ? 2.4 : 1.9) + Math.random() * 1.4,
        age: 0,
        life: (grand ? 1.55 : 1.15) + Math.random() * 0.55,
        gravity: 68,
        drag: 0.965,
      });
    }
    playFireworkPopSfx(grand);
  }, []);

  const launchShell = useCallback((targetX: number, targetY: number, grand = false) => {
    const h = window.innerHeight;
    const color = PALETTES[Math.floor(Math.random() * PALETTES.length)];
    shellsRef.current.push({
      x: targetX + (Math.random() - 0.5) * 44,
      y: h + 8,
      vx: (targetX - (targetX + (Math.random() - 0.5) * 20)) * 0.4,
      vy: -(480 + Math.random() * 140),
      targetY: Math.max(90, Math.min(h * 0.62, targetY)),
      color,
      grand,
    });
    setFireworkCount((prev) => prev + 1);
  }, []);

  const triggerHappy2027TextBurst = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pts = sampleTextPoints('HAPPY 2027', w, h * 0.34);
    const sparks = sparksRef.current;
    const cx = w * 0.5;
    const cy = h * 0.34;

    pts.forEach((pt, idx) => {
      sparks.push({
        x: cx + (pt.x - cx) * 0.12,
        y: cy + (pt.y - cy) * 0.12,
        vx: (pt.x - cx) * 2.15,
        vy: (pt.y - cy) * 2.15,
        color: idx % 3 === 0 ? '#FFD875' : idx % 3 === 1 ? '#FF8EC7' : '#FFF7DC',
        size: 2.3,
        age: 0,
        life: 3.1 + Math.random() * 0.7,
        gravity: 9,
        drag: 0.92,
      });
    });
    playFireworkPopSfx(true);
  }, []);

  // 60fps 星空与粒子烟花渲染循环
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = window.innerWidth;
    let h = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const stars = Array.from({ length: 130 }, (_, idx) => ({
      x: ((idx * 191.7) % 100) / 100,
      y: ((idx * 73.1) % 72) / 100,
      r: 0.55 + (idx % 4) * 0.42,
      phase: idx * 0.65,
    }));

    // 入场先自动放两朵优雅迎宾烟花
    const introT1 = window.setTimeout(() => launchShell(w * 0.32, h * 0.28, false), 420);
    const introT2 = window.setTimeout(() => launchShell(w * 0.68, h * 0.24, false), 980);

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;
      const t = now * 0.001;

      // 拖尾残影清屏
      ctx.fillStyle = 'rgba(5, 7, 20, 0.22)';
      ctx.fillRect(0, 0, w, h);

      // 繁星闪烁
      for (const s of stars) {
        const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2 + s.phase));
        ctx.fillStyle = `rgba(225,238,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 升空弹体
      const shells = shellsRef.current;
      for (let i = shells.length - 1; i >= 0; i -= 1) {
        const sh = shells[i];
        sh.x += sh.vx * dt;
        sh.y += sh.vy * dt;
        sh.vy += 220 * dt;

        ctx.fillStyle = sh.color;
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, 2.4, 0, Math.PI * 2);
        ctx.fill();

        if (sh.y <= sh.targetY || sh.vy >= -40) {
          burstAt(sh.x, sh.y, sh.color, sh.grand);
          shells.splice(i, 1);
        }
      }

      // 绽放火花与 HAPPY 2027 粒子字
      const sparks = sparksRef.current;
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const sp = sparks[i];
        sp.age += dt;
        if (sp.age >= sp.life) {
          sparks.splice(i, 1);
          continue;
        }
        const dragPow = Math.pow(sp.drag, dt * 60);
        sp.vx *= dragPow;
        sp.vy = sp.vy * dragPow + sp.gravity * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;

        const p = 1 - sp.age / sp.life;
        ctx.globalAlpha = Math.max(0, p);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * (0.45 + p * 0.65), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.clearTimeout(introT1);
      window.clearTimeout(introT2);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [burstAt, launchShell]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const handleTriggerMidnightRehearsal = () => {
    clearTimers();
    setCountdownOverlay(3);
    const t1 = window.setTimeout(() => setCountdownOverlay(2), 900);
    const t2 = window.setTimeout(() => setCountdownOverlay(1), 1800);
    const t3 = window.setTimeout(() => {
      setCountdownOverlay(null);
      setCelebrated(true);
      setDemoMidnightMode(true);
      setAtmosphereMode('newyear');
      triggerHappy2027TextBurst();
      const w = window.innerWidth;
      const h = window.innerHeight;
      [0.18, 0.35, 0.65, 0.82].forEach((fx, idx) => {
        const sub = window.setTimeout(() => {
          launchShell(w * fx, h * (0.2 + (idx % 2) * 0.14), true);
        }, idx * 240);
        timersRef.current.push(sub);
      });
    }, 2700);
    timersRef.current.push(t1, t2, t3);
  };

  const cd = formatCountdown(msLeft);

  return (
    <TheaterShell
      ariaLabel="跨年观星台全屏剧场"
      badge={`🎆 已点亮 ${fireworkCount} 朵烟花`}
      backgroundClassName="bg-[#050714]"
      backgroundLayer={
        <canvas
          ref={canvasRef}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            launchShell(e.clientX - rect.left, e.clientY - rect.top, false);
          }}
          className="fixed inset-0 h-full w-full cursor-crosshair"
        />
      }
      onBeforeExit={clearTimers}
    >
      <div className="pointer-events-none flex flex-1 flex-col justify-between px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
        {/* 顶部倒计时 / 2027 零点庆祝标语 */}
        <div className="mx-auto w-full max-w-md text-center">
          {celebrated ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="inline-flex flex-col items-center rounded-2xl border border-amber-200/35 bg-black/45 px-5 py-2.5 backdrop-blur-xl"
            >
              <p className="bg-gradient-to-r from-amber-200 via-pink-200 to-teal-200 bg-clip-text text-lg font-bold tracking-[0.18em] text-transparent">
                HAPPY NEW YEAR 2027
              </p>
              <p className="mt-0.5 text-[0.68rem] text-amber-100/85">
                零点已到达 · 极光邮筒里的隐藏密信已为你解锁
              </p>
            </motion.div>
          ) : (
            <div className="inline-flex flex-col items-center rounded-2xl border border-white/12 bg-black/40 px-4 py-2.5 backdrop-blur-xl">
              <p className="text-[0.62rem] uppercase tracking-[0.26em] text-pink-200/80">
                Countdown to 2027
              </p>
              <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-bold text-amber-100">
                <span>
                  {cd.days}
                  <em className="ml-0.5 text-[0.6rem] font-normal not-italic text-slate-400">天</em>
                </span>
                <span>:</span>
                <span>{cd.hours}</span>
                <span>:</span>
                <span>{cd.mins}</span>
                <span>:</span>
                <span className="text-pink-200">{cd.secs}</span>
              </div>
            </div>
          )}
        </div>

        {/* 3-2-1 零点演练中央巨型倒数 */}
        <AnimatePresence mode="wait">
          {countdownOverlay !== null ? (
            <motion.div
              key={`cd-${countdownOverlay}`}
              initial={{ opacity: 0, scale: 2.1 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.55 }}
              transition={{ duration: 0.45 }}
              className="mx-auto my-auto text-center text-7xl font-black tracking-widest text-amber-200 drop-shadow-[0_0_38px_rgba(255,216,117,0.85)]"
            >
              {countdownOverlay}
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* 底部操作胶囊 */}
        <div className="pointer-events-auto mx-auto flex flex-col items-center gap-2">
          <p className="text-[0.66rem] tracking-[0.14em] text-slate-300/80">
            轻点夜空任意处放飞专属烟花
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleTriggerMidnightRehearsal}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/50 bg-gradient-to-r from-[#8D2861]/85 via-[#C44D89]/85 to-[#D99B48]/85 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_26px_rgba(255,142,199,0.38)] backdrop-blur-xl transition hover:brightness-110 active:scale-95"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{celebrated ? '再放一次 HAPPY 2027' : '提前演练 2027 零点烟花'}</span>
            </button>

            {finaleVideoReady ? (
              <button
                type="button"
                onClick={() => setShowFinaleVideo(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/48 px-3.5 py-2 text-xs font-medium text-amber-100 backdrop-blur-xl transition hover:bg-black/68 active:scale-95"
              >
                <Film className="h-3.5 w-3.5" />
                <span>跨年短片</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* 跨年终章短片弹层（T-16 完成后自动生效） */}
      <AnimatePresence>
        {showFinaleVideo ? (
          <motion.div
            key="finale-video-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-md"
            onClick={() => setShowFinaleVideo(false)}
          >
            <div
              className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-amber-200/30 bg-black"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setShowFinaleVideo(false)}
                aria-label="关闭跨年短片"
                className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X className="h-4 w-4" />
              </button>
              <video
                src={giftConfig.videos.finaleUrl}
                controls
                autoPlay
                playsInline
                className="aspect-[9/16] max-h-[82dvh] w-full object-cover"
              />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </TheaterShell>
  );
}
