/**
 * ❄️ 星光冰湖全屏剧场（T-08）。
 *
 * - 60fps 全屏极光冰湖镜面倒影 Canvas：每盏孔明灯（内置 3 盏种子灯 + 用户亲手放飞并持久化在 localStorage 的愿望灯）
 *   同时在深蓝极光夜空缓缓飘升，并在下方冰湖镜面投出微光水波倒影；
 * - 轻点天空任意一盏孔明灯可展开查看心愿卡片；轻点湖面可泛起柔和冰蓝星光涟漪；
 * - 底部悬浮许愿栏：自选灯笼色泽、写下 2027 愿望与署名，点击「放飞」立刻升空并永久保存。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Send, Sparkles, X } from 'lucide-react';
import { playLakeLanternSfx } from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore } from '../state/useIslandStore';
import TheaterShell from './TheaterShell';

interface DisplayLantern {
  id: string;
  author: string;
  text: string;
  color: string;
  seed: number;
  isNew?: boolean;
}

interface LakeRipple {
  x: number;
  y: number;
  age: number;
  maxR: number;
}

const LANTERN_COLORS = [
  { hex: '#FFD875', label: '暖金' },
  { hex: '#FF8EC7', label: '樱粉' },
  { hex: '#7CE7CF', label: '冰青' },
  { hex: '#C29DFF', label: '丁香' },
] as const;

export default function LakeScene() {
  const wishes = useIslandStore((state) => state.wishes);
  const addWish = useIslandStore((state) => state.addWish);

  const [wishText, setWishText] = useState('');
  const [author, setAuthor] = useState(giftConfig.recipient.nickname);
  const [color, setColor] = useState<string>(LANTERN_COLORS[0].hex);
  const [selectedLantern, setSelectedLantern] = useState<DisplayLantern | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ripplesRef = useRef<LakeRipple[]>([]);
  const hitZonesRef = useRef<Array<{ x: number; y: number; r: number; item: DisplayLantern }>>([]);
  const launchBoostRef = useRef<Record<string, number>>({});

  const allLanterns = useMemo<DisplayLantern[]>(() => {
    const seeds: DisplayLantern[] = giftConfig.seedWishes.map((w, idx) => ({
      ...w,
      seed: 101 + idx * 37,
    }));
    const userItems: DisplayLantern[] = wishes.map((w) => ({
      id: w.id,
      author: w.author,
      text: w.text,
      color: w.color,
      seed: w.seed,
    }));
    return [...seeds, ...userItems];
  }, [wishes]);

  const lanternsRef = useRef(allLanterns);
  lanternsRef.current = allLanterns;

  // 60fps 极光星空 + 孔明灯 + 冰湖镜面倒影渲染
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

    const stars = Array.from({ length: 110 }, (_, idx) => ({
      x: ((idx * 173.3) % 100) / 100,
      y: ((idx * 61.7) % 58) / 100,
      r: 0.6 + (idx % 4) * 0.45,
      phase: idx * 0.7,
    }));

    let rafId = 0;
    let last = performance.now();

    const drawLantern = (
      x: number,
      y: number,
      scale: number,
      hex: string,
      alpha: number,
      reflected = false,
    ) => {
      ctx.save();
      ctx.translate(x, y);
      if (reflected) {
        ctx.scale(scale * 1.15, -scale * 0.55);
      } else {
        ctx.scale(scale, scale);
      }
      ctx.globalAlpha = alpha;

      // 柔光外晕
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
      glow.addColorStop(0, `${hex}CC`);
      glow.addColorStop(0.45, `${hex}44`);
      glow.addColorStop(1, `${hex}00`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();

      // 灯笼剪影梯形
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.moveTo(-10, -13);
      ctx.quadraticCurveTo(0, -17, 10, -13);
      ctx.lineTo(7, 11);
      ctx.quadraticCurveTo(0, 14, -7, 11);
      ctx.closePath();
      ctx.fill();

      // 暖白内烛芯
      ctx.fillStyle = '#FFF9E2';
      ctx.beginPath();
      ctx.arc(0, 3, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;
      const t = now * 0.001;
      const horizonY = h * 0.64;

      // 1. 深夜天空 + 极光丝带
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, '#040817');
      skyGrad.addColorStop(0.55, '#0B1835');
      skyGrad.addColorStop(1, '#122749');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let band = 0; band < 2; band += 1) {
        const g = ctx.createLinearGradient(0, horizonY * 0.12, w, horizonY * 0.68);
        if (band === 0) {
          g.addColorStop(0, 'rgba(79,255,176,0)');
          g.addColorStop(0.42, 'rgba(79,255,176,0.14)');
          g.addColorStop(0.75, 'rgba(179,136,255,0.11)');
          g.addColorStop(1, 'rgba(179,136,255,0)');
        } else {
          g.addColorStop(0, 'rgba(124,231,207,0)');
          g.addColorStop(0.5, 'rgba(255,142,199,0.09)');
          g.addColorStop(1, 'rgba(124,231,207,0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, horizonY * (0.28 + band * 0.1));
        for (let x = 0; x <= w; x += 28) {
          const y =
            horizonY * (0.28 + band * 0.1) +
            Math.sin(x * 0.008 + t * (0.45 + band * 0.18) + band * 2) * 26;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, horizonY * (0.62 + band * 0.08));
        ctx.lineTo(0, horizonY * (0.62 + band * 0.08));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 2. 繁星
      for (const s of stars) {
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.1 + s.phase));
        ctx.fillStyle = `rgba(232,244,255,${tw})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. 远岸暗雪山剪影
      ctx.fillStyle = '#08132A';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      for (let x = 0; x <= w; x += 24) {
        const ridge =
          Math.sin(x * 0.011) * 18 + Math.sin(x * 0.027 + 1.2) * 10 + Math.cos(x * 0.005) * 12;
        ctx.lineTo(x, horizonY - 12 - Math.abs(ridge));
      }
      ctx.lineTo(w, horizonY);
      ctx.closePath();
      ctx.fill();

      // 4. 冰湖镜面水体
      const lakeGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      lakeGrad.addColorStop(0, '#0C203E');
      lakeGrad.addColorStop(0.5, '#07142B');
      lakeGrad.addColorStop(1, '#040915');
      ctx.fillStyle = lakeGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // 湖岸星光水平线
      ctx.strokeStyle = 'rgba(158, 255, 235, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(w, horizonY);
      ctx.stroke();

      // 5. 所有孔明灯（含湖面实时摇曳倒影）
      const items = lanternsRef.current;
      const hits: Array<{ x: number; y: number; r: number; item: DisplayLantern }> = [];

      items.forEach((item, idx) => {
        const hash = (item.seed * 9301 + 49297) % 233280;
        const normX = 0.14 + ((hash % 720) / 1000);
        const speed = 0.018 + ((item.seed % 7) * 0.0025);
        const phase = ((item.seed % 100) / 100);

        let climb = (phase + t * speed) % 1;
        // 刚放飞的灯笼从湖岸底部平滑升起
        if (launchBoostRef.current[item.id] !== undefined) {
          launchBoostRef.current[item.id] = Math.min(1, launchBoostRef.current[item.id] + dt * 0.14);
          climb = launchBoostRef.current[item.id] * 0.85;
        }

        const x = w * normX + Math.sin(t * 0.65 + idx * 1.7) * 20;
        const y = horizonY - 18 - climb * (horizonY - 96);
        const scale = 0.72 + (1 - climb) * 0.42;
        const alpha = Math.min(1, climb * 5) * (1 - Math.max(0, (climb - 0.86) / 0.14));

        // 湖面倒影
        const reflectY = horizonY + (horizonY - y) * 0.52;
        if (reflectY < h - 20) {
          drawLantern(
            x + Math.sin(t * 2.6 + idx) * 3.5,
            reflectY,
            scale,
            item.color,
            alpha * 0.28,
            true,
          );
        }

        // 天空真灯
        drawLantern(x, y, scale, item.color, Math.max(0.15, alpha), false);
        hits.push({ x, y, r: 28 * scale, item });
      });
      hitZonesRef.current = hits;

      // 6. 点击湖面星光涟漪
      const ripples = ripplesRef.current;
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const rp = ripples[i];
        rp.age += dt;
        if (rp.age > 1.4) {
          ripples.splice(i, 1);
          continue;
        }
        const p = rp.age / 1.4;
        ctx.save();
        ctx.strokeStyle = `rgba(158, 255, 235, ${(1 - p) * 0.55})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.maxR * p, rp.maxR * p * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    // 优先检测是否点中某盏孔明灯
    for (const hit of hitZonesRef.current) {
      if (Math.hypot(hit.x - x, hit.y - y) <= hit.r) {
        setSelectedLantern(hit.item);
        playLakeLanternSfx();
        return;
      }
    }

    // 点中湖面泛起星光涟漪
    if (y >= rect.height * 0.62) {
      ripplesRef.current.push({ x, y, age: 0, maxR: 72 });
      playLakeLanternSfx();
    }
  };

  const handleSubmitWish = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = wishText.trim();
    if (!cleaned) return;
    const created = addWish({ author, text: cleaned, color });
    launchBoostRef.current[created.id] = 0.02;
    playLakeLanternSfx();
    setWishText('');
    setComposerOpen(false);
    setSelectedLantern({
      id: created.id,
      author: created.author,
      text: created.text,
      color: created.color,
      seed: created.seed,
      isNew: true,
    });
  };

  return (
    <TheaterShell
      ariaLabel="星光冰湖全屏剧场"
      badge={`❄️ 湖空心愿灯 ${allLanterns.length} 盏`}
      backgroundClassName="bg-[#040817]"
      backgroundLayer={
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          className="fixed inset-0 h-full w-full cursor-pointer"
        />
      }
    >
      <div className="pointer-events-none flex flex-1 flex-col justify-between px-4 pb-[max(1.2rem,env(safe-area-inset-bottom))] pt-2">
        <div className="mx-auto text-center">
          <p className="rounded-full border border-white/10 bg-black/28 px-3.5 py-1 text-[0.68rem] tracking-wider text-sky-100/85 backdrop-blur-md">
            轻点空中孔明灯看心愿 · 轻点冰湖泛起涟漪
          </p>
        </div>

        {/* 选中的孔明灯愿望气泡 */}
        <div className="mx-auto w-full max-w-md space-y-2.5">
          <AnimatePresence>
            {selectedLantern ? (
              <motion.div
                key={selectedLantern.id}
                initial={{ opacity: 0, y: 14, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.95 }}
                className="pointer-events-auto rounded-2xl border bg-[#071226]/86 p-3.5 shadow-[0_18px_46px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
                style={{ borderColor: `${selectedLantern.color}66` }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        backgroundColor: selectedLantern.color,
                        boxShadow: `0 0 10px ${selectedLantern.color}`,
                      }}
                    />
                    <span className="text-xs font-medium text-white">
                      {selectedLantern.author} 的孔明灯
                    </span>
                    {selectedLantern.isNew ? (
                      <span className="rounded-full bg-amber-300/20 px-2 py-0.5 text-[0.6rem] text-amber-200">
                        刚刚升空
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedLantern(null)}
                    aria-label="关闭心愿卡"
                    className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-100">“{selectedLantern.text}”</p>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* 放飞新孔明灯输入面板或快捷唤起胶囊 */}
          <AnimatePresence mode="wait">
            {composerOpen ? (
              <motion.form
                key="wish-form"
                onSubmit={handleSubmitWish}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 18 }}
                className="pointer-events-auto rounded-[1.5rem] border border-sky-200/25 bg-[#071124]/90 p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.6)] backdrop-blur-2xl"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-100">写下你的 2027 孔明灯</span>
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="rounded-full p-1 text-slate-400 hover:text-white"
                    aria-label="收起许愿框"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <textarea
                  rows={2}
                  maxLength={70}
                  value={wishText}
                  onChange={(e) => setWishText(e.target.value)}
                  placeholder="例如：2027 顿顿有好吃的，烦恼全退散…"
                  className="mt-2 w-full resize-none rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs leading-5 text-white placeholder:text-slate-400 focus:border-amber-200/50 focus:outline-none"
                />

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={12}
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="署名"
                      className="w-20 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[0.68rem] text-white placeholder:text-slate-400 focus:border-amber-200/50 focus:outline-none"
                    />
                    {LANTERN_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setColor(c.hex)}
                        title={c.label}
                        aria-label={`选择${c.label}灯笼`}
                        className={`h-5 w-5 rounded-full border transition ${
                          color === c.hex ? 'scale-115 border-white' : 'border-white/25 opacity-70'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={!wishText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-300 to-pink-300 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110 active:scale-95 disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5" />
                    点亮放飞
                  </button>
                </div>
              </motion.form>
            ) : (
              <motion.div
                key="wish-open-cta"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                className="pointer-events-auto flex justify-center"
              >
                <button
                  type="button"
                  onClick={() => setComposerOpen(true)}
                  className="inline-flex items-center gap-2 rounded-full border border-amber-200/45 bg-black/52 px-5 py-2.5 text-xs font-semibold tracking-wide text-amber-100 shadow-[0_12px_32px_rgba(0,0,0,0.5),0_0_24px_rgba(255,216,117,0.22)] backdrop-blur-xl transition hover:border-amber-200/75 hover:bg-black/68 active:scale-95"
                >
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  <span>🏮 写一盏孔明灯放飞冰湖</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </TheaterShell>
  );
}
