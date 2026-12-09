/**
 * 📮 3D 午夜极光信笺驿站交互层（叠加于共享单 Canvas 的 `PostboxStage3D` 上方）。
 *
 * - 开场 2.65s 无遮挡观赏 3D 邮筒发光出信；
 * - 选信态：轻点 3D 悬浮信封或底部极简胶囊选中红金公开信 / 蓝银星链密信；
 * - 拆封态：指尖沿封口金线「一划拆封」驱动 3D 金火花裁纸刀，划满即炸碎 3D 立体火漆并掀开信封盖；
 * - 读信态：4 页会呼吸的电影手账信笺（背景雪速/流星/煤油灯随情绪变化）+ 金光关键词俏皮手写批注 +
 *   结尾亲手盖「2027 星境 · 已签收」纪念邮戳并放飞 3D 折纸星鸽纸飞机；
 * - 寄信态：写一封给 2027 的回信，亲眼看着 3D 迷你鎏金信封飞进眼前邮筒投信口并永久保存。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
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
import type { PostboxMood } from './postboxTheaterStore';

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

const PAGE_MOODS: readonly PostboxMood[] = ['neutral', 'snow_slow', 'meteor', 'warm_glow'];

function formatDateBadge(ms = Date.now()): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

/** 将段落中的彩蛋关键词渲染为微微泛金光的可点击批注词。 */
function AnnotatedParagraph({
  text,
  activeNotePhrase,
  onSelectAnnotation,
}: {
  text: string;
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
        className={`mx-0.5 inline rounded-md border-b border-dashed px-1 py-0.5 font-medium transition ${
          isActive
            ? 'border-amber-200 bg-amber-300/25 text-amber-100'
            : 'border-amber-200/70 bg-amber-300/10 text-amber-200 hover:bg-amber-300/22'
        }`}
      >
        {match.phrase}
        <span className="ml-0.5 text-[0.65rem] text-amber-300">✦</span>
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
        {/* 已划开的鎏金光轨 */}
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

        {/* 金色魔法裁纸滑块 */}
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

      {/* 无障碍 / 桌面一键启封兜底 */}
      <button
        type="button"
        onClick={() => {
          if (completedRef.current) return;
          completedRef.current = true;
          onComplete();
        }}
        className="text-[0.68rem] tracking-wider text-slate-300/80 underline-offset-4 transition hover:text-amber-100 hover:underline"
      >
        或轻点这里直接启封火漆
      </button>
    </div>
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
  const setMood = usePostboxTheaterStore((s) => s.setMood);
  const triggerReplay = usePostboxTheaterStore((s) => s.triggerReplay);
  const triggerSealShatter = usePostboxTheaterStore((s) => s.triggerSealShatter);
  const triggerChainShatter = usePostboxTheaterStore((s) => s.triggerChainShatter);
  const triggerStampAndPlane = usePostboxTheaterStore((s) => s.triggerStampAndPlane);
  const deliverReply = usePostboxTheaterStore((s) => s.deliverReply);

  const [pageIdx, setPageIdx] = useState(0);
  const [fullView, setFullView] = useState(false);
  const [activeAnnotation, setActiveAnnotation] = useState<{ phrase: string; note: string } | null>(
    null,
  );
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

  // 翻页同步背景 3D 情绪（雪速/流星/街灯暖光）
  useEffect(() => {
    if (stage === 'reading_open' || stage === 'reading_secret') {
      const targetMood = fullView ? 'warm_glow' : (PAGE_MOODS[pageIdx % PAGE_MOODS.length] ?? 'neutral');
      setMood(targetMood);
    }
  }, [stage, pageIdx, fullView, setMood]);

  const openEnvelopeAction = (target: 'open' | 'secret') => {
    setActiveAnnotation(null);
    setPageIdx(0);
    setFullView(false);
    const unsealed = target === 'open' ? openUnsealed : secretUnsealed;
    if (unsealed && (target === 'open' || isSecretReady)) {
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
    const id = window.setTimeout(() => {
      setUnsealingAnim(false);
      setPageIdx(0);
      setFullView(false);
      setActiveAnnotation(null);
      setStage(target === 'open' ? 'reading_open' : 'reading_secret');
    }, 980);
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
            <span>{stage === 'reply' ? '回看信封' : `回信 ${replies.length > 0 ? `(${replies.length})` : ''}`}</span>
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
            aria-label="重播飞信开场"
            title="重播开场飞信"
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
              className="rounded-full border border-amber-200/35 bg-black/62 px-4 py-1.5 text-center text-xs text-amber-100 shadow-[0_10px_28px_rgba(0,0,0,0.5)] backdrop-blur-xl"
            >
              {toast}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>

      {/* 中间 + 底部动态剧场交互层（保留 3D 邮筒、煤油街灯与信封绝佳视野） */}
      <div className="pointer-events-none relative z-20 flex flex-1 flex-col justify-end px-4 pb-[max(1.1rem,env(safe-area-inset-bottom))]">
        <AnimatePresence mode="wait">
          {/* 阶段 1：开场 2.65s 极简旁白 */}
          {stage === 'intro' ? (
            <motion.div
              key="postbox-intro-hint"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="mx-auto flex flex-col items-center gap-2 pb-2 text-center"
            >
              <p className="rounded-full border border-amber-200/25 bg-black/45 px-4 py-1.5 text-xs tracking-widest text-amber-100/90 backdrop-blur-xl">
                ✦ 午夜极光邮递抵达 · 两封鎏金信笺正在出箱…
              </p>
            </motion.div>
          ) : null}

          {/* 阶段 2：选信悬浮底部胶囊（同时支持直接点击空中的 3D 信封！） */}
          {stage === 'choose' ? (
            <motion.div
              key="postbox-choose-dock"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto mx-auto flex w-full max-w-md flex-col items-center gap-2"
            >
              <p className="text-[0.68rem] tracking-[0.14em] text-amber-100/80 drop-shadow">
                轻点空中任意 3D 信封，或在下方挑选启封
              </p>

              <div className="grid w-full grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openEnvelopeAction('open')}
                  className="flex items-center justify-center gap-1.5 rounded-2xl border border-rose-300/45 bg-gradient-to-br from-[#6D1A38]/85 to-[#330D21]/88 px-3 py-2.5 text-xs font-semibold text-amber-50 shadow-[0_12px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl transition hover:brightness-115 active:scale-95"
                >
                  <span>💌</span>
                  <span>{openUnsealed ? '重读《写在登岛之前》' : '拆开《写在登岛之前》'}</span>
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
                        ? '重读《零点密信》'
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
                <p className="rounded-full border border-amber-200/40 bg-black/55 px-4 py-2 text-xs font-medium tracking-widest text-amber-100 backdrop-blur-xl">
                  ✦ 红金火漆碎裂 · 正在展开星夜信笺…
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

          {/* 阶段 3B：隐藏密信（未解锁时显示星盘暗号锁；已解锁时一划拆蓝金火漆） */}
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
                  ✦ 蓝金火漆碎裂 · 正在展开零点密信…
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

          {/* 阶段 4：会呼吸的 4 页手账信笺 + 荧光笔批注 + 签收邮戳纸飞机 */}
          {currentLetter && readingTarget ? (
            <motion.article
              key={`reading-journal-${readingTarget}`}
              initial={{ opacity: 0, y: 26, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.96 }}
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto relative mx-auto flex max-h-[72dvh] w-full max-w-md flex-col overflow-hidden rounded-[1.75rem] border border-amber-200/32 bg-[linear-gradient(180deg,rgba(24,18,36,0.82),rgba(12,11,24,0.9))] shadow-[0_26px_70px_rgba(0,0,0,0.62)] backdrop-blur-2xl"
            >
              {/* 信纸顶栏 */}
              <div className="flex shrink-0 items-center justify-between border-b border-amber-200/15 px-5 py-3.5">
                <div>
                  <p className="text-[0.6rem] uppercase tracking-[0.28em] text-amber-200/80">
                    {readingTarget === 'open' ? 'Aurora Open Letter' : 'Midnight Secret Letter'} · To{' '}
                    {giftConfig.recipient.nickname}
                  </p>
                  <h2 className="mt-0.5 text-base font-semibold tracking-wide text-amber-50">
                    {currentLetter.title}
                  </h2>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFullView((prev) => !prev);
                      setActiveAnnotation(null);
                    }}
                    className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[0.64rem] text-amber-100 transition hover:bg-white/12"
                  >
                    {fullView ? '翻页模式' : '整篇阅览'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStage('choose')}
                    aria-label="收起信纸"
                    className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* 信纸正文区 */}
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                {fullView ? (
                  <div className="space-y-4 text-[0.84rem] leading-7 text-slate-100/95">
                    {currentLetter.paragraphs.map((para, idx) => (
                      <p key={`full-p-${idx}`}>
                        <AnnotatedParagraph
                          text={para}
                          activeNotePhrase={activeAnnotation?.phrase ?? null}
                          onSelectAnnotation={(a) =>
                            setActiveAnnotation((prev) => (prev?.phrase === a.phrase ? null : a))
                          }
                        />
                      </p>
                    ))}
                    <p className="pt-2 text-right text-xs font-medium tracking-wide text-amber-200">
                      {currentLetter.signature}
                    </p>
                  </div>
                ) : (
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={`page-${readingTarget}-${pageIdx}`}
                      initial={{ opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -14 }}
                      transition={{ duration: 0.28 }}
                      className="flex min-h-[145px] flex-col justify-between gap-4"
                    >
                      <p className="text-[0.88rem] leading-8 tracking-wide text-amber-50/95">
                        <AnnotatedParagraph
                          text={currentLetter.paragraphs[pageIdx] ?? ''}
                          activeNotePhrase={activeAnnotation?.phrase ?? null}
                          onSelectAnnotation={(a) =>
                            setActiveAnnotation((prev) => (prev?.phrase === a.phrase ? null : a))
                          }
                        />
                      </p>

                      {pageIdx === currentLetter.paragraphs.length - 1 ? (
                        <p className="text-right text-xs font-medium tracking-wide text-amber-200/95">
                          {currentLetter.signature}
                        </p>
                      ) : null}
                    </motion.div>
                  </AnimatePresence>
                )}

                {/* 点击泛金关键词弹出的俏皮好朋友手写批注贴纸 */}
                <AnimatePresence>
                  {activeAnnotation ? (
                    <motion.div
                      key={activeAnnotation.phrase}
                      initial={{ opacity: 0, y: 8, rotate: -1 }}
                      animate={{ opacity: 1, y: 0, rotate: -0.6 }}
                      exit={{ opacity: 0, y: 6 }}
                      className="mt-3.5 rounded-2xl border border-amber-300/40 bg-amber-300/14 px-3.5 py-2.5 text-xs leading-5 text-amber-100 shadow-inner"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p>📝 悄悄批注：{activeAnnotation.note}</p>
                        <button
                          type="button"
                          onClick={() => setActiveAnnotation(null)}
                          className="shrink-0 text-amber-200/70 hover:text-white"
                          aria-label="关闭批注"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  ) : (
                    <p className="mt-3 text-[0.64rem] text-amber-200/60">
                      ✦ 提示：轻点信中带虚线的金光词，能翻出隐藏小批注
                    </p>
                  )}
                </AnimatePresence>

                {/* 已签收红金纪念邮戳盖章印记 */}
                <AnimatePresence>
                  {isStamped ? (
                    <motion.div
                      key="commemorative-ink-stamp"
                      initial={{ opacity: 0, scale: 2.1, rotate: -22 }}
                      animate={{ opacity: 1, scale: 1, rotate: -10 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                      className="ml-auto mt-3 flex w-fit flex-col items-center rounded-xl border-2 border-dashed border-rose-300/70 bg-rose-500/12 px-3 py-1.5 text-center"
                    >
                      <span className="text-[0.6rem] font-bold tracking-[0.22em] text-rose-200">
                        2027 星境 · 已签收
                      </span>
                      <span className="text-[0.58rem] font-mono text-amber-200/90">
                        {todayStamp}
                      </span>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              {/* 底栏：翻页控制 + 尾页签收邮戳 & 投递回信 */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/28 px-4 py-3">
                {!fullView ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={pageIdx === 0}
                      onClick={() => {
                        setPageIdx((p) => Math.max(0, p - 1));
                        setActiveAnnotation(null);
                      }}
                      aria-label="上一页"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-amber-100 transition hover:bg-white/14 disabled:opacity-35"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-10 text-center font-mono text-[0.7rem] text-slate-300">
                      {pageIdx + 1} / {currentLetter.paragraphs.length}
                    </span>
                    <button
                      type="button"
                      disabled={pageIdx >= currentLetter.paragraphs.length - 1}
                      onClick={() => {
                        setPageIdx((p) => Math.min(currentLetter.paragraphs.length - 1, p + 1));
                        setActiveAnnotation(null);
                      }}
                      aria-label="下一页"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-amber-100 transition hover:bg-white/14 disabled:opacity-35"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStage('choose')}
                    className="text-xs text-slate-300 hover:text-white"
                  >
                    ← 返回选信
                  </button>
                )}

                <div className="flex items-center gap-1.5">
                  {(fullView || pageIdx === currentLetter.paragraphs.length - 1) ? (
                    <button
                      type="button"
                      onClick={() => handleStampLetter(readingTarget)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/55 bg-gradient-to-r from-[#B83256]/90 to-[#DA8F3F]/90 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(244,114,182,0.35)] transition hover:brightness-110 active:scale-95"
                    >
                      <Stamp className="h-3.5 w-3.5" />
                      <span>{isStamped ? '再放飞折纸星鸽 ✈️' : '盖章签收 · 放飞星鸽'}</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setStage('reply')}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-200/35 bg-amber-300/14 px-3 py-1.5 text-xs font-medium text-amber-100 transition hover:bg-amber-300/24 active:scale-95"
                  >
                    <span>✉️ 回信</span>
                  </button>
                </div>
              </div>
            </motion.article>
          ) : null}

          {/* 阶段 5：给 2027 投一封回信（上方直视 3D 邮筒，迷你信封弧线入箱！） */}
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
