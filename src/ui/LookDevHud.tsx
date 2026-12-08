/**
 * Look-Dev HUD（spec §2 / §3）。
 *
 * 毛玻璃顶部状态栏（探索进度 / 双模式切换 / 星桥开关 / 回到全景）、
 * 底部横向地标导航、断桥中文引导浮条与抵达地标后的轻量预览卡。
 */

import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Compass,
  Footprints,
  Gift,
  Link2,
  MessageCircleHeart,
  Sparkles,
  Star,
  Unlink,
  X,
} from 'lucide-react';
import { giftConfig } from '../config/giftConfig';
import { LANDMARK_META, LANDMARK_ORDER } from '../config/landmarkMeta';
import { unlockTreeAudio } from '../audio/treeChime';
import { useIslandStore } from '../state/useIslandStore';
import type { CameraLayerPreset, WeatherMode } from '../state/useIslandStore';

const CAMERA_LAYER_OPTIONS: ReadonlyArray<{
  id: CameraLayerPreset;
  emoji: string;
  label: string;
}> = [
  { id: 'overview', emoji: '🏔️', label: '全景' },
  { id: 'underwater', emoji: '🫧', label: '透视海底' },
  { id: 'underside', emoji: '🔮', label: '晶洞底座' },
];

const CAMERA_LAYER_LABEL: Record<CameraLayerPreset, string> = {
  overview: '全景漫游',
  underwater: '透视海底',
  underside: '晶洞底座',
};

const WEATHER_BADGE_META: Record<
  WeatherMode,
  { emoji: string; label: string; className: string }
> = {
  normal: {
    emoji: '✨',
    label: '星空',
    className: 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]',
  },
  aurora_burst: {
    emoji: '🌌',
    label: '极光爆发',
    className:
      'border-[#4FFFB0]/45 bg-[#4FFFB0]/15 text-[#BDFFE5] shadow-[0_0_16px_rgba(79,255,176,0.24)]',
  },
  meteor_shower: {
    emoji: '🌠',
    label: '流星雨',
    className:
      'border-[#FF8EC7]/45 bg-[#FF8EC7]/16 text-[#FFD9EC] shadow-[0_0_16px_rgba(255,142,199,0.26)]',
  },
};

