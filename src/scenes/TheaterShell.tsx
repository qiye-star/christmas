/**
 * 全屏独立剧场统一极简悬浮外壳（与圣诞树剧场视觉规范一致）。
 *
 * - 顶部悬浮透明返回胶囊「← 返回果冻星岛」+ 右侧自定义微操作；
 * - ESC 快捷键 + 220ms 柔和星光退场幕布，零卡顿回到主岛；
 * - 支持全屏背景画布与可滚动内容层分离，适配 `390×844` / `768×1024` 安全区。
 */

import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useIslandStore } from '../state/useIslandStore';

interface TheaterShellProps {
  ariaLabel: string;
  badge?: string;
  backgroundClassName?: string;
  backgroundLayer?: ReactNode;
  headerRight?: ReactNode;
  children: ReactNode;
  onBeforeExit?: () => void;
}

export default function TheaterShell({
  ariaLabel,
  badge,
  backgroundClassName = 'bg-[#070B18]',
  backgroundLayer,
  headerRight,
  children,
  onBeforeExit,
}: TheaterShellProps) {
  const exitScene = useIslandStore((state) => state.exitScene);
  const setSceneTransitioning = useIslandStore((state) => state.setSceneTransitioning);
  const exitingRef = useRef(false);

  const handleExit = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    onBeforeExit?.();
    setSceneTransitioning(true);
    window.setTimeout(() => {
      exitScene();
      exitingRef.current = false;
    }, 220);
  }, [exitScene, setSceneTransitioning, onBeforeExit]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit]);

  return (
    <section
      aria-label={ariaLabel}
      className={`pointer-events-auto fixed inset-0 z-40 flex flex-col overflow-hidden text-slate-100 ${backgroundClassName}`}
    >
      {backgroundLayer}

      {/* 顶部极简透明悬浮栏（右侧预留全局声音按钮安全距） */}
      <header className="relative z-20 flex shrink-0 items-center justify-between gap-2 pb-2 pl-4 pr-[4.25rem] pt-[max(0.95rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={handleExit}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/15 bg-black/38 px-3.5 py-2 text-xs font-medium tracking-wide text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-xl transition hover:border-white/30 hover:bg-black/55 active:scale-95"
        >
          <span aria-hidden="true">←</span>
          <span>返回果冻星岛</span>
        </button>

        <div className="flex items-center gap-2">
          {badge ? (
            <span className="rounded-full border border-white/12 bg-black/30 px-3 py-1 text-[0.68rem] tracking-wide text-slate-200/90 backdrop-blur-xl">
              {badge}
            </span>
          ) : null}
          {headerRight}
        </div>
      </header>

      {/* 主剧场内容容器 */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}
