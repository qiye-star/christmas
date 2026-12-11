/**
 * 四座圆润微缩群岛 + 7 大地标信标 + 白雪石阶 / 木栈道 / 拱桥 / 雪松林 + 6 盏路灯
 * （spec §2.3 / §3.2）。
 *
 * 所有地形与建筑均为程序化几何，无外部模型或纹理；岛屿采用高分段极坐标网格与
 * 顶点色过渡（积雪 → 冰蓝岩壁 → 水下暗礁），并叠加星芒感应阵便于 Look-Dev 辨认。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { unlockTreeAudio } from '../../audio/treeChime';
import ModelSlot from '../components/ModelSlot';
import { LANDMARK_META } from '../../config/landmarkMeta';
import { PATH_NODES, findPath } from '../navigation/pathGraph';
import type { LandmarkId } from '../navigation/pathGraph';
import { travelerRuntimePosition, useIslandStore } from '../../state/useIslandStore';
import { triggerSeaRipple } from './seaRipple';
import { applyNearCameraFade } from './nearCameraFade';
import { createSeabedTerrainGeometry, terrainHeightAt, WATER_LEVEL } from './seabedField';
import { sampleOceanWaveAt } from './oceanWaves';
import { createClayPineGeometries } from '../geometry/pineGeometry';
import { createRoundedSlabGeometry } from '../geometry/roundedSlabGeometry';
import SnowAccumulation from './SnowAccumulation';

/* ------------------------------------------------------------------ */
/* 雪松林与路灯布点                                                     */
/* ------------------------------------------------------------------ */

interface PineSpot {
  x: number;
  z: number;
  scale: number;
  yaw: number;
}

const PINE_SPOTS: PineSpot[] = [
  // 南岸入口与扭蛋雪岛
  { x: -1.8, z: 7.4, scale: 0.95, yaw: 0.4 },
  { x: 1.9, z: 9.0, scale: 1.05, yaw: 1.3 },
  { x: 5.0, z: 6.9, scale: 0.96, yaw: 2.1 },
  { x: 7.5, z: 5.3, scale: 0.88, yaw: 0.8 },
  // 中央圣诞树岛
  { x: -1.9, z: 0.4, scale: 1.0, yaw: 0.7 },
  { x: 2.35, z: 0.25, scale: 0.88, yaw: 1.8 },
  { x: 1.8, z: -2.5, scale: 0.95, yaw: 3.0 },
  { x: -1.6, z: -3.1, scale: 1.05, yaw: 2.4 },
  // 西翼暖炉岛
  { x: -9.0, z: -1.4, scale: 1.08, yaw: 0.2 },
  { x: -8.4, z: -3.2, scale: 0.92, yaw: 1.2 },
  { x: -6.6, z: -3.5, scale: 0.85, yaw: 2.6 },
  { x: -9.4, z: 0.9, scale: 0.9, yaw: 1.9 },
  // 北崖
  { x: -2.2, z: -11.9, scale: 1.1, yaw: 0.9 },
  { x: 2.4, z: -12.2, scale: 1.02, yaw: 2.2 },
  { x: 2.2, z: -9.9, scale: 0.86, yaw: 1.5 },
  { x: -2.7, z: -9.7, scale: 0.9, yaw: 0.3 },
];

const LAMP_SPOTS: Array<[number, number]> = [
  [1.5, 7.9],
  [1.5, 5.6],
  [2.2, 2.9],
  [-1.9, 0.8],
  [-2.2, -1.6],
  [1.7, -3.0],
];

/* ------------------------------------------------------------------ */
/* 盲盒黏土风精雕雪松（Instanced + 点击落雪抖动）                          */
/* ------------------------------------------------------------------ */

const PINE_TINTS = ['#FFFFFF', '#EFFCF7', '#F4F9FF', '#E5F7F0'];
const PINE_WOBBLE_DURATION = 0.95;
const SNOW_BURST_POOL = 54;
const SNOW_BURST_LIFE = 1.35;

interface SnowBurstParticle {
  active: boolean;
  age: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  groundY: number;
}

