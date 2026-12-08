/**
 * 🏠 暖光木屋全屏剧场（T-08）。
 *
 * - 全屏壁炉暖光火星 Canvas（摇曳橘红炉火光晕 + 漂浮暖金余烬）；
 * - 2026 回忆放映机：优先探测 `/videos/memories-2026.mp4` 播放，缺失时无缝呈现胶片风拍立得放映带（支持翻面读背面悄悄话 + 自动轮播）；
 * - 暖炉旁的一分钟语音留言卡（动态声波 + 逐字字幕跟随进度，支持真实 `audioUrl` 或无音频自动演绎）；
 * - 双曲八音盒点唱机（冬日八音盒 / 零点以后），一键切换实时 Web Audio 演奏。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Disc3, Flame, Mic, Pause, Play, RotateCw } from 'lucide-react';
import { startCabinMusicBox, stopCabinMusicBox } from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import TheaterShell from './TheaterShell';

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  age: number;
}

function HearthEmbersCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = window.innerWidth;
    let h = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const embers: EmberParticle[] = Array.from({ length: 42 }, () => ({
      x: Math.random() * w,
      y: h * (0.55 + Math.random() * 0.5),
      vx: (Math.random() - 0.5) * 16,
      vy: -(16 + Math.random() * 34),
      size: 1.2 + Math.random() * 2.6,
      alpha: 0.4 + Math.random() * 0.55,
      life: 3 + Math.random() * 4,
      age: Math.random() * 4,
    }));

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;
      const t = now * 0.001;

      ctx.clearRect(0, 0, w, h);

      // 底部壁炉呼吸暖光晕
      const glowRadius = Math.max(w, h) * (0.62 + Math.sin(t * 2.7) * 0.03);
      const fireGrad = ctx.createRadialGradient(
        w * 0.5,
        h * 1.02,
        20,
        w * 0.5,
        h * 0.92,
        glowRadius,
      );
      fireGrad.addColorStop(0, 'rgba(255, 148, 66, 0.34)');
      fireGrad.addColorStop(0.36, 'rgba(214, 92, 48, 0.16)');
      fireGrad.addColorStop(0.72, 'rgba(54, 22, 18, 0.05)');
      fireGrad.addColorStop(1, 'rgba(18, 9, 8, 0)');
      ctx.fillStyle = fireGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = 'lighter';
      for (const e of embers) {
        e.age += dt;
        if (e.age >= e.life || e.y < -20) {
          e.x = w * (0.18 + Math.random() * 0.64);
          e.y = h + 10;
          e.vx = (Math.random() - 0.5) * 18;
          e.vy = -(22 + Math.random() * 36);
          e.age = 0;
          e.life = 3.2 + Math.random() * 3.8;
        }
        e.x += (e.vx + Math.sin(t * 2.1 + e.size * 5) * 10) * dt;
        e.y += e.vy * dt;
        const fade = Math.sin(Math.min(1, e.age / e.life) * Math.PI);
        ctx.globalAlpha = fade * e.alpha;
        ctx.fillStyle = e.size > 2.4 ? '#FFE299' : '#FF964A';
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 h-full w-full"
    />
  );
}

export default function CabinScene() {
  const memories = giftConfig.memories;
  const [memoryIndex, setMemoryIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [autoSlide, setAutoSlide] = useState(true);
  const [videoReady, setVideoReady] = useState(false);
  const [mode, setMode] = useState<'polaroid' | 'video'>('polaroid');

  // 语音留言状态
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);

  // 八音盒状态
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);

  // 探测 Remotion 短片是否已存在（T-16 产出后自动激活电影放映模式）
  useEffect(() => {
    let cancelled = false;
    const probe = async () => {
      try {
        const res = await fetch(giftConfig.videos.memoriesUrl, { method: 'HEAD' });
        const ct = res.headers.get('content-type') ?? '';
        if (!cancelled && res.ok && ct.startsWith('video/')) {
          setVideoReady(true);
          setMode('video');
        }
      } catch {
        // 尚无短片文件时保持拍立得胶片放映模式
      }
    };
    void probe();
    return () => {
      cancelled = true;
    };
  }, []);

  // 拍立得自动轮播
  useEffect(() => {
    if (!autoSlide || mode !== 'polaroid' || flipped || memories.length <= 1) return;
    const timer = window.setInterval(() => {
      setMemoryIndex((prev) => (prev + 1) % memories.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [autoSlide, mode, flipped, memories.length]);

  // 模拟/同步语音留言进度
  useEffect(() => {
    if (!voicePlaying) return;
    const timer = window.setInterval(() => {
      setVoiceProgress((prev) => {
        if (prev >= 100) {
          setVoicePlaying(false);
          return 100;
        }
        return Math.min(100, prev + 1.4);
      });
    }, 180);
    return () => window.clearInterval(timer);
  }, [voicePlaying]);

  const cleanupAudio = useCallback(() => {
    stopCabinMusicBox();
    voiceAudioRef.current?.pause();
  }, []);

  useEffect(() => cleanupAudio, [cleanupAudio]);

  const handleToggleTrack = (trackId: string, preset: 'jingle' | 'auld' | 'starlight') => {
    if (activeTrackId === trackId) {
      stopCabinMusicBox();
      setActiveTrackId(null);
      return;
    }
    setActiveTrackId(trackId);
    startCabinMusicBox(preset);
  };

  const handleToggleVoice = () => {
    if (voicePlaying) {
      voiceAudioRef.current?.pause();
      setVoicePlaying(false);
      return;
    }
    if (voiceProgress >= 100) setVoiceProgress(0);
    if (giftConfig.voiceMessage.audioUrl) {
      if (!voiceAudioRef.current) {
        voiceAudioRef.current = new Audio(giftConfig.voiceMessage.audioUrl);
      }
      void voiceAudioRef.current.play().catch(() => {});
    }
    setVoicePlaying(true);
  };

  const currentMemory = memories[memoryIndex] ?? memories[0];
  const transcript = giftConfig.voiceMessage.transcript;
  const visibleChars =
    voiceProgress <= 0 && !voicePlaying
      ? transcript.length
      : Math.max(12, Math.floor((transcript.length * Math.max(voiceProgress, 8)) / 100));

  return (
    <TheaterShell
      ariaLabel="暖光木屋全屏剧场"
      badge="🏠 暖光木屋 · 壁炉放映厅"
      backgroundClassName="bg-[radial-gradient(circle_at_50%_18%,#2A1814_0%,#150C0B_54%,#0A0608_100%)]"
      backgroundLayer={<HearthEmbersCanvas />}
      onBeforeExit={cleanupAudio}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 overflow-y-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-1">
        {/* 2026 回忆放映机 */}
        <div className="shrink-0 rounded-[1.6rem] border border-amber-200/20 bg-black/38 p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-300" />
              <h2 className="text-sm font-semibold tracking-wide text-amber-50">
                2026 暖炉回忆放映机
              </h2>
            </div>
            <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] p-0.5 text-[0.65rem]">
              <button
                type="button"
                onClick={() => setMode('polaroid')}
                className={`rounded-full px-2.5 py-0.5 transition ${
                  mode === 'polaroid' ? 'bg-amber-300/25 text-amber-100' : 'text-slate-400'
                }`}
              >
                拍立得胶片
              </button>
              {videoReady ? (
                <button
                  type="button"
                  onClick={() => setMode('video')}
                  className={`rounded-full px-2.5 py-0.5 transition ${
                    mode === 'video' ? 'bg-amber-300/25 text-amber-100' : 'text-slate-400'
                  }`}
                >
                  回忆短片
                </button>
              ) : null}
            </div>
          </div>

          {mode === 'video' && videoReady ? (
            <div className="mt-3 overflow-hidden rounded-2xl border border-amber-200/20 bg-black">
              <video
                src={giftConfig.videos.memoriesUrl}
                controls
                playsInline
                className="aspect-[9/12] max-h-[42vh] w-full object-cover"
                onError={() => {
                  setVideoReady(false);
                  setMode('polaroid');
                }}
              />
            </div>
          ) : (
            <div className="mt-3">
              {/* 拍立得相框（点击翻面查看背面手写悄悄话） */}
              <AnimatePresence mode="wait">
                <motion.button
                  key={`${currentMemory.id}-${flipped ? 'back' : 'front'}`}
                  type="button"
                  onClick={() => setFlipped((prev) => !prev)}
                  initial={{ opacity: 0, rotateY: flipped ? -18 : 18, scale: 0.97 }}
                  animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                  exit={{ opacity: 0, rotateY: flipped ? 18 : -18, scale: 0.97 }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                  className="group relative block w-full rounded-[1.25rem] border border-amber-100/20 bg-[#FBF4EA]/[0.07] p-3 text-left shadow-inner transition hover:border-amber-200/35"
                >
                  {!flipped ? (
                    <>
                      <div
                        className="relative flex aspect-[16/10] w-full flex-col justify-between overflow-hidden rounded-xl p-4"
                        style={{
                          background: currentMemory.imageUrl
                            ? `url(${currentMemory.imageUrl}) center/cover`
                            : `linear-gradient(135deg, ${currentMemory.gradient[0]}, ${currentMemory.gradient[1]})`,
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="rounded-full bg-black/40 px-2.5 py-0.5 text-[0.65rem] font-medium tracking-wider text-white/95 backdrop-blur-md">
                            {currentMemory.dateLabel}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2 py-0.5 text-[0.62rem] text-amber-100 backdrop-blur-md">
                            <RotateCw className="h-3 w-3" />
                            翻面看悄悄话
                          </span>
                        </div>
                        <p className="rounded-xl bg-black/32 px-3 py-2 text-xs leading-5 text-white/95 backdrop-blur-md">
                          {currentMemory.caption}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="flex aspect-[16/10] w-full flex-col items-center justify-center rounded-xl border border-dashed border-amber-200/35 bg-[#1B1210]/90 p-5 text-center">
                      <span className="text-[0.65rem] uppercase tracking-[0.25em] text-amber-200/75">
                        {currentMemory.dateLabel} · 背面批注
                      </span>
                      <p className="mt-3 text-sm leading-7 text-amber-50">
                        “{currentMemory.backNote}”
                      </p>
                      <span className="mt-4 text-[0.65rem] text-amber-200/65">
                        轻点翻回照片正面
                      </span>
                    </div>
                  )}
                </motion.button>
              </AnimatePresence>

              {/* 胶片控制条 */}
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFlipped(false);
                    setMemoryIndex((prev) => (prev - 1 + memories.length) % memories.length);
                  }}
                  aria-label="上一张回忆"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-amber-100 transition hover:bg-white/12 active:scale-95"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-1.5">
                  {memories.map((m, idx) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-label={`切换到第 ${idx + 1} 张回忆`}
                      onClick={() => {
                        setFlipped(false);
                        setMemoryIndex(idx);
                      }}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === memoryIndex ? 'w-5 bg-amber-300' : 'w-1.5 bg-white/25'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAutoSlide((prev) => !prev)}
                    className="rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[0.64rem] text-amber-100/90 transition hover:bg-white/12"
                  >
                    {autoSlide ? '轮播中' : '已暂停'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFlipped(false);
                      setMemoryIndex((prev) => (prev + 1) % memories.length);
                    }}
                    aria-label="下一张回忆"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-amber-100 transition hover:bg-white/12 active:scale-95"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 暖炉旁的一分钟语音留声机 */}
        <div className="shrink-0 rounded-[1.5rem] border border-amber-200/18 bg-black/36 p-3.5 backdrop-blur-2xl">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleVoice}
                aria-label={voicePlaying ? '暂停语音留言' : '播放语音留言'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-200/40 bg-gradient-to-br from-amber-300/35 to-orange-400/25 text-amber-50 shadow-[0_0_20px_rgba(255,180,90,0.28)] transition hover:brightness-110 active:scale-95"
              >
                {voicePlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
              </button>
              <div>
                <div className="flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-amber-300" />
                  <p className="text-xs font-semibold text-amber-50">
                    {giftConfig.voiceMessage.title}
                  </p>
                </div>
                <p className="mt-0.5 text-[0.64rem] text-amber-100/65">
                  {voicePlaying ? '暖炉声波演绎中…' : `时长 ${giftConfig.voiceMessage.durationLabel} · 点击收听`}
                </p>
              </div>
            </div>

            {/* 迷你声波条 */}
            <div className="flex h-6 items-end gap-0.5">
              {[0.4, 0.85, 0.55, 1, 0.7, 0.45, 0.9, 0.6].map((hRatio, idx) => (
                <span
                  key={`wave-${idx}`}
                  className={`w-1 rounded-full bg-amber-300/80 transition-all duration-300 ${
                    voicePlaying ? 'animate-pulse' : 'opacity-40'
                  }`}
                  style={{ height: `${Math.round((voicePlaying ? hRatio : 0.35) * 22)}px` }}
                />
              ))}
            </div>
          </div>

          <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400 transition-all duration-200"
              style={{ width: `${voiceProgress}%` }}
            />
          </div>

          <p className="mt-2.5 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5 text-[0.74rem] leading-6 text-amber-50/90">
            {transcript.slice(0, visibleChars)}
            {voicePlaying && visibleChars < transcript.length ? (
              <span className="ml-0.5 inline-block h-3.5 w-1 animate-pulse bg-amber-300 align-middle" />
            ) : null}
          </p>
        </div>

        {/* 双曲八音盒点唱机 */}
        <div className="shrink-0 rounded-[1.4rem] border border-white/12 bg-black/34 p-3 backdrop-blur-2xl">
          <div className="mb-2 flex items-center gap-1.5 text-[0.7rem] font-medium text-amber-100/85">
            <Disc3 className={`h-3.5 w-3.5 ${activeTrackId ? 'animate-spin text-amber-300' : ''}`} />
            <span>壁炉八音盒点唱机</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {giftConfig.playlist.map((track) => {
              const playing = activeTrackId === track.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => handleToggleTrack(track.id, track.synthPreset)}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition active:scale-95 ${
                    playing
                      ? 'border-amber-300/50 bg-amber-300/18 text-amber-50 shadow-[0_0_18px_rgba(255,205,110,0.2)]'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{track.title}</p>
                    <p className="truncate text-[0.6rem] text-slate-400">{track.artist}</p>
                  </div>
                  <span className="ml-2 text-xs">{playing ? '⏸' : '▶'}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </TheaterShell>
  );
}
