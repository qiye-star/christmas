/**
 * 🎰 3D 圣诞星愿扭蛋工坊交互层（叠加于 `GachaStage3D` 上方）。
 *
 * - 开场 2.65s：观赏 3D「2027 星愿金币」抛入投币口点亮跑马灯与 22 颗物理彩蛋；
 * - 第一步（拧发条）：按住底部星愿发条轮盘顺时针旋转 / 向右拖满一圈，3D 黄铜发条 1:1 跟手旋转 + 22 颗彩蛋旋涡翻滚 + 齿轮咔哒声；
 * - 第二步（掰蛋壳）：3D 扭蛋飞至镜头正中（SSR 触发彩虹金光反转升级！）→ 按住蛋壳任意方向拉扯 ≥ 72px 掰裂弹飞 + 140 粒星尘彩带大爆发；
 * - 第三步（全息镭射签卡）：3D 微倾全息镭射收藏卡（含 2027 宜/忌、幸运小物、`html-to-image` 一键存高清图）+ SQLite 持久化盲盒图鉴柜与 10/10 隐藏终极签！
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toPng } from 'html-to-image';
import {
  Crown,
  Download,
  Grid2X2,
  Lock,
  Move,
  RotateCcw,
  RotateCw,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  playEnvelopeSliceTickSfx,
  playGachaCoinDropSfx,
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

const CRANK_DRAG_DISTANCE_PX = 148;
const SHELL_PULL_THRESHOLD_PX = 72;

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
      'bg-[linear-gradient(155deg,#1A1328_0%,#2B1A33_44%,#140D20_100%)] text-amber-50',
    borderClass: 'border-amber-300/75 shadow-[0_26px_74px_rgba(0,0,0,0.72),0_0_46px_rgba(255,212,110,0.34)]',
    badgeClass: 'border-amber-200/75 bg-amber-300/22 text-amber-100',
    titleClass: 'bg-gradient-to-r from-[#FFF6CC] via-[#FFD478] to-[#FFAED8] bg-clip-text text-transparent',
    bodyClass: 'text-amber-50/95',
    metaClass: 'text-amber-200/85',
  },
  SR: {
    label: 'SR · 好运加倍',
    cardBg:
      'bg-[linear-gradient(155deg,#1C1542_0%,#2E1D58_48%,#130F32_100%)] text-fuchsia-50',
    borderClass: 'border-fuchsia-300/60 shadow-[0_24px_68px_rgba(0,0,0,0.68),0_0_38px_rgba(196,136,255,0.28)]',
    badgeClass: 'border-fuchsia-200/60 bg-fuchsia-400/22 text-fuchsia-100',
    titleClass: 'text-fuchsia-100',
    bodyClass: 'text-slate-100/95',
    metaClass: 'text-fuchsia-200/80',
  },
  R: {
    label: 'R · 日常小确幸',
    cardBg:
      'bg-[linear-gradient(158deg,#FFFDF7_0%,#F6EFE0_54%,#E8F5EE_100%)] text-[#2C2420]',
    borderClass: 'border-[#D9BA82]/85 shadow-[0_24px_64px_rgba(0,0,0,0.62),0_0_32px_rgba(124,231,207,0.24)]',
    badgeClass: 'border-teal-700/35 bg-teal-600/12 text-teal-900',
    titleClass: 'text-[#6A1D3D]',
    bodyClass: 'text-[#3D2E28]',
    metaClass: 'text-[#7A5E42]',
  },
};

/* ------------------------------------------------------------------ */
/* 第一步：真实拖拽拧动 3D 黄铜发条控制器（支持向右拖 / 画圈拧）             */
/* ------------------------------------------------------------------ */