function InstancedPines() {
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const snowRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const bulbRef = useRef<THREE.InstancedMesh>(null);
  const burstRef = useRef<THREE.InstancedMesh>(null);

  const clayPine = useMemo(createClayPineGeometries, []);
  const bulbGeometry = useMemo(() => new THREE.SphereGeometry(0.042, 8, 6), []);
  const burstGeometry = useMemo(() => new THREE.IcosahedronGeometry(1, 0), []);

  const canopyMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        color: '#FFFFFF',
        roughness: 0.56,
        metalness: 0.02,
        sheen: 0.48,
        sheenRoughness: 0.65,
        sheenColor: new THREE.Color('#6CE6C4'),
        clearcoat: 0.14,
        clearcoatRoughness: 0.45,
        envMapIntensity: 0.52,
      }),
    [],
  );
  const snowMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        color: '#FFFFFF',
        roughness: 0.42,
        metalness: 0.02,
        sheen: 0.35,
        sheenColor: new THREE.Color('#E3F4FF'),
        clearcoat: 0.32,
        clearcoatRoughness: 0.28,
        envMapIntensity: 0.65,
      }),
    [],
  );
  const trunkMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        color: '#FFFFFF',
        roughness: 0.72,
        metalness: 0.02,
        clearcoat: 0.08,
        envMapIntensity: 0.35,
      }),
    [],
  );
  const bulbMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        toneMapped: false,
      }),
    [],
  );
  const burstMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#F4FAFF',
        emissive: '#C6E7FF',
        emissiveIntensity: 0.25,
        roughness: 0.78,
      }),
    [],
  );

  const ornamentPerTree = clayPine.ornamentPositions.length;

  const layout = useMemo(() => {
    const rotQuat = new THREE.Quaternion();
    const rotEuler = new THREE.Euler();
    return PINE_SPOTS.map((spot, treeIndex) => {
      const ground = terrainHeightAt(spot.x, spot.z) - 0.05;
      rotQuat.setFromEuler(rotEuler.set(0, spot.yaw, 0));
      const bulbs = clayPine.ornamentPositions.map((localOffset) => {
        const rotated = localOffset.clone().multiplyScalar(spot.scale).applyQuaternion(rotQuat);
        return new THREE.Vector3(spot.x + rotated.x, ground + rotated.y, spot.z + rotated.z);
      });
      return {
        spot,
        ground,
        bulbs,
        tint: new THREE.Color(PINE_TINTS[treeIndex % PINE_TINTS.length]),
      };
    });
  }, [clayPine]);

  const wobbleTimers = useRef<Float32Array>(new Float32Array(PINE_SPOTS.length));
  const wobbleDirs = useRef<Float32Array>(new Float32Array(PINE_SPOTS.length));
  const needsRestReset = useRef<Uint8Array>(new Uint8Array(PINE_SPOTS.length));
  const burstDirtyRef = useRef(false);
  const nextBurstRef = useRef(0);
  const burstParticles = useRef<SnowBurstParticle[]>(
    Array.from({ length: SNOW_BURST_POOL }, () => ({
      active: false,
      age: 0,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 0.04,
      groundY: 0,
    })),
  );

  const scratchMatrix = useMemo(() => new THREE.Matrix4(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchEuler = useMemo(() => new THREE.Euler(), []);
  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchPivot = useMemo(() => new THREE.Vector3(), []);

  useLayoutEffect(() => {
    const canopy = canopyRef.current;
    const snow = snowRef.current;
    const trunk = trunkRef.current;
    const bulbs = bulbRef.current;
    const burst = burstRef.current;
    if (!canopy || !snow || !trunk || !bulbs || !burst) {
      return;
    }

    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const bulbColors = ['#FFD875', '#9EFFEB', '#FF8EC7', '#FFE8B0'];
    let bulbIndex = 0;

    layout.forEach((tree, treeIndex) => {
      quaternion.setFromEuler(new THREE.Euler(0, tree.spot.yaw, 0));
      matrix.compose(
        new THREE.Vector3(tree.spot.x, tree.ground, tree.spot.z),
        quaternion,
        new THREE.Vector3(tree.spot.scale, tree.spot.scale, tree.spot.scale),
      );
      trunk.setMatrixAt(treeIndex, matrix);
      canopy.setMatrixAt(treeIndex, matrix);
      canopy.setColorAt(treeIndex, tree.tint);
      snow.setMatrixAt(treeIndex, matrix);

      tree.bulbs.forEach((position, index) => {
        matrix.compose(position, quaternion, new THREE.Vector3(1, 1, 1));
        bulbs.setMatrixAt(bulbIndex, matrix);
        bulbs.setColorAt(
          bulbIndex,
          new THREE.Color(bulbColors[(bulbIndex + index) % bulbColors.length]).multiplyScalar(1.35),
        );
        bulbIndex += 1;
      });
    });

    matrix.compose(
      new THREE.Vector3(0, -100, 0),
      quaternion.identity(),
      new THREE.Vector3(0, 0, 0),
    );
    for (let index = 0; index < SNOW_BURST_POOL; index += 1) {
      burst.setMatrixAt(index, matrix);
    }

    canopy.instanceMatrix.needsUpdate = true;
    snow.instanceMatrix.needsUpdate = true;
    trunk.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    burst.instanceMatrix.needsUpdate = true;
    if (canopy.instanceColor) {
      canopy.instanceColor.needsUpdate = true;
    }
    if (bulbs.instanceColor) {
      bulbs.instanceColor.needsUpdate = true;
    }
  }, [layout]);

  const shakePine = useCallback(
    (treeIndex: number) => {
      const tree = layout[treeIndex];
      if (!tree) {
        return;
      }
      useIslandStore.getState().markIntroDone();
      wobbleTimers.current[treeIndex] = PINE_WOBBLE_DURATION;
      wobbleDirs.current[treeIndex] = Math.random() * Math.PI * 2;
      needsRestReset.current[treeIndex] = 1;

      for (let count = 0; count < 18; count += 1) {
        const slot = burstParticles.current[nextBurstRef.current];
        nextBurstRef.current = (nextBurstRef.current + 1) % SNOW_BURST_POOL;
        const angle = Math.random() * Math.PI * 2;
        const radius = (0.28 + Math.random() * 0.78) * tree.spot.scale;
        const height = (0.75 + Math.random() * 1.55) * tree.spot.scale;
        slot.active = true;
        slot.age = 0;
        slot.x = tree.spot.x + Math.cos(angle) * radius;
        slot.y = tree.ground + height;
        slot.z = tree.spot.z + Math.sin(angle) * radius;
        slot.vx = Math.cos(angle) * (0.45 + Math.random() * 0.75);
        slot.vy = 0.55 + Math.random() * 0.75;
        slot.vz = Math.sin(angle) * (0.45 + Math.random() * 0.75);
        slot.size = (0.042 + Math.random() * 0.045) * tree.spot.scale;
        slot.groundY = tree.ground + 0.05;
      }
      burstDirtyRef.current = true;
    },
    [layout],
  );

  const handlePineClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.instanceId === undefined) {
      return;
    }
    event.stopPropagation();
    shakePine(event.instanceId);
  };

  useFrame((_, delta) => {
    const safeDelta = Math.min(delta, 0.08);
    const canopy = canopyRef.current;
    const snow = snowRef.current;
    const trunk = trunkRef.current;
    const bulbs = bulbRef.current;
    const burst = burstRef.current;
    if (!canopy || !snow || !trunk || !bulbs || !burst) {
      return;
    }

    let treesUpdated = false;
    for (let treeIndex = 0; treeIndex < layout.length; treeIndex += 1) {
      const remaining = wobbleTimers.current[treeIndex];
      if (remaining <= 0 && needsRestReset.current[treeIndex] === 0) {
        continue;
      }

      treesUpdated = true;
      const tree = layout[treeIndex];
      let osc = 0;
      if (remaining > 0) {
        const nextRemaining = Math.max(0, remaining - safeDelta);
        wobbleTimers.current[treeIndex] = nextRemaining;
        const elapsed = PINE_WOBBLE_DURATION - nextRemaining;
        osc = Math.sin(elapsed * 26) * Math.exp(-elapsed * 4.8) * 0.14;
        if (nextRemaining === 0) {
          osc = 0;
          needsRestReset.current[treeIndex] = 0;
        }
      } else {
        needsRestReset.current[treeIndex] = 0;
      }

      const dir = wobbleDirs.current[treeIndex];
      const tiltX = Math.cos(dir) * osc;
      const tiltZ = Math.sin(dir) * osc;
      scratchPivot.set(tree.spot.x, tree.ground, tree.spot.z);

      scratchEuler.set(tiltX * 0.6, tree.spot.yaw, tiltZ * 0.6);
      scratchQuat.setFromEuler(scratchEuler);
      scratchScale.set(tree.spot.scale, tree.spot.scale, tree.spot.scale);
      scratchMatrix.compose(scratchPivot, scratchQuat, scratchScale);
      trunk.setMatrixAt(treeIndex, scratchMatrix);

      scratchEuler.set(tiltX, tree.spot.yaw, tiltZ);
      scratchQuat.setFromEuler(scratchEuler);
      scratchMatrix.compose(scratchPivot, scratchQuat, scratchScale);
      canopy.setMatrixAt(treeIndex, scratchMatrix);
      snow.setMatrixAt(treeIndex, scratchMatrix);

      tree.bulbs.forEach((position, bulbOffset) => {
        const relY = position.y - tree.ground;
        scratchPos.set(
          position.x + Math.sin(tiltZ) * relY,
          tree.ground + relY * (1 - Math.abs(osc) * 0.12),
          position.z + Math.sin(tiltX) * relY,
        );
        scratchQuat.setFromEuler(scratchEuler.set(0, tree.spot.yaw, 0));
        scratchScale.set(1, 1, 1);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        bulbs.setMatrixAt(treeIndex * ornamentPerTree + bulbOffset, scratchMatrix);
      });
    }

    if (treesUpdated) {
      trunk.instanceMatrix.needsUpdate = true;
      canopy.instanceMatrix.needsUpdate = true;
      snow.instanceMatrix.needsUpdate = true;
      bulbs.instanceMatrix.needsUpdate = true;
    }

    if (burstDirtyRef.current) {
      let anyActive = false;
      scratchQuat.identity();
      for (let index = 0; index < SNOW_BURST_POOL; index += 1) {
        const p = burstParticles.current[index];
        if (!p.active) {
          continue;
        }
        p.age += safeDelta;
        if (p.age >= SNOW_BURST_LIFE) {
          p.active = false;
          scratchPos.set(0, -100, 0);
          scratchScale.set(0, 0, 0);
          scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
          burst.setMatrixAt(index, scratchMatrix);
          continue;
        }
        anyActive = true;
        p.vy -= 2.35 * safeDelta;
        p.x += (p.vx + Math.sin(p.age * 7 + index) * 0.15) * safeDelta;
        p.y = Math.max(p.groundY, p.y + p.vy * safeDelta);
        p.z += (p.vz + Math.cos(p.age * 6 + index) * 0.15) * safeDelta;

        const lifeRatio = 1 - p.age / SNOW_BURST_LIFE;
        const size = p.size * Math.min(1, lifeRatio * 2.2);
        scratchPos.set(p.x, p.y, p.z);
        scratchScale.set(size, size, size);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        burst.setMatrixAt(index, scratchMatrix);
      }
      burst.instanceMatrix.needsUpdate = true;
      if (!anyActive) {
        burstDirtyRef.current = false;
      }
    }
  });

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    document.body.style.cursor = 'pointer';
  };
  const handlePointerOut = () => {
    document.body.style.cursor = '';
  };

  return (
    <group>
      <instancedMesh
        ref={trunkRef}
        args={[clayPine.trunkGeometry, trunkMaterial, PINE_SPOTS.length]}
        castShadow
        receiveShadow
        onClick={handlePineClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      />
      <instancedMesh
        ref={canopyRef}
        args={[clayPine.foliageGeometry, canopyMaterial, PINE_SPOTS.length]}
        castShadow
        receiveShadow
        onClick={handlePineClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      />
      <instancedMesh
        ref={snowRef}
        args={[clayPine.snowFrostGeometry, snowMaterial, PINE_SPOTS.length]}
        castShadow
        receiveShadow
        onClick={handlePineClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      />
      <instancedMesh
        ref={bulbRef}
        args={[bulbGeometry, bulbMaterial, PINE_SPOTS.length * ornamentPerTree]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={burstRef}
        args={[burstGeometry, burstMaterial, SNOW_BURST_POOL]}
        frustumCulled={false}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 通用小件                                                             */
/* ------------------------------------------------------------------ */
/* 精致 3D 空间悬浮地标铭牌（替代粗糙圆环竖棍 + 替代底部 7 格地标栏）     */
/* ------------------------------------------------------------------ */

function createSoftHaloTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.48);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    g.addColorStop(0.45, 'rgba(255, 240, 210, 0.16)');
    g.addColorStop(1, 'rgba(255, 240, 210, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function FloatingLandmarkBadge({
  landmarkId,
  groundPosition,
  pinHeight,
  offset = 0,
}: {
  landmarkId: LandmarkId;
  groundPosition: [number, number, number];
  pinHeight: number;
  offset?: number;
}) {
  const meta = LANDMARK_META[landmarkId];
  const isVisited = useIslandStore((s) => s.visitedLandmarks.includes(landmarkId));
  const isWalking = useIslandStore((s) => s.isWalking);
  const targetNodeId = useIslandStore((s) => s.targetNodeId);
  const focusedLandmark = useIslandStore((s) => s.focusedLandmark);
  const bridgeRotated = useIslandStore((s) => s.bridgeRotated);
  const activeScene = useIslandStore((s) => s.activeScene);
  const cameraLayer = useIslandStore((s) => s.cameraLayer);
  const pureViewMode = useIslandStore((s) => s.pureViewMode);

  const isHeading = isWalking && targetNodeId === landmarkId;
  const isFocused = focusedLandmark === landmarkId;
  const isBridgeLocked = landmarkId === 'observatory' && !bridgeRotated;
  const showFloatingPin = activeScene === null && cameraLayer === 'overview' && !pureViewMode;

  const haloTex = useMemo(createSoftHaloTexture, []);
  const haloRef = useRef<THREE.Mesh>(null);
  const pinGroupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    return () => {
      haloTex.dispose();
    };
  }, [haloTex]);

  useFrame((state) => {
    const t = state.clock.elapsedTime + offset;
    if (haloRef.current) {
      const s = (isHeading ? 1.24 : 1.0) + Math.sin(t * 1.9) * 0.08;
      haloRef.current.scale.set(s, s, 1);
    }
    if (pinGroupRef.current) {
      pinGroupRef.current.position.y = pinHeight + Math.sin(t * 1.55) * 0.1;
    }
  });

  const handleSelect = () => {
    if (landmarkId === 'tree') {
      unlockTreeAudio();
    }
    useIslandStore.getState().requestJourney(landmarkId);
  };

  return (
    <group position={groundPosition}>
      {/* 地面极柔星辉呼吸光晕（零硬边圆环、零灰白竖棍！） */}
      <mesh ref={haloRef} position-y={0.05} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.65, 1.65]} />
        <meshBasicMaterial
          map={haloTex}
          color={isVisited ? '#FFE29E' : meta.accent}
          transparent
          opacity={isHeading ? 0.62 : 0.34}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 3D 空间锚定精致磨砂玻璃悬浮铭牌 */}
      {showFloatingPin ? (
        <group ref={pinGroupRef} position={[0, pinHeight, 0]}>
          <Html center zIndexRange={[16, 0]} style={{ pointerEvents: 'auto' }}>
            <div className="flex flex-col items-center select-none">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelect();
                }}
                aria-label={`前往${meta.name}`}
                style={{
                  borderColor: isHeading
                    ? '#FFE5A0'
                    : isFocused || isVisited
                      ? `${meta.accent}95`
                      : 'rgba(255,255,255,0.26)',
                  boxShadow: isHeading
                    ? `0 0 18px ${meta.accent}78, 0 8px 22px rgba(0,0,0,0.52)`
                    : `0 6px 18px rgba(0,0,0,0.45), 0 0 12px ${meta.accent}24`,
                }}
                className={`group relative flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[3px] text-[0.62rem] font-medium tracking-wide backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:scale-105 active:scale-95 ${
                  isHeading
                    ? 'bg-[#172348]/92 text-amber-50'
                    : 'bg-[#0A132A]/78 text-slate-100 hover:bg-[#132042]/90'
                }`}
              >
                <span className="text-[0.7rem] leading-none" aria-hidden="true">
                  {meta.emoji}
                </span>
                <span className="leading-none">{meta.shortName}</span>

                {isHeading ? (
                  <span className="ml-0.5 inline-flex h-1.5 w-1.5 animate-ping rounded-full bg-[#FFE29A]" />
                ) : isBridgeLocked ? (
                  <span className="ml-0.5 text-[0.58rem] opacity-80" aria-hidden="true">
                    🔒
                  </span>
                ) : isVisited ? (
                  <span className="ml-0.5 text-[0.56rem] text-amber-200" aria-hidden="true">
                    ✦
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="ml-0.5 h-1.5 w-1.5 rounded-full animate-pulse"
                    style={{ backgroundColor: meta.accent, boxShadow: `0 0 6px ${meta.accent}` }}
                  />
                )}
              </button>

              {/* 极细星光牵引竖线 + 微光锚点 */}
              <div
                aria-hidden="true"
                className="h-3.5 w-[1px]"
                style={{
                  background: `linear-gradient(to bottom, ${isHeading ? '#FFE5A0' : meta.accent}CC, transparent)`,
                }}
              />
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 -mt-0.5 rounded-full"
                style={{
                  backgroundColor: isHeading ? '#FFF0C2' : meta.accent,
                  boxShadow: `0 0 8px ${meta.accent}`,
                }}
              />
            </div>
          </Html>
        </group>
      ) : null}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 台阶 / 栈道 / 拱桥                                                   */
