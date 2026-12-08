/**
 * 🎡 圣诞扭蛋摊全屏剧场（T-08）。
 *
 * - 拟物玻璃穹顶圣诞扭蛋机：12 颗粉金/极光/香槟色扭蛋球在摇柄转动时剧烈翻滚碰撞；
 * - 转动金色发条摇柄 → 机械咔哒音效 → 扭蛋滑落出球口 → 璀璨裂壳展开 2027 好朋友趣味运势签（SSR/SR/R）；
 * - 内置本次手气收集进度与一键再扭一次，治愈无压力的好朋友语气。
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { RotateCw, Sparkles, Star } from 'lucide-react';
import { playGachaCrankSfx, playGachaRevealSfx } from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import TheaterShell from './TheaterShell';

type Fortune = (typeof giftConfig.fortunes)[number];

const CAPSULE_BALLS = [
  { x: 24, y: 66, top: '#FF8EC7', bot: '#FFF4F9', rot: -18 },
  { x: 46, y: 72, top: '#FFD875', bot: '#FFFBEF', rot: 22 },
  { x: 68, y: 68, top: '#7CE7CF', bot: '#EEFFF9', rot: -12 },
  { x: 34, y: 54, top: '#B388FF', bot: '#F5F0FF', rot: 30 },
  { x: 58, y: 55, top: '#FFB347', bot: '#FFF6E8', rot: -26 },
  { x: 76, y: 52, top: '#FF7EB3', bot: '#FFF0F6', rot: 16 },
  { x: 20, y: 50, top: '#4FFFB0', bot: '#EEFFF8', rot: 12 },
  { x: 48, y: 42, top: '#FFD1DC', bot: '#FFF7FA', rot: -20 },
  { x: 64, y: 38, top: '#FFE494', bot: '#FFFDF2', rot: 24 },
  { x: 34, y: 38, top: '#9EFFEB', bot: '#F2FFFC', rot: -10 },
];

const RARITY_STYLE: Record<Fortune['rarity'], { label: string; badge: string; glow: string }> = {
  SSR: {
    label: 'SSR · 欧皇限定',
    badge: 'border-amber-200/70 bg-amber-300/25 text-amber-100',
    glow: 'shadow-[0_0_46px_rgba(255,216,117,0.38)]',
  },
  SR: {
    label: 'SR · 好运加倍',
    badge: 'border-fuchsia-300/60 bg-fuchsia-400/22 text-fuchsia-100',
    glow: 'shadow-[0_0_38px_rgba(210,136,255,0.3)]',
  },
  R: {
    label: 'R · 日常小确幸',
    badge: 'border-teal-200/50 bg-teal-300/18 text-teal-100',
    glow: 'shadow-[0_0_32px_rgba(124,231,207,0.24)]',
  },
};

export default function GachaScene() {
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'dropping' | 'revealed'>('idle');
  const [crankDeg, setCrankDeg] = useState(0);
  const [activeFortune, setActiveFortune] = useState<Fortune | null>(null);
  const [collectedIds, setCollectedIds] = useState<string[]>([]);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const handleTwist = () => {
    if (phase === 'spinning' || phase === 'dropping') return;
    clearTimers();
    setPhase('spinning');
    setCrankDeg((prev) => prev + 360);
    playGachaCrankSfx();

    // 尽量优先抽出未抽到过的运势签，增加探索乐趣
    const pool = giftConfig.fortunes;
    const uncollected = pool.filter((f) => !collectedIds.includes(f.id));
    const candidates = uncollected.length > 0 && Math.random() < 0.78 ? uncollected : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)];

    const t1 = window.setTimeout(() => {
      setPhase('dropping');
    }, 620);

    const t2 = window.setTimeout(() => {
      setActiveFortune(picked);
      setCollectedIds((prev) => (prev.includes(picked.id) ? prev : [...prev, picked.id]));
      setPhase('revealed');
      playGachaRevealSfx(picked.rarity === 'SSR');
    }, 1120);

    timersRef.current.push(t1, t2);
  };

  const rarityInfo = useMemo(
    () => (activeFortune ? RARITY_STYLE[activeFortune.rarity] : null),
    [activeFortune],
  );

  return (
    <TheaterShell
      ariaLabel="圣诞扭蛋摊全屏剧场"
      badge={`🎡 运势图鉴 ${collectedIds.length}/${giftConfig.fortunes.length}`}
      backgroundClassName="bg-[radial-gradient(circle_at_50%_14%,#2B1434_0%,#110B22_52%,#060814_100%)]"
      onBeforeExit={clearTimers}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-between gap-3 overflow-y-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-1">
        <div className="text-center">
          <p className="text-[0.65rem] uppercase tracking-[0.3em] text-pink-200/75">
            2027 Lucky Capsule
          </p>
          <h1 className="mt-1 text-lg font-semibold tracking-wide text-white">
            圣诞星愿扭蛋机
          </h1>
          <p className="mt-0.5 text-xs text-slate-300/80">
            拧动金色发条，看看 2027 先派哪一份好运来接你
          </p>
        </div>

        {/* 拟物玻璃穹顶扭蛋机主体 */}
        <div className="relative flex w-full max-w-[290px] flex-col items-center">
          {/* 顶盖皇冠 */}
          <div className="z-10 h-5 w-28 rounded-t-full border border-amber-200/45 bg-gradient-to-b from-[#FFE59C] via-[#E5A94E] to-[#9E5E24] shadow-[0_0_24px_rgba(255,216,117,0.35)]" />

          {/* 透明玻璃球仓 */}
          <motion.div
            animate={
              phase === 'spinning'
                ? { rotate: [-2.5, 2.8, -2.2, 2.2, 0], scale: [1, 1.02, 0.99, 1] }
                : { rotate: 0, scale: 1 }
            }
            transition={{ duration: 0.6 }}
            className="relative -mt-1 h-56 w-56 overflow-hidden rounded-full border-2 border-white/28 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.22),rgba(130,88,185,0.14)_52%,rgba(12,10,28,0.68)_100%)] shadow-[inset_0_0_32px_rgba(255,220,245,0.18),0_18px_48px_rgba(0,0,0,0.55)] backdrop-blur-md"
          >
            {/* 玻璃高光弧 */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-5 top-5 h-20 w-10 -rotate-24 rounded-full bg-gradient-to-b from-white/45 to-transparent blur-[2px]"
            />

            {/* 10 颗彩色发光扭蛋球 */}
            {CAPSULE_BALLS.map((ball, idx) => (
              <motion.div
                key={`cap-${idx}`}
                animate={
                  phase === 'spinning'
                    ? {
                        x: [(idx % 2 === 0 ? -1 : 1) * 14, (idx % 3 === 0 ? 1 : -1) * 18, 0],
                        y: [-28 - (idx % 3) * 14, 6, -12, 0],
                        rotate: [ball.rot, ball.rot + 190, ball.rot + 360],
                      }
                    : { x: 0, y: 0, rotate: ball.rot }
                }
                transition={{
                  duration: 0.58,
                  delay: idx * 0.02,
                  ease: 'easeInOut',
                }}
                style={{ left: `${ball.x}%`, top: `${ball.y}%` }}
                className="absolute -ml-5 -mt-5 h-10 w-10 overflow-hidden rounded-full border border-white/35 shadow-[0_6px_14px_rgba(0,0,0,0.4)]"
              >
                <div className="h-1/2 w-full" style={{ backgroundColor: ball.top }} />
                <div className="h-[2px] w-full bg-white/75" />
                <div className="h-1/2 w-full" style={{ backgroundColor: ball.bot }} />
              </motion.div>
            ))}
          </motion.div>

          {/* 红色/玫瑰金机身底座 + 摇柄 + 出球口 */}
          <div className="relative -mt-5 flex w-48 flex-col items-center rounded-b-[2rem] rounded-t-2xl border border-pink-200/30 bg-gradient-to-b from-[#8A2356] via-[#6B1945] to-[#3B0F2C] px-4 pb-4 pt-6 shadow-[0_24px_54px_rgba(0,0,0,0.6)]">
            {/* 金色旋转发条摇柄 */}
            <button
              type="button"
              onClick={handleTwist}
              disabled={phase === 'spinning' || phase === 'dropping'}
              aria-label="拧动扭蛋机发条"
              className="group relative flex h-16 w-16 items-center justify-center rounded-full border-2 border-amber-200/70 bg-gradient-to-br from-[#FFF2BF] via-[#F2B857] to-[#B06C20] shadow-[0_0_26px_rgba(255,216,117,0.42)] transition hover:scale-105 active:scale-95 disabled:opacity-75"
            >
              <motion.div
                animate={{ rotate: crankDeg }}
                transition={{ duration: 0.62, ease: [0.34, 1.4, 0.64, 1] }}
                className="flex h-11 w-4 items-center justify-center rounded-full border border-amber-900/35 bg-gradient-to-b from-[#FFF7DA] to-[#D99130] shadow-inner"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-[#7A3F14]" />
              </motion.div>
            </button>

            <span className="mt-2 text-[0.66rem] font-medium tracking-wider text-amber-100/90">
              {phase === 'spinning'
                ? '扭蛋滚落中…'
                : phase === 'dropping'
                  ? '咔哒！出球啦 ✨'
                  : '轻点发条 · 扭出 2027 好运'}
            </span>

            {/* 出球口 + 掉落扭蛋动画 */}
            <div className="relative mt-2.5 flex h-11 w-20 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-black/55 shadow-inner">
              <AnimatePresence>
                {phase === 'dropping' ? (
                  <motion.div
                    key="falling-capsule"
                    initial={{ y: -36, rotate: -40, scale: 0.7 }}
                    animate={{ y: 2, rotate: 20, scale: 1 }}
                    exit={{ scale: 1.5, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 16 }}
                    className="h-8 w-8 overflow-hidden rounded-full border border-white/60 shadow-[0_0_18px_rgba(255,216,117,0.75)]"
                  >
                    <div className="h-1/2 bg-[#FFD875]" />
                    <div className="h-1/2 bg-[#FF8EC7]" />
                  </motion.div>
                ) : (
                  <span className="text-[0.6rem] tracking-widest text-slate-500">OUT</span>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* 运势揭晓卡片 */}
        <div className="w-full">
          <AnimatePresence mode="wait">
            {activeFortune && rarityInfo ? (
              <motion.div
                key={activeFortune.id}
                initial={{ opacity: 0, y: 18, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                className={`rounded-[1.5rem] border bg-[#0E1028]/88 p-4 backdrop-blur-2xl ${rarityInfo.glow}`}
                style={{ borderColor: `${activeFortune.accentColor}66` }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.64rem] font-semibold ${rarityInfo.badge}`}
                  >
                    <Star className="h-3 w-3" />
                    {rarityInfo.label}
                  </span>
                  <span className="text-[0.66rem] text-slate-300">
                    幸运小物：{activeFortune.luckyItem}
                  </span>
                </div>

                <h2
                  className="mt-2.5 text-lg font-bold tracking-wide"
                  style={{ color: activeFortune.accentColor }}
                >
                  「{activeFortune.title}」
                </h2>

                <p className="mt-1.5 text-[0.8rem] leading-6 text-slate-100/95">
                  {activeFortune.poem}
                </p>

                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={handleTwist}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/18 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/18 active:scale-95"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    再扭一颗
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.button
                key="gacha-cta-btn"
                type="button"
                onClick={handleTwist}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-amber-200/45 bg-gradient-to-r from-[#A5316A]/90 via-[#D65A98]/88 to-[#DEA047]/90 py-3 text-sm font-semibold tracking-wide text-white shadow-[0_12px_32px_rgba(255,126,179,0.32)] transition hover:brightness-110 active:scale-[0.98]"
              >
                <Sparkles className="h-4 w-4" />
                <span>拧动发条 · 抽取 2027 运势扭蛋</span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>
    </TheaterShell>
  );
}
