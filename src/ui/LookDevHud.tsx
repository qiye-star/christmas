/**
 * 极简底部整合 HUD（顶部 100% 彻底留白，零遮挡视野）。
 *
 * - 将原顶部状态栏、双模式切换、视角层、天象、星桥、扫雪与底部 7 大地标全部整合为
 *   底部紧凑双排半透明悬浮胶囊，去掉多余标题与介绍文案；
 * - 支持一键折叠收起为极小浮标进入「100% 纯净观赏/拍照模式」；
 * - 保留断桥引导、旅人吐槽气泡、地标到达轻提示与海底漂流瓶彩蛋弹窗。
 */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronUp,
  Gift,
  Link2,
  MessageCircleHeart,
  Snowflake,
  Star,
  Unlink,
  X,
} from 'lucide-react';
import { giftConfig } from '../config/giftConfig';
import { LANDMARK_META, LANDMARK_ORDER } from '../config/landmarkMeta';
import { unlockTreeAudio } from '../audio/treeChime';
import { hubRuntime, triggerSnowSweep } from '../scene/hubRuntime';
import { useIslandStore } from '../state/useIslandStore';
import type { CameraLayerPreset, WeatherMode } from '../state/useIslandStore';

const CAMERA_LAYER_OPTIONS: ReadonlyArray<{
  id: CameraLayerPreset;
  label: string;
}> = [
  { id: 'overview', label: '全景' },
  { id: 'underwater', label: '海底' },
  { id: 'underside', label: '晶洞' },
];

const WEATHER_ICON: Record<WeatherMode, { emoji: string; title: string; active: boolean }> = {
  normal: { emoji: '✨', title: '星空', active: false },
  aurora_burst: { emoji: '🌌', title: '极光爆发', active: true },
  meteor_shower: { emoji: '🌠', title: '流星雨', active: true },
};