/* ------------------------------------------------------------------ */

function SnowStairs() {
  const waypoints = useMemo(() => findPath('postbox', 'tree', true).waypoints, []);
  const stepGeometry = useMemo(() => createRoundedSlabGeometry(2.7, 1.12, 0.22, 0.14), []);
  const curbGeometry = useMemo(() => createRoundedSlabGeometry(0.26, 1.06, 0.34, 0.07), []);
  const snowCapGeometry = useMemo(() => createRoundedSlabGeometry(0.22, 0.98, 0.1, 0.05), []);
  const postGeometry = useMemo(() => new THREE.CylinderGeometry(0.035, 0.045, 0.72, 6), []);
  const bulbGeometry = useMemo(() => new THREE.SphereGeometry(0.07, 8, 6), []);

  const stepMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#E9F3FC',
        roughness: 0.78,
        metalness: 0.03,
        envMapIntensity: 0.45,
      }),
    [],
  );
  const curbMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#AFC4D8',
        roughness: 0.9,
        metalness: 0.03,
      }),
    [],
  );
  const snowMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#F4FAFF',
        roughness: 0.85,
        metalness: 0.02,
      }),
    [],
  );
  const woodMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#5B402C',
        roughness: 0.86,
        metalness: 0.02,
      }),
    [],
  );
  const bulbMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFD875').multiplyScalar(1.35),
        toneMapped: false,
      }),
    [],
  );

  const steps = useMemo(() => {
    return waypoints.slice(1).map((waypoint, index) => {
      const previous = waypoints[index];
      const dx = waypoint[0] - previous[0];
      const dz = waypoint[2] - previous[2];
      return {
        position: [
          (waypoint[0] + previous[0]) / 2,
          waypoint[1] - 0.22,
          (waypoint[2] + previous[2]) / 2,
        ] as [number, number, number],
        yaw: Math.atan2(dx, dz),
      };
    });
  }, [waypoints]);

  return (
    <group>
      {steps.map((step, index) => {
        const rightX = Math.cos(step.yaw);
        const rightZ = -Math.sin(step.yaw);
        const lanternSide = index % 2 === 0 ? 1 : -1;
        return (
          <group key={`step-${index}`}>
            <mesh
              geometry={stepGeometry}
              material={stepMaterial}
              position={step.position}
              rotation={[0, step.yaw, 0]}
              castShadow
              receiveShadow
            />

            {[1, -1].map((side) => (
              <group key={`curb-${side}`}>
                <mesh
                  geometry={curbGeometry}
                  material={curbMaterial}
                  position={[
                    step.position[0] + rightX * 1.36 * side,
                    step.position[1] + 0.08,
                    step.position[2] + rightZ * 1.36 * side,
                  ]}
                  rotation={[0, step.yaw, 0]}
                  castShadow
                  receiveShadow
                />
                <mesh
                  geometry={snowCapGeometry}
                  material={snowMaterial}
                  position={[
                    step.position[0] + rightX * 1.36 * side,
                    step.position[1] + 0.43,
                    step.position[2] + rightZ * 1.36 * side,
                  ]}
                  rotation={[0, step.yaw, 0]}
                />
              </group>
            ))}

            {index % 2 === 0 ? (
              <group
                position={[
                  step.position[0] + rightX * 1.36 * lanternSide,
                  step.position[1] + 0.35,
                  step.position[2] + rightZ * 1.36 * lanternSide,
                ]}
              >
                <mesh geometry={postGeometry} material={woodMaterial} position-y={0.36} />
                <mesh
                  geometry={bulbGeometry}
                  material={bulbMaterial}
                  position-y={0.76}
                />
              </group>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}

interface BoardwalkProps {
  points: Array<[number, number, number]>;
  plankGeometry: THREE.BufferGeometry;
  woodMaterial: THREE.Material;
  postGeometry: THREE.BufferGeometry;
}

function Boardwalk({ points, plankGeometry, woodMaterial, postGeometry }: BoardwalkProps) {
  const lanternGeometry = useMemo(() => new THREE.SphereGeometry(0.085, 8, 6), []);
  const lanternMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFD875').multiplyScalar(1.35),
        toneMapped: false,
      }),
    [],
  );

  const samples = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      points.map((point) => new THREE.Vector3(point[0], point[1], point[2])),
      false,
      'centripetal',
      0.5,
    );
    const length = curve.getLength();
    const count = Math.max(6, Math.ceil(length / 0.52));
    return Array.from({ length: count }, (_, index) => {
      const t = count === 1 ? 0 : index / (count - 1);
      const position = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      return {
        position: [position.x, position.y - 0.06, position.z] as [number, number, number],
        yaw: Math.atan2(tangent.x, tangent.z),
      };
    });
  }, [points]);

  return (
    <group>
      {samples.map((sample, index) => (
        <group key={`plank-${index}`}>
          <mesh
            geometry={plankGeometry}
            material={woodMaterial}
            position={sample.position}
            rotation={[0, sample.yaw, 0]}
            castShadow
            receiveShadow
          />
          {index % 5 === 0 ? (
            <>
              <mesh
                geometry={postGeometry}
                material={woodMaterial}
                position={[
                  sample.position[0] + Math.cos(sample.yaw) * 0.66,
                  sample.position[1] + 0.28,
                  sample.position[2] - Math.sin(sample.yaw) * 0.66,
                ]}
                castShadow
              />
              <mesh
                geometry={postGeometry}
                material={woodMaterial}
                position={[
                  sample.position[0] - Math.cos(sample.yaw) * 0.66,
                  sample.position[1] + 0.28,
                  sample.position[2] + Math.sin(sample.yaw) * 0.66,
                ]}
                castShadow
              />
              <mesh
                geometry={lanternGeometry}
                material={lanternMaterial}
                position={[
                  sample.position[0] + Math.cos(sample.yaw) * 0.66,
                  sample.position[1] + 0.64,
                  sample.position[2] - Math.sin(sample.yaw) * 0.66,
                ]}
              />
              <mesh
                geometry={lanternGeometry}
                material={lanternMaterial}
                position={[
                  sample.position[0] - Math.cos(sample.yaw) * 0.66,
                  sample.position[1] + 0.64,
                  sample.position[2] + Math.sin(sample.yaw) * 0.66,
                ]}
              />
            </>
          ) : null}
        </group>
      ))}
    </group>
  );
}

