/**
 * 全屏 3D 圣诞树剧场极简悬浮 UI 层（盖在共享单 WebGL Canvas 之上）。
 *
 * - 零遮挡：中间画布区域完全透传指针事件给 3D OrbitControls（单指 360° 俯仰旋转 + 双指缩放）；
 * - 轻触画布空白处触发上行粉金星尘涟漪 + 星铃和弦 + 极简单行圣诞祝福；
 * - 双击画布或点击按钮一键切换「✨ 星海绽放 ↔ 🎄 凝聚成树」3D 银河变形；
 * - 顶部提供「← 返回果冻星岛」与「静音」；底部极简胶囊提供 3 套配色（默认「樱花粉金」）、星海变形、电影巡航、重播运镜。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  playStarSparkleChime,
  playTreeGrowthSequenceSound,
  stopTreeChime,
  unlockTreeAudio,
} from '../audio/treeChime';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore } from '../state/useIslandStore';
import {
  TREE_THEMES,
  TREE_THEME_ORDER,
  useTreeTheaterStore,
} from './treeTheaterStore';
import type { TreeThemeId } from './treeTheaterStore';

export type { TreeThemeId };

export default function ChristmasTreeScene() {
  const exitScene = useIslandStore((state) => state.exitScene);
  const setSceneTransitioning = useIslandStore((state) => state.setSceneTransitioning);
  const exitingRef = useRef(false);

  const themeId = useTreeTheaterStore((s) => s.themeId);
  const scattered = useTreeTheaterStore((s) => s.scattered);
  const autoCamera = useTreeTheaterStore((s) => s.autoCamera);
  const phaseReady = useTreeTheaterStore((s) => s.phaseReady);
  const setThemeId = useTreeTheaterStore((s) => s.setThemeId);
  const toggleScattered = useTreeTheaterStore((s) => s.toggleScattered);
  const setAutoCamera = useTreeTheaterStore((s) => s.setAutoCamera);
  const triggerReplay = useTreeTheaterStore((s) => s.triggerReplay);
  const triggerRipple = useTreeTheaterStore((s) => s.triggerRipple);
  const resetForEnter = useTreeTheaterStore((s) => s.resetForEnter);

  const [muted, setMuted] = useState(false);
  const [activeWish, setActiveWish] = useState<(typeof giftConfig.treeQuotes)[number] | null>(
    null,
  );

  const mutedRef = useRef(false);
  const wishTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const pointerDownRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  // 进入剧场时初始化时间轴并同步播放竖琴/星铃音序
  useEffect(() => {
    resetForEnter();
    unlockTreeAudio();
    playTreeGrowthSequenceSound(mutedRef.current);
    return () => {
      stopTreeChime();
      if (wishTimerRef.current !== null) {
        window.clearTimeout(wishTimerRef.current);
      }
    };
  }, [resetForEnter]);

  const handleExit = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    stopTreeChime();
    setSceneTransitioning(true);
    window.setTimeout(() => {
      exitScene();
      exitingRef.current = false;
    }, 220);
  }, [exitScene, setSceneTransitioning]);

  // ESC 快捷键无损丝滑返回星岛
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit]);

  const fireWishSparkle = useCallback(() => {
    unlockTreeAudio();
    playStarSparkleChime(mutedRef.current);
    triggerRipple();

    const quotes = giftConfig.treeQuotes;
    if (quotes.length === 0) return;
    setActiveWish((prev) => {
      const candidates =
        quotes.length > 1 && prev ? quotes.filter((q) => q.id !== prev.id) : quotes;
      return candidates[Math.floor(Math.random() * candidates.length)];
    });
    if (wishTimerRef.current !== null) {
      window.clearTimeout(wishTimerRef.current);
    }
    wishTimerRef.current = window.setTimeout(() => {
      setActiveWish(null);
      wishTimerRef.current = null;
    }, 5200);
  }, [triggerRipple]);

  // 在全局 window 上柔和监听“纯轻点/双击”（绝不阻断 WebGL Canvas 的 OrbitControls 拖拽！）
  useEffect(() => {
    const isHudTarget = (target: EventTarget | null) =>
      target instanceof Element && target.closest('[data-tree-hud="true"]') !== null;

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || isHudTarget(event.target)) {
        pointerDownRef.current.active = false;
        return;
      }
      unlockTreeAudio();
      pointerDownRef.current = { x: event.clientX, y: event.clientY, active: true };
    };

    const onUp = (event: PointerEvent) => {
      if (!pointerDownRef.current.active) return;
      pointerDownRef.current.active = false;
      if (isHudTarget(event.target)) return;

      const moved = Math.hypot(
        event.clientX - pointerDownRef.current.x,
        event.clientY - pointerDownRef.current.y,
      );
      if (moved > 10) return;

      const now = performance.now();
      const dt = now - lastTapRef.current.time;
      const dist = Math.hypot(
        event.clientX - lastTapRef.current.x,
        event.clientY - lastTapRef.current.y,
      );
      lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };

      if (dt < 310 && dist < 36 && useTreeTheaterStore.getState().phaseReady) {
        toggleScattered();
        playStarSparkleChime(mutedRef.current);
        return;
      }

      fireWishSparkle();
    };

    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
    };
  }, [fireWishSparkle, toggleScattered]);

  const handleReplay = useCallback(() => {
    unlockTreeAudio();
    setActiveWish(null);
    triggerReplay();
    playTreeGrowthSequenceSound(mutedRef.current);
  }, [triggerReplay]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next) {
        stopTreeChime();
      } else {
        unlockTreeAudio();
        playStarSparkleChime(false);
      }
      return next;
    });
  }, []);

  const activePalette = TREE_THEMES[themeId];
  const showLetterbox = !phaseReady && autoCamera;

  return (
    <section
      aria-label="全屏 3D 粒子圣诞树剧场"
      className="pointer-events-none fixed inset-0 z-40 select-none overflow-hidden"
    >
      {/* 开场 7.4 秒 2.35:1 电影银幕宽幅遮幅黑边（运镜落幕自动丝滑退场） */}
      <AnimatePresence>
        {showLetterbox ? (
          <>
            <motion.div
              key="cinema-bar-top"
              aria-hidden="true"
              initial={{ y: '-100%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '-100%', opacity: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none fixed inset-x-0 top-0 z-10 h-[6.5vh] max-h-14 border-b border-pink-200/18 bg-black/88 shadow-[0_6px_24px_rgba(0,0,0,0.65)]"
            />
            <motion.div
              key="cinema-bar-bottom"
              aria-hidden="true"
              initial={{ y: '100%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-[6.5vh] max-h-14 border-t border-pink-200/18 bg-black/88 shadow-[0_-6px_24px_rgba(0,0,0,0.65)]"
            />
          </>
        ) : null}
      </AnimatePresence>

      {/* 顶部极简透明悬浮栏：返回星岛 + 静音 */}
      <header
        data-tree-hud="true"
        className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))] transition-opacity duration-500 ${
          showLetterbox ? 'opacity-65 hover:opacity-100' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={handleExit}
          className="pointer-events-auto inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3.5 py-2 text-xs font-medium tracking-wide text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl transition hover:border-white/30 hover:bg-black/50 active:scale-95"
        >
          <span aria-hidden="true">←</span>
          <span>返回果冻星岛</span>
        </button>

        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={muted ? '开启圣诞树星铃音效' : '静音圣诞树星铃音效'}
          className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/35 text-sm text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl transition hover:border-white/30 hover:bg-black/50 active:scale-95"
        >
          {muted ? '🔇' : '🔔'}
        </button>
      </header>

      {/* 底部轻触祝福语与极简控制胶囊（开场大片期间隐去，落幕瞬间柔和浮现） */}
      <footer
        data-tree-hud="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2.5 px-4 pb-[max(1.15rem,env(safe-area-inset-bottom))]"
      >
        <AnimatePresence mode="wait">
          {activeWish ? (
            <motion.p
              key={activeWish.id}
              initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-[min(92vw,30rem)] rounded-full border border-white/15 bg-black/45 px-4 py-1.5 text-center text-xs leading-5 tracking-wide text-white/95 shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-xl"
            >
              <span className="mr-1.5" style={{ color: activePalette.accentCss }}>
                ✦
              </span>
              {activeWish.text}
            </motion.p>
          ) : phaseReady ? (
            <motion.p
              key="tree-gesture-hint"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.76 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6 }}
              className="text-[0.68rem] tracking-[0.14em] text-pink-100/75"
            >
              拖拽 360° 旋转 · 轻触点亮星尘 · 双击穿越星海
            </motion.p>
          ) : null}
        </AnimatePresence>

        {/* 极简功能胶囊：3 套配色 + 星海变形 + 电影巡航 + 重播运镜 */}
        <AnimatePresence>
          {!showLetterbox ? (
            <motion.div
              key="tree-bottom-controls"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 18 }}
              transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/15 bg-black/40 px-2.5 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.5)] backdrop-blur-2xl"
            >
              <div className="flex items-center gap-1" role="group" aria-label="圣诞树配色切换">
                {TREE_THEME_ORDER.map((id) => {
                  const item = TREE_THEMES[id];
                  const isActive = themeId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setThemeId(id)}
                      aria-pressed={isActive}
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-medium transition active:scale-95 ${
                        isActive
                          ? 'bg-white/18 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.28)]'
                          : 'text-slate-300/85 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full shadow-[0_0_8px_rgba(255,255,255,0.55)]"
                        style={{
                          background: `linear-gradient(135deg, ${item.swatch[0]}, ${item.swatch[1]})`,
                        }}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-white/15" />

              <button
                type="button"
                onClick={() => {
                  unlockTreeAudio();
                  toggleScattered();
                  playStarSparkleChime(mutedRef.current);
                }}
                className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[0.7rem] font-medium transition active:scale-95 ${
                  scattered
                    ? 'bg-pink-400/30 text-pink-100 shadow-[inset_0_0_0_1px_rgba(255,150,210,0.45)]'
                    : 'text-pink-100/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span aria-hidden="true">{scattered ? '🎄' : '✨'}</span>
                <span>{scattered ? '凝聚成树' : '星海绽放'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoCamera(!autoCamera)}
                className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[0.7rem] font-medium transition active:scale-95 ${
                  autoCamera
                    ? 'bg-white/14 text-white'
                    : 'text-slate-300/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span aria-hidden="true">🎥</span>
                <span>{autoCamera ? '大片巡航' : '电影运镜'}</span>
              </button>

              <button
                type="button"
                onClick={handleReplay}
                className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[0.7rem] font-medium text-amber-100/95 transition hover:bg-white/10 hover:text-white active:scale-95"
              >
                <span aria-hidden="true">↺</span>
                <span>重播</span>
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </footer>
    </section>
  );
}
