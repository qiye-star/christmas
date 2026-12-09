/**
 * 🎰 3D 星穹天球仪扭蛋圣殿交互层 v3（叠加于 `GachaStage3D` 上方）。
 *
 * - 极简零文字干扰舞台：彻底清空底部冗余提示小字与突兀圆形按键，将 100% 视野留给 3D 巨型水晶天球仪与星穹大殿；
 * - 右侧实体质感机械下拉杆（`TactileLeverControl`）：红金宝石握柄 + 向下流光脉冲箭头纯视觉引导，下拉 1:1 同步驱动 3D 机身拉杆与棘轮音效；
 * - 聚焦专属结界 + 四档高定视觉阶梯卡片：**红 (SSR+ 帝王绯红) > 金 (SSR 纯金传奇) > 紫 (SR 幻紫极光) > 蓝 (R 星海湛蓝)**；
 * - 收件人名称全局字段化（读取 `useProfileNamesStore`，与 `.env` 及后端 QQ 邮箱实时联动）。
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
import { useProfileNamesStore } from '../state/useProfileNamesStore';
import {
  GRAND_HIDDEN_FORTUNE,
  enrichFortune,
  useGachaTheaterStore,
} from './gachaTheaterStore';
import type { ExtendedFortune } from './gachaTheaterStore';

const LEVER_TRAVEL_PX = 128;
const LEVER_LOCK_THRESHOLD = 0.9;
const SHELL_PULL_THRESHOLD_PX = 68;

type CardTierKey = 'SSR+' | 'SSR' | 'SR' | 'R';

interface CardTierVisual {
  label: string;
  cardBg: string;
  borderClass: string;
  innerFrameClass: string;
  badgeClass: string;
  titleClass: string;
  bodyClass: string;
  metaClass: string;
  dosBoxClass: string;
  dosTagClass: string;
  dontsTagClass: string;
  dividerClass: string;
  cornerColor: string;
  strokeColor: string;
  hintPillClass: string;
  collectionTagStyle: { bg: string; color: string; border: string };
}

/** 严格等级视觉阶梯：红 (SSR+) > 金 (SSR 纯金) > 紫 (SR 幻紫) > 蓝 (R 星蓝) */
const TIER_CARD_META: Record<CardTierKey, CardTierVisual> = {
  'SSR+': {
    label: 'SSR+ · 绯红至尊隐藏签',
    cardBg:
      'bg-[linear-gradient(148deg,#4E0515_0%,#A6112E_34%,#74081F_68%,#2C020B_100%)] text-amber-50',
    borderClass:
      'border-[#FFD98A]/90 shadow-[0_28px_78px_rgba(0,0,0,0.82),0_0_58px_rgba(255,54,94,0.52),0_0_26px_rgba(255,216,120,0.36)]',
    innerFrameClass: 'border-[#FFD98A]/55',
    badgeClass:
      'border-[#FFE09A]/85 bg-gradient-to-r from-[#7E0A22]/90 to-[#B81C3A]/90 text-[#FFF2C4] shadow-[0_0_16px_rgba(255,204,112,0.35)]',
    titleClass:
      'bg-gradient-to-r from-[#FFF8DC] via-[#FFD87A] to-[#FFB3C6] bg-clip-text text-transparent drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]',
    bodyClass: 'text-[#FFF4EB]/96',
    metaClass: 'text-[#FFE0A6]/90',
    dosBoxClass: 'border-[#FFD98A]/35 bg-[#2A040D]/55 text-[#FFF3EA]',
    dosTagClass: 'bg-amber-300/25 text-amber-200 border border-amber-200/40',
    dontsTagClass: 'bg-rose-400/25 text-rose-200 border border-rose-300/40',
    dividerClass: 'border-[#FFD98A]/25',
    cornerColor: '#FFE096',
    strokeColor: '#FF5C7A',
    hintPillClass: 'border-rose-300/65 bg-[#460716]/75 text-amber-100',
    collectionTagStyle: {
      bg: 'rgba(220, 28, 66, 0.28)',
      color: '#FF7D96',
      border: 'rgba(255, 196, 128, 0.72)',
    },
  },
  SSR: {
    label: 'SSR · 纯金欧皇限定',
    cardBg:
      'bg-[linear-gradient(142deg,#FFF6C8_0%,#F3C756_26%,#CE8E22_58%,#F7D678_84%,#B87816_100%)] text-[#361C03]',
    borderClass:
      'border-[#FFF8DC] shadow-[0_28px_74px_rgba(0,0,0,0.76),0_0_56px_rgba(255,204,72,0.55),inset_0_1px_2px_rgba(255,255,255,0.85)]',
    innerFrameClass: 'border-[#5E3506]/40',
    badgeClass:
      'border-[#6B3E07]/45 bg-[#3B2004]/85 text-[#FFEBA8] shadow-[0_2px_10px_rgba(92,50,4,0.28)]',
    titleClass: 'text-[#3A1B02] drop-shadow-[0_1px_0_rgba(255,248,214,0.7)]',
    bodyClass: 'text-[#422306] font-medium',
    metaClass: 'text-[#5C3409]',
    dosBoxClass: 'border-[#6E400A]/30 bg-[#FFF9E2]/55 text-[#3B2005]',
    dosTagClass: 'bg-[#1D5E3A]/15 text-[#14532D] border border-[#1D5E3A]/30',
    dontsTagClass: 'bg-[#8F1D2C]/15 text-[#7F1D1D] border border-[#8F1D2C]/30',
    dividerClass: 'border-[#6E400A]/25',
    cornerColor: '#5B3206',
    strokeColor: '#FFE488',
    hintPillClass: 'border-amber-200/80 bg-[#3B2404]/78 text-amber-100',
    collectionTagStyle: {
      bg: 'rgba(245, 194, 66, 0.28)',
      color: '#FFE07A',
      border: 'rgba(255, 218, 114, 0.55)',
    },
  },
  SR: {
    label: 'SR · 幻紫好运加倍',
    cardBg:
      'bg-[linear-gradient(150deg,#1F0B4A_0%,#4F1C96_46%,#270E58_82%,#140730_100%)] text-purple-50',
    borderClass:
      'border-purple-300/75 shadow-[0_24px_68px_rgba(0,0,0,0.72),0_0_44px_rgba(176,102,255,0.42)]',
    innerFrameClass: 'border-purple-200/35',
    badgeClass: 'border-purple-200/65 bg-purple-400/24 text-purple-100',
    titleClass:
      'bg-gradient-to-r from-[#FAF0FF] via-[#D8B4FF] to-[#FFA8E8] bg-clip-text text-transparent',
    bodyClass: 'text-purple-50/94',
    metaClass: 'text-purple-200/85',
    dosBoxClass: 'border-purple-200/20 bg-[#12062B]/48 text-purple-50/92',
    dosTagClass: 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/30',
    dontsTagClass: 'bg-fuchsia-400/22 text-fuchsia-200 border border-fuchsia-300/30',
    dividerClass: 'border-purple-200/18',
    cornerColor: '#D8B4FF',
    strokeColor: '#D08CFF',
    hintPillClass: 'border-purple-300/60 bg-[#250D4F]/75 text-purple-100',
    collectionTagStyle: {
      bg: 'rgba(164, 92, 255, 0.24)',
      color: '#D4A5FF',
      border: 'rgba(196, 146, 255, 0.45)',
    },
  },
  R: {
    label: 'R · 星海湛蓝确幸',
    cardBg:
      'bg-[linear-gradient(152deg,#091B42_0%,#15458C_48%,#0C295E_84%,#071430_100%)] text-sky-50',
    borderClass:
      'border-sky-300/65 shadow-[0_22px_62px_rgba(0,0,0,0.68),0_0_36px_rgba(74,178,255,0.34)]',
    innerFrameClass: 'border-sky-200/32',
    badgeClass: 'border-sky-200/55 bg-sky-400/20 text-sky-100',
    titleClass:
      'bg-gradient-to-r from-[#F0F9FF] via-[#9AD8FF] to-[#C8F4FF] bg-clip-text text-transparent',
    bodyClass: 'text-sky-50/94',
    metaClass: 'text-sky-200/82',
    dosBoxClass: 'border-sky-200/18 bg-[#06132E]/48 text-sky-50/92',
    dosTagClass: 'bg-teal-400/20 text-teal-200 border border-teal-300/30',
    dontsTagClass: 'bg-sky-400/20 text-sky-200 border border-sky-300/30',
    dividerClass: 'border-sky-200/16',
    cornerColor: '#8AD4FF',
    strokeColor: '#66C8FF',
    hintPillClass: 'border-sky-300/55 bg-[#091E46]/75 text-sky-100',
    collectionTagStyle: {
      bg: 'rgba(56, 152, 255, 0.24)',
      color: '#8AD4FF',
      border: 'rgba(122, 200, 255, 0.4)',
    },
  },
};