function ArchBridge() {
  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6B4A33', roughness: 0.82, metalness: 0.02 }),
    [],
  );
  const plankGeometry = useMemo(() => createRoundedSlabGeometry(1.15, 0.5, 0.12, 0.05), []);
  const railGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.82, 2.94, 0.88),
      new THREE.Vector3(-4.5, 3.36, 1.06),
      new THREE.Vector3(-5.25, 2.92, 1.28),
    ]);
    return new THREE.TubeGeometry(curve, 22, 0.045, 6, false);
  }, []);

  const samples = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.82, 2.44, 0.88),
      new THREE.Vector3(-4.2, 2.68, 0.96),
      new THREE.Vector3(-4.55, 2.82, 1.05),
      new THREE.Vector3(-4.9, 2.68, 1.16),
      new THREE.Vector3(-5.25, 2.44, 1.28),
    ]);
    const count = 16;
    return Array.from({ length: count }, (_, index) => {
      const t = index / (count - 1);
      const position = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      return {
        position: [position.x, position.y - 0.05, position.z] as [number, number, number],
        yaw: Math.atan2(tangent.x, tangent.z),
      };
    });
  }, []);

  return (
    <group>
      {samples.map((sample, index) => (
        <mesh
          key={`bridge-plank-${index}`}
          geometry={plankGeometry}
          material={woodMaterial}
          position={sample.position}
          rotation={[0, sample.yaw, 0]}
        />
      ))}
      <mesh geometry={railGeometry} material={woodMaterial} position={[0, 0, 0.62]} />
      <mesh geometry={railGeometry} material={woodMaterial} position={[0, 0, -0.62]} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 地标                                                                */
/* ------------------------------------------------------------------ */

function Postbox() {
  const pulseRef = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((state) => {
    if (pulseRef.current) {
      pulseRef.current.emissiveIntensity = 1.05 + Math.sin(state.clock.elapsedTime * 1.7) * 0.5;
    }
  });

  const proceduralPostbox = (
    <group>
      <mesh position={[0, 0.55, 0]}>
        <cylinderGeometry args={[0.34, 0.4, 0.9, 18]} />
        <meshStandardMaterial color="#B3202F" roughness={0.42} metalness={0.32} />
      </mesh>
      <mesh position={[0, 1.0, 0]}>
        <sphereGeometry args={[0.35, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#9E1B2B" roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 1.06, 0]} scale={[1.08, 0.22, 1.08]}>
        <sphereGeometry args={[0.34, 16, 10]} />
        <meshStandardMaterial color="#F1F5FA" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.35, 0.34]}>
        <torusGeometry args={[0.22, 0.035, 8, 24]} />
        <meshStandardMaterial color="#E8B65A" roughness={0.3} metalness={0.65} />
      </mesh>
      <mesh position={[0, 0.63, 0.37]}>
        <boxGeometry args={[0.28, 0.05, 0.03]} />
        <meshBasicMaterial color="#1B1016" />
      </mesh>
      <mesh position={[0.32, 0.88, 0]}>
        <boxGeometry args={[0.02, 0.34, 0.16]} />
        <meshStandardMaterial color="#E8B65A" metalness={0.7} roughness={0.28} />
      </mesh>
      <mesh position={[0, 1.23, 0]}>
        <sphereGeometry args={[0.07, 12, 10]} />
        <meshStandardMaterial
          ref={pulseRef}
          color="#FFE7A8"
          emissive="#FFB347"
          emissiveIntensity={1.3}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.05, 0]} scale={[1.1, 0.18, 1.1]}>
        <sphereGeometry args={[0.55, 18, 10]} />
        <meshStandardMaterial color="#EAF3FC" roughness={0.9} />
      </mesh>
    </group>
  );

  return (
    <group
      position={[
        PATH_NODES.postbox.position[0] - 0.75,
        PATH_NODES.postbox.position[1],
        PATH_NODES.postbox.position[2] + 0.28,
      ]}
      rotation={[0, 0.36, 0]}
    >
      <ModelSlot id="postbox" fallback={proceduralPostbox} />
    </group>
  );
}

function GachaMachine() {
  const balls = useMemo(() => {
    let seed = 77;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const palette = ['#FF8EC7', '#4FFFB0', '#FFD875', '#B388FF', '#FF7EB3', '#9EFFEB'];
    return Array.from({ length: 9 }, (_, index) => {
      const angle = random() * Math.PI * 2;
      const radius = random() * 0.31;
      return {
        id: index,
        position: [Math.cos(angle) * radius, 0.95 + random() * 0.24, Math.sin(angle) * radius] as [
          number,
          number,
          number,
        ],
        color: palette[index % palette.length],
      };
    });
  }, []);

  const proceduralGacha = (
    <group>
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.95, 1.02, 0.2, 28]} />
        <meshStandardMaterial color="#E7F2FC" roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.43, 0.52, 0.5, 22]} />
        <meshStandardMaterial color="#8C6AD6" roughness={0.35} metalness={0.25} />
      </mesh>
      <mesh position={[0, 1.02, 0]}>
        <sphereGeometry args={[0.58, 24, 18]} />
        <meshPhysicalMaterial
          color="#CBEFFF"
          transparent
          opacity={0.26}
          roughness={0.06}
          metalness={0.1}
          depthWrite={false}
        />
      </mesh>
      {balls.map((ball) => (
        <mesh key={ball.id} position={ball.position}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshStandardMaterial color={ball.color} roughness={0.32} metalness={0.1} />
        </mesh>
      ))}
      <mesh position={[0, 1.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.6, 0.022, 8, 40]} />
        <meshStandardMaterial color="#E8B65A" metalness={0.7} roughness={0.28} />
      </mesh>
      {[
        [0.5, 0.5],
        [-0.5, 0.5],
        [0.5, -0.5],
        [-0.5, -0.5],
      ].map(([x, z], index) => (
        <mesh key={`gacha-frame-${index}`} position={[x, 1.08, z]}>
          <cylinderGeometry args={[0.014, 0.014, 0.92, 6]} />
          <meshStandardMaterial color="#C9A45C" metalness={0.7} roughness={0.32} />
        </mesh>
      ))}
      <mesh position={[0, 1.57, 0]}>
        <cylinderGeometry args={[0.4, 0.44, 0.1, 20]} />
        <meshStandardMaterial
          color="#FFE7A8"
          emissive="#FFB347"
          emissiveIntensity={0.5}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>
      <mesh position={[0.45, 0.78, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 0.34, 8]} />
        <meshStandardMaterial color="#E8B65A" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[0.45, 0.78, 0.46]}>
        <torusGeometry args={[0.09, 0.022, 8, 16]} />
        <meshStandardMaterial color="#E8B65A" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.34, 0.43]}>
        <boxGeometry args={[0.32, 0.2, 0.06]} />
        <meshStandardMaterial color="#231B33" roughness={0.7} />
      </mesh>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
        const angle = (index / 8) * Math.PI * 2;
        return (
          <mesh
            key={`gacha-bulb-${index}`}
            position={[Math.cos(angle) * 0.88, 0.23, Math.sin(angle) * 0.88]}
          >
            <sphereGeometry args={[0.035, 8, 6]} />
            <meshBasicMaterial
              color={new THREE.Color(index % 2 === 0 ? '#FFD875' : '#FF8EC7').multiplyScalar(1.5)}
              toneMapped={false}
            />
          </mesh>
        );
      })}
    </group>
  );

  return (
    <group
      position={[
        PATH_NODES.gacha.position[0] + 0.42,
        PATH_NODES.gacha.position[1],
        PATH_NODES.gacha.position[2] + 0.24,
      ]}
    >
      <ModelSlot id="gacha" fallback={proceduralGacha} />
    </group>
  );
}

function FloatingLanterns() {
  const groupRef = useRef<THREE.Group>(null);
  const positions = useMemo<Array<[number, number, number]>>(
    () => [
      [12.2, 0.36, -1.7],
      [12.7, 0.34, -0.2],
      [11.7, 0.32, 0.8],
    ],
    [],
  );

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) {
      return;
    }
    group.children.forEach((child, index) => {
      const phase = state.clock.elapsedTime * 0.9 + index * 1.7;
      child.position.y = positions[index][1] + Math.sin(phase) * 0.08;
      child.rotation.y += 0.002;
    });
  });

  return (
    <group ref={groupRef}>
      {positions.map((position, index) => (
        <group key={`lantern-${index}`} position={position}>
          <mesh>
            <boxGeometry args={[0.26, 0.34, 0.26]} />
            <meshStandardMaterial
              color="#FFD9A0"
              emissive="#FFB347"
              emissiveIntensity={1.45}
              transparent
              opacity={0.88}
              roughness={0.4}
            />
          </mesh>
          <mesh position={[0, 0.23, 0]}>
            <coneGeometry args={[0.22, 0.12, 4]} />
            <meshStandardMaterial color="#8B4C2E" roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function PaperBoat() {
  const boatRef = useRef<THREE.Group>(null);
  const rockPulseRef = useRef(0);
  const elapsedRef = useRef(0);

  const hullGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.36);
    shape.lineTo(0.16, 0.04);
    shape.lineTo(0.11, -0.3);
    shape.lineTo(-0.11, -0.3);
    shape.lineTo(-0.16, 0.04);
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.025,
      bevelThickness: 0.03,
    });
    geometry.rotateX(Math.PI / 2);
    geometry.translate(0, 0.09, 0);
    geometry.computeVertexNormals();
    return geometry;
  }, []);

  const sailGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.08, 0);
    shape.lineTo(0.08, 0);
    shape.lineTo(0, 0.26);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.035,
      bevelEnabled: true,
      bevelSegments: 1,
      steps: 1,
      bevelSize: 0.008,
      bevelThickness: 0.008,
    });
    geometry.rotateY(Math.PI / 2);
    geometry.translate(-0.017, 0.08, 0);
    geometry.computeVertexNormals();
    return geometry;
  }, []);

  const paperMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFF6E6',
        emissive: '#FFD875',
        emissiveIntensity: 0.36,
        roughness: 0.56,
        metalness: 0.04,
      }),
    [],
  );

  const glowOrbColor = useMemo(() => new THREE.Color('#FFE494').multiplyScalar(1.35), []);

  useFrame((state, delta) => {
    const boat = boatRef.current;
    if (!boat) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    elapsedRef.current = elapsed;
    const safeDelta = Math.min(delta, 0.08);
    rockPulseRef.current = Math.max(0, rockPulseRef.current - safeDelta * 1.4);
    const rockExtra = Math.sin(elapsed * 8) * rockPulseRef.current * 0.16;

    const wave = sampleOceanWaveAt(9.2, 2.2, elapsed);
    boat.position.y = WATER_LEVEL + wave.y * 0.96 + 0.06;
    boat.rotation.z = THREE.MathUtils.clamp(-wave.slopeX * 0.88, -0.34, 0.34) + rockExtra;
    boat.rotation.x = THREE.MathUtils.clamp(wave.slopeZ * 0.88, -0.34, 0.34);
    boat.rotation.y = -0.45 + Math.sin(elapsed * 0.52) * 0.14;
  });

  return (
    <group
      ref={boatRef}
      position={[9.2, -0.1, 2.2]}
      scale={1.15}
      onClick={(event) => {
        event.stopPropagation();
        rockPulseRef.current = 1;
        useIslandStore.getState().markIntroDone();
        triggerSeaRipple(9.2, 2.2, elapsedRef.current);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
      }}
    >
      <mesh geometry={hullGeometry} material={paperMaterial} castShadow />
      <mesh geometry={sailGeometry} material={paperMaterial} castShadow />
      <mesh position={[0, 0.11, 0.16]}>
        <sphereGeometry args={[0.04, 10, 8]} />
        <meshBasicMaterial color={glowOrbColor} toneMapped={false} />
      </mesh>
      <pointLight
        position={[0, 0.18, 0.14]}
        color="#FFD875"
        intensity={0.95}
        distance={3.2}
        decay={2}
      />
    </group>
  );
}

