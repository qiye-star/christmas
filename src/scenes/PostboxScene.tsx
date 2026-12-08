/**
 * 📮 极光邮筒全屏剧场（T-08）。
 *
 * - 双封信件切换：
 *   1. 《写在登岛之前》公开信：点击精致红金火漆封印（Wax Seal）启封拆信，信纸缓缓展开并逐段打字机浮现；
 *   2. 《零点之后才能拆的信》加密密信：严格调用 `verifySecretAnswer` 校验暗号（支持 `SECRET_EMPTY`/`SECRET_MISMATCH` 温柔提示与线索），
 *      或在跨年零点 / 演练零点模式（`isSecretLetterUnlocked`）下自动解锁启封。
 */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { KeyRound, Lock, MailOpen, Sparkles, Unlock } from 'lucide-react';
import { playWaxSealCrackSfx } from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore, verifySecretAnswer } from '../state/useIslandStore';
import TheaterShell from './TheaterShell';

type TabId = 'open' | 'secret';

export default function PostboxScene() {
  const secretUnlocked = useIslandStore((state) => state.secretUnlocked);
  const demoMidnightMode = useIslandStore((state) => state.demoMidnightMode);
  const unlockSecret = useIslandStore((state) => state.unlockSecret);
  const checkSecretUnlocked = useIslandStore((state) => state.isSecretLetterUnlocked);

  const [tab, setTab] = useState<TabId>('open');
  const [openSealed, setOpenSealed] = useState(true);
  const [secretSealed, setSecretSealed] = useState(true);
  const [revealCount, setRevealCount] = useState(1);

  const [riddleInput, setRiddleInput] = useState('');
  const [riddleError, setRiddleError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  const isSecretReady = secretUnlocked || demoMidnightMode || checkSecretUnlocked();
  const activeLetter =
    tab === 'open' ? giftConfig.letters.openLetter : giftConfig.letters.secretLetter;
  const isCurrentSealed = tab === 'open' ? openSealed : !isSecretReady || secretSealed;

  // 拆信后逐段柔和展现段落
  useEffect(() => {
    if (isCurrentSealed) return;
    if (revealCount >= activeLetter.paragraphs.length) return;
    const timer = window.setTimeout(() => {
      setRevealCount((prev) => prev + 1);
    }, 680);
    return () => window.clearTimeout(timer);
  }, [isCurrentSealed, revealCount, activeLetter.paragraphs.length]);

  const handleCrackOpenSeal = () => {
    playWaxSealCrackSfx();
    setRevealCount(1);
    if (tab === 'open') {
      setOpenSealed(false);
    } else {
      setSecretSealed(false);
    }
  };

  const handleVerifyRiddle = (event: React.FormEvent) => {
    event.preventDefault();
    const res = verifySecretAnswer(riddleInput, giftConfig.letters.secretLetter.acceptedAnswers);
    if (!res.ok) {
      setRiddleError(
        res.errorCode === 'SECRET_EMPTY'
          ? '先输入那句每年零点都会说的暗号吧~'
          : '差一点点哦，要不要看看下方的小提示？',
      );
      return;
    }
    setRiddleError(null);
    unlockSecret();
    playWaxSealCrackSfx();
    setRevealCount(1);
    setSecretSealed(false);
  };

  return (
    <TheaterShell
      ariaLabel="极光邮筒全屏剧场"
      badge="📮 极光邮筒 · 星夜信笺"
      backgroundClassName="bg-[radial-gradient(circle_at_50%_10%,#1C1D3A_0%,#0E1024_52%,#060712_100%)]"
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-1">
        {/* 两封信切换胶囊 */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/12 bg-black/32 p-1.5 backdrop-blur-xl">
          <button
            type="button"
            onClick={() => {
              setTab('open');
              setRevealCount(openSealed ? 1 : giftConfig.letters.openLetter.paragraphs.length);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition ${
              tab === 'open'
                ? 'bg-amber-300/22 text-amber-100 shadow-[inset_0_0_0_1px_rgba(255,216,117,0.45)]'
                : 'text-slate-300 hover:bg-white/[0.06]'
            }`}
          >
            <MailOpen className="h-3.5 w-3.5" />
            <span>登岛公开信</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('secret');
              setRevealCount(secretSealed ? 1 : giftConfig.letters.secretLetter.paragraphs.length);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition ${
              tab === 'secret'
                ? 'bg-indigo-400/26 text-indigo-100 shadow-[inset_0_0_0_1px_rgba(165,180,252,0.48)]'
                : 'text-slate-300 hover:bg-white/[0.06]'
            }`}
          >
            {isSecretReady ? <Unlock className="h-3.5 w-3.5 text-emerald-300" /> : <Lock className="h-3.5 w-3.5" />}
            <span>零点密信</span>
          </button>
        </div>

        {/* 主体区域：密信锁定态 / 火漆信封态 / 展开信纸态 */}
        <AnimatePresence mode="wait">
          {tab === 'secret' && !isSecretReady ? (
            <motion.div
              key="secret-locked-card"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="rounded-[1.75rem] border border-indigo-300/30 bg-[#0D112B]/86 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-indigo-300/40 bg-indigo-400/18 text-indigo-200 shadow-[0_0_26px_rgba(129,140,248,0.3)]">
                <KeyRound className="h-6 w-6" />
              </div>

              <h2 className="mt-3.5 text-center text-base font-semibold text-white">
                {giftConfig.letters.secretLetter.title}
              </h2>
              <p className="mt-2 text-center text-xs leading-6 text-indigo-100/85">
                {giftConfig.letters.secretLetter.riddleQuestion}
              </p>

              <form onSubmit={handleVerifyRiddle} className="mt-4 space-y-2.5">
                <input
                  type="text"
                  value={riddleInput}
                  onChange={(e) => {
                    setRiddleInput(e.target.value);
                    if (riddleError) setRiddleError(null);
                  }}
                  placeholder="输入暗号拆封（或在观星台演练零点自动解锁）"
                  className="w-full rounded-xl border border-white/15 bg-white/[0.07] px-3.5 py-2.5 text-xs text-white placeholder:text-slate-400 focus:border-indigo-300/60 focus:outline-none"
                />

                {riddleError ? (
                  <p className="text-[0.7rem] text-rose-300">{riddleError}</p>
                ) : null}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowHint((prev) => !prev)}
                    className="text-[0.68rem] text-indigo-200/80 underline-offset-4 hover:underline"
                  >
                    {showHint ? '收起提示' : '给我一个小提示'}
                  </button>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-400 to-pink-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110 active:scale-95"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    验证暗号
                  </button>
                </div>
              </form>

              {showHint ? (
                <p className="mt-3 rounded-xl border border-indigo-200/20 bg-indigo-950/50 px-3 py-2 text-[0.7rem] leading-5 text-indigo-100/90">
                  💡 提示：{giftConfig.letters.secretLetter.hint}
                </p>
              ) : null}
            </motion.div>
          ) : isCurrentSealed ? (
            <motion.div
              key={`sealed-envelope-${tab}`}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.04 }}
              className="flex flex-1 flex-col items-center justify-center py-6"
            >
              <button
                type="button"
                onClick={handleCrackOpenSeal}
                className="group relative flex w-full max-w-[320px] flex-col items-center rounded-[1.8rem] border border-amber-200/35 bg-gradient-to-b from-[#241B29] via-[#191426] to-[#110F1E] px-6 py-10 shadow-[0_26px_65px_rgba(0,0,0,0.6),0_0_38px_rgba(255,216,117,0.14)] transition hover:border-amber-200/60 active:scale-[0.98]"
              >
                {/* 信封三角封口装饰线 */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-24 border-b border-amber-200/15 bg-gradient-to-b from-amber-200/[0.08] to-transparent"
                  style={{ clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }}
                />

                <p className="relative z-10 text-[0.66rem] uppercase tracking-[0.28em] text-amber-200/80">
                  To {giftConfig.recipient.nickname}
                </p>
                <h2 className="relative z-10 mt-2 text-lg font-semibold tracking-wide text-amber-50">
                  {activeLetter.title}
                </h2>

                {/* 立体火漆封印印章 */}
                <motion.div
                  animate={{ scale: [1, 1.06, 1] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                  className={`relative z-10 mt-7 flex h-18 w-18 items-center justify-center rounded-full border-2 shadow-[0_10px_28px_rgba(0,0,0,0.55)] ${
                    tab === 'open'
                      ? 'border-amber-200/75 bg-gradient-to-br from-[#C83E5B] via-[#98203B] to-[#611026]'
                      : 'border-indigo-200/75 bg-gradient-to-br from-[#525CEB] via-[#343AA8] to-[#1F226A]'
                  }`}
                >
                  <span className="text-xl text-amber-100">✦</span>
                </motion.div>

                <span className="relative z-10 mt-5 text-xs tracking-widest text-amber-100/85 group-hover:text-white">
                  轻点火漆印章 · 启封拆信
                </span>
              </button>
            </motion.div>
          ) : (
            <motion.article
              key={`letter-paper-${tab}`}
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-[1.75rem] border border-amber-200/30 bg-[linear-gradient(180deg,rgba(32,26,44,0.92),rgba(18,16,30,0.94))] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.58)] backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between border-b border-amber-200/15 pb-3">
                <div>
                  <p className="text-[0.62rem] uppercase tracking-[0.25em] text-amber-200/75">
                    Starlight Letter
                  </p>
                  <h2 className="mt-0.5 text-base font-semibold text-amber-50">
                    {activeLetter.title}
                  </h2>
                </div>
                {revealCount < activeLetter.paragraphs.length ? (
                  <button
                    type="button"
                    onClick={() => setRevealCount(activeLetter.paragraphs.length)}
                    className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[0.64rem] text-amber-100 hover:bg-white/12"
                  >
                    展开全文
                  </button>
                ) : null}
              </div>

              <div className="mt-4 space-y-3.5 text-[0.82rem] leading-7 text-slate-100/95">
                {activeLetter.paragraphs.slice(0, revealCount).map((para, idx) => (
                  <motion.p
                    key={`p-${tab}-${idx}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45 }}
                  >
                    {para}
                  </motion.p>
                ))}
              </div>

              {revealCount >= activeLetter.paragraphs.length ? (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="mt-6 border-t border-white/10 pt-3 text-right text-xs font-medium tracking-wide text-amber-200/90"
                >
                  {activeLetter.signature}
                </motion.p>
              ) : null}
            </motion.article>
          )}
        </AnimatePresence>
      </div>
    </TheaterShell>
  );
}