export default function LookDevHud() {
  const visitedLandmarks = useIslandStore((state) => state.visitedLandmarks);
  const hiddenBottleFound = useIslandStore((state) => state.hiddenBottleFound);
  const hiddenBottleModalOpen = useIslandStore((state) => state.hiddenBottleModalOpen);
  const discoverHiddenBottle = useIslandStore((state) => state.discoverHiddenBottle);
  const closeHiddenBottleModal = useIslandStore((state) => state.closeHiddenBottleModal);
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const toggleAtmosphereMode = useIslandStore((state) => state.toggleAtmosphereMode);
  const weatherMode = useIslandStore((state) => state.weatherMode);
  const cycleWeatherMode = useIslandStore((state) => state.cycleWeatherMode);
  const cameraLayer = useIslandStore((state) => state.cameraLayer);
  const setCameraLayer = useIslandStore((state) => state.setCameraLayer);
  const bridgeRotated = useIslandStore((state) => state.bridgeRotated);
  const toggleBridgeRotated = useIslandStore((state) => state.toggleBridgeRotated);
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

  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [snowSweeping, setSnowSweeping] = useState(false);
  const wasWalkingToTreeRef = useRef(false);

  const activeMeta = activeModal ? LANDMARK_META[activeModal] : null;
  const weatherMeta = WEATHER_ICON[weatherMode];

  useEffect(() => {
    if (!navigationNotice) return;
    const timer = window.setTimeout(dismissNavigationNotice, 7500);
    return () => window.clearTimeout(timer);
  }, [navigationNotice, dismissNavigationNotice]);

  useEffect(() => {
    if (!travelerQuip) return;
    const timer = window.setTimeout(clearTravelerQuip, 4500);
    return () => window.clearTimeout(timer);
  }, [travelerQuip, clearTravelerQuip]);

  useEffect(() => {
    if (!activeTreeQuote) return;
    const timer = window.setTimeout(clearTreeQuote, 5000);
    return () => window.clearTimeout(timer);
  }, [activeTreeQuote, clearTreeQuote]);

  // 小人走到圣诞树下：先触发 0.38s 镜头柔和俯冲推近树冠 + 粉金星光幕布，再 0ms 切入全屏剧场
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
      hubRuntime.enteringTreeDive = true;
      const veilTimer = window.setTimeout(() => {
        setSceneTransitioning(true);
      }, 280);
      const enterTimer = window.setTimeout(() => {
        wasWalkingToTreeRef.current = false;
        hubRuntime.enteringTreeDive = false;
        enterScene('tree');
      }, 540);

      return () => {
        window.clearTimeout(veilTimer);
        window.clearTimeout(enterTimer);
        hubRuntime.enteringTreeDive = false;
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

  const handleSweepSnow = () => {
    triggerSnowSweep();
    setSnowSweeping(true);
    window.setTimeout(() => setSnowSweeping(false), 650);
  };

  const handleDirectEnterTree = () => {
    wasWalkingToTreeRef.current = false;
    unlockTreeAudio();
    hubRuntime.enteringTreeDive = true;
    setSceneTransitioning(true);
    window.setTimeout(() => {
      hubRuntime.enteringTreeDive = false;
      enterScene('tree');
    }, 240);
  };

  const hubHidden = activeScene !== null;

  return (
    <div
      aria-hidden={hubHidden}
      className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-300 ${
        hubHidden ? 'opacity-0 [&_*]:!pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* 顶部彻底留白：极光、弯月与星穹观景台 100% 无遮挡 */}

      {/* 底部统一整合区域 */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-3"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.55rem)' }}
      >
        <AnimatePresence>
          {travelerQuip ? (
            <motion.div
              key={travelerQuip}
              initial={{ opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="pointer-events-auto relative max-w-sm rounded-2xl border border-[#9EFFEB]/35 bg-[#0D1A34]/80 px-3.5 py-2 text-[0.72rem] leading-5 text-[#ECFAFF] shadow-[0_14px_38px_rgba(0,0,0,0.45)] backdrop-blur-2xl"
            >
              <div className="flex items-center gap-2">
                <MessageCircleHeart className="h-3.5 w-3.5 shrink-0 text-amber-200" />
                <p className="min-w-0 flex-1 text-white/95">{travelerQuip}</p>
                <button
                  type="button"
                  onClick={clearTravelerQuip}
                  aria-label="关闭气泡"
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
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="pointer-events-auto w-full max-w-md rounded-2xl border border-amber-200/35 bg-[#2A1E12]/84 px-3.5 py-2 text-[0.7rem] leading-5 text-amber-100 shadow-[0_14px_36px_rgba(0,0,0,0.42)] backdrop-blur-xl"
            >
              <div className="flex items-center gap-2">
                <span aria-hidden="true">⛓️</span>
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
              initial={{ opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="pointer-events-auto relative max-w-sm rounded-2xl border bg-[#0A1328]/84 px-3.5 py-2 text-[0.72rem] leading-5 text-slate-100 backdrop-blur-2xl"
              style={{ borderColor: `${activeTreeQuote.color}66` }}
            >
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 text-white/95">{activeTreeQuote.text}</p>
                <button
                  type="button"
                  onClick={clearTreeQuote}
                  aria-label="关闭金句"
                  className="shrink-0 rounded-full p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {activeMeta && activeModal !== 'tree' ? (
            <motion.div
              key={activeMeta.id}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="pointer-events-auto w-full max-w-md rounded-[1.25rem] border bg-[#0A1022]/86 px-3.5 py-2.5 shadow-[0_18px_48px_rgba(0,0,0,0.48)] backdrop-blur-2xl"
              style={{ borderColor: `${activeMeta.accent}55` }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-base">{activeMeta.emoji}</span>
                  <p className="text-[0.8rem] font-medium text-white">{activeMeta.name}</p>
                </div>
                <button
                  type="button"
                  onClick={closeLandmarkModal}
                  aria-label="关闭地标预览"
                  className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1.5 text-[0.68rem] leading-5 text-slate-300">{activeMeta.teaser}</p>
            </motion.div>
          ) : activeModal === 'tree' && !hubRuntime.enteringTreeDive ? (
            <motion.div
              key="tree-quick-enter"
              initial={{ opacity: 0, y: 12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="pointer-events-auto"
            >
              <button
                type="button"
                onClick={handleDirectEnterTree}
                className="inline-flex items-center gap-1.5 rounded-full border border-pink-300/50 bg-gradient-to-r from-[#8D2861]/90 via-[#D65094]/88 to-[#D99B48]/85 px-4 py-2 text-xs font-semibold tracking-wide text-white shadow-[0_0_24px_rgba(255,112,190,0.4)] backdrop-blur-xl transition hover:brightness-110 active:scale-95"
              >
                ✨ 进入粉金圣诞树剧场
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* 底部统一极简控制台 / 一键折叠纯净模式 */}
        <AnimatePresence mode="wait">
          {dockCollapsed ? (
            <motion.button
              key="dock-expand-pill"
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              onClick={() => setDockCollapsed(false)}
              aria-label="展开底部控制台"
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#090F20]/65 px-3.5 py-1.5 text-[0.68rem] text-slate-200 shadow-[0_10px_28px_rgba(0,0,0,0.4)] backdrop-blur-xl transition hover:bg-[#090F20]/85 active:scale-95"
            >
              <ChevronUp className="h-3.5 w-3.5 text-auroraPrimary" />
              <span>控制栏</span>
              <span className="text-[0.62rem] text-amber-200/85">{visitedLandmarks.length}/7</span>
            </motion.button>
          ) : (
            <motion.nav
              key="unified-bottom-dock"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.22 }}
              className="pointer-events-auto w-full max-w-md rounded-[1.45rem] border border-white/12 bg-[#090F20]/74 p-1.5 shadow-[0_16px_46px_rgba(0,0,0,0.46)] backdrop-blur-2xl"
            >
              {/* 上排：极简快捷微条（模式 / 视角 / 天象 / 星桥 / 扫雪 / 折叠） */}
              <div className="flex items-center justify-between gap-1 px-0.5 pb-1.5">
                <button
                  type="button"
                  onClick={toggleAtmosphereMode}
                  title="切换平安夜 / 跨年零点"
                  className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2 text-[0.64rem] font-medium transition active:scale-95 ${
                    atmosphereMode === 'christmas'
                      ? 'border-auroraPrimary/35 bg-auroraPrimary/14 text-[#C2FFE9]'
                      : 'border-[#FF8EC7]/40 bg-[#FF8EC7]/16 text-[#FFD9EC]'
                  }`}
                >
                  <span aria-hidden="true">{atmosphereMode === 'christmas' ? '🎄' : '🎆'}</span>
                  <span>{atmosphereMode === 'christmas' ? '平安夜' : '跨年'}</span>
                </button>

                <div className="flex items-center rounded-full border border-white/10 bg-black/28 p-0.5">
                  {CAMERA_LAYER_OPTIONS.map((option) => {
                    const active = cameraLayer === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setCameraLayer(option.id)}
                        aria-pressed={active}
                        className={`rounded-full px-2 py-0.5 text-[0.63rem] font-medium transition ${
                          active
                            ? 'bg-white/16 text-white shadow-[0_0_10px_rgba(120,255,220,0.2)]'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={cycleWeatherMode}
                    title={`天象：${weatherMeta.title}`}
                    aria-label={`切换天象：${weatherMeta.title}`}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full border text-xs transition active:scale-95 ${
                      weatherMeta.active
                        ? 'border-auroraPrimary/45 bg-auroraPrimary/18 shadow-[0_0_12px_rgba(79,255,176,0.28)]'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/10'
                    }`}
                  >
                    {weatherMeta.emoji}
                  </button>

                  <button
                    type="button"
                    onClick={toggleBridgeRotated}
                    aria-pressed={bridgeRotated}
                    title={bridgeRotated ? '星桥已接通' : '旋转星桥'}
                    aria-label={bridgeRotated ? '断开星桥' : '接通星桥'}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition active:scale-95 ${
                      bridgeRotated
                        ? 'border-amber-200/45 bg-amber-200/18 text-amber-100'
                        : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {bridgeRotated ? (
                      <Link2 className="h-3.5 w-3.5" />
                    ) : (
                      <Unlink className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleSweepSnow}
                    title="拂去积雪"
                    aria-label="拂去积雪"
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sky-200 transition hover:bg-white/10 active:scale-95 ${
                      snowSweeping ? 'animate-spin border-sky-300/50 bg-sky-300/20' : ''
                    }`}
                  >
                    <Snowflake className="h-3.5 w-3.5" />
                  </button>

                  {hiddenBottleFound ? (
                    <button
                      type="button"
                      onClick={discoverHiddenBottle}
                      title="查看海底漂流瓶"
                      aria-label="查看海底漂流瓶"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-amber-200/40 bg-amber-200/15 text-xs transition hover:bg-amber-200/25 active:scale-95"
                    >
                      🍾
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setDockCollapsed(true)}
                    title="收起控制栏进入纯净视角"
                    aria-label="收起控制栏"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-400 transition hover:bg-white/10 hover:text-white active:scale-95"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* 下排：7 大地标极简胶囊（无多余说明文字） */}
              <div className="lookdev-nav grid grid-cols-7 gap-1">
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
                      className={`relative flex flex-col items-center gap-0.5 rounded-xl border px-1 py-1.5 transition active:scale-95 ${
                        focused
                          ? 'ring-1 ring-inset'
                          : 'border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.08]'
                      }`}
                      style={
                        focused
                          ? {
                              borderColor: `${meta.accent}88`,
                              backgroundColor: `${meta.accent}1E`,
                              boxShadow: `inset 0 0 0 1px ${meta.accent}44`,
                            }
                          : undefined
                      }
                    >
                      <span className="text-[0.95rem] leading-none">{meta.emoji}</span>
                      <span
                        className={`text-[0.58rem] leading-tight ${
                          focused ? 'text-white' : 'text-slate-300/90'
                        }`}
                      >
                        {meta.shortName}
                      </span>
                      {heading ? (
                        <span className="absolute right-1 top-1 h-1.5 w-1.5 animate-ping rounded-full bg-auroraPrimary" />
                      ) : null}
                      {visited ? (
                        <span
                          className="absolute left-1 top-1 h-1 w-1 rounded-full"
                          style={{
                            backgroundColor: meta.accent,
                            boxShadow: `0 0 5px ${meta.accent}`,
                          }}
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </div>

      {/* 海底漂流瓶彩蛋弹窗 */}
      <AnimatePresence>
        {hiddenBottleModalOpen ? (
          <motion.div
            key="hidden-bottle-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/50 px-4 backdrop-blur-sm"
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
                <div className="mt-1 flex items-center gap-1 text-[0.65rem] text-slate-300/85">
                  <Star className="h-3 w-3 text-amber-200" />
                  <span>已永久记入小岛纪念进度</span>
                </div>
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