function LakeDock() {
  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6B4A33', roughness: 0.85 }),
    [],
  );
  const plankGeometry = useMemo(() => createRoundedSlabGeometry(1.2, 0.5, 0.1, 0.05), []);
  const postGeometry = useMemo(() => new THREE.CylinderGeometry(0.045, 0.06, 0.62, 7), []);
  const pierPoints = useMemo<Array<[number, number, number]>>(
    () => [
      [8.4, 0.2, -0.8],
      [9.4, 0.2, -1.15],
      [10.3, 0.2, -1.3],
      [11.15, 0.2, -1.22],
    ],
    [],
  );

  return (
    <group>
      <Boardwalk
        points={pierPoints}
        plankGeometry={plankGeometry}
        woodMaterial={woodMaterial}
        postGeometry={postGeometry}
      />

      {[
        [10.85, 0.2, -0.55],
        [10.85, 0.2, -1.95],
      ].map((position, index) => (
        <group key={`dock-lamp-${index}`} position={position as [number, number, number]}>
          <mesh position-y={0.48}>
            <cylinderGeometry args={[0.035, 0.05, 0.95, 7]} />
            <meshStandardMaterial color="#4B3828" roughness={0.8} />
          </mesh>
          <mesh position-y={1.0}>
            <sphereGeometry args={[0.16, 14, 10]} />
            <meshStandardMaterial
              color="#FFE7B0"
              emissive="#FFB347"
              emissiveIntensity={1.55}
              roughness={0.4}
            />
          </mesh>
          <mesh position-y={1.19}>
            <coneGeometry args={[0.22, 0.16, 8]} />
            <meshStandardMaterial color="#F1F5FA" roughness={0.85} />
          </mesh>
        </group>
      ))}

      <FloatingLanterns />
      <PaperBoat />
    </group>
  );
}

function GiftBoxes({ onSelect }: { onSelect?: (event: ThreeEvent<MouseEvent>) => void }) {
  const gifts = [
    { position: [1.1, 0.22, 1.05] as [number, number, number], size: [0.52, 0.46, 0.52], color: '#B3202F', ribbon: '#FFD875' },
    { position: [-1.2, 0.2, 1.15] as [number, number, number], size: [0.42, 0.4, 0.42], color: '#2D6A67', ribbon: '#FFE9F4' },
    { position: [1.55, 0.2, -0.15] as [number, number, number], size: [0.38, 0.44, 0.38], color: '#8C6AD6', ribbon: '#FFD875' },
  ];

  return (
    <group
      onClick={onSelect}
      onPointerOver={
        onSelect
          ? (event) => {
              event.stopPropagation();
              document.body.style.cursor = 'pointer';
            }
          : undefined
      }
      onPointerOut={
        onSelect
          ? () => {
              document.body.style.cursor = '';
            }
          : undefined
      }
    >
      {gifts.map((gift, index) => (
        <group key={`gift-${index}`} position={gift.position}>
          <RoundedBox args={gift.size as [number, number, number]} radius={0.05} smoothness={3}>
            <meshStandardMaterial color={gift.color} roughness={0.48} metalness={0.08} />
          </RoundedBox>
          <mesh position={[0, 0.01, 0]}>
            <boxGeometry args={[gift.size[0] * 1.02, gift.size[1] * 1.02, 0.07]} />
            <meshStandardMaterial color={gift.ribbon} roughness={0.32} metalness={0.28} />
          </mesh>
          <mesh position={[0, 0.01, 0]}>
            <boxGeometry args={[0.07, gift.size[1] * 1.02, gift.size[2] * 1.02]} />
            <meshStandardMaterial color={gift.ribbon} roughness={0.32} metalness={0.28} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * 3D 大地图主地标圣诞树：恢复上一版辨识度极高的「粉金流光粒子水晶圣诞树」造型
 * （完全区别于周围黏土雪松，无照片拍立得；与全屏粉金 2 万粒子剧场视觉一脉相承）。
 */
function MiniatureHubTree() {
  const starRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.Points>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const ribbonsRef = useRef<THREE.Group>(null);

  const { particleGeo, ornaments } = useMemo(() => {
    const count = 1150;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color('#FF6BB5').multiplyScalar(1.35),
      new THREE.Color('#FFA8D8').multiplyScalar(1.3),
      new THREE.Color('#FFE094').multiplyScalar(1.4),
      new THREE.Color('#FFF4FA').multiplyScalar(1.45),
      new THREE.Color('#FF88C8').multiplyScalar(1.3),
    ];

    let seed = 20271225;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };

    for (let i = 0; i < count; i += 1) {
      const isSpiral = i < 340;
      const t = isSpiral ? i / 340 : Math.pow(rand(), 0.72);
      const y = 0.28 + t * 3.55;
      const tierWave = 1 + 0.13 * Math.sin(t * Math.PI * 14);
      const maxR = Math.pow(1 - t, 0.86) * 1.48 * tierWave;

      let r: number;
      let angle: number;
      if (isSpiral) {
        const strand = i % 2;
        angle = t * Math.PI * 2 * 5.2 + strand * Math.PI;
        r = maxR * 1.04 + (rand() - 0.5) * 0.05;
      } else {
        angle = rand() * Math.PI * 2;
        r = maxR * (0.42 + 0.58 * Math.sqrt(rand()));
      }

      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * r;

      const c = isSpiral
        ? i % 2 === 0
          ? palette[2]
          : palette[3]
        : palette[Math.floor(rand() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const ornList: Array<{ pos: [number, number, number]; color: string; size: number }> = [];
    const ornColors = ['#FFE08A', '#FF78BE', '#FFF5FA', '#FFB2DC'];
    for (let j = 0; j < 26; j += 1) {
      const t = 0.08 + (j / 26) * 0.8;
      const angle = j * 2.39996;
      const r = Math.pow(1 - t, 0.86) * 1.45;
      ornList.push({
        pos: [Math.cos(angle) * r, 0.34 + t * 3.42, Math.sin(angle) * r],
        color: ornColors[j % ornColors.length],
        size: 0.055 + (j % 3) * 0.014,
      });
    }

    return { particleGeo: geo, ornaments: ornList };
  }, []);

  const [goldRibbonGeo, pinkRibbonGeo] = useMemo(() => {
    const makeRibbon = (phase: number, radiusScale: number, tube: number) => {
      const pts: THREE.Vector3[] = [];
      const turns = 4.8;
      const steps = 110;
      for (let i = 0; i <= steps; i += 1) {
        const t = i / steps;
        const angle = t * Math.PI * 2 * turns + phase;
        const r = Math.pow(1 - t, 0.86) * 1.54 * radiusScale;
        const y = 0.28 + t * 3.52;
        pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 110, tube, 6, false);
    };
    return [makeRibbon(0, 1.0, 0.024), makeRibbon(Math.PI, 0.96, 0.018)];
  }, []);

  const starGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    const outerR = 0.34;
    const innerR = 0.14;
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelSize: 0.028,
      bevelThickness: 0.028,
      bevelSegments: 2,
    });
    geo.center();
    return geo;
  }, []);

  const particleMaterial = useMemo(() => {
    const mat = new THREE.PointsMaterial({
      size: 0.095,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    applyNearCameraFade(mat, 1.2, 3.0);
    return mat;
  }, []);

  const coreMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FF9CD0',
        emissive: '#B8337A',
        emissiveIntensity: 0.42,
        roughness: 0.18,
        metalness: 0.1,
        transparent: true,
        opacity: 0.32,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        depthWrite: false,
      }),
    [],
  );

  const goldRibbonMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE39A').multiplyScalar(1.45),
        transparent: true,
        opacity: 0.9,
        toneMapped: false,
      }),
    [],
  );

  const pinkRibbonMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FF8CC8').multiplyScalar(1.38),
        transparent: true,
        opacity: 0.82,
        toneMapped: false,
      }),
    [],
  );

  const starMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFEA9E').multiplyScalar(1.75),
        toneMapped: false,
      }),
    [],
  );

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    if (starRef.current) {
      starRef.current.rotation.y += delta * 0.95;
      starRef.current.scale.setScalar(1 + Math.sin(elapsed * 2.4) * 0.07);
    }
    if (particlesRef.current) {
      particlesRef.current.rotation.y = elapsed * 0.22;
    }
    if (ribbonsRef.current) {
      ribbonsRef.current.rotation.y = elapsed * 0.22;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = -elapsed * 0.35;
    }
  });

  return (
    <group>
      {/* 树底粉金魔法星光环 */}
      <mesh ref={ringRef} position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.25, 1.56, 48]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFB2DC').multiplyScalar(1.3)}
          transparent
          opacity={0.42}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 水晶半透明光锥核心，赋予立体轮廓且与周围黏土雪松截然不同 */}
      <mesh position={[0, 2.02, 0]} material={coreMaterial}>
        <coneGeometry args={[1.32, 3.5, 24, 1, true]} />
      </mesh>

      {/* 1,150 颗粉金星钻粒子 */}
      <points ref={particlesRef} geometry={particleGeo} material={particleMaterial} />

      {/* 双螺旋流光丝带 + 水晶挂球 */}
      <group ref={ribbonsRef}>
        <mesh geometry={goldRibbonGeo} material={goldRibbonMat} />
        <mesh geometry={pinkRibbonGeo} material={pinkRibbonMat} />
        {ornaments.map((orn, idx) => (
          <mesh key={`hub-tree-orn-${idx}`} position={orn.pos}>
            <sphereGeometry args={[orn.size, 10, 8]} />
            <meshBasicMaterial
              color={new THREE.Color(orn.color).multiplyScalar(1.48)}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* 树顶立体金色五角星 */}
      <group ref={starRef} position={[0, 4.02, 0]}>
        <mesh geometry={starGeometry} material={starMaterial} />
        <pointLight color="#FFB8DC" intensity={2.4} distance={8} decay={2} />
      </group>
    </group>
  );
}

