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
import SkyStarlightTrain from './environment/SkyStarlightTrain';
import IslandTerrain from './environment/IslandTerrain';
import IceSoilWall from './environment/IceSoilWall';
import UndersideCavern from './environment/UndersideCavern';
import CrystalBridge from './landmarks/CrystalBridge';
import HiddenBottle from './landmarks/HiddenBottle';
import Traveler from './navigation/Traveler';
import CameraRig, { INTRO_START_CAMERA_POS, OVERVIEW_PRESET } from './CameraRig';
import { hubRuntime } from './hubRuntime';
import ChristmasTreeStage3D from '../scenes/ChristmasTreeStage3D';
import PostboxStage3D from '../scenes/PostboxStage3D';
import GachaStage3D from '../scenes/GachaStage3D';
import LakeStage3D from '../scenes/LakeStage3D';
import PrologueStage3D from '../scenes/PrologueStage3D';
import { usePrologueStore } from '../scenes/prologueStore';
import { TREE_THEMES, useTreeTheaterStore } from '../scenes/treeTheaterStore';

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
  const weatherMode = useIslandStore((state) => state.weatherMode);
  const palette = useMemo(createDampedPalette, []);
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemisphereRef = useRef<THREE.HemisphereLight>(null);
  const keyRef = useRef<THREE.DirectionalLight>(null);
  const backRef = useRef<THREE.DirectionalLight>(null);
  const weatherBoostRef = useRef(0);

  useFrame((_, delta) => {
    if (hubRuntime.paused) {
      return;
    }
    const safeDelta = Math.min(delta, 0.08);
    dampPalette(palette, atmosphereMode, safeDelta, 1.5);
    weatherBoostRef.current = THREE.MathUtils.damp(
      weatherBoostRef.current,
      weatherMode === 'normal' ? 0 : 1,
      2.2,
      safeDelta,
    );
    const boost = weatherBoostRef.current;

    if (ambientRef.current) {
      ambientRef.current.color.copy(palette.skyHorizon).lerp(AMBIENT_TINT, 0.7);
      ambientRef.current.intensity = 0.24 + palette.mix * 0.04 + boost * 0.05;
    }
    if (hemisphereRef.current) {
      hemisphereRef.current.color.copy(palette.skyHorizon).lerp(HEMISPHERE_TINT, 0.65);
      hemisphereRef.current.groundColor.copy(palette.jellyDeep).multiplyScalar(0.8);
      hemisphereRef.current.intensity = 0.34 + boost * 0.08;
    }
    if (keyRef.current) {
      keyRef.current.intensity = 1.05 + boost * 0.1;
    }
    if (backRef.current) {
      backRef.current.color.copy(palette.warmAccent);
      backRef.current.intensity = 0.3 + palette.mix * 0.18 + boost * 0.2;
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
        color="#D8EAFF"
        intensity={1.12}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={1}
        shadow-camera-far={64}
        shadow-bias={-0.0004}
        shadow-normalBias={0.022}
      />
      <directionalLight ref={backRef} position={[-4, 12, -20]} color="#FFD875" intensity={0.38} />
      {/* 极光青蓝侧逆光：拉出积雪与盲盒手办的立体边缘轮廓光 */}
      <directionalLight position={[-18, 9, 10]} color="#78F7E4" intensity={0.28} />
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

const METEOR_COUNT = 12;

function AuroraBurstOverlay() {
  const geometry = useMemo(() => {
    const count = 160;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const emerald = new THREE.Color('#4FFFB0').multiplyScalar(1.3);
    const violet = new THREE.Color('#B388FF').multiplyScalar(1.3);
    let seed = 2027041;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };

    for (let index = 0; index < count; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = 34 + random() * 20;
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = 8 + random() * 24;
      positions[index * 3 + 2] = Math.sin(angle) * radius;

      const c = index % 2 === 0 ? emerald : violet;
      colors[index * 3] = c.r;
      colors[index * 3 + 1] = c.g;
      colors[index * 3 + 2] = c.b;
    }

    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return buffer;
  }, []);

  const pointsRef = useRef<THREE.Points>(null);

  useFrame((state) => {
    if (pointsRef.current) {
      pointsRef.current.rotation.y = state.clock.elapsedTime * 0.045;
      pointsRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.6) * 0.6;
    }
  });

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false} renderOrder={-3}>
      <pointsMaterial
        size={0.42}
        vertexColors
        transparent
        opacity={0.78}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
}