function DragCrankControl({
  onComplete,
}: {
  onComplete: () => void;
}) {
  const crankProgress = useGachaTheaterStore((s) => s.crankProgress);
  const setCrankProgress = useGachaTheaterStore((s) => s.setCrankProgress);
  const setStage = useGachaTheaterStore((s) => s.setStage);

  const draggingRef = useRef(false);
  const completedRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const accumRef = useRef(0);
  const lastTickStepRef = useRef(0);

  const circumference = 2 * Math.PI * 38;
  const dashOffset = circumference * (1 - crankProgress);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        data-testid="gacha-crank-drag"
        onPointerDown={(e) => {
          if (completedRef.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          lastPtRef.current = { x: e.clientX, y: e.clientY };
          accumRef.current = 0;
          lastTickStepRef.current = 0;
          setStage('cranking');
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || completedRef.current) return;
          const dx = e.clientX - lastPtRef.current.x;
          const dy = e.clientY - lastPtRef.current.y;
          lastPtRef.current = { x: e.clientX, y: e.clientY };

          // 兼容手机单手顺时针画圈拧动 OR 直接横向/斜向拖动，都能极其跟手！
          const stepDist = Math.hypot(dx, dy);
          if (stepDist < 0.5) return;
          accumRef.current = Math.min(CRANK_DRAG_DISTANCE_PX, accumRef.current + stepDist);
          const progress = Math.max(0, Math.min(1, accumRef.current / CRANK_DRAG_DISTANCE_PX));
          setCrankProgress(progress);

          const tickStep = Math.floor(progress * 8);
          if (tickStep > lastTickStepRef.current) {
            lastTickStepRef.current = tickStep;
            playGachaRatchetTickSfx(progress);
          }

          if (progress >= 1) {
            completedRef.current = true;
            draggingRef.current = false;
            onComplete();
          }
        }}
        onPointerUp={() => {
          if (completedRef.current) return;
          draggingRef.current = false;
          accumRef.current = 0;
          setCrankProgress(0);
          setStage('idle');
        }}
        onPointerCancel={() => {
          if (completedRef.current) return;
          draggingRef.current = false;
          accumRef.current = 0;
          setCrankProgress(0);
          setStage('idle');
        }}
        aria-label="按住并拖动旋转黄铜发条扭蛋"
        className="group relative flex h-24 w-24 cursor-grab touch-none select-none items-center justify-center rounded-full bg-black/48 shadow-[0_14px_38px_rgba(0,0,0,0.58),0_0_28px_rgba(255,216,120,0.28)] backdrop-blur-2xl active:cursor-grabbing"
      >
        <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 96 96">
          <circle
            cx="48"
            cy="48"
            r="38"
            fill="none"
            stroke="rgba(255, 224, 156, 0.2)"
            strokeWidth="3.5"
          />
          <circle
            cx="48"
            cy="48"
            r="38"
            fill="none"
            stroke="url(#crankRingGrad)"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
          <defs>
            <linearGradient id="crankRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF0B8" />
              <stop offset="55%" stopColor="#FFB86C" />
              <stop offset="100%" stopColor="#FF8EC7" />
            </linearGradient>
          </defs>
        </svg>

        <div
          style={{ transform: `rotate(${crankProgress * 360}deg)` }}
          className="flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-amber-200/75 bg-gradient-to-br from-[#FFF1BC] via-[#E5A74B] to-[#9E5B1E] text-[#4A1C0A] shadow-[inset_0_2px_6px_rgba(255,255,255,0.55)]"
        >
          <RotateCw className="h-5 w-5" />
        </div>
      </div>

      <p className="rounded-full border border-amber-200/35 bg-black/55 px-4 py-1.5 text-xs font-medium tracking-widest text-amber-100 backdrop-blur-xl">
        {crankProgress > 0.04
          ? `⚙️ 正在拧动黄铜发条 ${Math.round(crankProgress * 100)}%…`
          : '按住发条画圈 / 拖动旋转 · 扭出 2027 好运'}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 第二步：按住 3D 英雄扭蛋壳向任意方向拉扯掰裂                             */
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

  const strokeColor = isGold ? '#FFE694' : '#FFB2E0';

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
      aria-label="按住 3D 扭蛋壳向任意方向拉裂开壳"
      className="pointer-events-auto fixed inset-x-0 bottom-24 top-20 z-30 cursor-grab touch-none select-none active:cursor-grabbing"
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
            opacity={0.88}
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
      setSaveTip('✨ 高清签卡已保存到相册/下载！');
      window.setTimeout(() => setSaveTip(null), 2800);
    } catch {
      setSaveTip('导出失败，可直接手机截屏保存~');
      window.setTimeout(() => setSaveTip(null), 2800);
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
        {/* 实时跟随指尖的全息彩虹镭射扫光层（SSR 黑金全息 / SR 极光珠光） */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 mix-blend-screen transition-opacity duration-200"
          style={{
            background: isSsr
              ? `radial-gradient(circle 220px at ${tilt.sx}% ${tilt.sy}%, rgba(255,232,148,0.42), rgba(255,136,216,0.22) 38%, rgba(124,238,220,0.16) 62%, transparent 78%)`
              : `radial-gradient(circle 200px at ${tilt.sx}% ${tilt.sy}%, rgba(255,255,255,0.28), transparent 72%)`,
          }}
        />

        {/* 内嵌双层雕花金框 */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-2.5 rounded-[1.1rem] border ${
            fortune.rarity === 'R' ? 'border-[#C89444]/40' : 'border-amber-200/32'
          }`}
        />

        <div className="relative z-20">
          {/* 顶排：稀有度徽章 + 幸运星级 */}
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

          {/* 主标题与签诗 */}
          <div className="mt-4 text-center">
            <p className={`text-[0.6rem] uppercase tracking-[0.28em] ${meta.metaClass}`}>
              2027 Starlight Fortune · To {giftConfig.recipient.nickname}
            </p>
            <h2 className={`mt-1.5 font-serif text-2xl font-bold tracking-wider ${meta.titleClass}`}>
              「{fortune.title}」
            </h2>
            <p className={`mt-3 text-[0.84rem] leading-7 tracking-wide ${meta.bodyClass}`}>
              {fortune.poem}
            </p>
          </div>

          {/* 2027 好朋友趣味宜 / 忌 */}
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

          {/* 底部幸运小物 + 落款印记 */}
          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-white/12 pt-3 text-[0.68rem]">
            <span className={meta.metaClass}>🎁 幸运小物：{fortune.luckyItem}</span>
            <span className={`font-mono text-[0.6rem] opacity-75 ${meta.metaClass}`}>
              2027 · 极光扭蛋工坊
            </span>
          </div>
        </div>
      </motion.div>

      {saveTip ? (
        <p className="rounded-full border border-amber-200/40 bg-black/68 px-3.5 py-1 text-[0.68rem] text-amber-100 backdrop-blur-xl">
          {saveTip}
        </p>
      ) : null}

      {/* 卡下方极简操作胶囊 */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onSpinAgain}
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/55 bg-gradient-to-r from-[#A5295E]/92 via-[#D14D88]/92 to-[#DE9B43]/92 px-4 py-2 text-xs font-semibold text-white shadow-[0_10px_28px_rgba(255,142,199,0.36)] backdrop-blur-xl transition hover:brightness-110 active:scale-95"
        >
          <RotateCw className="h-3.5 w-3.5" />
          <span>再扭一颗</span>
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
  const isSsrFakeout = useGachaTheaterStore((s) => s.isSsrFakeout);
  const ssrUpgraded = useGachaTheaterStore((s) => s.ssrUpgraded);
  const collectedIds = useGachaTheaterStore((s) => s.collectedIds);
  const pityCounter = useGachaTheaterStore((s) => s.pityCounter);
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

  const handleCrankDone = () => {
    commitSpinAndDispense();
  };

  const handleShellPop = () => {
    const isSsr = activeFortune?.rarity === 'SSR';
    playGachaRevealSfx(Boolean(isSsr));
    triggerShellPop();
    const id = window.setTimeout(() => {
      setStage('revealed');
    }, 760);
    timersRef.current.push(id);
  };

  const allEnrichedFortunes = useMemo(
    () => giftConfig.fortunes.map((f) => enrichFortune(f)),
    [],
  );

  const pityRemaining = Math.max(1, 4 - pityCounter);
  const waitingForSsrUpgrade = stage === 'capsule_ready' && isSsrFakeout && !ssrUpgraded;

  return (
    <section
      aria-label="圣诞星愿扭蛋工坊 3D 剧场"
      className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between overflow-hidden text-slate-100"
    >
      {/* 顶部透明悬浮栏（右侧预留全局声音按钮安全距） */}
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
            aria-label="重播投币开场"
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
              className="pointer-events-auto flex items-center gap-2 rounded-full border border-amber-200/65 bg-gradient-to-r from-[#58204C]/92 via-[#7C2C5E]/92 to-[#8C5A1E]/92 px-4 py-1.5 text-xs text-amber-100 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-xl"
            >
              <Crown className="h-3.5 w-3.5 text-amber-200" />
              <span>10/10 全图鉴达成！已解锁第 11 张终极隐藏签</span>
              <button
                type="button"
                onClick={() => {
                  dismissGrandBanner();
                  openCollectionFortune(GRAND_HIDDEN_FORTUNE);
                }}
                className="rounded-full bg-amber-200 px-2.5 py-0.5 text-[0.68rem] font-bold text-[#3C1428]"
              >
                拆阅
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {/* 主体动态交互区 */}
      <div
        className={`pointer-events-none relative z-40 flex flex-1 flex-col px-4 pb-[max(1.1rem,env(safe-area-inset-bottom))] ${
          stage === 'revealed' ? 'justify-center pb-5' : 'justify-end'
        }`}
      >
        <AnimatePresence mode="wait">
          {/* 阶段 1：2.65s 投币开场 */}
          {stage === 'intro' ? (
            <motion.div
              key="gacha-intro-hint"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="mx-auto pb-2 text-center"
            >
              <p className="rounded-full border border-amber-200/30 bg-black/52 px-4 py-1.5 text-xs tracking-widest text-amber-100/92 backdrop-blur-xl">
                🪙 2027 星愿金币投入 · 正在点亮圣诞扭蛋工坊…
              </p>
            </motion.div>
          ) : null}

          {/* 阶段 2：待机 / 亲手拖动拧动发条 */}
          {stage === 'idle' || stage === 'cranking' ? (
            <motion.div
              key="gacha-crank-dock"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              className="pointer-events-auto mx-auto flex flex-col items-center gap-1.5"
            >
              <DragCrankControl onComplete={handleCrankDone} />
              <p className="text-[0.64rem] tracking-wider text-amber-100/75 drop-shadow">
                轻拍上方 3D 玻璃罩可震跳彩蛋 · {pityRemaining} 抽内必出 SSR 欧皇签
              </p>
            </motion.div>
          ) : null}

          {/* 阶段 3：出球滚落中 */}
          {stage === 'dispensing' ? (
            <motion.div
              key="gacha-dispensing-hint"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mx-auto pb-2"
            >
              <p className="rounded-full border border-pink-200/40 bg-black/58 px-4 py-2 text-xs font-medium tracking-widest text-pink-100 backdrop-blur-xl">
                ✦ 咔哒！2027 运势扭蛋正滚出滑道…
              </p>
            </motion.div>
          ) : null}

          {/* 阶段 4：英雄扭蛋悬停（SSR 金光反转 → 拖动拉裂蛋壳！） */}
          {stage === 'capsule_ready' ? (
            <motion.div
              key="gacha-capsule-ready"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="pointer-events-auto mx-auto flex flex-col items-center gap-2 pb-1"
            >
              {waitingForSsrUpgrade ? (
                <p className="rounded-full border border-amber-200/55 bg-black/62 px-4 py-2 text-xs font-semibold tracking-widest text-amber-100 shadow-[0_0_24px_rgba(255,214,120,0.4)] backdrop-blur-xl">
                  ✨ 等等…这颗扭蛋好像在剧烈发光变色！？
                </p>
              ) : (
                <>
                  <DragCapsulePopOverlay
                    isGold={activeFortune?.rarity === 'SSR'}
                    onPop={handleShellPop}
                  />
                  {ssrUpgraded ? (
                    <motion.span
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="rounded-full border border-amber-200/75 bg-gradient-to-r from-[#8C4D10]/92 to-[#B83264]/92 px-3.5 py-1 text-[0.68rem] font-bold tracking-widest text-amber-100 shadow-[0_0_24px_rgba(255,212,110,0.55)]"
                    >
                      🌟 SSR 欧皇金光反转升级！！
                    </motion.span>
                  ) : null}
                  <div className="pointer-events-none inline-flex items-center gap-2 rounded-full border border-amber-200/45 bg-black/58 px-5 py-2 text-xs font-medium tracking-widest text-amber-100 backdrop-blur-xl">
                    <Move className="h-3.5 w-3.5 text-amber-200" />
                    <span>
                      {shellPullProgress > 0.05
                        ? `✦ 正在掰开扭蛋壳 ${Math.round(shellPullProgress * 100)}%…`
                        : '按住上方 3D 扭蛋向任意方向拉扯 · 掰开开奖'}
                    </span>
                  </div>
                </>
              )}
            </motion.div>
          ) : null}

          {/* 阶段 5：裂壳星爆中 */}
          {stage === 'popping' ? (
            <motion.div
              key="gacha-popping-hint"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="mx-auto pb-2"
            >
              <p className="rounded-full border border-amber-200/55 bg-black/62 px-4 py-2 text-xs font-semibold tracking-widest text-amber-100 backdrop-blur-xl">
                <Sparkles className="mr-1 inline h-3.5 w-3.5 text-amber-200" />
                啵！星愿运势签正在展开…
              </p>
            </motion.div>
          ) : null}

          {/* 阶段 6：3D 全息镭射运势收藏卡 */}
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
              className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-[1.6rem] border border-amber-200/35 bg-[#120D26]/95 p-5 shadow-[0_28px_72px_rgba(0,0,0,0.7)]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <p className="text-[0.6rem] uppercase tracking-[0.26em] text-amber-200/75">
                    2027 Blind-Box Collection · SQLite Synced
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
                        {owned ? f.luckyItem : '继续拧动发条解锁此签'}
                      </p>
                    </button>
                  );
                })}

                {/* 第 11 格：全收集终极隐藏签槽位 */}
                <button
                  type="button"
                  disabled={!grandUnlocked}
                  onClick={() => {
                    setShowCollection(false);
                    openCollectionFortune(GRAND_HIDDEN_FORTUNE);
                  }}
                  className={`col-span-2 flex items-center justify-between rounded-2xl border p-3 text-left transition ${
                    grandUnlocked
                      ? 'border-amber-300/70 bg-gradient-to-r from-amber-300/20 via-pink-400/18 to-indigo-400/20 hover:brightness-110'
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
                    <span className="rounded-full bg-amber-200 px-3 py-1 text-[0.66rem] font-bold text-[#3C1428]">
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