function TreeLandmark() {
  const handleWalkToTree = useCallback((event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    useIslandStore.getState().requestJourney('tree');
  }, []);

  return (
    <group
      position={[
        PATH_NODES.tree.position[0] + 0.1,
        PATH_NODES.tree.position[1] - 0.02,
        PATH_NODES.tree.position[2] - 1.25,
      ]}
    >
      <group
        onClick={handleWalkToTree}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <MiniatureHubTree />
      </group>

      {/* 树底雪地点击热区：轻触树基或礼盒可召唤旅人前往并切入全屏圣诞树剧场 */}
      <mesh
        position={[0, 0.21, 0]}
        onClick={handleWalkToTree}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <cylinderGeometry args={[1.9, 2.0, 0.42, 20]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <GiftBoxes onSelect={handleWalkToTree} />
    </group>
  );
}

const BURST_PUFF_POOL = 9;
const BURST_PUFF_LIFE = 2.3;

interface ChimneyBurstPuff {
  active: boolean;
  delay: number;
  age: number;
  isStar: boolean;
  driftX: number;
  driftZ: number;
  spinSpeed: number;
}

function createHeartGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.12);
  shape.bezierCurveTo(0.02, -0.1, 0.15, -0.02, 0.15, 0.07);
  shape.bezierCurveTo(0.15, 0.14, 0.06, 0.16, 0, 0.09);
  shape.bezierCurveTo(-0.06, 0.16, -0.15, 0.14, -0.15, 0.07);
  shape.bezierCurveTo(-0.15, -0.02, -0.02, -0.1, 0, -0.12);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.014,
    bevelThickness: 0.014,
  });
  geometry.center();
  return geometry;
}

function createStarGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  const outer = 0.15;
  const inner = 0.068;
  for (let index = 0; index < points * 2; index += 1) {
    const angle = (index / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const radius = index % 2 === 0 ? outer : inner;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.012,
    bevelThickness: 0.012,
  });
  geometry.center();
  return geometry;
}

function SmokePuffs({ burstSignal }: { burstSignal: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const burstGroupRef = useRef<THREE.Group>(null);
  const lastBurstSignalRef = useRef(burstSignal);
  const nextBurstSlotRef = useRef(0);

  const heartGeometry = useMemo(createHeartGeometry, []);
  const starGeometry = useMemo(createStarGeometry, []);

  const materials = useMemo(
    () =>
      Array.from({ length: 4 }, () =>
        new THREE.MeshBasicMaterial({
          color: '#D9E4F0',
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
        }),
      ),
    [],
  );

  const burstMaterials = useMemo(
    () =>
      Array.from({ length: BURST_PUFF_POOL }, (_, index) =>
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(index % 2 === 0 ? '#FF8EC7' : '#FFD875').multiplyScalar(1.3),
          transparent: true,
          opacity: 0,
          depthWrite: false,
          toneMapped: false,
        }),
      ),
    [],
  );

  const burstPool = useRef<ChimneyBurstPuff[]>(
    Array.from({ length: BURST_PUFF_POOL }, (_, index) => ({
      active: false,
      delay: 0,
      age: 0,
      isStar: index % 2 === 1,
      driftX: 0,
      driftZ: 0,
      spinSpeed: 1.4,
    })),
  );

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);

    const group = groupRef.current;
    if (group) {
      group.children.forEach((child, index) => {
        const progress = (elapsed * 0.18 + index * 0.25) % 1;
        child.position.y = 1.95 + progress * 1.25;
        child.position.x = 0.55 + Math.sin(progress * 5 + index) * 0.16;
        child.position.z = -0.34;
        child.scale.setScalar(0.14 + progress * 0.3);
        const material = materials[index];
        material.opacity = (1 - progress) * 0.22;
      });
    }

    if (burstSignal !== lastBurstSignalRef.current) {
      lastBurstSignalRef.current = burstSignal;
      for (let item = 0; item < 3; item += 1) {
        const slot = burstPool.current[nextBurstSlotRef.current];
        nextBurstSlotRef.current = (nextBurstSlotRef.current + 1) % BURST_PUFF_POOL;
        slot.active = true;
        slot.delay = item * 0.16;
        slot.age = 0;
        slot.driftX = (Math.random() - 0.5) * 0.34;
        slot.driftZ = (Math.random() - 0.5) * 0.34;
        slot.spinSpeed = (item % 2 === 0 ? 1 : -1) * (1.2 + Math.random() * 0.7);
      }
    }

    const burstGroup = burstGroupRef.current;
    if (burstGroup) {
      burstGroup.children.forEach((child, index) => {
        const puff = burstPool.current[index];
        const material = burstMaterials[index];
        if (!puff || !material) {
          return;
        }
        if (!puff.active) {
          child.visible = false;
          return;
        }
        if (puff.delay > 0) {
          puff.delay -= safeDelta;
          child.visible = false;
          return;
        }
        puff.age += safeDelta;
        if (puff.age >= BURST_PUFF_LIFE) {
          puff.active = false;
          child.visible = false;
          material.opacity = 0;
          return;
        }
        const t = puff.age / BURST_PUFF_LIFE;
        child.visible = true;
        child.position.set(
          0.55 + puff.driftX * t + Math.sin(t * 7 + index) * 0.12,
          1.96 + t * 2.15,
          -0.34 + puff.driftZ * t + Math.cos(t * 6 + index) * 0.1,
        );
        child.rotation.y = elapsed * puff.spinSpeed;
        child.rotation.z = Math.sin(t * 4 + index) * 0.22;
        const scaleCurve = Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) * (0.85 + t * 0.55);
        child.scale.setScalar(scaleCurve);
        material.opacity = Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) * (1 - t) * 0.92;
      });
    }
  });

  return (
    <>
      <group ref={groupRef}>
        {materials.map((material, index) => (
          <mesh key={`smoke-${index}`} material={material}>
            <sphereGeometry args={[1, 10, 8]} />
          </mesh>
        ))}
      </group>
      <group ref={burstGroupRef}>
        {burstMaterials.map((material, index) => (
          <mesh
            key={`chimney-burst-${index}`}
            geometry={index % 2 === 0 ? heartGeometry : starGeometry}
            material={material}
            visible={false}
          />
        ))}
      </group>
    </>
  );
}

