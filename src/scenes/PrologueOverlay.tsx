/**
 * 🎄 圣诞水晶球序幕 UI 覆盖层（参考 ektogamat/christmas-threejs 的 Overlay）。
 *
 * - outside：底部呼吸微光「轻触水晶球 · 启程」提示 + CC-BY 署名页脚；
 * - diving/inside：提示淡出，沉浸观赏；
 * - warping：暖金星尘白纱渐起吞没画面 → done 后白纱在主岛俯冲开场中缓缓褪去（无缝交棒）。
 */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { usePrologueStore } from './prologueStore';
import { useProfileNamesStore } from '../state/useProfileNamesStore';
import { startGlobalAmbient } from '../audio/globalAudio';
import { playStarSparkleChime } from '../audio/treeChime';

export default function PrologueOverlay() {
  const phase = usePrologueStore((s) => s.phase);
  const skipped = usePrologueStore((s) => s.skipped);
  const beginDive = usePrologueStore((s) => s.beginDive);
  const recipientName = useProfileNamesStore((s) => s.recipientName);

  // 白纱：warping 末段升起；done 后延时在主岛开场中褪去
  const [veil, setVeil] = useState<'hidden' | 'rising' | 'fading'>('hidden');

  useEffect(() => {
    if (skipped) return;
    if (phase === 'warping') {
      const id = window.setTimeout(() => setVeil('rising'), 520);
      return () => window.clearTimeout(id);
    }
    if (phase === 'done') {
      setVeil('rising');
      const id = window.setTimeout(() => setVeil('fading'), 420);
      return () => window.clearTimeout(id);
    }
  }, [phase, skipped]);

  if (skipped) return null;

  const handleEnterClick = () => {
    // 借首次用户交互解锁移动端音频（进岛即有冬日 BGM，可随时静音）
    startGlobalAmbient('christmas');
    playStarSparkleChime(false);
    beginDive();
  };

  return (
    <>
      {/* 序幕 UI（白纱之外的可见层） */}
      {phase !== 'done' ? (
        <div className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between">
          {/* 顶部极简标题 */}
          <div className="flex justify-center pt-[max(1.4rem,env(safe-area-inset-top))]">
            <AnimatePresence>
              {phase === 'outside' ? (
                <motion.p
                  key="prologue-title"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ delay: 0.4, duration: 0.8 }}
                  className="rounded-full border border-white/12 bg-black/25 px-4 py-1.5 text-[0.66rem] tracking-[0.3em] text-sky-100/85 backdrop-blur-md"
                >
                  ✦ 午夜微缩星境 · 圣诞前夜 ✦
                </motion.p>
              ) : null}
            </AnimatePresence>
          </div>

          {/* 底部：启程提示 + 署名 */}
          <div className="flex flex-col items-center gap-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <AnimatePresence>
              {phase === 'outside' ? (
                <motion.button
                  key="prologue-enter"
                  data-testid="prologue-enter-btn"
                  type="button"
                  onClick={handleEnterClick}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ delay: 0.7, duration: 0.8 }}
                  className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-200/45 bg-black/40 px-6 py-2.5 text-xs font-semibold tracking-[0.2em] text-amber-100 shadow-[0_14px_38px_rgba(0,0,0,0.5),0_0_30px_rgba(255,216,130,0.25)] backdrop-blur-xl transition hover:border-amber-200/75 hover:bg-black/58 active:scale-95"
                >
                  <motion.span
                    aria-hidden="true"
                    animate={{ opacity: [0.55, 1, 0.55] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  >
                    ✦
                  </motion.span>
                  <span>轻触水晶球 · 启程去 {recipientName} 的星岛</span>
                </motion.button>
              ) : null}
            </AnimatePresence>

            <AnimatePresence>
              {phase === 'diving' || phase === 'inside' ? (
                <motion.p
                  key="prologue-hint"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.85 }}
                  exit={{ opacity: 0 }}
                  className="text-[0.64rem] tracking-[0.26em] text-amber-100/80"
                >
                  {phase === 'diving' ? '正在穿过水晶之壁…' : '✦ 星门即将开启 ✦'}
                </motion.p>
              ) : null}
            </AnimatePresence>

            {/* CC-BY-4.0 合规署名（Snowglobe 模型作者 + 场景作者） */}
            <p className="px-4 text-center text-[0.54rem] leading-4 tracking-wider text-white/38">
              Snowglobe model by MMKH (CC-BY 4.0) · Scene inspired by Anderson Mancini
              (christmas-threejs, MIT)
            </p>
          </div>
        </div>
      ) : null}

      {/* 暖金星尘白纱（穿越星门的无缝转场幕） */}
      <AnimatePresence>
        {veil !== 'hidden' ? (
          <motion.div
            key={`prologue-veil-${veil}`}
            aria-hidden="true"
            initial={{ opacity: veil === 'rising' ? 0 : 1 }}
            animate={{ opacity: veil === 'rising' ? 1 : 0 }}
            exit={{ opacity: 0 }}
            transition={{
              duration: veil === 'rising' ? 0.62 : 1.15,
              ease: veil === 'rising' ? 'easeIn' : 'easeOut',
            }}
            onAnimationComplete={() => {
              if (veil === 'fading') setVeil('hidden');
            }}
            className="pointer-events-none fixed inset-0 z-[60] bg-[radial-gradient(circle_at_50%_46%,#FFF3D8_0%,#FFE2AE_34%,#F5C88E_58%,#D9A876_100%)]"
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
