import { useCallback, useState } from 'react';
import LookDevHud from './ui/LookDevHud';
import WinterIslandCanvas, { LookDevFallback, isWebGLAvailable } from './scene/WinterIslandCanvas';

/**
 * Starlight Jelly Island · Look-Dev 舞台入口。
 * 果冻海、四座圆润群岛、水晶星桥、提灯旅人与 HUD 在此合流。
 */
export default function App() {
  const [fatal, setFatal] = useState(() => !isWebGLAvailable());
  const handleFatal = useCallback(() => setFatal(true), []);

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
    </main>
  );
}
