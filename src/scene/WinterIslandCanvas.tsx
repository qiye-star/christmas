/**
 * Look-Dev 3D 舞台（spec §2 / §6）。
 *
 * - Canvas dpr [1, 2]、antialias、high-performance；
 * - 全局灯光双模式过渡、Selective Bloom（luminanceThreshold 0.85 + mipmapBlur）；
 * - WebGL 能力探测、ErrorBoundary 与 webglcontextlost 监听，异常时展示毛玻璃卡片视图。
 */

import { Component, useEffect, useMemo, useRef, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { LANDMARK_META, LANDMARK_ORDER } from '../config/landmarkMeta';
import { useIslandStore } from '../state/useIslandStore';
import { createDampedPalette, dampPalette } from './environment/palette';
import JellySea from './environment/JellySea';
import AuroraSky from './environment/AuroraSky';
import SnowParticles from './environment/SnowParticles';
import IslandTerrain from './environment/IslandTerrain';
import IceSoilWall from './environment/IceSoilWall';
import UndersideCavern from './environment/UndersideCavern';
import CrystalBridge from './landmarks/CrystalBridge';
import Traveler from './navigation/Traveler';
import CameraRig, { OVERVIEW_PRESET } from './CameraRig';

let cachedWebGLSupport: boolean | null = null;

export function isWebGLAvailable(): boolean {
  if (cachedWebGLSupport !== null) {
    return cachedWebGLSupport;
  }
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!context) {
      cachedWebGLSupport = false;
      return false;
    }
    const loseContext = (context as WebGLRenderingContext).getExtension(
      'WEBGL_lose_context',
    );
    loseContext?.loseContext();
    cachedWebGLSupport = true;
    return true;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[StarlightIsland] WebGL 场景异常，切换到卡片视图。', error, info);
    this.props.onError();
  }

  render(): ReactNode {
    if (this.state.failed) {
      return null;
    }
    return this.props.children;
  }
}

function WebGLContextGuard({ onContextLost }: { onContextLost: () => void }) {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    const canvas = gl.domElement;
    const handleLost = (event: Event) => {
      event.preventDefault();
      onContextLost();
    };
    canvas.addEventListener('webglcontextlost', handleLost);
    return () => {
      canvas.removeEventListener('webglcontextlost', handleLost);
    };
  }, [gl, onContextLost]);

  return null;
}

const AMBIENT_TINT = new THREE.Color('#A9BEE6');
const HEMISPHERE_TINT = new THREE.Color('#C6DCFF');

/**
 * 程序化 PMREM 环境反射贴图（spec §2.2 / §2.3）。
 * 用一张 128 × 64 的夜空 + 极光渐变 Canvas 生成 `scene.environment`，
 * 让果冻海、积雪、水晶与玻璃挂件获得真实的釉面高光与反射。
 */
function ProceduralEnvironment() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }

    const sky = context.createLinearGradient(0, 0, 0, 64);
    sky.addColorStop(0, '#0B1230');
    sky.addColorStop(0.42, '#1B2754');
    sky.addColorStop(0.66, '#2F5F72');
    sky.addColorStop(1, '#0A1420');
    context.fillStyle = sky;
    context.fillRect(0, 0, 128, 64);

    const auroraA = context.createRadialGradient(34, 24, 2, 34, 24, 34);
    auroraA.addColorStop(0, 'rgba(120,255,208,0.55)');
    auroraA.addColorStop(1, 'rgba(120,255,208,0)');
    context.fillStyle = auroraA;
    context.fillRect(0, 0, 128, 64);

    const auroraB = context.createRadialGradient(94, 18, 2, 94, 18, 30);
    auroraB.addColorStop(0, 'rgba(190,150,255,0.42)');
    auroraB.addColorStop(1, 'rgba(190,150,255,0)');
    context.fillStyle = auroraB;
    context.fillRect(0, 0, 128, 64);

    const warm = context.createRadialGradient(64, 52, 2, 64, 52, 26);
    warm.addColorStop(0, 'rgba(255,216,140,0.32)');
    warm.addColorStop(1, 'rgba(255,216,140,0)');
    context.fillStyle = warm;
    context.fillRect(0, 0, 128, 64);

    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;

    const generator = new THREE.PMREMGenerator(gl);
    const target = generator.fromEquirectangular(texture);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.72;

    texture.dispose();
    generator.dispose();

    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene]);

  return null;
}

function SceneLights() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const palette = useMemo(createDampedPalette, []);
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemisphereRef = useRef<THREE.HemisphereLight>(null);
  const keyRef = useRef<THREE.DirectionalLight>(null);
  const backRef = useRef<THREE.DirectionalLight>(null);

  useFrame((_, delta) => {
    dampPalette(palette, atmosphereMode, Math.min(delta, 0.08), 1.5);
    if (ambientRef.current) {
      ambientRef.current.color.copy(palette.skyHorizon).lerp(AMBIENT_TINT, 0.7);
      ambientRef.current.intensity = 0.24 + palette.mix * 0.04;
    }
    if (hemisphereRef.current) {
      hemisphereRef.current.color.copy(palette.skyHorizon).lerp(HEMISPHERE_TINT, 0.65);
      hemisphereRef.current.groundColor.copy(palette.jellyDeep).multiplyScalar(0.8);
      hemisphereRef.current.intensity = 0.34;
    }
    if (keyRef.current) {
      keyRef.current.intensity = 1.05;
    }
    if (backRef.current) {
      backRef.current.color.copy(palette.warmAccent);
      backRef.current.intensity = 0.3 + palette.mix * 0.18;
    }
  });

  return (
    <>
      <ambientLight ref={ambientRef} color="#8FA8D8" intensity={0.24} />
      <hemisphereLight
        ref={hemisphereRef}
        args={['#9DB9FF', '#1A2542', 0.34]}
        position={[0, 30, 0]}
      />
      <directionalLight
        ref={keyRef}
        position={[13, 19, 11]}
        color="#CFE2FF"
        intensity={1.05}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={1}
        shadow-camera-far={64}
        shadow-bias={-0.0005}
        shadow-normalBias={0.025}
      />
      <directionalLight ref={backRef} position={[-2, 11, -20]} color="#FFD875" intensity={0.3} />
    </>
  );
}