function CabinLandmark() {
  const [chimneyBurst, setChimneyBurst] = useState(0);

  const bodyGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-1.05, 0);
    shape.lineTo(1.05, 0);
    shape.lineTo(0, 1.65);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 1.7,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.06,
      bevelThickness: 0.06,
      curveSegments: 4,
    });
    geometry.translate(0, 0, -0.85);
    geometry.computeVertexNormals();
    return geometry;
  }, []);
  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6A4630', roughness: 0.85 }),
    [],
  );
  const snowMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#F1F5FA', roughness: 0.82 }),
    [],
  );
  const windowMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFD9A0',
        emissive: '#FFB347',
        emissiveIntensity: 0.95,
        roughness: 0.35,
      }),
    [],
  );
  const bulbs = useMemo(() => {
    const positions: Array<[number, number, number, string]> = [];
    for (let index = 0; index < 6; index += 1) {
      const t = index / 5;
      positions.push([1.02 - t * 1.02, 0.16 + t * 1.52, 0.96, index % 2 === 0 ? '#FFD875' : '#FF8EC7']);
      positions.push([-1.02 + t * 1.02, 0.16 + t * 1.52, 0.96, index % 2 === 0 ? '#9EFFEB' : '#FFD875']);
    }
    return positions;
  }, []);

  const triggerChimneySmoke = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    useIslandStore.getState().markIntroDone();
    setChimneyBurst((prev) => prev + 1);
  };

  const proceduralCabin = (
    <group>
      <mesh geometry={bodyGeometry} material={woodMaterial} />
      <mesh position={[0, 0.06, 0]} scale={[1.25, 0.2, 1.25]} material={snowMaterial}>
        <sphereGeometry args={[1.1, 18, 10]} />
      </mesh>

      <RoundedBox
        args={[1.5, 0.1, 1.96]}
        radius={0.04}
        smoothness={3}
        position={[-0.52, 0.92, 0]}
        rotation={[0, 0, 0.96]}
      >
        <meshStandardMaterial color="#F1F5FA" roughness={0.82} />
      </RoundedBox>
      <RoundedBox
        args={[1.5, 0.1, 1.96]}
        radius={0.04}
        smoothness={3}
        position={[0.52, 0.92, 0]}
        rotation={[0, 0, -0.96]}
      >
        <meshStandardMaterial color="#F1F5FA" roughness={0.82} />
      </RoundedBox>

      <mesh position={[0, 0.42, 0.89]}>
        <boxGeometry args={[0.5, 0.82, 0.04]} />
        <meshStandardMaterial color="#3B261A" roughness={0.7} />
      </mesh>
      <mesh position={[0.16, 0.38, 0.92]}>
        <sphereGeometry args={[0.025, 8, 6]} />
        <meshStandardMaterial color="#FFD875" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[-0.42, 0.74, 0.88]} material={windowMaterial}>
        <boxGeometry args={[0.3, 0.32, 0.035]} />
      </mesh>
      <mesh position={[0.42, 0.74, 0.88]} material={windowMaterial}>
        <boxGeometry args={[0.3, 0.32, 0.035]} />
      </mesh>

      <mesh position={[0.55, 1.48, -0.34]}>
        <cylinderGeometry args={[0.13, 0.16, 0.6, 10]} />
        <meshStandardMaterial color="#55483E" roughness={0.9} />
      </mesh>
      <mesh position={[0.55, 1.8, -0.34]}>
        <cylinderGeometry args={[0.16, 0.14, 0.08, 10]} />
        <meshStandardMaterial color="#F1F5FA" roughness={0.85} />
      </mesh>

      {bulbs.map((bulb, index) => (
        <mesh key={`bulb-${index}`} position={[bulb[0], bulb[1], bulb[2]]}>
          <sphereGeometry args={[0.035, 8, 6]} />
          <meshBasicMaterial
            color={new THREE.Color(bulb[3]).multiplyScalar(1.05)}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );

  return (
    <group
      position={[
        PATH_NODES.cabin.position[0] - 1.0,
        PATH_NODES.cabin.position[1] - 0.2,
        PATH_NODES.cabin.position[2] - 0.8,
      ]}
      rotation={[0, 0.5, 0]}
    >
      <ModelSlot id="cabin" fallback={proceduralCabin} />

      {/* 烟囱专属点击热区与爱心/星星烟圈，兼容程序化木屋与外部 .glb */}
      <mesh
        position={[0.55, 1.62, -0.34]}
        onClick={triggerChimneySmoke}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <cylinderGeometry args={[0.26, 0.28, 0.75, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <SmokePuffs burstSignal={chimneyBurst} />
    </group>
  );
}

function PetCorner() {
  const catMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#F4E9D8', roughness: 0.88 }),
    [],
  );
  const patchMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#D9A066', roughness: 0.9 }),
    [],
  );
  const darkMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#2A1F1A', roughness: 0.6 }),
    [],
  );
  const tailGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, 0.14, -0.24),
      new THREE.Vector3(0.28, 0.16, -0.42),
      new THREE.Vector3(0.42, 0.44, -0.34),
      new THREE.Vector3(0.34, 0.62, -0.16),
    ]);
    return new THREE.TubeGeometry(curve, 16, 0.045, 6, false);
  }, []);
  const planetRef = useRef<THREE.Group>(null);
  const steamRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    if (planetRef.current) {
      planetRef.current.rotation.y = elapsed * 0.4;
      planetRef.current.position.y = 1.55 + Math.sin(elapsed * 0.9) * 0.06;
    }
    if (steamRef.current) {
      steamRef.current.children.forEach((child, index) => {
        const progress = (elapsed * 0.32 + index * 0.33) % 1;
        child.position.y = 0.5 + progress * 0.45;
        child.scale.setScalar(0.06 + progress * 0.07);
      });
    }
  });

  const proceduralPet = (
    <group>
      <group>
        <mesh position={[0, 0.3, 0]} scale={[1, 0.92, 1.1]} material={catMaterial}>
          <sphereGeometry args={[0.3, 16, 12]} />
        </mesh>
        <mesh position={[0, 0.58, 0.1]} material={catMaterial}>
          <sphereGeometry args={[0.23, 16, 12]} />
        </mesh>
        <mesh position={[-0.13, 0.76, 0.1]} material={patchMaterial}>
          <coneGeometry args={[0.08, 0.16, 5]} />
        </mesh>
        <mesh position={[0.13, 0.76, 0.1]} material={patchMaterial}>
          <coneGeometry args={[0.08, 0.16, 5]} />
        </mesh>
        <mesh position={[-0.09, 0.6, 0.3]} material={darkMaterial}>
          <sphereGeometry args={[0.022, 8, 6]} />
        </mesh>
        <mesh position={[0.09, 0.6, 0.3]} material={darkMaterial}>
          <sphereGeometry args={[0.022, 8, 6]} />
        </mesh>
        <mesh position={[0, 0.55, 0.32]}>
          <sphereGeometry args={[0.018, 8, 6]} />
          <meshStandardMaterial color="#FF8EC7" roughness={0.5} />
        </mesh>
        <mesh geometry={tailGeometry} material={patchMaterial} />
        <mesh position={[0, 0.24, 0.06]} material={patchMaterial}>
          <sphereGeometry args={[0.14, 12, 8]} />
        </mesh>
      </group>

      <group position={[0.72, 0.03, 0.35]}>
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.18, 0.14, 0.42, 16]} />
          <meshPhysicalMaterial
            color="#FFE5F1"
            transparent
            opacity={0.5}
            roughness={0.12}
            metalness={0.05}
          />
        </mesh>
        <mesh position={[0, 0.18, 0]}>
          <cylinderGeometry args={[0.15, 0.12, 0.3, 16]} />
          <meshStandardMaterial
            color="#FF8EC7"
            emissive="#FF7EB3"
            emissiveIntensity={0.35}
            roughness={0.4}
          />
        </mesh>
        <mesh position={[0, 0.45, 0]}>
          <sphereGeometry args={[0.16, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#FFF7EC" roughness={0.6} />
        </mesh>
        <mesh position={[0.06, 0.56, 0]} rotation={[0, 0, -0.18]}>
          <cylinderGeometry args={[0.014, 0.014, 0.5, 6]} />
          <meshStandardMaterial color="#FFD875" roughness={0.5} />
        </mesh>
        <group ref={steamRef}>
          {[0, 1, 2].map((index) => (
            <mesh key={`steam-${index}`} position={[0.02 + index * 0.04, 0.5, 0]}>
              <sphereGeometry args={[1, 8, 6]} />
              <meshBasicMaterial color="#FFEFF5" transparent opacity={0.18} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );

  return (
    <group
      position={[
        PATH_NODES.pet.position[0] - 0.8,
        PATH_NODES.pet.position[1] - 0.2,
        PATH_NODES.pet.position[2] - 0.6,
      ]}
    >
      <mesh position={[0, 0.04, 0]} scale={[1.15, 0.18, 0.95]}>
        <sphereGeometry args={[1, 18, 10]} />
        <meshStandardMaterial color="#EAF3FC" roughness={0.9} />
      </mesh>

      <ModelSlot id="pet" position={[0, 0.17, 0]} fallback={proceduralPet} />

      <group ref={planetRef} position={[-0.95, 1.55, -0.2]}>
        <mesh>
          <torusGeometry args={[0.42, 0.028, 8, 32]} />
          <meshBasicMaterial
            color={new THREE.Color('#FF8EC7').multiplyScalar(1.3)}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2.8, 0, 0]}>
          <torusGeometry args={[0.5, 0.018, 8, 32]} />
          <meshBasicMaterial
            color={new THREE.Color('#FFD875').multiplyScalar(1.2)}
            toneMapped={false}
          />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.14, 14, 10]} />
          <meshStandardMaterial color="#FFB7D8" emissive="#FF7EB3" emissiveIntensity={0.6} />
        </mesh>
      </group>
    </group>
  );
}

