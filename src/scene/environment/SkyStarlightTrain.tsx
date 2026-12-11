/**
 * 主岛高空星光小火车（T-08）。
 *
 * - 沿果冻星岛上空优雅波浪形星轨缓缓巡航（半径 ~13.4，高度 8.6..10.2），不遮挡任何地标；
 * - 精雕蒸汽机车头（暖金头灯锥 + 烟囱 + 飘散星尘烟团）+ 3 节发光窗暖厢；
 * - 点击小火车可鸣笛触发星光汽笛音效并弹出旅人俏皮气泡；
 * - 严格遵守 `hubRuntime.paused` 休眠守卫，进入全屏剧场零性能开销。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { playSkyTrainWhistleSfx } from '../../audio/theaterSfx';
import { useIslandStore } from '../../state/useIslandStore';
import { hubRuntime } from '../hubRuntime';
import { nearCameraFadeScale } from './nearCameraFade';

const TRACK_RADIUS_X = 13.4;
const TRACK_RADIUS_Z = 12.6;
const TRACK_BASE_Y = 9.1;
const SMOKE_POOL = 22;

function sampleSkyTrack(angle: number, out: THREE.Vector3): THREE.Vector3 {
  const x = Math.cos(angle) * TRACK_RADIUS_X;
  const z = Math.sin(angle) * TRACK_RADIUS_Z;
  const y = TRACK_BASE_Y + Math.sin(angle * 2) * 0.85 + Math.cos(angle * 3) * 0.25;
  return out.set(x, y, z);
}

export default function SkyStarlightTrain() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const triggerTravelerQuip = useIslandStore((state) => state.triggerTravelerQuip);

  const carsRef = useRef<Array<THREE.Group | null>>([]);
  const smokeRef = useRef<THREE.InstancedMesh>(null);
  const trackMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const trackGeo = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const segs = 120;
    for (let i = 0; i < segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(sampleSkyTrack(a, new THREE.Vector3()));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    return new THREE.TubeGeometry(curve, 160, 0.032, 6, true);
  }, []);

  const smokeGeo = useMemo(() => new THREE.SphereGeometry(0.11, 8, 6), []);
  const smokeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFE4F2',
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const smokeItems = useRef(
    Array.from({ length: SMOKE_POOL }, () => ({
      active: false,
      age: 0,
      life: 1.8,
      x: 0,
      y: 0,
      z: 0,
    })),
  );
  const smokeCursor = useRef(0);
  const smokeTimer = useRef(0);

  const posA = useMemo(() => new THREE.Vector3(), []);
  const posB = useMemo(() => new THREE.Vector3(), []);
  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    return () => {
      trackGeo.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
    };
  }, [trackGeo, smokeGeo, smokeMat]);

  useFrame((state, delta) => {
    if (hubRuntime.paused) return;
    const safeDt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (trackMatRef.current) {
      trackMatRef.current.opacity = 0.24 + Math.sin(t * 1.4) * 0.06;
    }

    const headAngle = t * 0.145;
    const offsets = [0, -0.072, -0.142, -0.212];

    for (let i = 0; i < offsets.length; i += 1) {
      const car = carsRef.current[i];
      if (!car) continue;
      const a = headAngle + offsets[i];
      sampleSkyTrack(a, posA);
      sampleSkyTrack(a + 0.025, posB);
      car.position.copy(posA);
      car.lookAt(posB);
    }

    // 蒸汽机车烟囱星尘白烟
    smokeTimer.current -= safeDt;
    if (smokeTimer.current <= 0) {
      smokeTimer.current = 0.14;
      sampleSkyTrack(headAngle + 0.008, posA);
      const slot = smokeItems.current[smokeCursor.current];
      smokeCursor.current = (smokeCursor.current + 1) % SMOKE_POOL;
      slot.active = true;
      slot.age = 0;
      slot.life = 1.65;
      slot.x = posA.x;
      slot.y = posA.y + 0.46;
      slot.z = posA.z;
    }

    const smMesh = smokeRef.current;
    if (smMesh) {
      for (let i = 0; i < SMOKE_POOL; i += 1) {
        const s = smokeItems.current[i];
        if (!s.active) {
          scratchScale.set(0, 0, 0);
          scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat, scratchScale);
          smMesh.setMatrixAt(i, scratchMat);
          continue;
        }
        s.age += safeDt;
        if (s.age >= s.life) {
          s.active = false;
          scratchScale.set(0, 0, 0);
          scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat, scratchScale);
          smMesh.setMatrixAt(i, scratchMat);
          continue;
        }
        const p = s.age / s.life;
        const sc = (0.55 + p * 1.55) * (1 - p);
        scratchPos.set(s.x, s.y + p * 0.95, s.z);
        // 烟团贴近镜头时平滑收缩隐退，避免加色高亮球经 Bloom 扩散成整屏白闪
        const nearFade = nearCameraFadeScale(
          scratchPos.distanceTo(state.camera.position),
          1.2,
          3.0,
        );
        scratchScale.setScalar(Math.max(0.001, sc * nearFade));
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        smMesh.setMatrixAt(i, scratchMat);
      }
      smMesh.instanceMatrix.needsUpdate = true;
    }
  });

  const handleTrainClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    playSkyTrainWhistleSfx();
    triggerTravelerQuip();
  };

  const bodyColor = atmosphereMode === 'christmas' ? '#A42B52' : '#5F3B96';
  const accentGold = '#FFE18B';
  const trackColor = atmosphereMode === 'christmas' ? '#FFE4A0' : '#A9F8E8';

  return (
    <group>
      {/* 环岛高空星尘光轨 */}
      <mesh geometry={trackGeo}>
        <meshBasicMaterial
          ref={trackMatRef}
          color={trackColor}
          transparent
          opacity={0.26}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 高空星光小火车（点击可鸣笛互动） */}
      <group
        onClick={handleTrainClick}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        {[0, 1, 2, 3].map((idx) => (
          <group
            key={`sky-train-${idx}`}
            ref={(el) => {
              carsRef.current[idx] = el;
            }}
          >
            {idx === 0 ? (
              <>
                <mesh position={[0, 0.22, 0.14]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.16, 0.16, 0.56, 12]} />
                  <meshStandardMaterial
                    color={bodyColor}
                    emissive={bodyColor}
                    emissiveIntensity={0.35}
                    metalness={0.55}
                    roughness={0.26}
                  />
                </mesh>
                <mesh position={[0, 0.27, -0.18]}>
                  <boxGeometry args={[0.36, 0.36, 0.3]} />
                  <meshStandardMaterial
                    color={bodyColor}
                    emissive={bodyColor}
                    emissiveIntensity={0.32}
                    metalness={0.5}
                    roughness={0.28}
                  />
                </mesh>
                <mesh position={[0, 0.47, -0.18]}>
                  <boxGeometry args={[0.42, 0.05, 0.36]} />
                  <meshBasicMaterial color={accentGold} toneMapped={false} />
                </mesh>
                <mesh position={[0, 0.3, -0.18]}>
                  <boxGeometry args={[0.38, 0.14, 0.18]} />
                  <meshBasicMaterial color="#FFF3C2" toneMapped={false} />
                </mesh>
                <mesh position={[0, 0.44, 0.24]}>
                  <cylinderGeometry args={[0.08, 0.055, 0.24, 8]} />
                  <meshStandardMaterial color={accentGold} metalness={0.85} roughness={0.2} />
                </mesh>
                {/* 炽亮星光头灯 */}
                <mesh position={[0, 0.22, 0.44]}>
                  <sphereGeometry args={[0.078, 10, 8]} />
                  <meshBasicMaterial
                    color={new THREE.Color('#FFF8D4').multiplyScalar(2.2)}
                    toneMapped={false}
                  />
                </mesh>
                {/* 前照光束锥 */}
                <mesh position={[0, 0.2, 0.95]} rotation={[-Math.PI / 2, 0, 0]}>
                  <coneGeometry args={[0.36, 1.05, 12, 1, true]} />
                  <meshBasicMaterial
                    color="#FFEAA8"
                    transparent
                    opacity={0.18}
                    blending={THREE.AdditiveBlending}
                    side={THREE.DoubleSide}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </mesh>
              </>
            ) : (
              <>
                <mesh position={[0, 0.21, 0]}>
                  <boxGeometry args={[0.34, 0.3, 0.62]} />
                  <meshStandardMaterial
                    color={bodyColor}
                    emissive={bodyColor}
                    emissiveIntensity={0.32}
                    metalness={0.5}
                    roughness={0.28}
                  />
                </mesh>
                <mesh position={[0, 0.38, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.17, 0.17, 0.64, 10, 1, false, 0, Math.PI]} />
                  <meshStandardMaterial color={accentGold} metalness={0.82} roughness={0.22} />
                </mesh>
                <mesh position={[0, 0.22, 0]}>
                  <boxGeometry args={[0.36, 0.12, 0.44]} />
                  <meshBasicMaterial
                    color={new THREE.Color('#FFF1B8').multiplyScalar(1.35)}
                    toneMapped={false}
                  />
                </mesh>
              </>
            )}
          </group>
        ))}
      </group>

      <instancedMesh ref={smokeRef} args={[smokeGeo, smokeMat, SMOKE_POOL]} frustumCulled={false} />
    </group>
  );
}