function MeteorShowerOverlay() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.CylinderGeometry(0.012, 0.085, 3.2, 5), []);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const meteors = useMemo(() => {
    let seed = 998877;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const dir = new THREE.Vector3(-0.78, -0.45, 0.42).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    return Array.from({ length: METEOR_COUNT }, (_, index) => {
      const angle = (index / METEOR_COUNT) * Math.PI * 2 + random() * 0.4;
      const radius = 32 + random() * 18;
      return {
        origin: new THREE.Vector3(
          Math.cos(angle) * radius + 12,
          24 + random() * 14,
          Math.sin(angle) * radius - 8,
        ),
        dir,
        quat,
        speed: 14 + random() * 10,
        cycle: 2.2 + random() * 1.4,
        phase: random() * 3.6,
        color: new THREE.Color(index % 2 === 0 ? '#FFD875' : '#FF7EB3').multiplyScalar(1.65),
      };
    });
  }, []);

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMatrix = useMemo(() => new THREE.Matrix4(), []);
  const scratchColor = useMemo(() => new THREE.Color(), []);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    for (let index = 0; index < METEOR_COUNT; index += 1) {
      const m = meteors[index];
      const localT = ((elapsed + m.phase) % m.cycle) / m.cycle;
      const travel = localT * m.speed * m.cycle;
      const fade = Math.sin(Math.min(1, localT * 1.35) * Math.PI);
      scratchPos.copy(m.origin).addScaledVector(m.dir, travel);
      scratchScale.set(0.85 * fade, 0.75 + fade * 0.7, 0.85 * fade);
      scratchMatrix.compose(scratchPos, m.quat, scratchScale);
      mesh.setMatrixAt(index, scratchMatrix);
      scratchColor.copy(m.color).multiplyScalar(fade);
      mesh.setColorAt(index, scratchColor);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, METEOR_COUNT]}
      frustumCulled={false}
      renderOrder={-2}
    />
  );
}

function WeatherEffects() {
  const weatherMode = useIslandStore((state) => state.weatherMode);

  if (weatherMode === 'aurora_burst') {
    return <AuroraBurstOverlay />;
  }
  if (weatherMode === 'meteor_shower') {
    return <MeteorShowerOverlay />;
  }
  return null;
}

