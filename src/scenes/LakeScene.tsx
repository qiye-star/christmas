/**
 * ❄️ 3D 极光冰湖 · 千灯星海剧场交互层 v2（叠加于 `LakeStage3D` 共享 WebGL 画布上方）。
 *
 * - 极简零干扰视野：彻底移除冗余说明横幅，100% 透出 3D 频谱极光冰湖、浮冰与千灯倒影；
 * - 3D 湖面直接可点击/划水生澜、空中 3D 主心愿灯直接可点击查看、天空区左右轻滑自由环视雪峰极光；
 * - 顶部集约控件：`← 返回果冻星岛`、右上 `心愿簿` + `千灯齐明` 一键高潮星风浪潮 + `↻` 重播低掠开场；
 * - 底部极简悬浮放灯按钮：写下 2027 愿望并选色，点亮后演绎 3D 近景点火火星 → 贴水拖出金光倒影升空汇入星海，永久落库 SQLite。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Flame,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  playLakeGrandWaveSfx,
  playLakeIntroSfx,
  playLakeLanternIgniteSfx,
  playLakeLanternSfx,
} from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore } from '../state/useIslandStore';
import { useProfileNamesStore } from '../state/useProfileNamesStore';
import { useLakeTheaterStore } from './lakeTheaterStore';
import type { LakeWishItem } from './lakeTheaterStore';

const LANTERN_COLORS = [
  { hex: '#FFD875', label: '暖金' },
  { hex: '#FF8EC7', label: '樱粉' },
  { hex: '#7CE7CF', label: '冰青' },
  { hex: '#FF5C7A', label: '绯红' },
  { hex: '#C29DFF', label: '丁香' },
] as const;

export default function LakeScene() {
  const exitScene = useIslandStore((s) => s.exitScene);
  const setSceneTransitioning = useIslandStore((s) => s.setSceneTransitioning);
  const wishes = useIslandStore((s) => s.wishes);
  const addWish = useIslandStore((s) => s.addWish);
  const recipientName = useProfileNamesStore((s) => s.recipientName);

  const selectedWish = useLakeTheaterStore((s) => s.selectedWish);
  const launchingLantern = useLakeTheaterStore((s) => s.launchingLantern);
  const grandWaveActiveUntil = useLakeTheaterStore((s) => s.grandWaveActiveUntil);
  const resetForEnter = useLakeTheaterStore((s) => s.resetForEnter);
  const triggerReplay = useLakeTheaterStore((s) => s.triggerReplay);
  const selectWish = useLakeTheaterStore((s) => s.selectWish);
  const startLanternLaunch = useLakeTheaterStore((s) => s.startLanternLaunch);
  const triggerGrandWave = useLakeTheaterStore((s) => s.triggerGrandWave);
  const setCameraYaw = useLakeTheaterStore((s) => s.setCameraYaw);

  const [composerOpen, setComposerOpen] = useState(false);
  const [wishBookOpen, setWishBookOpen] = useState(false);
  const [wishText, setWishText] = useState('');
  const [author, setAuthor] = useState(recipientName);
  const [color, setColor] = useState<string>(LANTERN_COLORS[0].hex);
  const [waveLit, setWaveLit] = useState(false);

  const authorEditedRef = useRef(false);
  const exitingRef = useRef(false);

  useEffect(() => {
    if (!authorEditedRef.current) {
      setAuthor(recipientName);
    }
  }, [recipientName]);

  useEffect(() => {
    resetForEnter();
    playLakeIntroSfx();
  }, [resetForEnter]);

  // 维护「千灯齐明」按钮高亮状态
  useEffect(() => {
    const remaining = grandWaveActiveUntil - performance.now();
    if (remaining <= 0) {
      setWaveLit(false);
      return;
    }
    setWaveLit(true);
    const id = window.setTimeout(() => setWaveLit(false), remaining);
    return () => window.clearTimeout(id);
  }, [grandWaveActiveUntil]);

  // 天空区非阻塞左右轻滑环视（仅在直接拖动画布上半部时生效，绝不遮挡湖面划水与点击孔明灯）
  useEffect(() => {
    let tracking = false;
    let startX = 0;
    let baseYaw = 0;

    const onDown = (e: PointerEvent) => {
      if (composerOpen || wishBookOpen) return;
      if (!(e.target instanceof HTMLCanvasElement)) return;
      if (e.clientY > window.innerHeight * 0.56) return;
      tracking = true;
      startX = e.clientX;
      baseYaw = useLakeTheaterStore.getState().cameraYaw;
    };
    const onMove = (e: PointerEvent) => {
      if (!tracking) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) < 10) return;
      setCameraYaw(baseYaw - (dx / window.innerWidth) * 1.1);
    };
    const onUp = () => {
      tracking = false;
    };

    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [composerOpen, wishBookOpen, setCameraYaw]);

  const handleExit = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    setSceneTransitioning(true);
    window.setTimeout(() => {
      exitScene();
      exitingRef.current = false;
    }, 220);
  }, [exitScene, setSceneTransitioning]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (composerOpen) setComposerOpen(false);
        else if (wishBookOpen) setWishBookOpen(false);
        else if (selectedWish) selectWish(null);
        else handleExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [composerOpen, wishBookOpen, selectedWish, selectWish, handleExit]);

  const allWishes = useMemo<LakeWishItem[]>(() => {
    const seeds: LakeWishItem[] = giftConfig.seedWishes.map((w, idx) => ({
      id: w.id,
      author: w.author,
      text: w.text,
      color: w.color,
      seed: 101 + idx * 37,
      isSeed: true,
    }));
    const userItems: LakeWishItem[] = wishes.map((w) => ({
      id: w.id,
      author: w.author,
      text: w.text,
      color: w.color,
      seed: w.seed,
    }));
    return [...userItems.reverse(), ...seeds];
  }, [wishes]);

  const handleSubmitWish = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = wishText.trim();
    if (!cleaned) return;
    const finalAuthor = author.trim() || recipientName;
    const created = addWish({ author: finalAuthor, text: cleaned, color });
    playLakeLanternIgniteSfx();
    startLanternLaunch({
      id: created.id,
      color: created.color,
      author: created.author,
      text: created.text,
    });
    setWishText('');
    setComposerOpen(false);
  };

  const handleGrandWave = () => {
    playLakeGrandWaveSfx();
    triggerGrandWave();
  };

  return (
    <section
      aria-label="极光冰湖千灯星海 3D 剧场"
      className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between overflow-hidden text-slate-100"
    >
      {/* 顶部极简透明悬浮栏（右侧预留全局声音开关安全距） */}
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
            data-testid="lake-grand-wave-btn"
            onClick={handleGrandWave}
            title="千灯齐明"
            className={`inline-flex h-10 items-center gap-1 rounded-full border px-3 text-xs font-medium backdrop-blur-xl transition active:scale-95 ${
              waveLit
                ? 'border-amber-200/80 bg-amber-300/28 text-amber-100 shadow-[0_0_24px_rgba(255,212,110,0.45)]'
                : 'border-white/15 bg-black/38 text-amber-100 hover:bg-black/55'
            }`}
          >
            <Flame className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden sm:inline">千灯齐明</span>
          </button>

          <button
            type="button"
            data-testid="lake-wishbook-btn"
            onClick={() => {
              setComposerOpen(false);
              setWishBookOpen((prev) => !prev);
            }}
            className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-medium backdrop-blur-xl transition active:scale-95 ${
              wishBookOpen
                ? 'border-sky-200/65 bg-sky-300/22 text-sky-100'
                : 'border-white/15 bg-black/38 text-slate-100 hover:bg-black/55'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 text-sky-200" />
            <span>{allWishes.length}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setComposerOpen(false);
              setWishBookOpen(false);
              triggerReplay();
              playLakeIntroSfx();
            }}
            aria-label="重播冰湖开场"
            title="重播开场"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/38 text-slate-100 backdrop-blur-xl transition hover:bg-black/55 active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* 底部聚焦区：选中灯笺卡 / 放灯灯笺 / 极简放灯按钮 */}
      <div className="pointer-events-none relative z-40 mx-auto flex w-full max-w-md flex-col items-center gap-2.5 px-4 pb-[max(1.2rem,env(safe-area-inset-bottom))]">
        {/* 放飞升空中的轻量诗意状态徽标 */}
        <AnimatePresence>
          {launchingLantern ? (
            <motion.div
              key={`launching-${launchingLantern.id}`}
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              className="rounded-full border border-amber-200/45 bg-black/55 px-4 py-1.5 text-xs tracking-wider text-amber-100 shadow-[0_0_26px_rgba(255,212,110,0.28)] backdrop-blur-xl"
            >
              🏮 「{launchingLantern.text.slice(0, 18)}
              {launchingLantern.text.length > 18 ? '…' : ''}」正随星风升空…
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* 点击空中 3D 主心愿灯后展开的精致灯笺卡 */}
        <AnimatePresence>
          {selectedWish && !composerOpen ? (
            <motion.div
              key={selectedWish.id}
              data-testid="lake-wish-card"
              initial={{ opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              className="pointer-events-auto w-full rounded-2xl border bg-[#061229]/86 p-4 shadow-[0_20px_54px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
              style={{ borderColor: `${selectedWish.color}70` }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: selectedWish.color,
                      boxShadow: `0 0 12px ${selectedWish.color}`,
                    }}
                  />
                  <span className="text-xs font-semibold tracking-wide text-white">
                    {selectedWish.author} 的 2027 孔明灯
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => selectWish(null)}
                  aria-label="关闭心愿卡"
                  className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-2.5 font-serif text-[0.9rem] leading-7 tracking-wide text-slate-100">
                “{selectedWish.text}”
              </p>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* 写下愿望灯笺面板 或 底部极简放灯按钮 */}
        <AnimatePresence mode="wait">
          {composerOpen ? (
            <motion.form
              key="lake-wish-composer"
              data-testid="lake-wish-form"
              onSubmit={handleSubmitWish}
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              className="pointer-events-auto w-full rounded-[1.5rem] border border-amber-200/35 bg-[linear-gradient(160deg,rgba(8,18,44,0.92)_0%,rgba(12,24,56,0.94)_100%)] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider text-amber-100">
                  🏮 写一盏 2027 冰湖心愿灯
                </span>
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  aria-label="收起许愿面板"
                  className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <textarea
                rows={2}
                maxLength={70}
                value={wishText}
                onChange={(e) => setWishText(e.target.value)}
                placeholder="写下想送给 2027 的愿望，点亮后从眼前冰湖腾空…"
                className="mt-2.5 w-full resize-none rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs leading-6 text-white placeholder:text-slate-400 focus:border-amber-200/55 focus:outline-none"
              />

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={14}
                    value={author}
                    onChange={(e) => {
                      authorEditedRef.current = true;
                      setAuthor(e.target.value);
                    }}
                    placeholder="署名"
                    className="w-20 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[0.68rem] text-white placeholder:text-slate-400 focus:border-amber-200/55 focus:outline-none"
                  />
                  {LANTERN_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setColor(c.hex)}
                      title={c.label}
                      aria-label={`选择${c.label}孔明灯`}
                      className={`h-5 w-5 rounded-full border transition ${
                        color === c.hex ? 'scale-115 border-white shadow-[0_0_10px_rgba(255,255,255,0.6)]' : 'border-white/25 opacity-70'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  data-testid="lake-launch-submit"
                  disabled={!wishText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FFE396] via-[#FFB96E] to-[#FF8EC7] px-4 py-1.5 text-xs font-bold text-[#24111E] shadow-[0_8px_22px_rgba(255,196,112,0.38)] transition hover:brightness-110 active:scale-95 disabled:opacity-45"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>点亮放飞</span>
                </button>
              </div>
            </motion.form>
          ) : !launchingLantern ? (
            <motion.button
              key="lake-open-composer-btn"
              data-testid="lake-open-composer"
              type="button"
              onClick={() => {
                selectWish(null);
                setWishBookOpen(false);
                setComposerOpen(true);
              }}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-200/50 bg-[#07152E]/68 px-5 py-2.5 text-xs font-semibold tracking-wider text-amber-100 shadow-[0_14px_36px_rgba(0,0,0,0.55),0_0_28px_rgba(255,214,118,0.22)] backdrop-blur-xl transition hover:border-amber-200/80 hover:bg-[#0B1E42]/82 active:scale-95"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>点亮一盏 2027 心愿灯</span>
            </motion.button>
          ) : null}
        </AnimatePresence>
      </div>

      {/* 冰湖心愿簿抽屉（SQLite 永久留存） */}
      <AnimatePresence>
        {wishBookOpen ? (
          <motion.div
            key="lake-wishbook-drawer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setWishBookOpen(false)}
            className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, y: 22, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[78dvh] w-full max-w-md flex-col overflow-hidden rounded-[1.6rem] border border-sky-200/30 bg-[#081530]/95 p-5 shadow-[0_28px_72px_rgba(0,0,0,0.75)]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <p className="text-[0.6rem] uppercase tracking-[0.26em] text-sky-200/75">
                    Aurora Lake Lantern Archive · SQLite Synced
                  </p>
                  <h2 className="mt-0.5 text-base font-bold text-white">
                    冰湖心愿灯簿 ({allWishes.length} 盏)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setWishBookOpen(false)}
                  aria-label="关闭心愿簿"
                  className="rounded-full p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {allWishes.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setWishBookOpen(false);
                      playLakeLanternSfx();
                      selectWish(w);
                    }}
                    className="flex w-full flex-col items-start rounded-2xl border border-white/10 bg-white/[0.05] p-3 text-left transition hover:border-amber-200/40 hover:bg-white/[0.09] active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{
                          backgroundColor: w.color,
                          boxShadow: `0 0 10px ${w.color}`,
                        }}
                      />
                      <span className="text-xs font-semibold text-amber-100">{w.author}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-6 text-slate-100/92">“{w.text}”</p>
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
