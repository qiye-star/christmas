/**
 * 全局常驻右上角声音开关（覆盖果冻星岛 3D Hub 与全部 7 个全屏剧场）。
 *
 * - 一键切换全站音效与轻柔冬夜星境氛围音；
 * - 首次用户触碰屏幕时在非静音态下温柔唤醒冬夜氛围音，并随平安夜/跨年模式变调；
 * - 开启时呈现极细腻音波呼吸微光，静音时立刻中止圣诞树交响铃音与木屋八音盒。
 */

import { useEffect } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  startGlobalAmbient,
  stopGlobalAmbient,
  updateGlobalAmbientMode,
} from '../audio/globalAudio';
import { stopCabinMusicBox } from '../audio/theaterSfx';
import { playStarSparkleChime, stopTreeChime, unlockTreeAudio } from '../audio/treeChime';
import { useIslandStore } from '../state/useIslandStore';

export default function GlobalAudioToggle() {
  const soundMuted = useIslandStore((s) => s.soundMuted);
  const toggleSoundMuted = useIslandStore((s) => s.toggleSoundMuted);
  const atmosphereMode = useIslandStore((s) => s.atmosphereMode);

  // 随平安夜 / 跨年模式平滑更新氛围和弦色温
  useEffect(() => {
    updateGlobalAmbientMode(atmosphereMode);
  }, [atmosphereMode]);

  // 首次手势自动温柔唤醒冬夜氛围音（仅在未静音时生效）
  useEffect(() => {
    if (soundMuted) {
      stopGlobalAmbient();
      return undefined;
    }

    const wake = () => {
      if (!useIslandStore.getState().soundMuted) {
        unlockTreeAudio();
        startGlobalAmbient(useIslandStore.getState().atmosphereMode);
      }
    };

    window.addEventListener('pointerdown', wake, { once: true, passive: true });
    window.addEventListener('keydown', wake, { once: true });
    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, [soundMuted]);

  const handleToggle = () => {
    const willMute = !soundMuted;
    toggleSoundMuted();
    if (willMute) {
      stopTreeChime();
      stopCabinMusicBox();
      stopGlobalAmbient();
    } else {
      unlockTreeAudio();
      startGlobalAmbient(atmosphereMode);
      playStarSparkleChime(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={soundMuted ? '开启全局星境声音' : '静音全局星境声音'}
      title={soundMuted ? '点击开启全局声音' : '点击静音全站声音'}
      className={`pointer-events-auto fixed right-4 top-[max(0.95rem,env(safe-area-inset-top))] z-[65] inline-flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-xl transition active:scale-95 ${
        soundMuted
          ? 'border-white/15 bg-black/42 text-slate-400 shadow-[0_8px_24px_rgba(0,0,0,0.45)] hover:border-white/30 hover:bg-black/60 hover:text-slate-100'
          : 'border-amber-200/42 bg-[#0D1732]/62 text-amber-100 shadow-[0_0_20px_rgba(255,216,130,0.28),0_8px_24px_rgba(0,0,0,0.45)] hover:border-amber-200/70 hover:bg-[#142348]/78'
      }`}
    >
      {!soundMuted ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full border border-amber-200/35 animate-ping opacity-30"
        />
      ) : null}
      {soundMuted ? (
        <VolumeX className="relative z-10 h-4 w-4" />
      ) : (
        <Volume2 className="relative z-10 h-4 w-4" />
      )}
    </button>
  );
}