export function LookDevFallback() {
  const activeModal = useIslandStore((state) => state.activeModal);
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const openLandmarkModal = useIslandStore((state) => state.openLandmarkModal);
  const closeLandmarkModal = useIslandStore((state) => state.closeLandmarkModal);
  const toggleAtmosphereMode = useIslandStore((state) => state.toggleAtmosphereMode);
  const activeMeta = activeModal ? LANDMARK_META[activeModal] : null;

  return (
    <div className="relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-y-auto bg-[#070B18] px-5 py-10 text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(179,136,255,0.25),transparent_45%),radial-gradient(circle_at_80%_20%,rgba(57,229,201,0.18),transparent_40%),radial-gradient(circle_at_50%_100%,rgba(255,142,199,0.18),transparent_55%)]"
      />
      <div className="relative w-full max-w-md rounded-[2rem] border border-white/15 bg-white/[0.07] p-6 text-center shadow-2xl backdrop-blur-2xl">
        <p className="text-[0.65rem] uppercase tracking-[0.4em] text-auroraPrimary/80">
          Starlight Jelly Island
        </p>
        <h1 className="mt-3 bg-gradient-to-b from-white to-[#A9F7E6] bg-clip-text text-2xl font-semibold text-transparent">
          果冻海进入了星砂守护模式
        </h1>
        <p className="mt-3 text-xs leading-6 text-slate-300/85">
          这台设备暂时无法点亮 3D 海面，但岛上的 7 盏灯仍可直接打开。
          换成支持 WebGL 的浏览器，就能看到完整果冻海与提灯旅人。
        </p>

        <div className="mt-5 flex items-center justify-center gap-2">
          <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-[0.68rem] text-amber-200">
            WEBGL_UNSUPPORTED
          </span>
          <button
            type="button"
            onClick={toggleAtmosphereMode}
            className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[0.68rem] text-slate-200 transition hover:bg-white/10"
          >
            {atmosphereMode === 'christmas' ? '🎄 平安夜' : '🎆 跨年零点'}
          </button>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2.5">
          {LANDMARK_ORDER.map((id) => {
            const meta = LANDMARK_META[id];
            const active = activeModal === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => openLandmarkModal(id)}
                className={`rounded-2xl border px-3 py-3 text-left transition ${
                  active
                    ? 'border-amber-200/60 bg-amber-200/15'
                    : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                }`}
              >
                <span className="text-lg">{meta.emoji}</span>
                <span className="ml-2 text-xs font-medium text-slate-100">{meta.name}</span>
                <span className="mt-1 block text-[0.62rem] text-slate-400">Tier {meta.tier}</span>
              </button>
            );
          })}
        </div>

        {activeMeta ? (
          <div
            className="mt-5 rounded-2xl border p-4 text-left"
            style={{ borderColor: `${activeMeta.accent}55`, backgroundColor: `${activeMeta.accent}12` }}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-white">
                {activeMeta.emoji} {activeMeta.name}
              </p>
              <button
                type="button"
                onClick={closeLandmarkModal}
                className="text-[0.65rem] text-slate-400 transition hover:text-white"
              >
                关闭
              </button>
            </div>
            <p className="mt-2 text-xs leading-6 text-slate-300">{activeMeta.reveal}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function WinterIslandCanvas({ onFatal }: { onFatal: () => void }) {
  const [fatal, setFatal] = useState(() => !isWebGLAvailable());

  useEffect(() => {
    if (fatal) {
      onFatal();
    }
  }, [fatal, onFatal]);

  if (fatal) {
    return <LookDevFallback />;
  }

  const handleFatal = () => {
    setFatal(true);
    onFatal();
  };

  return (
    <CanvasErrorBoundary onError={handleFatal}>
      <Canvas
        dpr={[1, 2]}
        shadows="soft"
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ position: OVERVIEW_PRESET.cameraPos, fov: 46, near: 0.1, far: 200 }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 0.95;
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
        }}
        className="h-full w-full"
      >
        <color attach="background" args={['#060814']} />
        <fog attach="fog" args={['#0A1026', 52, 104]} />

        <ProceduralEnvironment />
        <SceneLights />
        <AuroraSky />
        <JellySea />
        <IslandTerrain />
        <IceSoilWall />
        <UndersideCavern />
        <CrystalBridge />
        <Traveler />
        <SnowParticles />
        <CameraRig />

        <WebGLContextGuard onContextLost={handleFatal} />

        <EffectComposer multisampling={0}>
          <Bloom
            luminanceThreshold={0.88}
            luminanceSmoothing={0.28}
            intensity={0.46}
            mipmapBlur
          />
          <Vignette eskil={false} offset={0.22} darkness={0.72} />
        </EffectComposer>
      </Canvas>
    </CanvasErrorBoundary>
  );
}
