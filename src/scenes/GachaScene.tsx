/**
 * 🎰 3D 星穹天球仪扭蛋圣殿交互层 v2（叠加于 `GachaStage3D` 上方）。
 *
 * - 极简零文字干扰舞台：彻底清空底部冗余提示小字与突兀圆形按键，将 100% 视野留给 3D 巨型水晶天球仪与星穹大殿；
 * - 右侧实体质感机械下拉杆（`TactileLeverControl`）：红金宝石握柄 + 向下流光脉冲箭头纯视觉引导，下拉 1:1 同步驱动 3D 机身拉杆与棘轮音效（支持半拉弹簧回弹 & 轻点自动顺滑下拉）；
 * - 待机自由赏机手势：在水晶球区域左右轻滑可小角度环绕欣赏 30 颗彩蛋与黄铜咬合齿轮，轻拍玻璃触发星风冲击洗牌；
 * - 掰裂开奖 + 3D 微倾全息镭射收藏卡（支持高清 PNG 导出）+ SQLite 持久化盲盒图鉴柜与 10/10 隐藏终极签。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toPng } from 'html-to-image';
import {
  ChevronDown,
  Crown,
  Download,
  Grid2X2,
  Lock,
  Move,
  RotateCcw,
  RotateCw,
  Star,
  X,
} from 'lucide-react';
import {
  playEnvelopeSliceTickSfx,
  playGachaCoinDropSfx,
  playGachaGlassKnockSfx,
  playGachaLeverLockSfx,
  playGachaLeverSnapBackSfx,
  playGachaRatchetTickSfx,
  playGachaRevealSfx,
} from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore } from '../state/useIslandStore';
import {
  GRAND_HIDDEN_FORTUNE,
  enrichFortune,
  useGachaTheaterStore,
} from './gachaTheaterStore';
import type { ExtendedFortune } from './gachaTheaterStore';

const LEVER_TRAVEL_PX = 128;
const LEVER_LOCK_THRESHOLD = 0.9;
const SHELL_PULL_THRESHOLD_PX = 68;

const RARITY_META: Record<
  ExtendedFortune['rarity'],
  {
    label: string;
    cardBg: string;
    borderClass: string;
    badgeClass: string;
    titleClass: string;
    bodyClass: string;
    metaClass: string;
  }
> = {
  SSR: {
    label: 'SSR · 欧皇限定',
    cardBg:
      'bg-[linear-gradient(155deg,#12142A_0%,#25193B_44%,#0E1022_100%)] text-amber-50',
    borderClass:
      'border-amber-300/75 shadow-[0_26px_74px_rgba(0,0,0,0.74),0_0_48px_rgba(255,212,110,0.38)]',
    badgeClass: 'border-amber-200/75 bg-amber-300/22 text-amber-100',
    titleClass:
      'bg-gradient-to-r from-[#FFF6CC] via-[#FFD478] to-[#98ECFF] bg-clip-text text-transparent',
    bodyClass: 'text-amber-50/95',
    metaClass: 'text-amber-200/85',
  },
  SR: {
    label: 'SR · 好运加倍',
    cardBg:
      'bg-[linear-gradient(155deg,#16153E_0%,#2A1B56_48%,#100E2E_100%)] text-fuchsia-50',
    borderClass:
      'border-fuchsia-300/60 shadow-[0_24px_68px_rgba(0,0,0,0.68),0_0_38px_rgba(196,136,255,0.3)]',
    badgeClass: 'border-fuchsia-200/60 bg-fuchsia-400/22 text-fuchsia-100',
    titleClass: 'text-fuchsia-100',
    bodyClass: 'text-slate-100/95',
    metaClass: 'text-fuchsia-200/80',
  },
  R: {
    label: 'R · 日常小确幸',
    cardBg:
      'bg-[linear-gradient(158deg,#FFFDF7_0%,#F6EFE0_54%,#E8F5F3_100%)] text-[#2C2420]',
    borderClass:
      'border-[#D9BA82]/85 shadow-[0_24px_64px_rgba(0,0,0,0.62),0_0_32px_rgba(124,231,207,0.24)]',
    badgeClass: 'border-teal-700/35 bg-teal-600/12 text-teal-900',
    titleClass: 'text-[#28326B]',
    bodyClass: 'text-[#3D2E28]',
    metaClass: 'text-[#7A5E42]',
  },
};

/* ------------------------------------------------------------------ */
/* 右侧实体质感机械下拉杆（纯视觉引导，无冗余小字，下拉/轻点皆可触发）      */
/* ------------------------------------------------------------------ */