export default function LookDevHud() {
  const visitedLandmarks = useIslandStore((state) => state.visitedLandmarks);
  const hiddenBottleFound = useIslandStore((state) => state.hiddenBottleFound);
  const hiddenBottleModalOpen = useIslandStore((state) => state.hiddenBottleModalOpen);
  const discoverHiddenBottle = useIslandStore((state) => state.discoverHiddenBottle);
  const closeHiddenBottleModal = useIslandStore((state) => state.closeHiddenBottleModal);
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const setAtmosphereMode = useIslandStore((state) => state.setAtmosphereMode);
  const weatherMode = useIslandStore((state) => state.weatherMode);
  const cycleWeatherMode = useIslandStore((state) => state.cycleWeatherMode);
  const cameraLayer = useIslandStore((state) => state.cameraLayer);
  const setCameraLayer = useIslandStore((state) => state.setCameraLayer);
  const bridgeRotated = useIslandStore((state) => state.bridgeRotated);
  const toggleBridgeRotated = useIslandStore((state) => state.toggleBridgeRotated);
  const returnToOverview = useIslandStore((state) => state.returnToOverview);
  const requestJourney = useIslandStore((state) => state.requestJourney);
  const isWalking = useIslandStore((state) => state.isWalking);
  const targetNodeId = useIslandStore((state) => state.targetNodeId);
  const focusedLandmark = useIslandStore((state) => state.focusedLandmark);
  const navigationNotice = useIslandStore((state) => state.navigationNotice);
  const dismissNavigationNotice = useIslandStore((state) => state.dismissNavigationNotice);
  const travelerQuip = useIslandStore((state) => state.travelerQuip);
  const clearTravelerQuip = useIslandStore((state) => state.clearTravelerQuip);
  const activeModal = useIslandStore((state) => state.activeModal);
  const closeLandmarkModal = useIslandStore((state) => state.closeLandmarkModal);
  const activeScene = useIslandStore((state) => state.activeScene);
  const enterScene = useIslandStore((state) => state.enterScene);
  const setSceneTransitioning = useIslandStore((state) => state.setSceneTransitioning);
  const currentNodeId = useIslandStore((state) => state.currentNodeId);
  const activeTreeQuote = useIslandStore((state) => state.activeTreeQuote);
  const clearTreeQuote = useIslandStore((state) => state.clearTreeQuote);

  const wasWalkingToTreeRef = useRef(false);

  const activeMeta = activeModal ? LANDMARK_META[activeModal] : null;
  const targetMeta = targetNodeId ? LANDMARK_META[targetNodeId] : null;
  const visitedCount = visitedLandmarks.length;
  const weatherMeta = WEATHER_BADGE_META[weatherMode];

  useEffect(() => {
    if (!navigationNotice) {
      return;
    }
    const timer = window.setTimeout(() => {
      dismissNavigationNotice();
    }, 8000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [navigationNotice, dismissNavigationNotice]);

  useEffect(() => {
    if (!travelerQuip) {
      return;
    }
    const timer = window.setTimeout(() => {
      clearTravelerQuip();
    }, 4500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [travelerQuip, clearTravelerQuip]);

  useEffect(() => {
    if (!activeTreeQuote) {
      return;
    }
    const timer = window.setTimeout(() => {
      clearTreeQuote();
    }, 5000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [activeTreeQuote, clearTreeQuote]);

  useEffect(() => {
    if (isWalking) {
      wasWalkingToTreeRef.current = targetNodeId === 'tree';
      return;
    }

    if (
      wasWalkingToTreeRef.current &&
      activeScene === null &&
      activeModal === 'tree' &&
      currentNodeId === 'tree'
    ) {
      const diveTimer = window.setTimeout(() => {
        setSceneTransitioning(true);
      }, 480);
      const enterTimer = window.setTimeout(() => {
        wasWalkingToTreeRef.current = false;
        enterScene('tree');
      }, 720);

      return () => {
        window.clearTimeout(diveTimer);
        window.clearTimeout(enterTimer);
        setSceneTransitioning(false);
      };
    }

    if (activeModal !== 'tree') {
      wasWalkingToTreeRef.current = false;
    }
    return undefined;
  }, [
    isWalking,
    targetNodeId,
    currentNodeId,
    activeModal,
    activeScene,
    enterScene,
    setSceneTransitioning,
  ]);

  const hubHidden = activeScene !== null;

  return (
    <div
      aria-hidden={hubHidden}
      className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-300 ${
        hubHidden ? 'opacity-0 [&_*]:!pointer-events-none' : 'opacity-100'
      }`}
    >
      <header
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center px-3"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.7rem)' }}
      >
        <div className="pointer-events-auto w-full max-w-3xl rounded-[1.35rem] border border-white/10 bg-[#0A1022]/72 px-3 py-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.38)] backdrop-blur-2xl sm:px-3.5 sm:py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-auroraPrimary" />
                <h1 className="truncate bg-gradient-to-r from-white via-[#E9F8FF] to-[#A9F7E6] bg-clip-text text-[0.95rem] font-semibold tracking-wide text-transparent">
                  午夜微缩星境
                </h1>
                <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[0.56rem] uppercase tracking-[0.18em] text-slate-400 sm:inline">
                  Look-Dev
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.65rem] text-slate-300/80">
                <span className="flex items-center gap-1">
                  <Star className="h-3 w-3 text-amber-200" />
                  已探索 {visitedCount}/7
                </span>
                <span className="flex items-center gap-0.5" aria-hidden="true">
                  {LANDMARK_ORDER.map((id) => (
                    <span
                      key={`progress-${id}`}
                      className={`h-1.5 w-1.5 rounded-full transition-colors ${
                        visitedLandmarks.includes(id)
                          ? 'bg-amber-200 shadow-[0_0_8px_rgba(255,216,117,0.9)]'
                          : 'bg-white/15'
                      }`}
                    />
                  ))}
                </span>
                {hiddenBottleFound ? (
                  <button
                    type="button"
                    onClick={discoverHiddenBottle}
                    title="已解锁海底漂流瓶彩蛋，点击查看"
                    aria-label="查看海底漂流瓶彩蛋"
                    className="inline-flex items-center gap-0.5 rounded-full border border-amber-200/35 bg-amber-200/12 px-1.5 py-0.5 text-[0.62rem] text-amber-100 shadow-[0_0_12px_rgba(255,216,117,0.3)] transition hover:bg-amber-200/20"
                  >
                    <span aria-hidden="true">🍾</span>
                  </button>
                ) : null}
                {isWalking ? (
                  <span className="flex items-center gap-1 text-auroraPrimary">
                    <Footprints className="h-3 w-3 animate-pulse" />
                    旅人正在赶路
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end">
              <div className="flex rounded-full border border-white/10 bg-black/25 p-0.5 text-[0.64rem]">
                <button
                  type="button"
                  onClick={() => setAtmosphereMode('christmas')}
                  className={`rounded-full px-2 py-1 transition ${
                    atmosphereMode === 'christmas'
                      ? 'bg-auroraPrimary/18 text-[#B9FFE9] shadow-[0_0_14px_rgba(79,255,176,0.22)]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  🎄 平安夜
                </button>
                <button
                  type="button"
                  onClick={() => setAtmosphereMode('newyear')}
                  className={`rounded-full px-2 py-1 transition ${
                    atmosphereMode === 'newyear'
                      ? 'bg-[#FF8EC7]/20 text-[#FFD7E9] shadow-[0_0_14px_rgba(255,142,199,0.24)]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  🎆 跨年零点
                </button>
              </div>

              <button
                type="button"
                onClick={cycleWeatherMode}
                title="点击切换全岛天象特效"
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[0.64rem] transition ${weatherMeta.className}`}
              >
                <span aria-hidden="true">{weatherMeta.emoji}</span>
                {weatherMeta.label}
              </button>

              <button
                type="button"
                onClick={toggleBridgeRotated}
                aria-pressed={bridgeRotated}
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[0.64rem] transition ${
                  bridgeRotated
                    ? 'border-amber-200/45 bg-amber-200/15 text-amber-100'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                }`}
              >
                {bridgeRotated ? <Link2 className="h-3 w-3" /> : <Unlink className="h-3 w-3" />}
                星桥·{bridgeRotated ? '通' : '断'}
              </button>

              {focusedLandmark !== null || cameraLayer !== 'overview' ? (
                <button
                  type="button"
                  onClick={returnToOverview}
                  className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[0.64rem] text-slate-300 transition hover:bg-white/[0.08]"
                >
                  <Compass className="h-3 w-3" />
                  回到全景
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-2 flex items-center gap-1 rounded-full border border-white/[0.06] bg-black/25 p-0.5">
            <span className="px-2 text-[0.56rem] uppercase tracking-[0.18em] text-slate-500">
              视角
            </span>
            {CAMERA_LAYER_OPTIONS.map((option) => {
              const active = cameraLayer === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setCameraLayer(option.id)}
                  aria-pressed={active}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[0.66rem] transition ${
                    active
                      ? 'bg-auroraPrimary/16 text-[#C6FFEE] shadow-[0_0_16px_rgba(79,255,176,0.2)]'
                      : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                  }`}
                >
                  <span aria-hidden="true">{option.emoji}</span>
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-3"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.6rem)' }}
      >
        <AnimatePresence>
          {travelerQuip ? (
            <motion.div
              key={travelerQuip}
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="pointer-events-auto relative max-w-sm rounded-2xl border border-[#9EFFEB]/35 bg-[#0D1A34]/82 px-3.5 py-2.5 text-[0.72rem] leading-5 text-[#ECFAFF] shadow-[0_14px_38px_rgba(0,0,0,0.46),0_0_24px_rgba(158,255,235,0.16)] backdrop-blur-2xl"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-200/15 text-amber-200">
                  <MessageCircleHeart className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.58rem] uppercase tracking-[0.14em] text-[#9EFFEB]/80">
                    提灯旅人悄悄话
                  </p>
                  <p className="mt-0.5 text-[0.73rem] text-white/95">{travelerQuip}</p>
                </div>
                <button
                  type="button"
                  onClick={clearTravelerQuip}
                  aria-label="关闭吐槽气泡"
                  className="rounded-full p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {navigationNotice ? (
            <motion.div
              key={navigationNotice}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-200/35 bg-[#2A1E12]/86 px-3.5 py-2.5 text-[0.7rem] leading-5 text-amber-100 shadow-[0_14px_36px_rgba(0,0,0,0.42)] backdrop-blur-xl"
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 text-sm" aria-hidden="true">
                  ⛓️
                </span>
                <p className="flex-1">{navigationNotice}</p>
                <button
                  type="button"
                  onClick={dismissNavigationNotice}
                  aria-label="关闭提示"
                  className="rounded-full p-0.5 text-amber-200/70 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {activeTreeQuote ? (
            <motion.div
              key={activeTreeQuote.id}
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="pointer-events-auto relative max-w-sm rounded-2xl border bg-[#0A1328]/86 px-3.5 py-2 text-[0.72rem] leading-5 text-slate-100 backdrop-blur-2xl"
              style={{
                borderColor: `${activeTreeQuote.color}66`,
                boxShadow: `0 14px 36px rgba(0,0,0,0.48), 0 0 26px ${activeTreeQuote.color}28`,
              }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="shrink-0 rounded-full border px-2 py-0.5 text-[0.6rem] font-semibold tracking-wider"
                  style={{
                    color: activeTreeQuote.color,
                    borderColor: `${activeTreeQuote.color}55`,
                    backgroundColor: `${activeTreeQuote.color}1C`,
                  }}
                >
                  {activeTreeQuote.tag}
                </span>
                <p className="min-w-0 flex-1 text-[0.73rem] text-white/95">
                  {activeTreeQuote.text}
                </p>
                <button
                  type="button"
                  onClick={clearTreeQuote}
                  aria-label="关闭挂饰金句气泡"
                  className="shrink-0 rounded-full p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {activeMeta ? (
            <motion.div
              key={activeMeta.id}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 300, damping: 26 }}
              className="pointer-events-auto w-full max-w-md rounded-[1.3rem] border bg-[#0A1022]/90 px-3.5 py-3 shadow-[0_20px_55px_rgba(0,0,0,0.5)] backdrop-blur-2xl"
              style={{
                borderColor: `${activeMeta.accent}66`,
                boxShadow: `0 20px 55px rgba(0,0,0,0.5), 0 0 34px ${activeMeta.accent}22`,
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-2xl text-base"
                    style={{ backgroundColor: `${activeMeta.accent}1E` }}
                  >
                    {activeMeta.emoji}
                  </span>
                  <div>
                    <p className="text-[0.82rem] font-medium text-white">{activeMeta.name}</p>
                    <p className="mt-0.5 text-[0.58rem] uppercase tracking-[0.16em] text-slate-400">
                      Tier {activeMeta.tier} · 已抵达
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeLandmarkModal}
                  aria-label="关闭地标预览"
                  className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-2 text-[0.7rem] leading-5 text-slate-200/90">{activeMeta.teaser}</p>
              <div className="mt-1.5 flex items-end justify-between gap-3">
                <p className="text-[0.62rem] leading-5 text-slate-400">{activeMeta.reveal}</p>
                <span className="flex shrink-0 items-center gap-1 text-[0.6rem] text-amber-200/80">
                  <Star className="h-3 w-3" /> +1 探索
                </span>
              </div>

              {activeModal === 'tree' ? (
                <div className="mt-3 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      wasWalkingToTreeRef.current = false;
                      unlockTreeAudio();
                      enterScene('tree');
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-full border border-[#4FFFB0]/50 bg-gradient-to-r from-[#1A6B54]/85 via-[#28966E]/85 to-[#D69D38]/80 px-4 py-2 text-[0.76rem] font-semibold tracking-wide text-white shadow-[0_0_24px_rgba(79,255,176,0.32),0_0_16px_rgba(255,216,117,0.22)] transition hover:brightness-110 active:scale-[0.98]"
                  >
                    ✨ 全屏进入圣诞树剧场
                  </button>
                </div>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>

        <nav className="pointer-events-auto w-full max-w-md rounded-[1.6rem] border border-white/10 bg-[#0A1022]/82 px-2 pt-2 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-2xl">
          <div className="flex items-center justify-between px-2 pb-1.5 text-[0.6rem] text-slate-400">
            <span className="flex items-center gap-1">
              <Footprints className="h-3 w-3 text-auroraPrimary/80" />
              {isWalking && targetMeta
                ? `提灯旅人正在前往 · ${targetMeta.shortName}`
                : '点击地标，旅人会提灯走过去'}
            </span>
            <span>{focusedLandmark ? '地标特写中' : CAMERA_LAYER_LABEL[cameraLayer]}</span>
          </div>

          <div className="lookdev-nav flex snap-x snap-mandatory gap-1 overflow-x-auto pb-2">
            {LANDMARK_ORDER.map((id) => {
              const meta = LANDMARK_META[id];
              const visited = visitedLandmarks.includes(id);
              const focused = focusedLandmark === id;
              const heading = isWalking && targetNodeId === id;

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'tree') {
                      unlockTreeAudio();
                    }
                    requestJourney(id);
                  }}
                  aria-label={`前往${meta.name}`}
                  className={`relative flex min-w-[2.85rem] shrink-0 snap-start flex-col items-center gap-1 rounded-2xl border px-1.5 py-2 transition ${
                    focused
                      ? 'ring-1 ring-inset'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                  style={
                    focused
                      ? {
                          borderColor: `${meta.accent}88`,
                          backgroundColor: `${meta.accent}1A`,
                          boxShadow: `inset 0 0 0 1px ${meta.accent}44, 0 0 20px ${meta.accent}22`,
                        }
                      : undefined
                  }
                >
                  <span className="text-base leading-none">{meta.emoji}</span>
                  <span
                    className={`text-[0.62rem] leading-none ${
                      focused ? 'text-white' : 'text-slate-300'
                    }`}
                  >
                    {meta.shortName}
                  </span>
                  {heading ? (
                    <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 animate-ping rounded-full bg-auroraPrimary" />
                  ) : null}
                  {visited ? (
                    <span
                      className="absolute left-1.5 top-1.5 h-1 w-1 rounded-full"
                      style={{ backgroundColor: meta.accent, boxShadow: `0 0 6px ${meta.accent}` }}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      <AnimatePresence>
        {hiddenBottleModalOpen ? (
          <motion.div
            key="hidden-bottle-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-30 flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm"
            onClick={closeHiddenBottleModal}
          >
            <motion.div
              key="hidden-bottle-card"
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 320, damping: 26 }}
              onClick={(event) => event.stopPropagation()}
              className="relative w-full max-w-md rounded-[1.75rem] border border-amber-200/40 bg-[#0A1328]/92 p-5 text-slate-100 shadow-[0_24px_65px_rgba(0,0,0,0.6),0_0_40px_rgba(255,216,117,0.2)] backdrop-blur-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-200/30 bg-amber-200/15 text-2xl">
                    🍾
                  </span>
                  <div>
                    <p className="text-[0.62rem] uppercase tracking-[0.2em] text-amber-200/85">
                      中层海底彩蛋 · 已解锁
                    </p>
                    <h2 className="mt-0.5 text-base font-semibold text-white">
                      {giftConfig.hiddenBottle.title}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeHiddenBottleModal}
                  aria-label="关闭漂流瓶弹窗"
                  className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-[0.78rem] leading-6 text-slate-200">
                {giftConfig.hiddenBottle.message}
              </p>

              <div className="mt-4 rounded-2xl border border-dashed border-amber-200/50 bg-gradient-to-br from-amber-300/15 via-[#FF8EC7]/10 to-[#4FFFB0]/10 p-3.5">
                <div className="flex items-center gap-2 text-[0.66rem] uppercase tracking-[0.16em] text-amber-200">
                  <Gift className="h-3.5 w-3.5" />
                  隐藏加码兑换券
                </div>
                <p className="mt-1.5 text-sm font-medium text-amber-50">
                  🧋 {giftConfig.hiddenBottle.bonusCouponTitle}
                </p>
                <p className="mt-1 text-[0.65rem] text-slate-300/85">
                  已永久记入小岛纪念进度，随时可点击顶部 🍾 再次查看。
                </p>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={closeHiddenBottleModal}
                  className="rounded-full border border-amber-200/40 bg-amber-200/18 px-4 py-1.5 text-xs font-medium text-amber-100 transition hover:bg-amber-200/28"
                >
                  收下这瓶星光
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
