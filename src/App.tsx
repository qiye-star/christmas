import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { fetchBootstrapState } from './api/islandDbClient';
import { applyRuntimeProfileNames } from './config/giftConfig';
import CabinScene from './scenes/CabinScene';
import ChristmasTreeScene from './scenes/ChristmasTreeScene';
import GachaScene from './scenes/GachaScene';
import LakeScene from './scenes/LakeScene';
import ObservatoryScene from './scenes/ObservatoryScene';
import PetScene from './scenes/PetScene';
import PostboxScene from './scenes/PostboxScene';
import PrologueOverlay from './scenes/PrologueOverlay';
import { usePrologueStore } from './scenes/prologueStore';
import { useGachaTheaterStore } from './scenes/gachaTheaterStore';
import { usePostboxTheaterStore } from './scenes/postboxTheaterStore';
import LookDevHud from './ui/LookDevHud';
import GlobalAudioToggle from './ui/GlobalAudioToggle';
import WinterIslandCanvas, { LookDevFallback, isWebGLAvailable } from './scene/WinterIslandCanvas';
import { useIslandStore } from './state/useIslandStore';

/**
 * Starlight Jelly Island · Look-Dev 舞台入口。
 * 果冻海、四座圆润群岛、水晶星桥、提灯旅人、HUD 与全屏沉浸剧场在此合流。
 */
export default function App() {
  const [fatal, setFatal] = useState(() => !isWebGLAvailable());
  const handleFatal = useCallback(() => setFatal(true), []);
  const activeScene = useIslandStore((state) => state.activeScene);
  const sceneTransitioning = useIslandStore((state) => state.sceneTransitioning);

  // 应用启动时从 FastAPI + SQLAlchemy SQLite 数据库拉取全量持久化进度并水合三大 Store
  useEffect(() => {
    let cancelled = false;
    void fetchBootstrapState().then((data) => {
      if (cancelled || !data) return;
      applyRuntimeProfileNames(data.profileNames);
      useIslandStore.getState().hydrateFromDatabase(data.island, data.wishes);
      usePostboxTheaterStore.getState().hydrateFromDatabase(data.postboxReplies);
      useGachaTheaterStore.getState().hydrateFromDatabase(data.gacha);
    });

    // 支持直达预览参数（如 ?v=lake3d / ?v=gacha3d / ?v=postbox3d / ?v=tree3d），同时跳过水晶球序幕
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const v = (params.get('v') ?? '').toLowerCase();
      const map: Record<string, 'tree' | 'postbox' | 'gacha' | 'lake'> = {
        tree3d: 'tree',
        postbox3d: 'postbox',
        gacha3d: 'gacha',
        lake3d: 'lake',
      };
      if (map[v]) {
        usePrologueStore.getState().skip();
        useIslandStore.getState().markIntroDone();
        useIslandStore.getState().enterScene(map[v]);
      }
    }

    return () => {
      cancelled = true;
    };
  }, []);

  if (fatal) {
    return <LookDevFallback />;
  }

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#060814] text-slate-100">
      <div className="absolute inset-0">
        <WinterIslandCanvas onFatal={handleFatal} />
      </div>

      <PrologueOverlay />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,transparent_50%,rgba(4,7,16,0.52)_100%)]"
      />

      <LookDevHud />
      <GlobalAudioToggle />

      <AnimatePresence>
        {sceneTransitioning ? (
          <motion.div
            key="starlight-scene-veil"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: 'easeInOut' }}
            className="pointer-events-none fixed inset-0 z-30 bg-[radial-gradient(circle_at_50%_45%,rgba(20,26,52,0.28),rgba(10,14,32,0.6)_55%,rgba(6,8,20,0.9)_100%)] backdrop-blur-[2px]"
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {activeScene === 'tree' ||
        activeScene === 'postbox' ||
        activeScene === 'gacha' ||
        activeScene === 'lake' ? (
          <motion.div
            key={`fullscreen-webgl-theater-${activeScene}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none fixed inset-0 z-40"
          >
            {activeScene === 'tree' ? (
              <ChristmasTreeScene />
            ) : activeScene === 'postbox' ? (
              <PostboxScene />
            ) : activeScene === 'gacha' ? (
              <GachaScene />
            ) : (
              <LakeScene />
            )}
          </motion.div>
        ) : activeScene ? (
          <motion.div
            key={`fullscreen-theater-${activeScene}`}
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.985 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-40"
          >
            {activeScene === 'cabin' ? <CabinScene /> : null}
            {activeScene === 'pet' ? <PetScene /> : null}
            {activeScene === 'observatory' ? <ObservatoryScene /> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