function TactileLeverControl({
  onTrigger,
}: {
  onTrigger: () => void;
}) {
  const crankProgress = useGachaTheaterStore((s) => s.crankProgress);
  const setCrankProgress = useGachaTheaterStore((s) => s.setCrankProgress);
  const setStage = useGachaTheaterStore((s) => s.setStage);
  const triggerLeverBounce = useGachaTheaterStore((s) => s.triggerLeverBounce);

  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const lockedRef = useRef(false);
  const autoAnimRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const lastTickRef = useRef(0);

  const cancelAutoAnim = useCallback(() => {
    if (autoAnimRef.current !== null) {
      window.cancelAnimationFrame(autoAnimRef.current);
      autoAnimRef.current = null;
    }
  }, []);

  useEffect(() => cancelAutoAnim, [cancelAutoAnim]);

  const completePull = useCallback(() => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    draggingRef.current = false;
    setCrankProgress(1);
    playGachaLeverLockSfx();
    onTrigger();
  }, [onTrigger, setCrankProgress]);

  const runSmoothAutoPull = useCallback(() => {
    if (lockedRef.current) return;
    cancelAutoAnim();
    setStage('cranking');
    const started = performance.now();
    const duration = 400;
    lastTickRef.current = 0;

    const step = (now: number) => {
      const u = Math.min(1, (now - started) / duration);
      // 先快后紧绷的机械阻力曲线
      const p = 1 - Math.pow(1 - u, 2.2);
      setCrankProgress(p);

      const tick = Math.floor(p * 6);
      if (tick > lastTickRef.current) {
        lastTickRef.current = tick;
        playGachaRatchetTickSfx(p);
      }

      if (u < 1) {
        autoAnimRef.current = window.requestAnimationFrame(step);
      } else {
        autoAnimRef.current = null;
        completePull();
      }
    };
    autoAnimRef.current = window.requestAnimationFrame(step);
  }, [cancelAutoAnim, completePull, setCrankProgress, setStage]);

  const knobTopPx = crankProgress * LEVER_TRAVEL_PX;
  const fillPercent = Math.round(crankProgress * 100);

  return (
    <motion.div
      key="tactile-lever-dock"
      initial={{ opacity: 0, x: 26, scale: 0.92 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.9 }}
      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      className="pointer-events-auto fixed right-3 top-[58%] z-40 -translate-y-1/2 select-none"
    >
      <div
        data-testid="gacha-lever-drag"
        role="slider"
        aria-label="向下拉动机械拉杆扭蛋"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={fillPercent}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            runSmoothAutoPull();
          }
        }}
        onPointerDown={(e) => {
          if (lockedRef.current) return;
          cancelAutoAnim();
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          movedRef.current = false;
          startYRef.current = e.clientY;
          lastTickRef.current = 0;
          setStage('cranking');
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || lockedRef.current) return;
          const dy = e.clientY - startYRef.current;
          if (Math.abs(dy) > 6) movedRef.current = true;
          const p = Math.max(0, Math.min(1, dy / LEVER_TRAVEL_PX));
          setCrankProgress(p);

          const tick = Math.floor(p * 7);
          if (tick > lastTickRef.current) {
            lastTickRef.current = tick;
            playGachaRatchetTickSfx(p);
          }

          if (p >= LEVER_LOCK_THRESHOLD) {
            completePull();
          }
        }}
        onPointerUp={() => {
          if (lockedRef.current) return;
          const wasMoved = movedRef.current;
          const currentP = useGachaTheaterStore.getState().crankProgress;
          draggingRef.current = false;

          // 单指轻点拉杆 → 自动顺滑下拉到底触发，零学习门槛！
          if (!wasMoved && currentP < 0.12) {
            runSmoothAutoPull();
            return;
          }

          // 半途松手 → 弹簧回弹 + 球内彩蛋俏皮轻震！
          setCrankProgress(0);
          setStage('idle');
          if (currentP > 0.14) {
            playGachaLeverSnapBackSfx();
            triggerLeverBounce();
          }
        }}
        onPointerCancel={() => {
          if (lockedRef.current) return;
          draggingRef.current = false;
          setCrankProgress(0);
          setStage('idle');
        }}
        className="relative flex h-[196px] w-[54px] cursor-grab touch-none flex-col items-center rounded-full border border-amber-200/45 bg-[linear-gradient(180deg,rgba(14,18,46,0.78)_0%,rgba(22,26,64,0.86)_52%,rgba(12,15,38,0.88)_100%)] p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.62),0_0_26px_rgba(255,216,128,0.22),inset_0_1px_1px_rgba(255,244,206,0.35)] backdrop-blur-2xl active:cursor-grabbing"
      >
        {/* 内部精密黄铜滑槽导轨 */}
        <div className="relative h-full w-3.5 overflow-hidden rounded-full border border-amber-200/25 bg-black/55 shadow-[inset_0_2px_8px_rgba(0,0,0,0.85)]">
          {/* 动态能量充能光柱（随下拉实时延伸变亮） */}
          <div
            style={{ height: `${Math.max(10, fillPercent)}%` }}
            className="w-full rounded-full bg-gradient-to-b from-[#FFE8A2] via-[#FF9E6D] to-[#FF5E93] opacity-90 transition-[height] duration-75"
          />

          {/* 滑槽刻度线 */}
          <div className="pointer-events-none absolute inset-x-0 top-[24%] h-px bg-amber-100/25" />
          <div className="pointer-events-none absolute inset-x-0 top-[48%] h-px bg-amber-100/25" />
          <div className="pointer-events-none absolute inset-x-0 top-[72%] h-px bg-amber-100/25" />
        </div>

        {/* 底部纯视觉向下流光脉冲箭头（零文字直觉引导：一眼看懂往下拉！） */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-3.5 flex flex-col items-center -space-y-1.5 transition-opacity duration-200 ${
            crankProgress > 0.52 ? 'opacity-0' : 'opacity-90'
          }`}
        >
          {[0, 1, 2].map((i) => (
            <motion.span
              key={`lever-chevron-${i}`}
              animate={{ opacity: [0.18, 0.95, 0.18], y: [0, 3, 0] }}
              transition={{
                duration: 1.35,
                repeat: Infinity,
                delay: i * 0.22,
                ease: 'easeInOut',
              }}
              className="text-amber-200 drop-shadow-[0_0_6px_rgba(255,220,130,0.8)]"
            >
              <ChevronDown className="h-3.5 w-3.5 stroke-[2.5]" />
            </motion.span>
          ))}
        </div>

        {/* 实体 3D 质感红金水晶拉杆球柄（跟手顺滑下压） */}
        <motion.div
          animate={{ y: knobTopPx }}
          transition={
            crankProgress === 0
              ? { type: 'spring', stiffness: 360, damping: 18 }
              : { duration: 0.04, ease: 'linear' }
          }
          className="pointer-events-none absolute top-1.5 flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#FFF1BE]/90 bg-[radial-gradient(circle_at_32%_28%,#FFF7DC_0%,#FF9098_28%,#E03E78_68%,#6D1438_100%)] shadow-[0_8px_20px_rgba(0,0,0,0.58),0_0_22px_rgba(255,132,168,0.68),inset_0_-3px_6px_rgba(74,10,36,0.6)]"
        >
          {/* 顶部高光晶体反光点 */}
          <span className="absolute left-2.5 top-1.5 h-2.5 w-3.5 -rotate-18 rounded-full bg-white/60 blur-[1px]" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-100/90 shadow-[0_0_10px_#FFF4C4]" />
        </motion.div>
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* 待机 3D 轻滑赏机 + 轻拍水晶球震跳透明手势层                             */
/* ------------------------------------------------------------------ */

function DomeInspectSurface() {
  const setOrbitYaw = useGachaTheaterStore((s) => s.setOrbitYaw);
  const triggerDomeKnock = useGachaTheaterStore((s) => s.triggerDomeKnock);

  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const startXRef = useRef(0);

  return (
    <div
      data-testid="gacha-dome-inspect"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        draggingRef.current = true;
        movedRef.current = false;
        startXRef.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        const dx = e.clientX - startXRef.current;
        if (Math.abs(dx) > 8) movedRef.current = true;
        if (movedRef.current) {
          setOrbitYaw((dx / 180) * 0.58);
        }
      }}
      onPointerUp={() => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        setOrbitYaw(0);
        if (!movedRef.current) {
          playGachaGlassKnockSfx();
          triggerDomeKnock();
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
        setOrbitYaw(0);
      }}
      aria-label="左右轻滑欣赏 3D 水晶扭蛋机，轻点拍动水晶球"
      className="pointer-events-auto fixed bottom-6 left-0 right-[72px] top-16 z-30 cursor-grab touch-none select-none active:cursor-grabbing"
    />
  );
}

/* ------------------------------------------------------------------ */
/* 第二步：按住 3D 英雄水晶扭蛋向任意方向拉裂开壳                           */
/* ------------------------------------------------------------------ */

function DragCapsulePopOverlay({
  isGold,
  onPop,
}: {
  isGold: boolean;
  onPop: () => void;
}) {
  const setShellPullProgress = useGachaTheaterStore((s) => s.setShellPullProgress);
  const [drag, setDrag] = useState({
    active: false,
    startX: 0,
    startY: 0,
    curX: 0,
    curY: 0,
    progress: 0,
  });
  const firedRef = useRef(false);
  const lastTickRef = useRef(0);

  useEffect(() => {
    return () => setShellPullProgress(0);
  }, [setShellPullProgress]);

  const strokeColor = isGold ? '#FFE694' : '#96EFFF';

  return (
    <div
      data-testid="gacha-shell-drag"
      onPointerDown={(e) => {
        if (firedRef.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        lastTickRef.current = 0;
        setDrag({
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          curX: e.clientX,
          curY: e.clientY,
          progress: 0,
        });
      }}
      onPointerMove={(e) => {
        if (!drag.active || firedRef.current) return;
        const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
        const p = Math.max(0, Math.min(1, dist / SHELL_PULL_THRESHOLD_PX));
        setShellPullProgress(p);

        if (Math.abs(p - lastTickRef.current) >= 0.16) {
          lastTickRef.current = p;
          playEnvelopeSliceTickSfx(p);
        }

        if (p >= 1) {
          firedRef.current = true;
          setDrag((prev) => ({ ...prev, active: false, progress: 1 }));
          onPop();
          return;
        }
        setDrag((prev) => ({ ...prev, curX: e.clientX, curY: e.clientY, progress: p }));
      }}
      onPointerUp={() => {
        if (firedRef.current) return;
        setShellPullProgress(0);
        setDrag((prev) => ({ ...prev, active: false, progress: 0 }));
      }}
      onPointerCancel={() => {
        if (firedRef.current) return;
        setShellPullProgress(0);
        setDrag((prev) => ({ ...prev, active: false, progress: 0 }));
      }}
      aria-label="按住 3D 水晶扭蛋向任意方向拉裂开壳"
      className="pointer-events-auto fixed inset-x-0 bottom-20 top-16 z-30 cursor-grab touch-none select-none active:cursor-grabbing"
    >
      {drag.active ? (
        <svg className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true">
          <circle
            cx={drag.startX}
            cy={drag.startY}
            r={18 + drag.progress * 26}
            fill="none"
            stroke={strokeColor}
            strokeWidth={1.8 + drag.progress * 1.4}
            strokeDasharray="6 6"
            opacity={0.5 + drag.progress * 0.5}
          />
          <line
            x1={drag.startX}
            y1={drag.startY}
            x2={drag.curX}
            y2={drag.curY}
            stroke={strokeColor}
            strokeWidth={2.2 + drag.progress * 2.2}
            strokeLinecap="round"
          />
          <circle
            cx={drag.curX}
            cy={drag.curY}
            r={8 + drag.progress * 6}
            fill={strokeColor}
            stroke="#FFFFFF"
            strokeWidth={1.5}
            opacity={0.9}
          />
        </svg>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 第三步：3D 微倾全息镭射运势收藏卡（支持一键导出高清 PNG 分享图）        */
/* ------------------------------------------------------------------ */

function HolographicFortuneCard({
  fortune,
  onSpinAgain,
  onOpenCollection,
}: {
  fortune: ExtendedFortune;
  onSpinAgain: () => void;
  onOpenCollection: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 30 });
  const [saving, setSaving] = useState(false);
  const [saveTip, setSaveTip] = useState<string | null>(null);

  const meta = RARITY_META[fortune.rarity];
  const isSsr = fortune.rarity === 'SSR';

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    setTilt({
      rx: (0.5 - ny) * 9,
      ry: (nx - 0.5) * 9,
      sx: nx * 100,
      sy: ny * 100,
    });
  };

  const handleExportPng = async () => {
    if (!cardRef.current || saving) return;
    setSaving(true);
    try {
      const dataUrl = await toPng(cardRef.current, { pixelRatio: 2, cacheBust: true });
      const a = document.createElement('a');
      a.download = `2027星愿运势-${fortune.title}.png`;
      a.href = dataUrl;
      a.click();
      setSaveTip('✨ 高清签卡已保存！');
      window.setTimeout(() => setSaveTip(null), 2600);
    } catch {
      setSaveTip('导出失败，可直接截屏保存~');
      window.setTimeout(() => setSaveTip(null), 2600);
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      key={`holo-card-${fortune.id}`}
      initial={{ opacity: 0, y: 90, scale: 0.52, rotateX: 24 }}
      animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
      exit={{ opacity: 0, y: 60, scale: 0.7 }}
      transition={{ type: 'spring', stiffness: 220, damping: 21 }}
      style={{ perspective: 1200 }}
      className="pointer-events-auto relative mx-auto flex w-full max-w-[390px] flex-col items-center gap-3"
    >
      <motion.div
        ref={cardRef}
        onPointerMove={handleMove}
        onPointerLeave={() => setTilt({ rx: 0, ry: 0, sx: 50, sy: 30 })}
        animate={{ rotateX: tilt.rx, rotateY: tilt.ry }}
        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
        className={`relative w-full overflow-hidden rounded-[1.55rem] border p-5 ${meta.cardBg} ${meta.borderClass}`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 mix-blend-screen transition-opacity duration-200"
          style={{
            background: isSsr
              ? `radial-gradient(circle 220px at ${tilt.sx}% ${tilt.sy}%, rgba(255,232,148,0.44), rgba(124,238,255,0.22) 40%, rgba(255,136,216,0.16) 66%, transparent 78%)`
              : `radial-gradient(circle 200px at ${tilt.sx}% ${tilt.sy}%, rgba(255,255,255,0.28), transparent 72%)`,
          }}
        />

        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-2.5 rounded-[1.1rem] border ${
            fortune.rarity === 'R' ? 'border-[#C89444]/40' : 'border-amber-200/32'
          }`}
        />

        <div className="relative z-20">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.65rem] font-semibold tracking-wider ${meta.badgeClass}`}
            >
              {fortune.isHiddenGrand ? (
                <Crown className="h-3 w-3 text-amber-200" />
              ) : (
                <Star className="h-3 w-3" />
              )}
              {fortune.isHiddenGrand ? 'SSR+ · 全收集隐藏终极签' : meta.label}
            </span>

            <span className={`font-mono text-[0.66rem] tracking-widest ${meta.metaClass}`}>
              {'★'.repeat(fortune.stars)}
              {'☆'.repeat(5 - fortune.stars)}
            </span>
          </div>

          <div className="mt-4 text-center">
            <p className={`text-[0.6rem] uppercase tracking-[0.28em] ${meta.metaClass}`}>
              2027 Celestial Fortune · To {giftConfig.recipient.nickname}
            </p>
            <h2 className={`mt-1.5 font-serif text-2xl font-bold tracking-wider ${meta.titleClass}`}>
              「{fortune.title}」
            </h2>
            <p className={`mt-3 text-[0.84rem] leading-7 tracking-wide ${meta.bodyClass}`}>
              {fortune.poem}
            </p>
          </div>

          <div
            className={`mt-4 grid grid-cols-2 gap-2 rounded-2xl border p-2.5 text-[0.7rem] leading-5 ${
              fortune.rarity === 'R'
                ? 'border-[#C89444]/35 bg-white/60 text-[#4A3228]'
                : 'border-white/12 bg-black/28 text-slate-100/92'
            }`}
          >
            <div>
              <span className="inline-block rounded bg-emerald-500/20 px-1.5 py-0.5 text-[0.6rem] font-bold text-emerald-300">
                宜
              </span>
              <p className="mt-1">{fortune.dos}</p>
            </div>
            <div className="border-l border-white/10 pl-2">
              <span className="inline-block rounded bg-rose-500/20 px-1.5 py-0.5 text-[0.6rem] font-bold text-rose-300">
                忌
              </span>
              <p className="mt-1">{fortune.donts}</p>
            </div>
          </div>

          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/12 pt-3 text-[0.68rem]">
            <span className={meta.metaClass}>🎁 幸运小物：{fortune.luckyItem}</span>
            <span className={`font-mono text-[0.6rem] opacity-75 ${meta.metaClass}`}>
              2027 · 星穹扭蛋圣殿
            </span>
          </div>
        </div>
      </motion.div>

      {saveTip ? (
        <p className="rounded-full border border-amber-200/40 bg-black/68 px-3.5 py-1 text-[0.68rem] text-amber-100 backdrop-blur-xl">
          {saveTip}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onSpinAgain}
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/55 bg-gradient-to-r from-[#2A3B8E]/92 via-[#7C347E]/92 to-[#D8943A]/92 px-4 py-2 text-xs font-semibold text-white shadow-[0_10px_28px_rgba(255,188,120,0.34)] backdrop-blur-xl transition hover:brightness-110 active:scale-95"
        >
          <RotateCw className="h-3.5 w-3.5" />
          <span>再拉一次</span>
        </button>

        <button
          type="button"
          onClick={handleExportPng}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/52 px-3.5 py-2 text-xs font-medium text-amber-100 backdrop-blur-xl transition hover:bg-black/72 active:scale-95 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{saving ? '生成中…' : '保存签卡图'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenCollection}
          className="inline-flex items-center gap-1 rounded-full border border-white/18 bg-black/48 px-3.5 py-2 text-xs font-medium text-slate-200 backdrop-blur-xl transition hover:bg-black/68 hover:text-white active:scale-95"
        >
          <Grid2X2 className="h-3.5 w-3.5" />
          <span>图鉴</span>
        </button>
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* 主交互组件                                                           */
/* ------------------------------------------------------------------ */

export default function GachaScene() {
  const exitScene = useIslandStore((s) => s.exitScene);
  const setSceneTransitioning = useIslandStore((s) => s.setSceneTransitioning);

  const stage = useGachaTheaterStore((s) => s.stage);
  const shellPullProgress = useGachaTheaterStore((s) => s.shellPullProgress);
  const activeFortune = useGachaTheaterStore((s) => s.activeFortune);
  const ssrUpgraded = useGachaTheaterStore((s) => s.ssrUpgraded);
  const collectedIds = useGachaTheaterStore((s) => s.collectedIds);
  const grandUnlocked = useGachaTheaterStore((s) => s.grandUnlocked);
  const justUnlockedGrand = useGachaTheaterStore((s) => s.justUnlockedGrand);

  const resetForEnter = useGachaTheaterStore((s) => s.resetForEnter);
  const triggerReplay = useGachaTheaterStore((s) => s.triggerReplay);
  const commitSpinAndDispense = useGachaTheaterStore((s) => s.commitSpinAndDispense);
  const triggerShellPop = useGachaTheaterStore((s) => s.triggerShellPop);
  const setStage = useGachaTheaterStore((s) => s.setStage);
  const openCollectionFortune = useGachaTheaterStore((s) => s.openCollectionFortune);
  const dismissGrandBanner = useGachaTheaterStore((s) => s.dismissGrandBanner);
  const resetForNextSpin = useGachaTheaterStore((s) => s.resetForNextSpin);

  const [showCollection, setShowCollection] = useState(false);
  const exitingRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    resetForEnter();
    playGachaCoinDropSfx();
    return clearTimers;
  }, [resetForEnter, clearTimers]);

  const handleExit = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    clearTimers();
    setSceneTransitioning(true);
    window.setTimeout(() => {
      exitScene();
      exitingRef.current = false;
    }, 220);
  }, [clearTimers, exitScene, setSceneTransitioning]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showCollection) setShowCollection(false);
        else handleExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit, showCollection]);

  const handleLeverTrigger = useCallback(() => {
    commitSpinAndDispense();
  }, [commitSpinAndDispense]);

  const handleShellPop = () => {
    const isSsr = activeFortune?.rarity === 'SSR';
    playGachaRevealSfx(Boolean(isSsr));
    triggerShellPop();
    const id = window.setTimeout(() => {
      setStage('revealed');
    }, 780);
    timersRef.current.push(id);
  };

  const allEnrichedFortunes = useMemo(
    () => giftConfig.fortunes.map((f) => enrichFortune(f)),
    [],
  );

  return (
    <section
      aria-label="星穹天球仪扭蛋圣殿 3D 剧场"
      className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between overflow-hidden text-slate-100"
    >
      {/* 顶部极简透明栏（右侧预留全局声音开关安全距） */}
      <header className="pointer-events-none relative z-40 flex items-center justify-between gap-2 pb-2 pl-4 pr-[4.25rem] pt-[max(0.95rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={handleExit}
          className="pointer-events-auto inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/15 bg-black/38 px-3.5 py-2 text-xs font-medium tracking-wide text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl transition hover:border-white/30 hover:bg-black/55 active:scale-95"
        >
          <span aria-hidden="true">←</span>
          <span>返回果冻星岛</span>
        </button>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowCollection((prev) => !prev)}
            data-testid="gacha-collection-btn"
            className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-medium backdrop-blur-xl transition active:scale-95 ${
              showCollection
                ? 'border-amber-200/60 bg-amber-300/24 text-amber-100'
                : 'border-white/15 bg-black/38 text-slate-100 hover:bg-black/55'
            }`}
          >
            <Grid2X2 className="h-3.5 w-3.5 text-amber-200" />
            <span>
              图鉴 {collectedIds.length}/{giftConfig.fortunes.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              clearTimers();
              setShowCollection(false);
              triggerReplay();
              playGachaCoinDropSfx();
            }}
            aria-label="重播星穹开场"
            title="重播开场"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/38 text-slate-100 backdrop-blur-xl transition hover:bg-black/55 active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* 集齐 10/10 解锁终极隐藏签庆祝条 */}
      <div className="pointer-events-none relative z-40 flex justify-center px-4">
        <AnimatePresence>
          {justUnlockedGrand ? (
            <motion.div
              key="grand-unlock-banner"
              initial={{ opacity: 0, y: -12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              className="pointer-events-auto flex items-center gap-2 rounded-full border border-amber-200/65 bg-gradient-to-r from-[#24286A]/92 via-[#642C68]/92 to-[#8C5A1E]/92 px-4 py-1.5 text-xs text-amber-100 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-xl"
            >
              <Crown className="h-3.5 w-3.5 text-amber-200" />
              <span>10/10 全图鉴达成！终极隐藏签已解锁</span>
              <button
                type="button"
                onClick={() => {
                  dismissGrandBanner();
                  openCollectionFortune(GRAND_HIDDEN_FORTUNE);
                }}
                className="rounded-full bg-amber-200 px-2.5 py-0.5 text-[0.68rem] font-bold text-[#28143C]"
              >
                拆阅
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {/* 待机态：自由轻滑赏机 + 右侧实体机械拉杆（底部零冗余文字！） */}
      {stage === 'idle' && !showCollection ? <DomeInspectSurface /> : null}
      <AnimatePresence>
        {(stage === 'idle' || stage === 'cranking') && !showCollection ? (
          <TactileLeverControl onTrigger={handleLeverTrigger} />
        ) : null}
      </AnimatePresence>

      {/* 动态聚焦层（仅在开蛋悬停或全息卡片展开时出现） */}
      <div
        className={`pointer-events-none relative z-40 flex flex-1 flex-col px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] ${
          stage === 'revealed' ? 'justify-center pb-5' : 'justify-end'
        }`}
      >
        <AnimatePresence mode="wait">
          {/* 英雄水晶扭蛋飞抵镜头正中 → 滑动掰裂 */}
          {stage === 'capsule_ready' ? (
            <motion.div
              key="gacha-capsule-ready"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="pointer-events-auto mx-auto flex flex-col items-center gap-2 pb-1"
            >
              <DragCapsulePopOverlay
                isGold={activeFortune?.rarity === 'SSR'}
                onPop={handleShellPop}
              />
              {ssrUpgraded ? (
                <motion.span
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="rounded-full border border-amber-200/80 bg-gradient-to-r from-[#8C5210]/92 to-[#2E4898]/92 px-3.5 py-1 text-[0.68rem] font-bold tracking-widest text-amber-100 shadow-[0_0_26px_rgba(255,216,118,0.62)]"
                >
                  🌟 SSR 金光反转！
                </motion.span>
              ) : null}
              <div className="pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-amber-200/40 bg-black/52 px-4 py-1.5 text-xs font-medium tracking-widest text-amber-100 backdrop-blur-xl">
                <Move className="h-3.5 w-3.5 text-amber-200" />
                <span>
                  {shellPullProgress > 0.05
                    ? `${Math.round(shellPullProgress * 100)}%`
                    : '滑开扭蛋'}
                </span>
              </div>
            </motion.div>
          ) : null}

          {/* 3D 全息镭射运势收藏卡 */}
          {stage === 'revealed' && activeFortune ? (
            <HolographicFortuneCard
              fortune={activeFortune}
              onSpinAgain={resetForNextSpin}
              onOpenCollection={() => setShowCollection(true)}
            />
          ) : null}
        </AnimatePresence>
      </div>

      {/* 盲盒图鉴展示柜抽屉（SQLite 永久保存） */}
      <AnimatePresence>
        {showCollection ? (
          <motion.div
            key="gacha-collection-drawer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowCollection(false)}
            className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/62 px-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-[1.6rem] border border-amber-200/35 bg-[#0F1330]/95 p-5 shadow-[0_28px_72px_rgba(0,0,0,0.72)]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <p className="text-[0.6rem] uppercase tracking-[0.26em] text-amber-200/75">
                    2027 Celestial Collection · SQLite Synced
                  </p>
                  <h2 className="mt-0.5 text-base font-bold text-white">
                    星愿扭蛋图鉴柜 ({collectedIds.length}/{giftConfig.fortunes.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCollection(false)}
                  aria-label="关闭图鉴柜"
                  className="rounded-full p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 grid flex-1 grid-cols-2 gap-2 overflow-y-auto pr-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {allEnrichedFortunes.map((f) => {
                  const owned = collectedIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      disabled={!owned}
                      onClick={() => {
                        setShowCollection(false);
                        openCollectionFortune(f);
                      }}
                      className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                        owned
                          ? 'border-amber-200/35 bg-white/[0.07] hover:bg-white/[0.12] active:scale-[0.98]'
                          : 'cursor-default border-white/8 bg-white/[0.02] opacity-55'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span
                          className="rounded-full px-2 py-0.5 text-[0.58rem] font-bold"
                          style={{
                            backgroundColor: owned ? `${f.accentColor}28` : 'rgba(255,255,255,0.08)',
                            color: owned ? f.accentColor : '#94A3B8',
                          }}
                        >
                          {f.rarity}
                        </span>
                        {!owned ? <Lock className="h-3 w-3 text-slate-500" /> : null}
                      </div>
                      <p className="mt-2 text-xs font-semibold text-white">
                        {owned ? `「${f.title}」` : '？？？未解锁'}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[0.64rem] text-slate-300/75">
                        {owned ? f.luckyItem : '下拉机械拉杆解锁'}
                      </p>
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={!grandUnlocked}
                  onClick={() => {
                    setShowCollection(false);
                    openCollectionFortune(GRAND_HIDDEN_FORTUNE);
                  }}
                  className={`col-span-2 flex items-center justify-between rounded-2xl border p-3 text-left transition ${
                    grandUnlocked
                      ? 'border-amber-300/70 bg-gradient-to-r from-amber-300/20 via-sky-400/18 to-indigo-400/20 hover:brightness-110'
                      : 'cursor-default border-dashed border-amber-200/25 bg-white/[0.02] opacity-65'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[0.62rem] font-bold text-amber-200">
                      <Crown className="h-3.5 w-3.5" />
                      <span>SSR+ 终极隐藏签</span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-white">
                      {grandUnlocked ? `「${GRAND_HIDDEN_FORTUNE.title}」` : '集齐 10/10 全部运势自动解锁'}
                    </p>
                  </div>
                  {grandUnlocked ? (
                    <span className="rounded-full bg-amber-200 px-3 py-1 text-[0.66rem] font-bold text-[#28143C]">
                      查看
                    </span>
                  ) : (
                    <Lock className="h-4 w-4 text-amber-200/50" />
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
