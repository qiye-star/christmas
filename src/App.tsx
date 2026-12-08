import { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import ChristmasTreeScene from './scenes/ChristmasTreeScene';
import LookDevHud from './ui/LookDevHud';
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

  if (fatal) {
    return <LookDevFallback />;
  }

  return (
    <main className="relative h-[100dvh] w-full overflow-hidden bg-[#060814] text-slate-100">
      <div className="absolute inset-0">
        <WinterIslandCanvas onFatal={handleFatal} />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,transparent_50%,rgba(4,7,16,0.52)_100%)]"
      />

      <LookDevHud />

      <AnimatePresence>
        {sceneTransitioning ? (
          <motion.div
            key="starlight-scene-veil"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: 'easeInOut' }}
            className="pointer-events-none fixed inset-0 z-30 bg-[radial-gradient(circle_at_50%_45%,rgba(255,232,164,0.28),rgba(79,255,176,0.16)_40%,rgba(4,8,20,0.88)_100%)] backdrop-blur-[2px]"
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {activeScene === 'tree' ? (
          <motion.div
            key="fullscreen-christmas-tree-scene"
            initial={{ opacity: 0, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-40"
          >
            <ChristmasTreeScene />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