export default function WinterIslandCanvas({ onFatal }: { onFatal: () => void }) {
  const [fatal, setFatal] = useState(() => !isWebGLAvailable());
  const activeScene = useIslandStore((state) => state.activeScene);
  const initialCameraPos = useMemo(
    () => (useIslandStore.getState().introDone ? OVERVIEW_PRESET.cameraPos : INTRO_START_CAMERA_POS),
    [],
  );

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

  const isTreeTheater = activeScene === 'tree';
  const isPostboxTheater = activeScene === 'postbox';
  const isGachaTheater = activeScene === 'gacha';
  const isLakeTheater = activeScene === 'lake';
  const isWebGLTheater = isTreeTheater || isPostboxTheater || isGachaTheater || isLakeTheater;

  // 🎄 圣诞水晶球序幕（参考 ektogamat/christmas-threejs）：正常访问首页先进入序幕，
  // ?v=xxx 直达剧场时自动跳过；done 后交棒主岛高空俯冲开场
  const prologuePhase = usePrologueStore((s) => s.phase);
  const prologueSkipped = usePrologueStore((s) => s.skipped);
  const prologueActive = !prologueSkipped && prologuePhase !== 'done';

  const canvasDormant = (activeScene !== null && !isWebGLTheater) || prologueActive;
  const treeThemeId = useTreeTheaterStore((s) => s.themeId);
  const treeBg = TREE_THEMES[treeThemeId].bgColor;
  const stageBg = prologueActive
    ? '#014259'
    : isTreeTheater
      ? treeBg
      : isPostboxTheater
        ? '#070917'
        : isGachaTheater
          ? '#120A22'
          : isLakeTheater
            ? '#040A1A'
            : '#060814';

  // 立即同步休眠标记：序幕/剧场期间主岛常驻显存并暂停逐帧更新，返回果冻星岛 <1ms 零卡顿！
  hubRuntime.paused = activeScene !== null || prologueActive;

  return (
    <CanvasErrorBoundary onError={handleFatal}>
      <Canvas
        frameloop={canvasDormant ? 'demand' : 'always'}
        dpr={[1, 2]}
        shadows="soft"
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ position: initialCameraPos, fov: 46, near: 0.1, far: 200 }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 0.96;
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
        }}
        className={`h-full w-full ${canvasDormant ? 'pointer-events-none' : ''}`}
      >
        <color attach="background" args={[stageBg]} />
        {isTreeTheater ? (
          <fogExp2 attach="fog" args={[treeBg, 0.011]} />
        ) : isPostboxTheater ? (
          <fogExp2 attach="fog" args={['#070917', 0.016]} />
        ) : isGachaTheater ? (
          <fogExp2 attach="fog" args={['#120A22', 0.015]} />
        ) : isLakeTheater ? (
          <fogExp2 attach="fog" args={['#061126', 0.008]} />
        ) : (
          <fog attach="fog" args={['#0A1026', 52, 104]} />
        )}

        <ProceduralEnvironment />

        {/* 主岛常驻群组：序幕/剧场期间仅隐藏与暂停，绝不卸载几何体与重编译 Shader */}
        <group visible={!isWebGLTheater && !prologueActive}>
          <SceneLights />
          <AuroraSky />
          <WeatherEffects />
          <JellySea />
          <IslandTerrain />
          <IceSoilWall />
          <UndersideCavern />
          <CrystalBridge />
          <HiddenBottle />
          <SkyStarlightTrain />
          <Traveler />
          <SnowParticles />
        </group>

        <CameraRig paused={activeScene !== null || prologueActive} />

        {prologueActive ? <PrologueStage3D isMobile={window.innerWidth < 768} /> : null}
        {isTreeTheater ? <ChristmasTreeStage3D /> : null}
        {isPostboxTheater ? <PostboxStage3D /> : null}
        {isGachaTheater ? <GachaStage3D /> : null}
        {isLakeTheater ? <LakeStage3D /> : null}

        <EffectComposer multisampling={0}>
          <Bloom
            luminanceThreshold={
              isTreeTheater ? 0.38 : isLakeTheater ? 0.8 : isPostboxTheater || isGachaTheater ? 0.52 : 0.86
            }
            luminanceSmoothing={0.32}
            intensity={
              isTreeTheater ? 1.04 : isLakeTheater ? 0.64 : isPostboxTheater || isGachaTheater ? 0.86 : 0.48
            }
            radius={isTreeTheater ? 0.6 : isLakeTheater ? 0.52 : isPostboxTheater || isGachaTheater ? 0.55 : 0.52}
            mipmapBlur
          />
          <Vignette
            eskil={false}
            offset={0.22}
            darkness={isTreeTheater ? 0.6 : isPostboxTheater || isLakeTheater ? 0.52 : 0.68}
          />
        </EffectComposer>

        <WebGLContextGuard onContextLost={handleFatal} />
      </Canvas>
    </CanvasErrorBoundary>
  );
}
