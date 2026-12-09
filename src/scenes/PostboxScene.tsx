/**
 * 📮 3D 午夜极光信笺驿站交互层 v2（叠加于 `PostboxStage3D` 上方）。
 *
 * - 开场 2.95s 极简旁白观赏流星折纸信使扎入精雕邮筒 + 螺旋金丝出信；
 * - 选信态：轻点空中 3D 鎏金信封或底部胶囊选中公开信 / 零点密信；
 * - 拆封态：指尖沿封口金线「一划拆封」碎裂 3D 火漆 + 3D 信封盖翻开 + 内部信笺物理跃出；
 * - 读信态：**跃出式标准高定祝福信纸**悬浮定格于敞开的 3D 信封正前方：
 *   - 公开信采用「暖金象牙羊皮信笺」（暖白纸底 + 深棕墨字 + 香槟金双框花枝角饰 + 右上角 2027 纪念邮票邮戳）；
 *   - 密信采用「午夜星绒鎏金绢纸」（深蓝星绢 + 月光银墨 + 银金星座花纹 + 极光晕染）；
 *   - 标准书信排版：左上角正式称呼（`亲爱的小满：`）、一纸完整正文（带可点击金光彩蛋批注）、
 *     右下角正式落款 + 日期 + 盖章红金邮戳；
 *   - 随指尖/鼠标轻移产生细腻 3D 卡片微倾与纸面烫金扫光（Foil Sheen），收起时优雅折回信封！
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  KeyRound,
  Mail,
  RotateCcw,
  Send,
  Sparkles,
  Stamp,
  X,
} from 'lucide-react';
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

/** 将段落中的彩蛋关键词渲染为微微泛金光的可点击批注词。 */
function AnnotatedParagraph({
  text,
  isLightPaper,
  activeNotePhrase,
  onSelectAnnotation,
}: {
  text: string;
  isLightPaper: boolean;
  activeNotePhrase: string | null;
  onSelectAnnotation: (item: { phrase: string; note: string }) => void;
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
        onClick={() => onSelectAnnotation(match)}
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

/** 触感式「沿金线一划拆开火漆」滑轨组件。 */
function SwipeToUnsealBar({
  variant,
  onComplete,
}: {
  variant: 'open' | 'secret';
  onComplete: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const completedRef = useRef(false);
  const lastTickRef = useRef(0);
  const sliceProgress = usePostboxTheaterStore((s) => s.sliceProgress);
  const setSliceProgress = usePostboxTheaterStore((s) => s.setSliceProgress);

  const updateFromClientX = (clientX: number) => {
    const track = trackRef.current;
    if (!track || completedRef.current) return;
    const rect = track.getBoundingClientRect();
    const raw = (clientX - rect.left - 24) / Math.max(1, rect.width - 48);
    const p = Math.max(0, Math.min(1, raw));
    setSliceProgress(p);

    if (Math.abs(p - lastTickRef.current) >= 0.14) {
      lastTickRef.current = p;
      playEnvelopeSliceTickSfx(p);
    }

    if (p >= 0.84) {
      completedRef.current = true;
      draggingRef.current = false;
      setSliceProgress(1);
      onComplete();
    }
  };

  return (
    <div className="flex w-full flex-col items-center gap-2.5">
      <div
        ref={trackRef}
        onPointerDown={(e) => {
          if (completedRef.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          if (!completedRef.current) {
            draggingRef.current = false;
            setSliceProgress(0);
          }
        }}
        onPointerCancel={() => {
          if (!completedRef.current) {
            draggingRef.current = false;
            setSliceProgress(0);
          }
        }}
        className={`relative flex h-12 w-full max-w-[310px] touch-none select-none items-center overflow-hidden rounded-full border p-1 shadow-[0_12px_34px_rgba(0,0,0,0.55)] backdrop-blur-2xl ${
          variant === 'open'
            ? 'border-amber-200/45 bg-black/52'
            : 'border-sky-200/45 bg-black/52'
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-y-0 left-0 rounded-full transition-[width] duration-75 ${
            variant === 'open'
              ? 'bg-gradient-to-r from-rose-500/45 via-amber-300/45 to-amber-200/60'
              : 'bg-gradient-to-r from-indigo-500/45 via-sky-300/45 to-amber-200/55'
          }`}
          style={{ width: `${Math.max(12, sliceProgress * 100)}%` }}
        />

        <span className="pointer-events-none relative z-10 w-full text-center text-xs font-medium tracking-widest text-amber-100/90">
          {sliceProgress > 0.15 ? '✦ 正在划开火漆封印…' : '沿金线向右一划 · 拆开火漆 →'}
        </span>

        <div
          style={{ left: `calc(${sliceProgress * 82}% + 4px)` }}
          className={`pointer-events-none absolute top-1 z-20 flex h-10 w-10 items-center justify-center rounded-full border text-sm shadow-[0_0_20px_rgba(255,218,132,0.75)] ${
            variant === 'open'
              ? 'border-amber-100 bg-gradient-to-br from-[#FFE8A6] to-[#D97236] text-rose-950'
              : 'border-sky-100 bg-gradient-to-br from-[#D6ECFF] to-[#4A76E8] text-slate-950'
          }`}
        >
          ✦
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          if (completedRef.current) return;
          completedRef.current = true;
          onComplete();
        }}
        className="text-[0.68rem] tracking-wider text-slate-300/85 underline-offset-4 transition hover:text-amber-100 hover:underline"
      >
        或轻点这里直接启封火漆
      </button>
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
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sheenX: 50, sheenY: 30 });
  const [activeAnnotation, setActiveAnnotation] = useState<{ phrase: string; note: string } | null>(
    null,
  );
  const setMood = usePostboxTheaterStore((s) => s.setMood);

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
      {/* 纸背后发散的柔和极光金芒光晕 */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-4 -z-10 rounded-[2.2rem] blur-2xl ${
          isLight
            ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(255,216,132,0.34),rgba(255,140,188,0.16)_55%,transparent_80%)]'
            : 'bg-[radial-gradient(circle_at_50%_45%,rgba(126,174,255,0.32),rgba(196,138,255,0.18)_55%,transparent_80%)]'
        }`}
      />

      {/* 3D 微倾高定信纸本体 */}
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
        {/* 实时跟随指尖的纸面烫金扫光（Foil Sheen） */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
          style={{
            background: isLight
              ? `radial-gradient(circle 220px at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(255,244,205,0.45), transparent 70%)`
              : `radial-gradient(circle 220px at ${tilt.sheenX}% ${tilt.sheenY}%, rgba(162,208,255,0.18), transparent 70%)`,
          }}
        />

        {/* 双层高定内嵌金箔线框 + 四角雕花 */}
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

        {/* 信纸可滚动内容区（隐藏原生滚动条，一纸完整呈现：左上角称呼 + 正文 + 右下角落款） */}
        <div
          className="relative z-20 flex-1 overflow-y-auto px-6 pb-6 pt-6 [scrollbar-width:none] sm:px-7 [&::-webkit-scrollbar]:hidden"
          style={{
            backgroundImage: isLight
              ? 'repeating-linear-gradient(transparent, transparent 31px, rgba(196,145,66,0.14) 32px)'
              : 'repeating-linear-gradient(transparent, transparent 31px, rgba(168,196,255,0.1) 32px)',
            backgroundPositionY: '18px',
          }}
        >
          {/* 顶排：左上角收信人称呼 + 右上角 2027 复古邮票与邮戳 */}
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
                  ? `亲爱的 ${giftConfig.recipient.nickname}：`
                  : `致 零点后的 ${giftConfig.recipient.nickname}：`}
              </h2>
              <div
                className={`mt-1 h-[1.5px] w-20 rounded-full ${
                  isLight
                    ? 'bg-gradient-to-r from-[#C89444] to-transparent'
                    : 'bg-gradient-to-r from-amber-300/85 to-transparent'
                }`}
              />
            </div>

            {/* 右上角精致邮票 + 圆形邮戳 */}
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

          {/* 标准信纸正文：逐段柔和浮现（保留金光彩蛋批注互动） */}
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

          {/* 点击金光词弹出的手写小批注便签 */}
          <AnimatePresence>
            {activeAnnotation ? (
              <motion.div
                key={activeAnnotation.phrase}
                initial={{ opacity: 0, y: 8, rotate: -1 }}
                animate={{ opacity: 1, y: 0, rotate: -0.6 }}
                exit={{ opacity: 0, y: 6 }}
                className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs leading-5 shadow-sm ${
                  isLight
                    ? 'border-[#D49D4A]/60 bg-[#FFF7DF] text-[#6D3A1F]'
                    : 'border-amber-300/45 bg-amber-300/14 text-amber-100'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p>📝 悄悄批注：{activeAnnotation.note}</p>
                  <button
                    type="button"
                    onClick={() => setActiveAnnotation(null)}
                    aria-label="关闭批注"
                    className="shrink-0 opacity-70 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </motion.div>
            ) : (
              <p
                className={`mt-3 text-[0.65rem] ${
                  isLight ? 'text-[#9B6B2F]/80' : 'text-amber-200/65'
                }`}
              >
                ✦ 轻点信中带虚线的金光词，能翻出隐藏小批注
              </p>
            )}
          </AnimatePresence>

          {/* 右下角标准落款 + 写信日期 + 盖章红金签收邮戳 */}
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

      {/* 信纸下方极简操作胶囊（保留下方敞开的 3D 信封作为实体底托视觉可见） */}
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
  const replies = usePostboxTheaterStore((s) => s.replies);
  const resetForEnter = usePostboxTheaterStore((s) => s.resetForEnter);
  const setStage = usePostboxTheaterStore((s) => s.setStage);
  const triggerReplay = usePostboxTheaterStore((s) => s.triggerReplay);
  const triggerSealShatter = usePostboxTheaterStore((s) => s.triggerSealShatter);
  const triggerLetterJump = usePostboxTheaterStore((s) => s.triggerLetterJump);
  const triggerChainShatter = usePostboxTheaterStore((s) => s.triggerChainShatter);
  const triggerStampAndPlane = usePostboxTheaterStore((s) => s.triggerStampAndPlane);
  const deliverReply = usePostboxTheaterStore((s) => s.deliverReply);

  const [riddleInput, setRiddleInput] = useState('');
  const [riddleError, setRiddleError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [chainBreaking, setChainBreaking] = useState(false);
  const [unsealingAnim, setUnsealingAnim] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const exitingRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const isSecretReady = secretUnlocked || demoMidnightMode || checkSecretUnlocked();

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const showToast = useCallback((msg: string, duration = 3800) => {
    setToast(msg);
    const id = window.setTimeout(() => setToast(null), duration);
    timersRef.current.push(id);
  }, []);

  useEffect(() => {
    resetForEnter();
    playPostboxIntroSfx();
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

  const handleCompleteUnseal = (target: 'open' | 'secret') => {
    if (unsealingAnim) return;
    setUnsealingAnim(true);
    playWaxSealCrackSfx();
    triggerSealShatter(target);
    // 0.72s 给 3D 火漆碎裂 + 信封盖翻开 + 内部信纸物理跃出留足电影呼吸感，再无缝跃出高定信纸！
    const id = window.setTimeout(() => {
      setUnsealingAnim(false);
      setStage(target === 'open' ? 'reading_open' : 'reading_secret');
    }, 720);
    timersRef.current.push(id);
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
    showToast('✦ 星尘锁链已绷断！现在可以划开蓝色火漆啦', 3600);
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
    if (!cleaned) return;
    deliverReply(cleaned);
    playReplyDropSfx();
    setReplyText('');
    showToast('📮 你的 2027 回信已飞入极光邮筒，稳稳封存好啦！', 4200);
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

  return (
    <section
      aria-label="极光邮筒 3D 信笺驿站"
      className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between overflow-hidden text-slate-100"
    >
      {/* 顶部极简透明悬浮栏 */}
      <header className="pointer-events-none relative z-20 flex items-center justify-between gap-2 px-4 pb-2 pt-[max(0.95rem,env(safe-area-inset-top))]">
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
              setUnsealingAnim(false);
              setChainBreaking(false);
              triggerReplay();
              playPostboxIntroSfx();
            }}
            aria-label="重播流星投递开场"
            title="重播开场"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/38 text-slate-100 backdrop-blur-xl transition hover:bg-black/55 active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* 顶部柔和提示气泡 */}
      <div className="pointer-events-none relative z-20 flex justify-center px-4">
        <AnimatePresence>
          {toast ? (
            <motion.p
              key={toast}
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              className="rounded-full border border-amber-200/35 bg-black/65 px-4 py-1.5 text-center text-xs text-amber-100 shadow-[0_10px_28px_rgba(0,0,0,0.5)] backdrop-blur-xl"
            >
              {toast}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>

      {/* 主体动态剧场层 */}
      <div
        className={`pointer-events-none relative z-20 flex flex-1 flex-col px-4 pb-[max(1.1rem,env(safe-area-inset-bottom))] ${
          readingTarget ? 'justify-center pb-6' : 'justify-end'
        }`}
      >
        <AnimatePresence mode="wait">
          {/* 阶段 1：3.0s 极光流星信使投递开场 */}
          {stage === 'intro' ? (
            <motion.div
              key="postbox-intro-hint"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="mx-auto flex flex-col items-center gap-2 pb-2 text-center"
            >
              <p className="rounded-full border border-amber-200/25 bg-black/48 px-4 py-1.5 text-xs tracking-widest text-amber-100/90 backdrop-blur-xl">
                ✦ 星穹折纸信使投递抵达 · 正在开启极光邮筒…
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

          {/* 阶段 3A：公开信一划拆火漆 */}
          {stage === 'inspect_open' ? (
            <motion.div
              key="inspect-open-panel"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              className="pointer-events-auto mx-auto flex w-full max-w-md flex-col items-center gap-3 pb-1"
            >
              {unsealingAnim ? (
                <p className="rounded-full border border-amber-200/45 bg-black/58 px-4 py-2 text-xs font-medium tracking-widest text-amber-100 backdrop-blur-xl">
                  ✦ 红金火漆碎裂 · 祝福信纸正在跃出…
                </p>
              ) : (
                <>
                  <SwipeToUnsealBar
                    variant="open"
                    onComplete={() => handleCompleteUnseal('open')}
                  />
                  <button
                    type="button"
                    onClick={() => setStage('choose')}
                    className="inline-flex items-center gap-1 text-[0.7rem] text-slate-300/80 hover:text-white"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    返回重选信封
                  </button>
                </>
              )}
            </motion.div>
          ) : null}

          {/* 阶段 3B：隐藏密信（暗号断链 / 蓝金火漆一划启封） */}
          {stage === 'inspect_secret' ? (
            <motion.div
              key="inspect-secret-panel"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              className="pointer-events-auto mx-auto flex w-full max-w-md flex-col items-center gap-3 pb-1"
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
              ) : unsealingAnim ? (
                <p className="rounded-full border border-sky-200/45 bg-black/58 px-4 py-2 text-xs font-medium tracking-widest text-sky-100 backdrop-blur-xl">
                  ✦ 蓝金火漆碎裂 · 零点星绢信纸正在跃出…
                </p>
              ) : (
                <>
                  <SwipeToUnsealBar
                    variant="secret"
                    onComplete={() => handleCompleteUnseal('secret')}
                  />
                  <button
                    type="button"
                    onClick={() => setStage('choose')}
                    className="inline-flex items-center gap-1 text-[0.7rem] text-slate-300/80 hover:text-white"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    返回重选信封
                  </button>
                </>
              )}
            </motion.div>
          ) : null}

          {/* 阶段 4：跃出式标准高定祝福信纸（悬浮在敞开 3D 信封正前方） */}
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

          {/* 阶段 5：给 2027 投一封回信 */}
          {stage === 'reply' ? (
            <motion.div
              key="reply-capsule-panel"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              className="pointer-events-auto mx-auto w-full max-w-md rounded-[1.6rem] border border-amber-200/32 bg-[#0D1024]/86 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.6)] backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-amber-50">📮 寄一封给 2027 的回信</h2>
                  <p className="mt-0.5 text-[0.66rem] text-slate-300/80">
                    写下想留给明年自己（或我）的话，投进眼前这座极光邮筒
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStage('choose')}
                  aria-label="返回选信"
                  className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitReply} className="mt-3 space-y-2.5">
                <textarea
                  rows={2}
                  maxLength={120}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="例如：2027 的我，希望你今天也很开心，别忘了找老朋友吃火锅…"
                  className="w-full resize-none rounded-xl border border-white/15 bg-white/[0.07] px-3 py-2 text-xs leading-5 text-white placeholder:text-slate-400 focus:border-amber-200/60 focus:outline-none"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[0.64rem] text-slate-400">
                    已封存 {replies.length} 封回信（本地永久保存）
                  </span>
                  <button
                    type="submit"
                    disabled={!replyText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-300 to-rose-300 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110 active:scale-95 disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5" />
                    投进极光邮筒
                  </button>
                </div>
              </form>

              {replies.length > 0 ? (
                <div className="mt-3 max-h-28 space-y-1.5 overflow-y-auto border-t border-white/10 pt-2.5">
                  {replies.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-white/8 bg-white/[0.04] px-3 py-1.5 text-[0.7rem] leading-5 text-slate-200"
                    >
                      <p>{r.text}</p>
                      <p className="mt-0.5 text-right text-[0.58rem] text-amber-200/60">
                        已投递 · {formatDateBadge(r.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </section>
  );
}
