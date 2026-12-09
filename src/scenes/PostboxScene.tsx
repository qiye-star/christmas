/**
 * 📮 3D 午夜极光信笺驿站交互层 v4（叠加于 `PostboxStage3D` 上方）。
 *
 * - 开场 4.2s 2.35:1 电影黑边大片开场：北极星辉门扉点燃 → 极光圣柱直击邮筒 → 螺旋金带托信升空；
 * - 启封交互彻底告别划动横线：轻点 3D 蜡封或底部呼吸微光按钮 → 蛛网龟裂蓄力 → 16 块真 3D 蜡封爆裂星散 → 掀盖跃纸；
 * - 读信态：跃出式标准高定祝福信纸悬浮于敞开 3D 信封正前方，点击金光词的批注通过 CSS bottom/top 精确锚定在文字上方 14px，100% 零遮挡；
 * - 回信态：同款象牙祝福信纸 + 4 枚可选心情邮戳 + 可编辑落款，投递时演绎 3D 装封盖蜡入筒，并异步调用 FastAPI 后端 (`backend/`) 发送 QQ 邮箱高定 HTML 祝福信纸！
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Mail,
  Move,
  RotateCcw,
  Send,
  Sparkles,
  Stamp,
  X,
} from 'lucide-react';
import {
  fetchPostboxMailStatus,
  sendPostboxReplyEmailApi,
} from '../api/postboxMailClient';
import {
  playChainBreakSfx,
  playEnvelopeSliceTickSfx,
  playPostboxIntroSfx,
  playReplyDropSfx,
  playStampReceiptAndPlaneSfx,
  playWaxSealCrackSfx,
} from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore, verifySecretAnswer } from '../state/useIslandStore';
import { useProfileNamesStore } from '../state/useProfileNamesStore';
import { usePostboxTheaterStore } from './postboxTheaterStore';

const LETTER_ANNOTATIONS: ReadonlyArray<{ phrase: string; note: string }> = [
  {
    phrase: '不用解释也懂',
    note: '翻译一下就是：你发个句号，我都知道你今天大概在烦什么。',
  },
  {
    phrase: '记得自己会游泳',
    note: '虽然你每次跳下水前，都要先在岸边吐槽半小时哈哈。',
  },
  {
    phrase: '身后还站着一个我',
    note: '外加全年无休、24 小时免费接听的深夜废话专线！',
  },
  {
    phrase: '配合地笑',
    note: '实名感谢你多年来的捧场演技，奥斯卡欠你一座小金人。',
  },
  {
    phrase: '不讲武德',
    note: '拉钩了！下次谁欺负你，我们就组团去吃顿火锅压压惊。',
  },
  {
    phrase: '永远给你留一盏',
    note: '电费我全包了，随时登岛，随时都亮着。',
  },
];

const REPLY_MOOD_STAMPS = [
  '🎄 平安夜心情',
  '🎆 跨年许愿',
  '🍲 约饭暗号',
  '✨ 悄悄话',
] as const;

function formatDateBadge(ms = Date.now()): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

/** 精致烫金四角花枝 SVG 装饰。 */
function FiligreeCorner({
  className,
  stroke,
}: {
  className?: string;
  stroke: string;
}) {
  return (
    <svg
      viewBox="0 0 42 42"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none h-7 w-7 ${className ?? ''}`}
    >
      <path
        d="M3 39 V12 C3 6 6 3 12 3 H39"
        stroke={stroke}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M8 30 V14 C8 10 10 8 14 8 H30"
        stroke={stroke}
        strokeWidth="0.9"
        strokeOpacity="0.65"
        strokeLinecap="round"
      />
      <path
        d="M12 12 L15 9 L18 12 L15 15 Z"
        fill={stroke}
        fillOpacity="0.85"
      />
    </svg>
  );
}

interface FloatingAnnotation {
  phrase: string;
  note: string;
  anchorX: number;
  rectTop: number;
  rectBottom: number;
  placeBelow: boolean;
}

/** 将段落中的彩蛋关键词渲染为微微泛金光的可点击批注词，精确上报上下边界坐标。 */
function AnnotatedParagraph({
  text,
  isLightPaper,
  activeNotePhrase,
  onSelectAnnotation,
}: {
  text: string;
  isLightPaper: boolean;
  activeNotePhrase: string | null;
  onSelectAnnotation: (item: FloatingAnnotation) => void;
}) {
  const match = LETTER_ANNOTATIONS.find((item) => text.includes(item.phrase));
  if (!match) {
    return <span>{text}</span>;
  }
  const idx = text.indexOf(match.phrase);
  const before = text.slice(0, idx);
  const after = text.slice(idx + match.phrase.length);
  const isActive = activeNotePhrase === match.phrase;

  return (
    <span>
      {before}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          const placeBelow = rect.top < 148;
          onSelectAnnotation({
            phrase: match.phrase,
            note: match.note,
            anchorX: rect.left + rect.width / 2,
            rectTop: rect.top,
            rectBottom: rect.bottom,
            placeBelow,
          });
        }}
        className={`inline rounded border-b border-dashed px-0.5 font-semibold leading-normal transition ${
          isLightPaper
            ? isActive
              ? 'border-[#A63A55] bg-[#E8B86B]/35 text-[#7A1D38]'
              : 'border-[#B67E35]/80 bg-[#E8B86B]/18 text-[#8C2844] hover:bg-[#E8B86B]/32'
            : isActive
              ? 'border-amber-200 bg-amber-300/28 text-amber-100'
              : 'border-amber-200/75 bg-amber-300/12 text-amber-200 hover:bg-amber-300/24'
        }`}
      >
        {match.phrase}
        <span className="ml-0.5 text-[0.62rem]">✦</span>
      </button>
      {after}
    </span>
  );
}

/**
 * 触感式「按住 3D 蜡封向任意方向拉扯 · 震碎启封」全屏弹性金丝交互层。
 *
 * - 手指/鼠标按住信封或蜡封向外拖拉 ≥ 76px：
 *   实时拉出一条连接起点的发光弹性金丝与张力光环，同步驱动 WebGL 中 16 块立体蜡封龟裂震颤；
 * - 未拉满松手：弹性回弹复原；拉满瞬间：触发 16 块 3D 蜡封爆裂星散！
 */
const WAX_PULL_THRESHOLD_PX = 76;

function DragWaxSealOverlay({
  variant,
  onTriggerExplode,
}: {
  variant: 'open' | 'secret';
  onTriggerExplode: () => void;
}) {
  const setWaxPullProgress = usePostboxTheaterStore((s) => s.setWaxPullProgress);
  const [dragState, setDragState] = useState<{
    active: boolean;
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    progress: number;
  }>({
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
    return () => {
      setWaxPullProgress(0);
    };
  }, [setWaxPullProgress]);

  const strokePrimary = variant === 'open' ? '#FFE49C' : '#B8E0FF';
  const strokeGlow = variant === 'open' ? 'rgba(255, 186, 110, 0.75)' : 'rgba(130, 196, 255, 0.78)';

  return (
    <div
      data-testid="wax-drag-surface"
      onPointerDown={(e) => {
        if (firedRef.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        lastTickRef.current = 0;
        setDragState({
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          curX: e.clientX,
          curY: e.clientY,
          progress: 0,
        });
      }}
      onPointerMove={(e) => {
        if (!dragState.active || firedRef.current) return;
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        const dist = Math.hypot(dx, dy);
        const progress = Math.max(0, Math.min(1, dist / WAX_PULL_THRESHOLD_PX));
        setWaxPullProgress(progress);

        if (Math.abs(progress - lastTickRef.current) >= 0.16) {
          lastTickRef.current = progress;
          playEnvelopeSliceTickSfx(progress);
        }

        if (progress >= 1) {
          firedRef.current = true;
          setDragState((prev) => ({ ...prev, active: false, progress: 1 }));
          onTriggerExplode();
          return;
        }

        setDragState((prev) => ({
          ...prev,
          curX: e.clientX,
          curY: e.clientY,
          progress,
        }));
      }}
      onPointerUp={() => {
        if (firedRef.current) return;
        setWaxPullProgress(0);
        setDragState((prev) => ({ ...prev, active: false, progress: 0 }));
      }}
      onPointerCancel={() => {
        if (firedRef.current) return;
        setWaxPullProgress(0);
        setDragState((prev) => ({ ...prev, active: false, progress: 0 }));
      }}
      className="pointer-events-auto fixed inset-x-0 bottom-24 top-20 z-30 cursor-grab touch-none select-none active:cursor-grabbing"
      aria-label="按住蜡封向任意方向拖动以震碎启封"
    >
      {/* 拖动时实时绘制发光弹性金丝与指尖蓄力星环 */}
      {dragState.active ? (
        <svg className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true">
          <defs>
            <filter id="wax-cord-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {/* 起点蓄力扩散环 */}
          <circle
            cx={dragState.startX}
            cy={dragState.startY}
            r={16 + dragState.progress * 26}
            fill="none"
            stroke={strokePrimary}
            strokeWidth={1.6 + dragState.progress * 1.4}
            strokeDasharray="6 6"
            opacity={0.45 + dragState.progress * 0.55}
            filter="url(#wax-cord-glow)"
          />
          {/* 弹性金丝连线 */}
          <line
            x1={dragState.startX}
            y1={dragState.startY}
            x2={dragState.curX}
            y2={dragState.curY}
            stroke={strokePrimary}
            strokeWidth={2 + dragState.progress * 2.5}
            strokeLinecap="round"
            filter="url(#wax-cord-glow)"
          />
          {/* 指尖牵引星核 */}
          <circle
            cx={dragState.curX}
            cy={dragState.curY}
            r={8 + dragState.progress * 7}
            fill={strokeGlow}
            stroke="#FFFFFF"
            strokeWidth={1.5}
            filter="url(#wax-cord-glow)"
          />
        </svg>
      ) : null}
    </div>
  );
}

/** 跃出式标准高定祝福信纸（悬浮于敞开 3D 信封正前方，带 3D 微倾与烫金扫光）。 */
function LuxuryStationeryCard({
  variant,
  title,
  paragraphs,
  signature,
  isStamped,
  todayStamp,
  onStamp,
  onOpenReply,
  onClose,
}: {
  variant: 'open' | 'secret';
  title: string;
  paragraphs: string[];
  signature: string;
  isStamped: boolean;
  todayStamp: string;
  onStamp: () => void;
  onOpenReply: () => void;
  onClose: () => void;
}) {
  const isLight = variant === 'open';
  const recipientName = useProfileNamesStore((s) => s.recipientName);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sheenX: 50, sheenY: 30 });
  const [activeAnnotation, setActiveAnnotation] = useState<FloatingAnnotation | null>(null);
  const setMood = usePostboxTheaterStore((s) => s.setMood);

  useEffect(() => {
    if (!activeAnnotation) return;
    const onGlobalDown = () => setActiveAnnotation(null);
    window.addEventListener('pointerdown', onGlobalDown);
    return () => window.removeEventListener('pointerdown', onGlobalDown);
  }, [activeAnnotation]);

  // 关键修复：使用 CSS `bottom = innerHeight - rectTop + 14`（而非 transform: translateY(-100%)），
  // 彻底杜绝 Framer Motion `animate={{ y: 0 }}` 覆盖 transform 导致批注下移遮字的问题！
  const popoverCoords = useMemo(() => {
    if (!activeAnnotation || typeof window === 'undefined') return null;
    const boxW = Math.min(278, window.innerWidth - 28);
    const clampedLeft = Math.max(
      14,
      Math.min(window.innerWidth - boxW - 14, activeAnnotation.anchorX - boxW / 2),
    );
    const arrowLeft = Math.max(18, Math.min(boxW - 18, activeAnnotation.anchorX - clampedLeft));
    return {
      left: clampedLeft,
      top: activeAnnotation.placeBelow ? activeAnnotation.rectBottom + 14 : undefined,
      bottom: activeAnnotation.placeBelow ? undefined : window.innerHeight - activeAnnotation.rectTop + 14,
      width: boxW,
      arrowLeft,
      placeBelow: activeAnnotation.placeBelow,
    };
  }, [activeAnnotation]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    setTilt({
      rx: (0.5 - ny) * 6.5,
      ry: (nx - 0.5) * 6.5,
      sheenX: nx * 100,
      sheenY: ny * 100,
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, sheenX: 50, sheenY: 30 });

  const cornerStroke = isLight ? '#C49142' : '#C9D8FF';

  return (
    <motion.div
      key={`stationery-leap-${variant}`}
      initial={{ opacity: 0, y: 125, scale: 0.48, rotateX: 28 }}
      animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
      exit={{ opacity: 0, y: 105, scale: 0.52, rotateX: 24 }}
      transition={{ type: 'spring', stiffness: 210, damping: 22, mass: 0.9 }}
      style={{ perspective: 1200 }}
      className="pointer-events-auto relative mx-auto flex w-full max-w-[430px] flex-col items-center gap-3"
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-4 -z-10 rounded-[2.2rem] blur-2xl ${
          isLight
            ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(255,216,132,0.34),rgba(255,140,188,0.16)_55%,transparent_80%)]'
            : 'bg-[radial-gradient(circle_at_50%_45%,rgba(126,174,255,0.32),rgba(196,138,255,0.18)_55%,transparent_80%)]'
        }`}
      />

      <motion.article
        onPointerMove={handlePointerMove}
        onPointerLeave={resetTilt}
        animate={{ rotateX: tilt.rx, rotateY: tilt.ry }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        className={`relative flex max-h-[67dvh] w-full flex-col overflow-hidden rounded-[1.35rem] border shadow-[0_28px_72px_rgba(0,0,0,0.68)] ${
          isLight
            ? 'border-[#DFBA78]/85 bg-[linear-gradient(162deg,#FFFDF7_0%,#FBF1DC_52%,#F3DFB9_100%)] text-[#3C2420]'
            : 'border-[#A7C4FF]/45 bg-[linear-gradient(162deg,#16214A_0%,#0F1739_54%,#0A0F28_100%)] text-[#F1F5FF]'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
          style={{
            background: isLight
              ? `radial-gradient(circle 220px at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(255,244,205,0.45), transparent 70%)`
              : `radial-gradient(circle 220px at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(162,208,255,0.18), transparent 70%)`,
          }}
        />

        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-2.5 rounded-[0.95rem] border ${
            isLight ? 'border-[#C89444]/45' : 'border-[#B9D2FF]/28'
          }`}
        />
        <FiligreeCorner className="absolute left-3.5 top-3.5" stroke={cornerStroke} />
        <FiligreeCorner className="absolute right-3.5 top-3.5 rotate-90" stroke={cornerStroke} />
        <FiligreeCorner className="absolute bottom-3.5 left-3.5 -rotate-90" stroke={cornerStroke} />
        <FiligreeCorner className="absolute bottom-3.5 right-3.5 rotate-180" stroke={cornerStroke} />

        <div
          onScroll={() => {
            if (activeAnnotation) setActiveAnnotation(null);
          }}
          className="relative z-20 flex-1 overflow-y-auto px-6 pb-6 pt-6 [scrollbar-width:none] sm:px-7 [&::-webkit-scrollbar]:hidden"
          style={{
            backgroundImage: isLight
              ? 'repeating-linear-gradient(transparent, transparent 31px, rgba(196,145,66,0.14) 32px)'
              : 'repeating-linear-gradient(transparent, transparent 31px, rgba(168,196,255,0.1) 32px)',
            backgroundPositionY: '18px',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="pt-1">
              <p
                className={`text-[0.62rem] uppercase tracking-[0.26em] ${
                  isLight ? 'text-[#9B6B2F]' : 'text-amber-200/80'
                }`}
              >
                {title}
              </p>
              <h2
                className={`mt-1.5 font-serif text-lg font-bold tracking-wider ${
                  isLight ? 'text-[#6A1D35]' : 'text-[#FFE7A6]'
                }`}
              >
                {variant === 'open'
                  ? `亲爱的 ${recipientName}：`
                  : `致 零点后的 ${recipientName}：`}
              </h2>
              <div
                className={`mt-1 h-[1.5px] w-20 rounded-full ${
                  isLight
                    ? 'bg-gradient-to-r from-[#C89444] to-transparent'
                    : 'bg-gradient-to-r from-amber-300/85 to-transparent'
                }`}
              />
            </div>

            <div className="relative flex shrink-0 items-center">
              <div
                aria-hidden="true"
                className={`-mr-3 flex h-11 w-11 -rotate-12 flex-col items-center justify-center rounded-full border border-dashed text-[0.48rem] font-semibold tracking-wider ${
                  isLight
                    ? 'border-[#A85360]/55 text-[#9B4352]/75'
                    : 'border-sky-200/45 text-sky-200/75'
                }`}
              >
                <span>AURORA</span>
                <span>2026.12</span>
              </div>
              <div
                className={`flex h-12 w-10 flex-col items-center justify-center rounded-sm border-2 border-dotted shadow-sm ${
                  isLight
                    ? 'border-[#C89444] bg-[#7D1D3B] text-[#FFE5A4]'
                    : 'border-[#A7C4FF] bg-[#1E3272] text-[#E6F1FF]'
                }`}
              >
                <span className="text-sm leading-none">{isLight ? '✦' : '☽'}</span>
                <span className="mt-1 font-mono text-[0.55rem] font-bold">2027</span>
              </div>
            </div>
          </div>

          <div
            className={`mt-4 space-y-3.5 text-[0.84rem] leading-[2rem] tracking-[0.02em] ${
              isLight ? 'text-[#3F2622]' : 'text-[#EEF3FF]/95'
            }`}
          >
            {paragraphs.map((para, idx) => (
              <motion.p
                key={`letter-para-${variant}-${idx}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.48, delay: 0.16 + idx * 0.18, ease: 'easeOut' }}
                className="indent-6"
              >
                <AnnotatedParagraph
                  text={para}
                  isLightPaper={isLight}
                  activeNotePhrase={activeAnnotation?.phrase ?? null}
                  onSelectAnnotation={(a) => {
                    setMood('meteor');
                    setActiveAnnotation((prev) => (prev?.phrase === a.phrase ? null : a));
                  }}
                />
              </motion.p>
            ))}
          </div>

          <p
            className={`mt-3 text-[0.65rem] ${
              isLight ? 'text-[#9B6B2F]/80' : 'text-amber-200/65'
            }`}
          >
            ✦ 轻点信中带虚线的金光词，批注将在文字上方就地浮现
          </p>

          <div className="relative mt-5 flex items-end justify-between gap-2 pt-2">
            <div>
              <AnimatePresence>
                {isStamped ? (
                  <motion.div
                    key="stationery-ink-stamp"
                    initial={{ opacity: 0, scale: 2.2, rotate: -26 }}
                    animate={{ opacity: 1, scale: 1, rotate: -10 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                    className={`flex flex-col items-center whitespace-nowrap rounded-xl border-2 border-dashed px-2.5 py-1 text-center ${
                      isLight
                        ? 'border-[#B62B4A]/75 bg-[#B62B4A]/8 text-[#9E1F3C]'
                        : 'border-rose-300/75 bg-rose-400/15 text-rose-200'
                    }`}
                  >
                    <span className="text-[0.55rem] font-bold tracking-[0.16em]">
                      2027 星境 · 已签收
                    </span>
                    <span className="font-mono text-[0.54rem] opacity-85">{todayStamp}</span>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            <div className="shrink-0 text-right">
              <p
                className={`whitespace-nowrap font-serif text-[0.8rem] font-semibold tracking-wide ${
                  isLight ? 'text-[#6A1D35]' : 'text-[#FFE7A6]'
                }`}
              >
                {signature}
              </p>
              <p
                className={`mt-0.5 whitespace-nowrap font-mono text-[0.62rem] tracking-widest ${
                  isLight ? 'text-[#8F6538]/85' : 'text-sky-200/70'
                }`}
              >
                {todayStamp} · 极光星境
              </p>
            </div>
          </div>
        </div>
      </motion.article>

      {/* Portal 精准锚定批注：利用 CSS bottom/top 定位，完全不与 Framer Motion 的 y 动画冲突，绝不遮字！ */}
      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {activeAnnotation && popoverCoords ? (
                <motion.div
                  key={`floating-note-${activeAnnotation.phrase}`}
                  data-testid="floating-annotation-popover"
                  initial={{
                    opacity: 0,
                    scale: 0.92,
                    y: popoverCoords.placeBelow ? -6 : 6,
                  }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{
                    left: popoverCoords.left,
                    top: popoverCoords.top,
                    bottom: popoverCoords.bottom,
                    width: popoverCoords.width,
                  }}
                  className={`fixed z-[80] rounded-2xl border px-3.5 py-2.5 text-xs leading-5 shadow-[0_16px_42px_rgba(0,0,0,0.45)] backdrop-blur-xl ${
                    isLight
                      ? 'border-[#D6A04B]/85 bg-[#FFF9E6]/98 text-[#5E2E1D]'
                      : 'border-amber-200/55 bg-[#161D44]/96 text-amber-100'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    style={{ left: popoverCoords.arrowLeft - 6 }}
                    className={`pointer-events-none absolute h-3 w-3 rotate-45 border ${
                      popoverCoords.placeBelow
                        ? '-top-1.5 border-b-0 border-r-0'
                        : '-bottom-1.5 border-l-0 border-t-0'
                    } ${
                      isLight
                        ? 'border-[#D6A04B]/85 bg-[#FFF9E6]'
                        : 'border-amber-200/55 bg-[#161D44]'
                    }`}
                  />
                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <p>📝 悄悄批注：{activeAnnotation.note}</p>
                    <button
                      type="button"
                      onClick={() => setActiveAnnotation(null)}
                      aria-label="关闭批注"
                      className="shrink-0 rounded-full p-0.5 opacity-70 transition hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onStamp}
          className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/55 bg-gradient-to-r from-[#B83256]/92 to-[#DA8F3F]/92 px-4 py-2 text-xs font-semibold text-white shadow-[0_10px_26px_rgba(244,114,182,0.35)] backdrop-blur-xl transition hover:brightness-110 active:scale-95"
        >
          <Stamp className="h-3.5 w-3.5" />
          <span>{isStamped ? '再放飞折纸星鸽 ✈️' : '盖章签收 · 放飞星鸽'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenReply}
          className="inline-flex items-center gap-1 rounded-full border border-amber-200/40 bg-black/52 px-3.5 py-2 text-xs font-medium text-amber-100 backdrop-blur-xl transition hover:bg-black/70 active:scale-95"
        >
          <span>✉️ 给 2027 回信</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-full border border-white/18 bg-black/48 px-3.5 py-2 text-xs font-medium text-slate-200 backdrop-blur-xl transition hover:bg-black/68 hover:text-white active:scale-95"
        >
          <span>收回信封</span>
        </button>
      </div>
    </motion.div>
  );
}

export default function PostboxScene() {
  const exitScene = useIslandStore((s) => s.exitScene);
  const setSceneTransitioning = useIslandStore((s) => s.setSceneTransitioning);
  const secretUnlocked = useIslandStore((s) => s.secretUnlocked);
  const demoMidnightMode = useIslandStore((s) => s.demoMidnightMode);
  const unlockSecret = useIslandStore((s) => s.unlockSecret);
  const checkSecretUnlocked = useIslandStore((s) => s.isSecretLetterUnlocked);

  const stage = usePostboxTheaterStore((s) => s.stage);
  const openUnsealed = usePostboxTheaterStore((s) => s.openUnsealed);
  const secretUnsealed = usePostboxTheaterStore((s) => s.secretUnsealed);
  const stampedOpen = usePostboxTheaterStore((s) => s.stampedOpen);
  const stampedSecret = usePostboxTheaterStore((s) => s.stampedSecret);
  const sealShatterToken = usePostboxTheaterStore((s) => s.sealShatterToken);
  const sealShatterTarget = usePostboxTheaterStore((s) => s.sealShatterTarget);
  const waxPullProgress = usePostboxTheaterStore((s) => s.waxPullProgress);
  const replies = usePostboxTheaterStore((s) => s.replies);
  const resetForEnter = usePostboxTheaterStore((s) => s.resetForEnter);
  const setStage = usePostboxTheaterStore((s) => s.setStage);
  const triggerReplay = usePostboxTheaterStore((s) => s.triggerReplay);
  const triggerSealShatter = usePostboxTheaterStore((s) => s.triggerSealShatter);
  const triggerLetterJump = usePostboxTheaterStore((s) => s.triggerLetterJump);
  const triggerChainShatter = usePostboxTheaterStore((s) => s.triggerChainShatter);
  const triggerStampAndPlane = usePostboxTheaterStore((s) => s.triggerStampAndPlane);
  const deliverReply = usePostboxTheaterStore((s) => s.deliverReply);
  const markReplyEmailSent = usePostboxTheaterStore((s) => s.markReplyEmailSent);

  const [riddleInput, setRiddleInput] = useState('');
  const [riddleError, setRiddleError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [chainBreaking, setChainBreaking] = useState(false);
  const [unsealPhaseText, setUnsealPhaseText] = useState<string | null>(null);

  const recipientName = useProfileNamesStore((s) => s.recipientName);
  const [replyText, setReplyText] = useState('');
  const [replySenderName, setReplySenderName] = useState<string>(recipientName);
  const replySenderEditedRef = useRef(false);

  useEffect(() => {
    if (!replySenderEditedRef.current) {
      setReplySenderName(recipientName);
    }
  }, [recipientName]);
  const [replyMoodStamp, setReplyMoodStamp] = useState<string>(REPLY_MOOD_STAMPS[1]);
  const [replyDeliveringText, setReplyDeliveringText] = useState<string | null>(null);
  const [showSavedReplies, setShowSavedReplies] = useState(false);
  const [mailReady, setMailReady] = useState<boolean | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const exitingRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const handledSealTokenRef = useRef(sealShatterToken);

  const isSecretReady = secretUnlocked || demoMidnightMode || checkSecretUnlocked();

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const showToast = useCallback((msg: string, duration = 4200) => {
    setToast(msg);
    const id = window.setTimeout(() => setToast(null), duration);
    timersRef.current.push(id);
  }, []);

  useEffect(() => {
    resetForEnter();
    playPostboxIntroSfx();
    return clearTimers;
  }, [resetForEnter, clearTimers]);

  // 进入回信页时动态探测 FastAPI QQ 邮箱直达状态，点亮「极光直达 QQ 邮箱已就绪」微标
  useEffect(() => {
    if (stage !== 'reply') return;
    let cancelled = false;
    void fetchPostboxMailStatus().then((res) => {
      if (!cancelled) setMailReady(Boolean(res.configured));
    });
    return () => {
      cancelled = true;
    };
  }, [stage]);

  // 统一监听 3D 蜡封爆裂信号（拖动拉满后 0.14s 瞬间轰然爆裂 → 0.58s 掀盖 → 1.54s 跃纸！）
  useEffect(() => {
    if (sealShatterToken === handledSealTokenRef.current) return;
    handledSealTokenRef.current = sealShatterToken;

    playWaxSealCrackSfx();
    setUnsealPhaseText('✨ 蜡封轰然爆裂星散！');

    const t1 = window.setTimeout(() => {
      setUnsealPhaseText('✦ 信封缓缓打开 · 高定祝福信笺正跃出…');
    }, 620);

    const t2 = window.setTimeout(() => {
      setUnsealPhaseText(null);
      setStage(sealShatterTarget === 'open' ? 'reading_open' : 'reading_secret');
    }, 1540);

    timersRef.current.push(t1, t2);
  }, [sealShatterToken, sealShatterTarget, setStage]);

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
      if (e.key === 'Escape') handleExit();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit]);

  const openEnvelopeAction = (target: 'open' | 'secret') => {
    const unsealed = target === 'open' ? openUnsealed : secretUnsealed;
    if (unsealed && (target === 'open' || isSecretReady)) {
      playWaxSealCrackSfx();
      triggerLetterJump(target);
      setStage(target === 'open' ? 'reading_open' : 'reading_secret');
    } else {
      setStage(target === 'open' ? 'inspect_open' : 'inspect_secret');
    }
  };

  const handleTriggerWaxExplosion = (target: 'open' | 'secret') => {
    if (unsealPhaseText !== null) return;
    triggerSealShatter(target);
  };

  const handleVerifyRiddle = (e: React.FormEvent) => {
    e.preventDefault();
    const res = verifySecretAnswer(riddleInput, giftConfig.letters.secretLetter.acceptedAnswers);
    if (!res.ok) {
      setRiddleError(
        res.errorCode === 'SECRET_EMPTY'
          ? '先输入每年零点都会说的那句暗号吧~'
          : '差一点点哦，可以点开下面的小提示看看~',
      );
      return;
    }
    setRiddleError(null);
    setChainBreaking(true);
    playChainBreakSfx();
    triggerChainShatter();
    unlockSecret();
    showToast('✦ 星尘锁链已绷断！轻点蓝色蜡封即可唤醒爆裂启封', 3600);
    const id = window.setTimeout(() => {
      setChainBreaking(false);
    }, 950);
    timersRef.current.push(id);
  };

  const handleStampLetter = (target: 'open' | 'secret') => {
    playStampReceiptAndPlaneSfx();
    triggerStampAndPlane(target);
    showToast('✈️ 已盖下「2027 星境签收邮戳」· 发光折纸星鸽已飞入极光夜空！', 4800);
  };

  const handleSubmitReply = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = replyText.trim();
    if (!cleaned || replyDeliveringText !== null) return;
    const finalSender = replySenderName.trim() || giftConfig.recipient.nickname;

    const savedReply = deliverReply({
      text: cleaned,
      senderName: finalSender,
      moodLabel: replyMoodStamp,
    });
    playReplyDropSfx();
    setReplyText('');
    setShowSavedReplies(false);

    // 异步并行投递至 FastAPI QQ 邮箱 SMTP 后端，零阻塞 3D 装封入筒物理动画！
    const emailPromise = sendPostboxReplyEmailApi({
      replyId: savedReply.id,
      message: cleaned,
      senderName: finalSender,
      moodLabel: replyMoodStamp,
    });

    setReplyDeliveringText('✉️ 正在把回信信纸放入 3D 鎏金信封…');
    const t1 = window.setTimeout(() => {
      setReplyDeliveringText('🔴 正在合拢信封盖并压印酒红蜡封…');
    }, 700);
    const t2 = window.setTimeout(() => {
      setReplyDeliveringText('📮 封缄完成！回信正划出弧线投进极光邮筒…');
    }, 1300);
    const t3 = window.setTimeout(() => {
      setReplyDeliveringText(null);
      void emailPromise.then((res) => {
        if (res.sent) {
          markReplyEmailSent(savedReply.id, true);
          showToast('📮 回信已投进极光邮筒，并已化作鎏金星夜信纸送达 QQ 邮箱！', 5200);
        } else if (!res.configured) {
          showToast('📮 回信已永久封存在极光邮筒（配置 .env 后可同步推送 QQ 邮箱）', 4600);
        } else {
          showToast(`📮 回信已封存在本地邮筒（${res.reason ?? 'QQ 邮箱推送暂未连通'}）`, 4800);
        }
      });
    }, 2220);
    timersRef.current.push(t1, t2, t3);
  };

  const readingTarget: 'open' | 'secret' | null =
    stage === 'reading_open' ? 'open' : stage === 'reading_secret' ? 'secret' : null;
  const currentLetter = useMemo(() => {
    if (readingTarget === 'open') return giftConfig.letters.openLetter;
    if (readingTarget === 'secret') return giftConfig.letters.secretLetter;
    return null;
  }, [readingTarget]);

  const isStamped = readingTarget === 'open' ? stampedOpen : stampedSecret;
  const todayStamp = useMemo(() => formatDateBadge(), []);
  const showLetterbox = stage === 'intro';

  return (
    <section
      aria-label="极光邮筒 3D 信笺驿站"
      className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between overflow-hidden text-slate-100"
    >
      {/* 2.35:1 宽银幕电影黑边（仅 4.2s 史诗开场期间降下，结束后丝滑退隐） */}
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ y: showLetterbox ? '0%' : '-105%' }}
        transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[9vh] max-h-[76px] bg-black/92"
      />
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ y: showLetterbox ? '0%' : '105%' }}
        transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[9vh] max-h-[76px] bg-black/92"
      />

      {/* 顶部极简透明悬浮栏（右侧预留全局右上角声音按钮空间） */}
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
            onClick={() => setStage(stage === 'reply' ? 'choose' : 'reply')}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-medium backdrop-blur-xl transition active:scale-95 ${
              stage === 'reply'
                ? 'border-amber-200/60 bg-amber-300/24 text-amber-100'
                : 'border-white/15 bg-black/38 text-slate-100 hover:bg-black/55'
            }`}
          >
            <Mail className="h-3.5 w-3.5 text-amber-200" />
            <span>
              {stage === 'reply' ? '回看信封' : `回信 ${replies.length > 0 ? `(${replies.length})` : ''}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              clearTimers();
              setUnsealPhaseText(null);
              setReplyDeliveringText(null);
              setChainBreaking(false);
              triggerReplay();
              playPostboxIntroSfx();
            }}
            aria-label="重播星辉门扉开场"
            title="重播开场"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/38 text-slate-100 backdrop-blur-xl transition hover:bg-black/55 active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* 顶部柔和提示气泡 */}
      <div className="pointer-events-none relative z-40 flex justify-center px-4">
        <AnimatePresence>
          {toast ? (
            <motion.p
              key={toast}
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              className="rounded-full border border-amber-200/35 bg-black/68 px-4 py-1.5 text-center text-xs text-amber-100 shadow-[0_10px_28px_rgba(0,0,0,0.5)] backdrop-blur-xl"
            >
              {toast}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>

      {/* 主体动态剧场层 */}
      <div
        className={`pointer-events-none relative z-40 flex flex-1 flex-col px-4 pb-[max(1.1rem,env(safe-area-inset-bottom))] ${
          readingTarget || (stage === 'reply' && replyDeliveringText === null)
            ? 'justify-center pb-5'
            : 'justify-end'
        }`}
      >
        <AnimatePresence mode="wait">
          {/* 阶段 1：3.85s 星羽旋流电影大片开场字幕 */}
          {stage === 'intro' ? (
            <motion.div
              key="postbox-intro-hint"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="mx-auto flex flex-col items-center gap-2 pb-1 text-center"
            >
              <p className="rounded-full border border-amber-200/28 bg-black/55 px-4 py-1.5 text-[0.72rem] tracking-[0.16em] text-amber-100/92 backdrop-blur-xl">
                ✦ 星羽折纸穿越极光雪谷 · 正在唤醒午夜邮筒…
              </p>
            </motion.div>
          ) : null}

          {/* 阶段 2：选信胶囊 */}
          {stage === 'choose' ? (
            <motion.div
              key="postbox-choose-dock"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto mx-auto flex w-full max-w-md flex-col items-center gap-2"
            >
              <p className="text-[0.68rem] tracking-[0.14em] text-amber-100/85 drop-shadow">
                轻点空中任意 3D 信封，或在下方挑选启封
              </p>

              <div className="grid w-full grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openEnvelopeAction('open')}
                  className="flex items-center justify-center gap-1.5 rounded-2xl border border-rose-300/45 bg-gradient-to-br from-[#6D1A38]/85 to-[#330D21]/88 px-3 py-2.5 text-xs font-semibold text-amber-50 shadow-[0_12px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl transition hover:brightness-115 active:scale-95"
                >
                  <span>💌</span>
                  <span>{openUnsealed ? '抽出《写在登岛之前》' : '拆开《写在登岛之前》'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => openEnvelopeAction('secret')}
                  className="flex items-center justify-center gap-1.5 rounded-2xl border border-indigo-300/45 bg-gradient-to-br from-[#1C2A62]/85 to-[#0D1333]/88 px-3 py-2.5 text-xs font-semibold text-indigo-50 shadow-[0_12px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl transition hover:brightness-115 active:scale-95"
                >
                  <span>{isSecretReady ? '✨' : '🔒'}</span>
                  <span>
                    {!isSecretReady
                      ? '解锁《零点密信》'
                      : secretUnsealed
                        ? '抽出《零点密信》'
                        : '拆开《零点密信》'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setStage('reply')}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-4 py-1.5 text-[0.7rem] text-amber-100/90 backdrop-blur-xl transition hover:border-amber-200/40 hover:bg-black/65 active:scale-95"
              >
                <span>📮 给 2027 的自己 / 老朋友投一封回信</span>
              </button>
            </motion.div>
          ) : null}

          {/* 阶段 3A：公开信直接按住拖动蜡封拉扯 → 16 块 3D 蜡封爆裂解体 */}
          {stage === 'inspect_open' ? (
            <motion.div
              key="inspect-open-panel"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              className="pointer-events-auto mx-auto flex w-full max-w-md flex-col items-center gap-2 pb-1"
            >
              {unsealPhaseText ? (
                <motion.p
                  key={unsealPhaseText}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="rounded-full border border-amber-200/48 bg-black/62 px-4 py-2 text-xs font-medium tracking-widest text-amber-100 shadow-[0_10px_28px_rgba(0,0,0,0.5)] backdrop-blur-xl"
                >
                  {unsealPhaseText}
                </motion.p>
              ) : (
                <>
                  <DragWaxSealOverlay
                    variant="open"
                    onTriggerExplode={() => handleTriggerWaxExplosion('open')}
                  />
                  <div className="pointer-events-none flex flex-col items-center gap-1.5">
                    <div className="inline-flex items-center gap-2 rounded-full border border-amber-200/45 bg-black/55 px-5 py-2 text-xs font-medium tracking-widest text-amber-100 shadow-[0_0_24px_rgba(255,214,132,0.28)] backdrop-blur-xl">
                      <Move className="h-3.5 w-3.5 text-amber-200" />
                      <span>
                        {waxPullProgress > 0.05
                          ? `✦ 正在拉扯蜡封 ${Math.round(waxPullProgress * 100)}% · 继续拉开震碎！`
                          : '按住上方 3D 蜡封向任意方向拉扯 · 震碎启封'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStage('choose')}
                    className="relative z-40 inline-flex items-center gap-1 text-[0.7rem] text-slate-300/80 hover:text-white"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    返回重选信封
                  </button>
                </>
              )}
            </motion.div>
          ) : null}

          {/* 阶段 3B：隐藏密信（暗号断链 / 蓝金蜡封爆裂启封） */}
          {stage === 'inspect_secret' ? (
            <motion.div
              key="inspect-secret-panel"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              className="pointer-events-auto mx-auto flex w-full max-w-md flex-col items-center gap-2.5 pb-1"
            >
              {!isSecretReady ? (
                <div className="w-full rounded-[1.5rem] border border-indigo-300/35 bg-[#0A102B]/84 p-4 shadow-[0_20px_54px_rgba(0,0,0,0.6)] backdrop-blur-2xl">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-amber-300" />
                      <h2 className="text-xs font-semibold tracking-wide text-indigo-100">
                        解开星尘锁链 · 零点暗号
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStage('choose')}
                      aria-label="返回选信"
                      className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="mt-2 text-xs leading-5 text-slate-200/90">
                    {giftConfig.letters.secretLetter.riddleQuestion}
                  </p>

                  <form onSubmit={handleVerifyRiddle} className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={riddleInput}
                      onChange={(e) => {
                        setRiddleInput(e.target.value);
                        if (riddleError) setRiddleError(null);
                      }}
                      placeholder="输入那句零点祝福（如：新年快乐）"
                      className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-amber-200/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-r from-amber-300 to-indigo-300 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110 active:scale-95"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      断链
                    </button>
                  </form>

                  {riddleError ? (
                    <p className="mt-1.5 text-[0.68rem] text-rose-300">{riddleError}</p>
                  ) : null}

                  <div className="mt-2 flex items-center justify-between text-[0.66rem]">
                    <button
                      type="button"
                      onClick={() => setShowHint((prev) => !prev)}
                      className="text-indigo-200/85 underline-offset-4 hover:underline"
                    >
                      {showHint ? '收起提示' : '给我一个暗号提示'}
                    </button>
                    <span className="text-slate-400">或在观星台演练零点自动解锁</span>
                  </div>

                  {showHint ? (
                    <p className="mt-2 rounded-xl border border-indigo-200/20 bg-indigo-950/60 px-3 py-1.5 text-[0.68rem] text-indigo-100">
                      💡 {giftConfig.letters.secretLetter.hint}
                    </p>
                  ) : null}
                </div>
              ) : chainBreaking ? (
                <p className="rounded-full border border-amber-200/45 bg-black/58 px-4 py-2 text-xs font-medium tracking-widest text-amber-100 backdrop-blur-xl">
                  ✦ 金色星链崩裂 · 封印已解除！
                </p>
              ) : unsealPhaseText ? (
                <motion.p
                  key={unsealPhaseText}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="rounded-full border border-sky-200/48 bg-black/62 px-4 py-2 text-xs font-medium tracking-widest text-sky-100 shadow-[0_10px_28px_rgba(0,0,0,0.5)] backdrop-blur-xl"
                >
                  {unsealPhaseText}
                </motion.p>
              ) : (
                <>
                  <DragWaxSealOverlay
                    variant="secret"
                    onTriggerExplode={() => handleTriggerWaxExplosion('secret')}
                  />
                  <div className="pointer-events-none flex flex-col items-center gap-1.5">
                    <div className="inline-flex items-center gap-2 rounded-full border border-sky-200/45 bg-black/55 px-5 py-2 text-xs font-medium tracking-widest text-sky-100 shadow-[0_0_24px_rgba(128,188,255,0.28)] backdrop-blur-xl">
                      <Move className="h-3.5 w-3.5 text-sky-200" />
                      <span>
                        {waxPullProgress > 0.05
                          ? `✦ 正在拉扯蓝金蜡封 ${Math.round(waxPullProgress * 100)}% · 继续拉开震碎！`
                          : '按住上方 3D 蓝金蜡封向任意方向拉扯 · 震碎启封'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStage('choose')}
                    className="relative z-40 inline-flex items-center gap-1 text-[0.7rem] text-slate-300/80 hover:text-white"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    返回重选信封
                  </button>
                </>
              )}
            </motion.div>
          ) : null}

          {/* 阶段 4：跃出式标准高定祝福信纸 */}
          {currentLetter && readingTarget ? (
            <LuxuryStationeryCard
              variant={readingTarget}
              title={currentLetter.title}
              paragraphs={currentLetter.paragraphs}
              signature={currentLetter.signature}
              isStamped={isStamped}
              todayStamp={todayStamp}
              onStamp={() => handleStampLetter(readingTarget)}
              onOpenReply={() => setStage('reply')}
              onClose={() => setStage('choose')}
            />
          ) : null}

          {/* 阶段 5：给 2027 的回信（象牙祝福信纸 + 心情邮戳 + 自定义落款 + FastAPI QQ 邮箱直达！） */}
          {stage === 'reply' ? (
            replyDeliveringText ? (
              <motion.div
                key="reply-delivering-caption"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                className="mx-auto pb-2 text-center"
              >
                <p className="rounded-full border border-amber-200/45 bg-black/62 px-4 py-2 text-xs font-medium tracking-widest text-amber-100 shadow-[0_12px_30px_rgba(0,0,0,0.5)] backdrop-blur-xl">
                  {replyDeliveringText}
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="reply-stationery-card"
                initial={{ opacity: 0, y: 36, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -42, scale: 0.42, rotateX: 22 }}
                transition={{ type: 'spring', stiffness: 230, damping: 23 }}
                className="pointer-events-auto relative mx-auto flex w-full max-w-[420px] flex-col items-center gap-2.5"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-4 -z-10 rounded-[2rem] bg-[radial-gradient(circle_at_50%_45%,rgba(255,216,132,0.3),rgba(255,140,188,0.14)_55%,transparent_80%)] blur-2xl"
                />

                <form
                  onSubmit={handleSubmitReply}
                  className="relative w-full overflow-hidden rounded-[1.35rem] border border-[#DFBA78]/85 bg-[linear-gradient(162deg,#FFFDF7_0%,#FBF1DC_52%,#F3DFB9_100%)] px-6 pb-5 pt-5 text-[#3C2420] shadow-[0_26px_68px_rgba(0,0,0,0.65)]"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-2.5 rounded-[0.95rem] border border-[#C89444]/45"
                  />
                  <FiligreeCorner className="absolute left-3.5 top-3.5" stroke="#C49142" />
                  <FiligreeCorner className="absolute right-3.5 top-3.5 rotate-90" stroke="#C49142" />
                  <FiligreeCorner className="absolute bottom-3.5 left-3.5 -rotate-90" stroke="#C49142" />
                  <FiligreeCorner className="absolute bottom-3.5 right-3.5 rotate-180" stroke="#C49142" />

                  <div className="relative z-10">
                    <div className="flex items-start justify-between gap-3">
                      <div className="pt-0.5">
                        <p className="text-[0.6rem] uppercase tracking-[0.26em] text-[#9B6B2F]">
                          Aurora Reply Capsule · QQ Mail Express
                        </p>
                        <h2 className="mt-1 font-serif text-base font-bold tracking-wider text-[#6A1D35]">
                          致 2027 年的我们：
                        </h2>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-[1.5px] w-16 rounded-full bg-gradient-to-r from-[#C89444] to-transparent" />
                          {mailReady ? (
                            <span
                              data-testid="qq-mail-ready-badge"
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-2 py-0.5 text-[0.58rem] font-medium text-emerald-900"
                            >
                              <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                              极光直达 QQ 邮箱已就绪
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-start gap-2">
                        <div className="flex h-11 w-9 flex-col items-center justify-center rounded-sm border-2 border-dotted border-[#C89444] bg-[#7D1D3B] text-[#FFE5A4] shadow-sm">
                          <span className="text-xs leading-none">✦</span>
                          <span className="mt-0.5 font-mono text-[0.52rem] font-bold">2027</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setStage('choose')}
                          aria-label="返回选信"
                          className="rounded-full p-1 text-[#8A5A3A]/75 transition hover:bg-[#C89444]/15 hover:text-[#5A1D2F]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* 4 枚可选心情邮戳（将同步印入 QQ 邮箱 HTML 祝福信纸！） */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {REPLY_MOOD_STAMPS.map((stamp) => {
                        const active = replyMoodStamp === stamp;
                        return (
                          <button
                            key={stamp}
                            type="button"
                            onClick={() => setReplyMoodStamp(stamp)}
                            className={`rounded-full border px-2.5 py-0.5 text-[0.66rem] font-medium transition active:scale-95 ${
                              active
                                ? 'border-[#9E1F3F] bg-[#9E1F3F] text-[#FFF4DC] shadow-sm'
                                : 'border-[#C89444]/45 bg-[#FFF9EA]/80 text-[#7A4B27] hover:border-[#A65A38]'
                            }`}
                          >
                            {stamp}
                          </button>
                        );
                      })}
                    </div>

                    <textarea
                      rows={4}
                      maxLength={300}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="在这里写下想留给 2027 的自己，或写给老朋友的一句悄悄话（投递后将同步送达 QQ 邮箱）…"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(transparent, transparent 31px, rgba(196,145,66,0.24) 32px)',
                        backgroundPositionY: '3px',
                      }}
                      className="mt-2.5 w-full resize-none bg-transparent text-[0.84rem] leading-[2rem] tracking-wide text-[#3F2622] placeholder:text-[#9A7454]/65 focus:outline-none"
                    />

                    {/* 右下角可编辑落款 + 封缄投递按钮 */}
                    <div className="mt-2 flex items-end justify-between gap-2 border-t border-[#C89444]/25 pt-3">
                      <button
                        type="submit"
                        disabled={!replyText.trim()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#9E1F3F] via-[#C6455E] to-[#D48D3C] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_22px_rgba(158,31,63,0.32)] transition hover:brightness-110 active:scale-95 disabled:opacity-45"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>装封盖蜡 · 投进邮筒</span>
                      </button>

                      <div className="shrink-0 text-right">
                        <label className="flex items-center justify-end gap-1 font-serif text-xs font-semibold text-[#6A1D35]">
                          <span>——</span>
                          <input
                            type="text"
                            maxLength={16}
                            value={replySenderName}
                            onChange={(e) => setReplySenderName(e.target.value)}
                            aria-label="写信人落款署名"
                            className="w-16 border-b border-dashed border-[#C89444]/65 bg-transparent text-right font-serif text-xs font-semibold text-[#6A1D35] focus:border-[#9E1F3F] focus:outline-none"
                          />
                        </label>
                        <p className="mt-0.5 font-mono text-[0.6rem] tracking-widest text-[#8F6538]/85">
                          {todayStamp}
                        </p>
                      </div>
                    </div>
                  </div>
                </form>

                {replies.length > 0 ? (
                  <div className="w-full">
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setShowSavedReplies((prev) => !prev)}
                        className="rounded-full border border-amber-200/35 bg-black/52 px-3.5 py-1 text-[0.68rem] text-amber-100/90 backdrop-blur-xl transition hover:bg-black/70"
                      >
                        {showSavedReplies
                          ? `收起已封存回信 (${replies.length})`
                          : `📬 查看已投进邮筒的回信 (${replies.length})`}
                      </button>
                    </div>

                    <AnimatePresence>
                      {showSavedReplies ? (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="mt-2 max-h-36 space-y-1.5 overflow-y-auto rounded-2xl border border-amber-200/28 bg-black/62 p-2.5 [scrollbar-width:none] backdrop-blur-xl [&::-webkit-scrollbar]:hidden"
                        >
                          {replies.map((r) => (
                            <div
                              key={r.id}
                              className="rounded-xl border border-amber-200/18 bg-[#FFF9EB]/10 px-3 py-1.5 text-[0.72rem] leading-5 text-amber-50"
                            >
                              {r.moodLabel ? (
                                <span className="mb-0.5 inline-block rounded-full bg-amber-300/15 px-2 py-0.5 text-[0.6rem] text-amber-200">
                                  {r.moodLabel}
                                </span>
                              ) : null}
                              <p>{r.text}</p>
                              <p className="mt-0.5 text-right font-mono text-[0.58rem] text-amber-200/65">
                                {r.senderName ? `${r.senderName} · ` : ''}
                                {r.emailSent ? '已同步 QQ 邮箱 · ' : '已投递 · '}
                                {formatDateBadge(r.createdAt)}
                              </p>
                            </div>
                          ))}
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                ) : null}
              </motion.div>
            )
          ) : null}
        </AnimatePresence>
      </div>
    </section>
  );
}