function resolveCardTierKey(fortune: ExtendedFortune | null | undefined): CardTierKey {
  if (!fortune) return 'R';
  if (fortune.isHiddenGrand) return 'SSR+';
  return fortune.rarity;
}

/** 不同品质专属四角雕花纹饰（红/金华丽卷草纹、紫星菱、蓝星轨角标） */
function TierCardCorners({ tier, color }: { tier: CardTierKey; color: string }) {
  const ornate = tier === 'SSR+' || tier === 'SSR';
  const corners = [
    'left-3.5 top-3.5',
    'right-3.5 top-3.5 -scale-x-100',
    'bottom-3.5 left-3.5 -scale-y-100',
    'bottom-3.5 right-3.5 -scale-x-100 -scale-y-100',
  ];

  return (
    <>
      {corners.map((pos, idx) => (
        <svg
          key={`corner-${tier}-${idx}`}
          aria-hidden="true"
          viewBox="0 0 28 28"
          className={`pointer-events-none absolute z-20 h-6 w-6 opacity-80 ${pos}`}
        >
          {ornate ? (
            <>
              <path
                d="M2 16 V4 C2 2.8 2.8 2 4 2 H16"
                fill="none"
                stroke={color}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <path
                d="M6 12 C6 7.5 7.5 6 12 6"
                fill="none"
                stroke={color}
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <circle cx="5.5" cy="5.5" r="1.7" fill={color} />
            </>
          ) : tier === 'SR' ? (
            <>
              <path d="M2 12 V2 H12" fill="none" stroke={color} strokeWidth="1.5" />
              <path d="M7 4 L9.5 7 L7 10 L4.5 7 Z" fill={color} opacity="0.85" />
            </>
          ) : (
            <>
              <path d="M2 10 V2 H10" fill="none" stroke={color} strokeWidth="1.4" />
              <circle cx="5" cy="5" r="1.2" fill={color} opacity="0.8" />
            </>
          )}
        </svg>
      ))}
    </>
  );
}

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

          if (!wasMoved && currentP < 0.12) {
            runSmoothAutoPull();
            return;
          }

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
        <div className="relative h-full w-3.5 overflow-hidden rounded-full border border-amber-200/25 bg-black/55 shadow-[inset_0_2px_8px_rgba(0,0,0,0.85)]">
          <div
            style={{ height: `${Math.max(10, fillPercent)}%` }}
            className="w-full rounded-full bg-gradient-to-b from-[#FFE8A2] via-[#FF9E6D] to-[#FF5E93] opacity-90 transition-[height] duration-75"
          />
          <div className="pointer-events-none absolute inset-x-0 top-[24%] h-px bg-amber-100/25" />
          <div className="pointer-events-none absolute inset-x-0 top-[48%] h-px bg-amber-100/25" />
          <div className="pointer-events-none absolute inset-x-0 top-[72%] h-px bg-amber-100/25" />
        </div>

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

        <motion.div
          animate={{ y: knobTopPx }}
          transition={
            crankProgress === 0
              ? { type: 'spring', stiffness: 360, damping: 18 }
              : { duration: 0.04, ease: 'linear' }
          }
          className="pointer-events-none absolute top-1.5 flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#FFF1BE]/90 bg-[radial-gradient(circle_at_32%_28%,#FFF7DC_0%,#FF9098_28%,#E03E78_68%,#6D1438_100%)] shadow-[0_8px_20px_rgba(0,0,0,0.58),0_0_22px_rgba(255,132,168,0.68),inset_0_-3px_6px_rgba(74,10,36,0.6)]"
        >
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
  strokeColor,
  onPop,
}: {
  strokeColor: string;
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
/* 第三步：四档高定差异化收藏卡（红 SSR+ > 纯金 SSR > 幻紫 SR > 星蓝 R）   */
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
  const recipientName = useProfileNamesStore((s) => s.recipientName);
  const cardRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 30 });
  const [saving, setSaving] = useState(false);
  const [saveTip, setSaveTip] = useState<string | null>(null);

  const tier = resolveCardTierKey(fortune);
  const meta = TIER_CARD_META[tier];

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

  const hoverGlintBackground =
    tier === 'SSR+'
      ? `radial-gradient(circle 240px at ${tilt.sx}% ${tilt.sy}%, rgba(255,232,160,0.45), rgba(255,74,116,0.28) 42%, transparent 78%)`
      : tier === 'SSR'
        ? `radial-gradient(circle 240px at ${tilt.sx}% ${tilt.sy}%, rgba(255,255,244,0.58), rgba(255,222,120,0.26) 44%, transparent 78%)`
        : tier === 'SR'
          ? `radial-gradient(circle 220px at ${tilt.sx}% ${tilt.sy}%, rgba(242,190,255,0.38), rgba(168,94,255,0.22) 45%, transparent 78%)`
          : `radial-gradient(circle 210px at ${tilt.sx}% ${tilt.sy}%, rgba(164,228,255,0.32), transparent 74%)`;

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
        data-testid="gacha-fortune-card"
        data-rarity-tier={tier}
        onPointerMove={handleMove}
        onPointerLeave={() => setTilt({ rx: 0, ry: 0, sx: 50, sy: 30 })}
        animate={{ rotateX: tilt.rx, rotateY: tilt.ry }}
        transition={{ type: 'spring', stiffness: 260, damping: 22 }}
        className={`relative w-full overflow-hidden rounded-[1.55rem] border p-5 ${meta.cardBg} ${meta.borderClass}`}
      >
        {/* 红卡 / 纯金卡专属斜向动态流动金属扫光 */}
        {tier === 'SSR+' || tier === 'SSR' ? (
          <motion.div
            aria-hidden="true"
            animate={{ x: ['-120%', '220%'] }}
            transition={{ duration: 3.4, repeat: Infinity, repeatDelay: 1.4, ease: 'easeInOut' }}
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-1/2 -skew-x-24"
            style={{
              background:
                tier === 'SSR+'
                  ? 'linear-gradient(90deg, transparent, rgba(255,232,164,0.34), rgba(255,148,176,0.26), transparent)'
                  : 'linear-gradient(90deg, transparent, rgba(255,255,244,0.62), rgba(255,244,196,0.35), transparent)',
            }}
          />
        ) : null}

        {/* 跟随指尖的等级专属光斑层 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 mix-blend-screen transition-opacity duration-200"
          style={{ background: hoverGlintBackground }}
        />

        {/* 等级专属雕花内框 + 四角纹饰 */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-2.5 rounded-[1.1rem] border ${meta.innerFrameClass}`}
        />
        <TierCardCorners tier={tier} color={meta.cornerColor} />

        <div className="relative z-20">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.65rem] font-semibold tracking-wider ${meta.badgeClass}`}
            >
              {tier === 'SSR+' ? (
                <Crown className="h-3 w-3 text-[#FFE48C]" />
              ) : (
                <Star className="h-3 w-3" />
              )}
              {meta.label}
            </span>

            <span className={`font-mono text-[0.68rem] tracking-widest ${meta.metaClass}`}>
              {'★'.repeat(fortune.stars)}
              {'☆'.repeat(5 - fortune.stars)}
            </span>
          </div>

          <div className="mt-4 text-center">
            <p className={`text-[0.6rem] uppercase tracking-[0.26em] ${meta.metaClass}`}>
              2027 Celestial Fortune · To {recipientName}
            </p>
            <h2 className={`mt-1.5 font-serif text-2xl font-bold tracking-wider ${meta.titleClass}`}>
              「{fortune.title}」
            </h2>
            <p className={`mt-3 text-[0.84rem] leading-7 tracking-wide ${meta.bodyClass}`}>
              {fortune.poem}
            </p>
          </div>

          <div
            className={`mt-4 grid grid-cols-2 gap-2 rounded-2xl border p-2.5 text-[0.7rem] leading-5 ${meta.dosBoxClass}`}
          >
            <div>
              <span className={`inline-block rounded px-1.5 py-0.5 text-[0.6rem] font-bold ${meta.dosTagClass}`}>
                宜
              </span>
              <p className="mt-1">{fortune.dos}</p>
            </div>
            <div className={`border-l pl-2 ${meta.dividerClass}`}>
              <span className={`inline-block rounded px-1.5 py-0.5 text-[0.6rem] font-bold ${meta.dontsTagClass}`}>
                忌
              </span>
              <p className="mt-1">{fortune.donts}</p>
            </div>
          </div>

          <div className={`mt-3.5 flex items-center justify-between gap-2 border-t pt-3 text-[0.68rem] ${meta.dividerClass}`}>
            <span className={meta.metaClass}>🎁 幸运小物：{fortune.luckyItem}</span>
            <span className={`font-mono text-[0.6rem] opacity-80 ${meta.metaClass}`}>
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
    const isHigh = activeFortune?.rarity === 'SSR' || Boolean(activeFortune?.isHiddenGrand);
    playGachaRevealSfx(isHigh);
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

  const activeTier = resolveCardTierKey(activeFortune);
  const activeTierMeta = TIER_CARD_META[activeTier];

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

      {/* 集齐 10/10 解锁终极红卡隐藏签庆祝条 */}
      <div className="pointer-events-none relative z-40 flex justify-center px-4">
        <AnimatePresence>
          {justUnlockedGrand ? (
            <motion.div
              key="grand-unlock-banner"
              initial={{ opacity: 0, y: -12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#FFD98A]/80 bg-gradient-to-r from-[#580618]/95 via-[#9E102C]/95 to-[#6E091E]/95 px-4 py-1.5 text-xs text-amber-100 shadow-[0_12px_34px_rgba(220,24,62,0.45)] backdrop-blur-xl"
            >
              <Crown className="h-3.5 w-3.5 text-[#FFE28C]" />
              <span>10/10 达成！最高品质绯红 SSR+ 隐藏签已解锁</span>
              <button
                type="button"
                onClick={() => {
                  dismissGrandBanner();
                  openCollectionFortune(GRAND_HIDDEN_FORTUNE);
                }}
                className="rounded-full bg-[#FFE28C] px-2.5 py-0.5 text-[0.68rem] font-bold text-[#4A0514]"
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

      {/* 动态聚焦层（仅在开蛋悬停或收藏卡展开时出现） */}
      <div
        className={`pointer-events-none relative z-40 flex flex-1 flex-col px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] ${
          stage === 'revealed' ? 'justify-center pb-5' : 'justify-end'
        }`}
      >
        <AnimatePresence mode="wait">
          {stage === 'capsule_ready' ? (
            <motion.div
              key="gacha-capsule-ready"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="pointer-events-auto mx-auto flex flex-col items-center gap-2 pb-1"
            >
              <DragCapsulePopOverlay
                strokeColor={activeTierMeta.strokeColor}
                onPop={handleShellPop}
              />
              {ssrUpgraded ? (
                <motion.span
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="rounded-full border border-[#FFF2BE]/90 bg-gradient-to-r from-[#B87714]/95 via-[#EBB644]/95 to-[#B87714]/95 px-3.5 py-1 text-[0.68rem] font-bold tracking-widest text-[#3A1C02] shadow-[0_0_28px_rgba(255,212,96,0.68)]"
                >
                  🌟 SSR 纯金反转！
                </motion.span>
              ) : null}
              <div
                className={`pointer-events-none inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium tracking-widest backdrop-blur-xl ${activeTierMeta.hintPillClass}`}
              >
                <Move className="h-3.5 w-3.5" />
                <span>
                  {shellPullProgress > 0.05
                    ? `${Math.round(shellPullProgress * 100)}%`
                    : '滑开扭蛋'}
                </span>
              </div>
            </motion.div>
          ) : null}

          {stage === 'revealed' && activeFortune ? (
            <HolographicFortuneCard
              fortune={activeFortune}
              onSpinAgain={resetForNextSpin}
              onOpenCollection={() => setShowCollection(true)}
            />
          ) : null}
        </AnimatePresence>
      </div>

      {/* 盲盒图鉴展示柜抽屉（红 > 金 > 紫 > 蓝严格配色 + SQLite 永久保存） */}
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
                    红 &gt; 金 &gt; 紫 &gt; 蓝 · SQLite Synced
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
                  const tMeta = TIER_CARD_META[f.rarity].collectionTagStyle;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      disabled={!owned}
                      onClick={() => {
                        setShowCollection(false);
                        openCollectionFortune(f);
                      }}
                      style={{
                        borderColor: owned ? tMeta.border : 'rgba(255,255,255,0.08)',
                      }}
                      className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                        owned
                          ? 'bg-white/[0.06] hover:bg-white/[0.11] active:scale-[0.98]'
                          : 'cursor-default bg-white/[0.02] opacity-55'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span
                          className="rounded-full px-2 py-0.5 text-[0.58rem] font-bold"
                          style={{
                            backgroundColor: owned ? tMeta.bg : 'rgba(255,255,255,0.08)',
                            color: owned ? tMeta.color : '#94A3B8',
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

                {/* 第 11 格：最高品质 绯红 SSR+ 终极隐藏签 */}
                <button
                  type="button"
                  disabled={!grandUnlocked}
                  onClick={() => {
                    setShowCollection(false);
                    openCollectionFortune(GRAND_HIDDEN_FORTUNE);
                  }}
                  className={`col-span-2 flex items-center justify-between rounded-2xl border p-3 text-left transition ${
                    grandUnlocked
                      ? 'border-[#FFD98A]/80 bg-gradient-to-r from-[#5C081A]/90 via-[#9C122D]/85 to-[#5C081A]/90 shadow-[0_0_24px_rgba(225,29,72,0.35)] hover:brightness-110'
                      : 'cursor-default border-dashed border-rose-400/35 bg-rose-950/20 opacity-65'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[0.62rem] font-bold text-[#FFE096]">
                      <Crown className="h-3.5 w-3.5 text-[#FF6B88]" />
                      <span>SSR+ · 绯红至尊隐藏签</span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-white">
                      {grandUnlocked ? `「${GRAND_HIDDEN_FORTUNE.title}」` : '集齐 10/10 全部运势自动解锁'}
                    </p>
                  </div>
                  {grandUnlocked ? (
                    <span className="rounded-full bg-[#FFE28C] px-3 py-1 text-[0.66rem] font-bold text-[#4A0514]">
                      查看
                    </span>
                  ) : (
                    <Lock className="h-4 w-4 text-rose-300/55" />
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
