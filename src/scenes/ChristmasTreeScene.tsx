/**
 * 全屏 3D 圣诞树剧场极简悬浮 UI 层 + 指尖星尘魔法画笔 + 长按蓄力许愿烟花。
 *
 * - 开场 8.2 秒自动展示 2.35:1 电影银幕宽幅黑边，运镜落幕后优雅退场并浮现底部极简胶囊；
 * - 指尖/鼠标划过屏幕任意处：实时留下一道会飘散的粉金星尘仙女棒流光尾巴（纯叠加 Canvas，零阻断 3D 拖拽）；
 * - 轻触屏幕：触发树身上行粉金涟漪 + 冰湖水波 + 单行暖心祝福；
 * - 长按屏幕 0.65 秒：指尖浮现金色蓄力光环并向顶星聚能，松手瞬间炸出 220 颗粉金许愿烟花 + 6 颗天空流星雨；
 * - 双击屏幕 / 点「星海绽放」：超光速俯冲穿入粉金星海；
 * - 点「🏮 放灯」：在树底冰湖边亲手放飞一盏暖金孔明灯缓缓螺旋升入极光夜空；
 * - 戳树顶 20 切面钻石星：绽放宽银幕镜头水平耀斑并切换灯光秀（温柔星呼吸 / 螺旋流光波 / 极光幻彩浪）。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  playChargeBuildChime,
  playFireworkBurstChime,
  playLanternReleaseChime,
  playStarSparkleChime,
  playTreeGrowthSequenceSound,
  stopTreeChime,
  unlockTreeAudio,
} from '../audio/treeChime';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore } from '../state/useIslandStore';
import {
  LIGHT_MODE_LABEL,
  TREE_THEMES,
  TREE_THEME_ORDER,
  useTreeTheaterStore,
} from './treeTheaterStore';
import type { TreeThemeId } from './treeTheaterStore';

export type { TreeThemeId };

interface WandSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  gold: boolean;
}

export default function ChristmasTreeScene() {
  const exitScene = useIslandStore((state) => state.exitScene);
  const setSceneTransitioning = useIslandStore((state) => state.setSceneTransitioning);

  const themeId = useTreeTheaterStore((s) => s.themeId);
  const lightMode = useTreeTheaterStore((s) => s.lightMode);
  const scattered = useTreeTheaterStore((s) => s.scattered);
  const autoCamera = useTreeTheaterStore((s) => s.autoCamera);
  const phaseReady = useTreeTheaterStore((s) => s.phaseReady);
  const starFlareToken = useTreeTheaterStore((s) => s.starFlareToken);
  const setThemeId = useTreeTheaterStore((s) => s.setThemeId);
  const toggleScattered = useTreeTheaterStore((s) => s.toggleScattered);
  const setAutoCamera = useTreeTheaterStore((s) => s.setAutoCamera);
  const setCharging = useTreeTheaterStore((s) => s.setCharging);
  const triggerReplay = useTreeTheaterStore((s) => s.triggerReplay);
  const triggerRipple = useTreeTheaterStore((s) => s.triggerRipple);
  const triggerLantern = useTreeTheaterStore((s) => s.triggerLantern);
  const triggerFirework = useTreeTheaterStore((s) => s.triggerFirework);
  const resetForEnter = useTreeTheaterStore((s) => s.resetForEnter);

  const [muted, setMuted] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ id: string; text: string } | null>(null);
  const [chargeVisual, setChargeVisual] = useState<{ x: number; y: number } | null>(null);

  const wandCanvasRef = useRef<HTMLCanvasElement>(null);
  const wandSparksRef = useRef<WandSpark[]>([]);
  const mutedRef = useRef(false);
  const exitingRef = useRef(false);
  const bannerTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const chargeReadyRef = useRef(false);
  const lastStarFlareRef = useRef(starFlareToken);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const pointerDownRef = useRef<{ x: number; y: number; active: boolean; lastTrailMs: number }>({
    x: 0,
    y: 0,
    active: false,
    lastTrailMs: 0,
  });

  const showToast = useCallback((text: string, durationMs = 4600) => {
    setStatusBanner({ id: `${Date.now()}-${Math.random()}`, text });
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setStatusBanner(null);
      bannerTimerRef.current = null;
    }, durationMs);
  }, []);

  // 戳树顶 20 切面钻石星后弹出柔和灯光秀提示
  useEffect(() => {
    if (starFlareToken !== lastStarFlareRef.current) {
      lastStarFlareRef.current = starFlareToken;
      showToast(`✦ 顶星耀斑绽放 · 已切换「${LIGHT_MODE_LABEL[lightMode]}」灯光秀`, 3400);
    }
  }, [starFlareToken, lightMode, showToast]);

  // 进入剧场时初始化时间轴并播放竖琴/星铃音序
  useEffect(() => {
    resetForEnter();
    unlockTreeAudio();
    playTreeGrowthSequenceSound(mutedRef.current);
    return () => {
      stopTreeChime();
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    };
  }, [resetForEnter]);

  const handleExit = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    stopTreeChime();
    setCharging(false);
    setSceneTransitioning(true);
    window.setTimeout(() => {
      exitScene();
      exitingRef.current = false;
    }, 220);
  }, [exitScene, setSceneTransitioning, setCharging]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleExit();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit]);

  // 指尖魔法星尘画笔渲染循环（超轻量 2D 透明叠加层，不干扰 3D 操控）
  useEffect(() => {
    const canvas = wandCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = 1;
    let w = 0;
    let h = 0;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let lastNow = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastNow) * 0.001);
      lastNow = now;
      const sparks = wandSparksRef.current;

      ctx.clearRect(0, 0, w, h);
      if (sparks.length > 0) {
        ctx.globalCompositeOperation = 'lighter';
        const palette = TREE_THEMES[useTreeTheaterStore.getState().themeId];
        for (let i = sparks.length - 1; i >= 0; i -= 1) {
          const s = sparks[i];
          s.age += dt;
          if (s.age >= s.life) {
            sparks.splice(i, 1);
            continue;
          }
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vy += 18 * dt;
          const p = 1 - s.age / s.life;
          const r = s.size * (0.4 + p * 0.8);
          ctx.globalAlpha = p * 0.92;
          ctx.fillStyle = s.gold ? palette.ribbonGold : palette.foliageLight;
          ctx.beginPath();
          ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
          ctx.fill();

          // 极细十字星芒
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(s.x - r * 2.2, s.y);
          ctx.lineTo(s.x + r * 2.2, s.y);
          ctx.moveTo(s.x, s.y - r * 2.2);
          ctx.lineTo(s.x, s.y + r * 2.2);
          ctx.stroke();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const spawnWandSparks = useCallback((x: number, y: number, count = 3) => {
    const sparks = wandSparksRef.current;
    for (let i = 0; i < count; i += 1) {
      if (sparks.length > 90) sparks.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = 12 + Math.random() * 34;
      sparks.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 14,
        age: 0,
        life: 0.45 + Math.random() * 0.42,
        size: 1.4 + Math.random() * 2.1,
        gold: Math.random() > 0.45,
      });
    }
  }, []);

  const fireWishSparkle = useCallback(() => {
    unlockTreeAudio();
    playStarSparkleChime(mutedRef.current);
    triggerRipple();

    const quotes = giftConfig.treeQuotes;
    if (quotes.length === 0) return;
    const picked = quotes[Math.floor(Math.random() * quotes.length)];
    showToast(picked.text, 5000);
  }, [triggerRipple, showToast]);

  // 监听轻点 / 双击 / 长按蓄力烟花 / 指尖星尘魔法画笔（零阻断 WebGL OrbitControls）
  useEffect(() => {
    const isHudTarget = (target: EventTarget | null) =>
      target instanceof Element && target.closest('[data-tree-hud="true"]') !== null;

    const cancelHold = () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      chargeReadyRef.current = false;
      setCharging(false);
      setChargeVisual(null);
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || isHudTarget(event.target)) {
        pointerDownRef.current.active = false;
        return;
      }
      unlockTreeAudio();
      pointerDownRef.current = {
        x: event.clientX,
        y: event.clientY,
        active: true,
        lastTrailMs: performance.now(),
      };
      spawnWandSparks(event.clientX, event.clientY, 5);

      // 按住 280ms 进入蓄力态，650ms 蓄满松手即放许愿烟花+6颗流星雨
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
      chargeReadyRef.current = false;
      holdTimerRef.current = window.setTimeout(() => {
        if (!pointerDownRef.current.active) return;
        setCharging(true);
        setChargeVisual({ x: pointerDownRef.current.x, y: pointerDownRef.current.y });
        playChargeBuildChime(mutedRef.current);
        holdTimerRef.current = window.setTimeout(() => {
          chargeReadyRef.current = true;
        }, 370);
      }, 280);
    };

    const onMove = (event: PointerEvent) => {
      const now = performance.now();
      const down = pointerDownRef.current;
      if (down.active) {
        const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
        if (moved > 14 && (holdTimerRef.current !== null || chargeReadyRef.current)) {
          cancelHold();
        }
      }
      if (!isHudTarget(event.target) && (down.active || event.pointerType === 'mouse')) {
        if (now - down.lastTrailMs > 26) {
          down.lastTrailMs = now;
          spawnWandSparks(event.clientX, event.clientY, down.active ? 3 : 1);
        }
      }
    };

    const onUp = (event: PointerEvent) => {
      if (!pointerDownRef.current.active) return;
      pointerDownRef.current.active = false;

      const wasCharged = chargeReadyRef.current;
      cancelHold();

      if (isHudTarget(event.target)) return;

      if (wasCharged) {
        triggerFirework();
        triggerRipple();
        playFireworkBurstChime(mutedRef.current);
        spawnWandSparks(event.clientX, event.clientY, 18);
        showToast('🌠 许愿烟花与 6 颗流星雨已点亮夜空！愿你新岁皆胜意', 5200);
        return;
      }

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
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', cancelHold, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cancelHold);
      cancelHold();
    };
  }, [
    fireWishSparkle,
    toggleScattered,
    setCharging,
    triggerFirework,
    triggerRipple,
    spawnWandSparks,
    showToast,
  ]);

  const handleReplay = useCallback(() => {
    unlockTreeAudio();
    setStatusBanner(null);
    triggerReplay();
    playTreeGrowthSequenceSound(mutedRef.current);
  }, [triggerReplay]);

  const handleLaunchLantern = useCallback(() => {
    unlockTreeAudio();
    triggerLantern();
    playLanternReleaseChime(mutedRef.current);
    showToast('🏮 一盏暖金许愿孔明灯已缓缓升入星河夜空', 3200);
  }, [triggerLantern, showToast]);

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
      {/* 指尖星尘魔法画笔透明叠加画布 */}
      <canvas
        ref={wandCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 h-full w-full"
      />

      {/* 长按蓄力许愿光环提示 */}
      <AnimatePresence>
        {chargeVisual ? (
          <motion.div
            key="charge-halo"
            aria-hidden="true"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1.5, opacity: 0.9 }}
            exit={{ scale: 2.1, opacity: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            style={{ left: chargeVisual.x - 36, top: chargeVisual.y - 36 }}
            className="pointer-events-none fixed z-30 h-[72px] w-[72px] rounded-full border-2 border-amber-200/80 bg-[radial-gradient(circle,rgba(255,230,150,0.35),rgba(255,120,190,0.12)_65%,transparent_100%)] shadow-[0_0_28px_rgba(255,216,130,0.65)]"
          />
        ) : null}
      </AnimatePresence>

      {/* 开场 8.2 秒 2.35:1 电影银幕宽幅遮幅黑边 */}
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

      {/* 底部轻触祝福语与极简控制胶囊 */}
      <footer
        data-tree-hud="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <AnimatePresence mode="wait">
          {statusBanner ? (
            <motion.p
              key={statusBanner.id}
              initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-[min(92vw,30rem)] rounded-full border border-white/15 bg-black/48 px-4 py-1.5 text-center text-xs leading-5 tracking-wide text-white/95 shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-xl"
            >
              <span className="mr-1.5" style={{ color: activePalette.accentCss }}>
                ✦
              </span>
              {statusBanner.text}
            </motion.p>
          ) : phaseReady ? (
            <motion.p
              key="tree-gesture-hint"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.74 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6 }}
              className="text-[0.65rem] tracking-[0.12em] text-pink-100/75"
            >
              滑动画星尘 · 长按放烟花流星 · 戳顶星换灯光 · 双击穿星海
            </motion.p>
          ) : null}
        </AnimatePresence>

        {/* 极简功能胶囊 */}
        <AnimatePresence>
          {!showLetterbox ? (
            <motion.div
              key="tree-bottom-controls"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 18 }}
              transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 rounded-full border border-white/15 bg-black/42 px-2 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.5)] backdrop-blur-2xl"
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
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-medium transition active:scale-95 ${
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
                onClick={handleLaunchLantern}
                className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[0.68rem] font-medium text-amber-100/95 transition hover:bg-white/10 hover:text-white active:scale-95"
              >
                <span aria-hidden="true">🏮</span>
                <span>放灯</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  unlockTreeAudio();
                  toggleScattered();
                  playStarSparkleChime(mutedRef.current);
                }}
                className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[0.68rem] font-medium transition active:scale-95 ${
                  scattered
                    ? 'bg-pink-400/30 text-pink-100 shadow-[inset_0_0_0_1px_rgba(255,150,210,0.45)]'
                    : 'text-pink-100/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span aria-hidden="true">{scattered ? '🎄' : '✨'}</span>
                <span>{scattered ? '凝聚' : '星海'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoCamera(!autoCamera)}
                className={`inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[0.68rem] font-medium transition active:scale-95 ${
                  autoCamera
                    ? 'bg-white/14 text-white'
                    : 'text-slate-300/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span aria-hidden="true">🎥</span>
                <span>{autoCamera ? '巡航' : '运镜'}</span>
              </button>

              <button
                type="button"
                onClick={handleReplay}
                className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[0.68rem] font-medium text-amber-100/95 transition hover:bg-white/10 hover:text-white active:scale-95"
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