function Observatory() {
  const archGeometry = useMemo(() => new THREE.TorusGeometry(1.5, 0.09, 10, 40, Math.PI), []);
  const archGlow = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFE7A8',
        emissive: '#FFD875',
        emissiveIntensity: 1.55,
        metalness: 0.35,
        roughness: 0.3,
      }),
    [],
  );
  const pillarMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#CFE3F2',
        emissive: '#39E5C9',
        emissiveIntensity: 0.32,
        roughness: 0.45,
        metalness: 0.15,
      }),
    [],
  );
  const ringRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (ringRef.current) {
      ringRef.current.rotation.y = state.clock.elapsedTime * 0.32;
    }
  });

  return (
    <group
      position={[
        PATH_NODES.observatory.position[0],
        PATH_NODES.observatory.position[1],
        PATH_NODES.observatory.position[2] - 0.9,
      ]}
    >
      <mesh position={[0, -0.06, 0]}>
        <cylinderGeometry args={[1.6, 1.78, 0.28, 32]} />
        <meshStandardMaterial color="#E8F2FC" roughness={0.8} />
      </mesh>

      <mesh position={[-1.5, 1.16, 0]} material={pillarMaterial}>
        <cylinderGeometry args={[0.09, 0.12, 2.3, 12]} />
      </mesh>
      <mesh position={[1.5, 1.16, 0]} material={pillarMaterial}>
        <cylinderGeometry args={[0.09, 0.12, 2.3, 12]} />
      </mesh>
      <mesh position={[0, 2.3, 0]} geometry={archGeometry} material={archGlow} />
      <mesh position={[0, 3.86, 0]}>
        <octahedronGeometry args={[0.22, 0]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFD875').multiplyScalar(1.8)}
          toneMapped={false}
        />
      </mesh>

      <group ref={ringRef} position={[0, 0.22, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.05, 0.025, 8, 44]} />
          <meshBasicMaterial
            color={new THREE.Color('#9EFFEB').multiplyScalar(1.3)}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position-y={0.18}>
          <torusGeometry args={[0.78, 0.018, 8, 36]} />
          <meshBasicMaterial
            color={new THREE.Color('#FF8EC7').multiplyScalar(1.15)}
            toneMapped={false}
          />
        </mesh>
      </group>

      <mesh position={[0, 0.18, 0]}>
        <cylinderGeometry args={[0.55, 0.7, 0.16, 24]} />
        <meshStandardMaterial color="#8B93B8" roughness={0.6} metalness={0.3} />
      </mesh>
      {[
        [-0.22, 0.45, 0.06],
        [0.02, 0.5, -0.16],
        [0.24, 0.42, 0.12],
      ].map((position, index) => (
        <group key={`launcher-${index}`} position={position as [number, number, number]}>
          <mesh rotation={[0.16, 0, 0.1]}>
            <cylinderGeometry args={[0.07, 0.09, 0.62, 10]} />
            <meshStandardMaterial color="#5B4A6E" roughness={0.5} metalness={0.35} />
          </mesh>
          <mesh position={[0, 0.36, 0]}>
            <sphereGeometry args={[0.055, 10, 8]} />
            <meshBasicMaterial
              color={new THREE.Color('#FFD875').multiplyScalar(1.6)}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 路灯                                                                */
/* ------------------------------------------------------------------ */

function StreetLamp({ position }: { position: [number, number, number] }) {
  const litRef = useRef(0);
  const lightRef = useRef<THREE.PointLight>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const glassMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#3A2A1A',
        emissive: '#FFB347',
        emissiveIntensity: 0.45,
        roughness: 0.4,
      }),
    [],
  );
  const haloMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFD9A0').multiplyScalar(1.15),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const dx = travelerRuntimePosition.x - position[0];
    const dy = travelerRuntimePosition.y - position[1];
    const dz = travelerRuntimePosition.z - position[2];
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (distance < 2.8) {
      litRef.current = Math.min(1, litRef.current + delta * 2.6);
    }

    const lit = litRef.current;
    const flicker = 0.06 * Math.sin(elapsed * 1.9 + position[0] * 2.3) * lit;
    glassMaterial.emissiveIntensity = 0.25 + lit * 0.9 + flicker;
    haloMaterial.opacity = lit * 0.07;
    if (lightRef.current) {
      lightRef.current.intensity = lit * 1.3;
    }
    if (haloRef.current) {
      haloRef.current.scale.setScalar(0.7 + lit * 0.15);
    }
  });

  return (
    <group position={position}>
      <mesh position-y={0.9}>
        <cylinderGeometry args={[0.035, 0.055, 1.8, 8]} />
        <meshStandardMaterial color="#2B3344" metalness={0.6} roughness={0.42} />
      </mesh>
      <mesh position-y={1.82} material={glassMaterial}>
        <boxGeometry args={[0.21, 0.28, 0.21]} />
      </mesh>
      <mesh position-y={2.02}>
        <coneGeometry args={[0.2, 0.16, 6]} />
        <meshStandardMaterial color="#F1F5FA" roughness={0.82} />
      </mesh>
      <mesh position-y={1.63}>
        <cylinderGeometry args={[0.17, 0.12, 0.07, 8]} />
        <meshStandardMaterial color="#2B3344" metalness={0.6} roughness={0.42} />
      </mesh>
      <mesh ref={haloRef} position-y={1.82} material={haloMaterial}>
        <sphereGeometry args={[0.26, 12, 10]} />
      </mesh>
      <pointLight
        ref={lightRef}
        position-y={1.82}
        color="#FFB347"
        intensity={0}
        distance={5.5}
        decay={2}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 雪丘与礁石细节                                                       */
/* ------------------------------------------------------------------ */

const SNOW_MOUNDS: Array<{ position: [number, number, number]; scale: [number, number, number] }> = [
  { position: [-2.4, 0.17, 7.6], scale: [0.95, 0.2, 0.72] },
  { position: [3.3, 0.17, 8.8], scale: [1.15, 0.18, 0.82] },
  { position: [9.9, 0.16, 4.4], scale: [1.2, 0.2, 0.85] },
  { position: [10.7, 0.15, 2.7], scale: [0.85, 0.17, 0.65] },
  { position: [2.6, 2.02, 2.7], scale: [0.9, 0.22, 0.7] },
  { position: [-2.9, 2.02, 2.1], scale: [0.8, 0.2, 0.62] },
  { position: [2.1, 2.02, -3.2], scale: [0.92, 0.2, 0.7] },
  { position: [-2.2, 2.02, -2.9], scale: [0.72, 0.17, 0.58] },
  { position: [-9.1, 2.02, -2.8], scale: [0.82, 0.2, 0.68] },
  { position: [-7.2, 2.02, -4.4], scale: [0.9, 0.18, 0.7] },
  { position: [-9.8, 2.01, 0.4], scale: [0.7, 0.16, 0.56] },
  { position: [-2.0, 4.61, -10.8], scale: [0.8, 0.18, 0.62] },
  { position: [1.9, 4.61, -12.3], scale: [0.9, 0.2, 0.7] },
  { position: [2.8, 4.6, -9.8], scale: [0.72, 0.16, 0.58] },
];

const BOULDERS: Array<{ position: [number, number, number]; scale: [number, number, number] }> = [
  { position: [-1.3, 0.18, 9.4], scale: [0.32, 0.2, 0.26] },
  { position: [10.9, 0.15, 5.6], scale: [0.26, 0.16, 0.22] },
  { position: [3.6, 2.02, 3.7], scale: [0.34, 0.2, 0.28] },
  { position: [-2.5, 2.02, -3.6], scale: [0.28, 0.18, 0.24] },
  { position: [-9.6, 2.02, 1.7], scale: [0.3, 0.19, 0.24] },
  { position: [-4.9, 2.02, -3.2], scale: [0.24, 0.15, 0.2] },
  { position: [2.5, 4.6, -12.7], scale: [0.32, 0.2, 0.26] },
  { position: [-2.8, 4.6, -9.5], scale: [0.24, 0.15, 0.2] },
];

function TerrainDetails() {
  const moundGeometry = useMemo(() => new THREE.SphereGeometry(1, 16, 10), []);
  const boulderGeometry = useMemo(() => new THREE.SphereGeometry(1, 14, 10), []);
  const moundMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#DDEBF7', roughness: 0.92, metalness: 0.02 }),
    [],
  );
  const boulderMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#8FA9C2', roughness: 0.88, metalness: 0.05 }),
    [],
  );

  return (
    <group>
      {SNOW_MOUNDS.map((mound, index) => (
        <mesh
          key={`snow-mound-${index}`}
          geometry={moundGeometry}
          material={moundMaterial}
          position={[
            mound.position[0],
            terrainHeightAt(mound.position[0], mound.position[2]) + mound.scale[1] * 0.06,
            mound.position[2],
          ]}
          scale={mound.scale}
          receiveShadow
        />
      ))}
      {BOULDERS.map((boulder, index) => (
        <mesh
          key={`boulder-${index}`}
          geometry={boulderGeometry}
          material={boulderMaterial}
          position={[
            boulder.position[0],
            terrainHeightAt(boulder.position[0], boulder.position[2]) +
              boulder.scale[1] * 0.55,
            boulder.position[2],
          ]}
          scale={boulder.scale}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 岛屿主体                                                             */
/* ------------------------------------------------------------------ */

export default function IslandTerrain() {
  const terrainGeometry = useMemo(createSeabedTerrainGeometry, []);
  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6B4A33', roughness: 0.84, metalness: 0.02 }),
    [],
  );
  const plankGeometry = useMemo(() => createRoundedSlabGeometry(1.15, 0.46, 0.12, 0.06), []);
  const postGeometry = useMemo(() => new THREE.CylinderGeometry(0.04, 0.055, 0.56, 7), []);
  const boardwalkPoints = useMemo<Array<[number, number, number]>>(
    () => [
      [0, 0.2, 8.8],
      [2.6, 0.2, 7.8],
      [6.2, 0.2, 5.8],
      [7.7, 0.2, 2.8],
      [8.4, 0.2, -0.8],
    ],
    [],
  );
  const lampPositions = useMemo<Array<[number, number, number]>>(
    () =>
      LAMP_SPOTS.map(([x, z]) => [x, terrainHeightAt(x, z), z] as [number, number, number]),
    [],
  );

  return (
    <group>
      <mesh geometry={terrainGeometry} castShadow receiveShadow>
        <meshPhysicalMaterial
          vertexColors
          roughness={0.78}
          metalness={0.02}
          sheen={0.35}
          sheenRoughness={0.7}
          sheenColor="#D8F0FF"
          clearcoat={0.14}
          clearcoatRoughness={0.42}
          envMapIntensity={0.62}
        />
      </mesh>

      <SnowAccumulation />
      <InstancedPines />

      <TerrainDetails />
      <SnowStairs />
      <Boardwalk
        points={boardwalkPoints}
        plankGeometry={plankGeometry}
        woodMaterial={woodMaterial}
        postGeometry={postGeometry}
      />
      <ArchBridge />

      <Postbox />
      <GachaMachine />
      <LakeDock />
      <TreeLandmark />
      <CabinLandmark />
      <PetCorner />
      <Observatory />

      {/* 7 大地标 3D 精致玻璃悬浮铭牌（精调 390×844 竖屏等距投影，7 枚 100% 错落不重叠、不裁边） */}
      <FloatingLandmarkBadge landmarkId="postbox" groundPosition={[0.25, 0.2, 8.65]} pinHeight={2.0} offset={0.2} />
      <FloatingLandmarkBadge landmarkId="gacha" groundPosition={[6.45, 0.2, 5.95]} pinHeight={2.35} offset={1.1} />
      <FloatingLandmarkBadge landmarkId="lake" groundPosition={[8.55, 0.2, -1.15]} pinHeight={2.0} offset={2.0} />
      <FloatingLandmarkBadge landmarkId="tree" groundPosition={[0.45, 2.18, -1.05]} pinHeight={4.5} offset={2.9} />
      <FloatingLandmarkBadge landmarkId="cabin" groundPosition={[-7.35, 2.0, 0.75]} pinHeight={2.65} offset={3.8} />
      <FloatingLandmarkBadge landmarkId="pet" groundPosition={[-6.55, 2.0, -5.85]} pinHeight={3.95} offset={4.7} />
      <FloatingLandmarkBadge landmarkId="observatory" groundPosition={[0, 4.8, -11.1]} pinHeight={2.55} offset={5.6} />

      {lampPositions.map((position, index) => (
        <StreetLamp key={`lamp-${index}`} position={position} />
      ))}

      {/* 地标暖光：树顶 / 木屋窗口 / 星桥转轴 */}
      <pointLight position={[0, 5.6, 0.2]} color="#FFD875" intensity={3} distance={11} decay={2} />
      <pointLight position={[-7.2, 3.4, 1.2]} color="#FFB347" intensity={3} distance={7} decay={2} />
      <pointLight position={[0, 3.6, -4.8]} color="#9EFFEB" intensity={2.5} distance={6} decay={2} />
    </group>
  );
}
