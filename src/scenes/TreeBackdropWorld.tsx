/**
 * 圣诞树剧场巨树广场微生态与尺度锚点系统：
 *
 * - 极微小「树底仰望提灯旅人」剪影 + 外围「隐约迷你暗雪松林」剪影（`PlazaScaleAnchors`）：
 *   以 1/32 树高的微型人物与 1/14 树高的外围林带，瞬间引爆 30 米通天巨树的视觉体量感；
 * - 树底等比微缩 54% 精致蒸汽机车星光小火车（`BaseStarlightTrain`）；
 * - 深空偶发/许愿 6 颗流星雨（`SkyMeteors`）；
 * - 可亲手点击「🏮 放灯」放飞的精致暖金许愿孔明灯（`FloatingSkyLanterns`）；
 * - 开场 0.0–1.8s 树底纯光环破空点火涟漪（`IgnitionPulseRings`）。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TREE_THEMES } from './treeTheaterStore';
import type { TreeThemeId } from './treeTheaterStore';
import { nearCameraFadeScale } from '../scene/environment/nearCameraFade';

const TREE_BASE_Y = -4.25;
const RING_CENTER = new THREE.Vector3(0, TREE_BASE_Y - 0.14, 0);
const SCRATCH_COL = new THREE.Color();

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/* ------------------------------------------------------------------ */
/* 1. 开场 0.0–1.8s 树底纯光环破空点火涟漪 + 轻触扩散光环                */
/* ------------------------------------------------------------------ */

function IgnitionPulseRings({
  elapsedRef,
  themeId,
  rippleToken,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: TreeThemeId;
  rippleToken: number;
}) {
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const ringMats = useMemo(
    () =>
      [0, 1, 2].map(
        () =>
          new THREE.MeshBasicMaterial({
            color: '#FFE394',
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthWrite: false,
            toneMapped: false,
          }),
      ),
    [],
  );
  const tapRingRef = useRef<THREE.Mesh>(null);
  const tapRingMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FF92CA',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const lastRippleRef = useRef(rippleToken);
  const tapAgeRef = useRef(-1);

  useEffect(() => {
    return () => {
      ringMats.forEach((m) => m.dispose());
      tapRingMat.dispose();
    };
  }, [ringMats, tapRingMat]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const theme = TREE_THEMES[themeId];

    if (rippleToken !== lastRippleRef.current) {
      lastRippleRef.current = rippleToken;
      tapAgeRef.current = 0;
    }
    if (tapAgeRef.current >= 0) {
      tapAgeRef.current += safeDt;
      if (tapAgeRef.current > 1.5) tapAgeRef.current = -1;
    }

    // 光环扩张掠过镜头附近时按「到环带距离」平滑隐退，杜绝加色亮环贴脸引发整屏白闪
    const ringCenter = RING_CENTER;
    const camDist = state.camera.position.distanceTo(ringCenter);
    const bandFade = (worldRadius: number) =>
      nearCameraFadeScale(Math.abs(camDist - worldRadius), 0.5, 1.6);

    for (let k = 0; k < 3; k += 1) {
      const mesh = ringRefs.current[k];
      const mat = ringMats[k];
      if (!mesh) continue;
      const age = t - 0.1 - k * 0.22;
      if (age <= 0 || age >= 1.8) {
        mesh.visible = false;
        continue;
      }
      const p = age / 1.8;
      mesh.visible = true;
      const scale = 0.35 + easeOutCubic(p) * 5.2;
      mesh.scale.setScalar(scale);
      mat.color.set(k === 0 ? theme.ribbonGold : theme.ribbonAccent).multiplyScalar(1.5);
      mat.opacity = (1 - easeOutCubic(p)) * (0.85 - k * 0.16) * bandFade(scale);
    }

    if (tapRingRef.current) {
      if (tapAgeRef.current < 0) {
        tapRingRef.current.visible = false;
      } else {
        const p = tapAgeRef.current / 1.5;
        tapRingRef.current.visible = true;
        const scale = 0.6 + easeOutCubic(p) * 6.0;
        tapRingRef.current.scale.setScalar(scale);
        tapRingMat.color.set(theme.ribbonGold).multiplyScalar(1.4);
        tapRingMat.opacity = (1 - easeOutCubic(p)) * 0.65 * bandFade(scale);
      }
    }
  });

  return (
    <group position={[0, TREE_BASE_Y - 0.14, 0]}>
      {[0, 1, 2].map((idx) => (
        <mesh
          key={`ignite-ring-${idx}`}
          ref={(el) => {
            ringRefs.current[idx] = el;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          material={ringMats[idx]}
          visible={false}
        >
          <ringGeometry args={[0.92, 1.0, 64]} />
        </mesh>
      ))}
      <mesh
        ref={tapRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        material={tapRingMat}
        visible={false}
      >
        <ringGeometry args={[0.94, 1.0, 64]} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 2. 深空偶发流星 + 长按 6 颗许愿流星雨                                 */
/* ------------------------------------------------------------------ */

const METEOR_POOL = 8;

function SkyMeteors({
  fireworkToken,
  themeId,
}: {
  fireworkToken: number;
  themeId: TreeThemeId;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const lastTokenRef = useRef(fireworkToken);
  const ambientTimerRef = useRef(4.2);

  const geo = useMemo(() => new THREE.CylinderGeometry(0.015, 0.08, 4.0, 5), []);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFF2D6',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const dir = useMemo(() => new THREE.Vector3(-0.82, -0.38, 0.25).normalize(), []);
  const quat = useMemo(
    () => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir),
    [dir],
  );

  const pool = useRef(
    Array.from({ length: METEOR_POOL }, () => ({
      active: false,
      age: 0,
      life: 1.35,
      delay: 0,
      origin: new THREE.Vector3(),
      speed: 22,
    })),
  );
  const cursorRef = useRef(0);

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    mat.color
      .set(TREE_THEMES[themeId].ribbonGold)
      .lerp(SCRATCH_COL.set('#FFFFFF'), 0.4)
      .multiplyScalar(1.65);
  }, [themeId, mat]);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  const spawnMeteor = (delay = 0) => {
    const slot = pool.current[cursorRef.current];
    cursorRef.current = (cursorRef.current + 1) % METEOR_POOL;
    slot.active = true;
    slot.age = 0;
    slot.delay = delay;
    slot.life = 1.15 + Math.random() * 0.5;
    slot.speed = 20 + Math.random() * 9;
    slot.origin.set(
      8 + Math.random() * 18,
      9 + Math.random() * 11,
      -18 - Math.random() * 12,
    );
  };

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    if (fireworkToken !== lastTokenRef.current) {
      lastTokenRef.current = fireworkToken;
      for (let i = 0; i < 6; i += 1) {
        spawnMeteor(i * 0.14);
      }
    }

    ambientTimerRef.current -= safeDt;
    if (ambientTimerRef.current <= 0) {
      ambientTimerRef.current = 5.5 + Math.random() * 4.5;
      spawnMeteor(0);
    }

    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < METEOR_POOL; i += 1) {
      const m = pool.current[i];
      if (!m.active || m.delay > 0) {
        if (m.active && m.delay > 0) m.delay -= safeDt;
        scratchScale.set(0, 0, 0);
        scratchMat.compose(scratchPos.set(0, -999, 0), quat, scratchScale);
        mesh.setMatrixAt(i, scratchMat);
        continue;
      }
      m.age += safeDt;
      if (m.age >= m.life) {
        m.active = false;
        scratchScale.set(0, 0, 0);
        scratchMat.compose(scratchPos.set(0, -999, 0), quat, scratchScale);
        mesh.setMatrixAt(i, scratchMat);
        continue;
      }
      const p = m.age / m.life;
      const fade = Math.sin(p * Math.PI);
      scratchPos.copy(m.origin).addScaledVector(dir, m.age * m.speed);
      // 流星掠过镜头近旁时平滑收缩隐退，防止加色亮尾迹贴脸白闪
      const nearFade = nearCameraFadeScale(
        scratchPos.distanceTo(state.camera.position),
        1.5,
        4.0,
      );
      scratchScale.set(fade * 0.85 * nearFade, (0.6 + fade * 0.8) * nearFade, fade * 0.85 * nearFade);
      scratchMat.compose(scratchPos, quat, scratchScale);
      mesh.setMatrixAt(i, scratchMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={meshRef} args={[geo, mat, METEOR_POOL]} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ */
/* 3. 树底绕轨等比微缩星光小火车（车头灯 + 3 节车厢 + 粉金星尘烟圈）       */
/* ------------------------------------------------------------------ */

const TRAIN_RADIUS = 3.88;
const TRAIN_CAR_SCALE = 0.54;
const SMOKE_COUNT = 16;

function BaseStarlightTrain({
  elapsedRef,
  themeId,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: TreeThemeId;
  scatterRef: React.MutableRefObject<number>;
}) {
  const trainCarsGroupRef = useRef<THREE.Group>(null);
  const trackMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const trackOuterMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const carsRef = useRef<Array<THREE.Group | null>>([]);
  const smokeRef = useRef<THREE.InstancedMesh>(null);

  const smokeGeo = useMemo(() => new THREE.SphereGeometry(0.032, 8, 6), []);
  const smokeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFD2EC',
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const smokePool = useRef(
    Array.from({ length: SMOKE_COUNT }, () => ({
      active: false,
      age: 0,
      life: 1.5,
      x: 0,
      y: 0,
      z: 0,
    })),
  );
  const smokeTimerRef = useRef(0);
  const smokeCursorRef = useRef(0);
  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    smokeMat.color.set(TREE_THEMES[themeId].foliageLight);
  }, [themeId, smokeMat]);

  useEffect(() => {
    return () => {
      smokeGeo.dispose();
      smokeMat.dispose();
    };
  }, [smokeGeo, smokeMat]);

  useFrame((state, delta) => {
    const t = elapsedRef.current;
    const safeDt = Math.min(delta, 0.05);
    const scatter = scatterRef.current;

    // 树底微缩金丝轨道在开场 0.2s 即微亮显现，作为巨树底部的尺度参照锚点！
    if (trackMatRef.current) {
      const trackVis = clamp01((t - 0.18) / 0.8) * (1 - scatter * 0.92);
      trackMatRef.current.opacity = trackVis * 0.46;
      trackMatRef.current.visible = trackVis > 0.01;
    }
    if (trackOuterMatRef.current) {
      const trackVis = clamp01((t - 0.18) / 0.8) * (1 - scatter * 0.92);
      trackOuterMatRef.current.opacity = trackVis * 0.3;
      trackOuterMatRef.current.visible = trackVis > 0.01;
    }

    const showP = clamp01((t - 5.6) / 1.4);
    const visScale = easeOutBack(showP) * (1 - scatter * 0.92);

    if (trainCarsGroupRef.current) {
      trainCarsGroupRef.current.visible = visScale > 0.02;
    }
    if (visScale <= 0.02) return;

    const headAngle = state.clock.elapsedTime * 0.24;
    const spacings = [0, -0.105, -0.205, -0.305];
    const carScale = Math.max(0.001, visScale * TRAIN_CAR_SCALE);

    for (let i = 0; i < spacings.length; i += 1) {
      const car = carsRef.current[i];
      if (!car) continue;
      const a = headAngle + spacings[i];
      car.position.set(Math.cos(a) * TRAIN_RADIUS, TREE_BASE_Y - 0.11, Math.sin(a) * TRAIN_RADIUS);
      car.rotation.y = -a;
      car.scale.setScalar(carScale);
    }

    smokeTimerRef.current -= safeDt;
    if (smokeTimerRef.current <= 0) {
      smokeTimerRef.current = 0.16;
      const slot = smokePool.current[smokeCursorRef.current];
      smokeCursorRef.current = (smokeCursorRef.current + 1) % SMOKE_COUNT;
      slot.active = true;
      slot.age = 0;
      slot.life = 1.35;
      slot.x = Math.cos(headAngle + 0.02) * TRAIN_RADIUS;
      slot.y = TREE_BASE_Y + 0.06;
      slot.z = Math.sin(headAngle + 0.02) * TRAIN_RADIUS;
    }

    const smMesh = smokeRef.current;
    if (smMesh) {
      for (let i = 0; i < SMOKE_COUNT; i += 1) {
        const s = smokePool.current[i];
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
        const size = (0.55 + p * 1.35) * (1 - p);
        scratchPos.set(s.x, s.y + p * 0.72, s.z);
        // 开场低机位贴近小火车轨道：烟团近相机时平滑隐退防白闪
        const nearFade = nearCameraFadeScale(
          scratchPos.distanceTo(state.camera.position),
          0.8,
          2.2,
        );
        scratchScale.setScalar(size * nearFade);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        smMesh.setMatrixAt(i, scratchMat);
      }
      smMesh.instanceMatrix.needsUpdate = true;
    }
  });

  const theme = TREE_THEMES[themeId];

  return (
    <group>
      {/* 双圈微缩金丝铁轨（开场即作为树底尺度参照锚点亮起） */}
      <mesh position={[0, TREE_BASE_Y - 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[TRAIN_RADIUS - 0.055, TRAIN_RADIUS - 0.03, 96]} />
        <meshBasicMaterial
          ref={trackMatRef}
          color={theme.ribbonGold}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, TREE_BASE_Y - 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[TRAIN_RADIUS + 0.03, TRAIN_RADIUS + 0.055, 96]} />
        <meshBasicMaterial
          ref={trackOuterMatRef}
          color={theme.ribbonGold}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <group ref={trainCarsGroupRef}>
        {[0, 1, 2, 3].map((idx) => (
          <group
            key={`train-car-${idx}`}
            ref={(el) => {
              carsRef.current[idx] = el;
            }}
          >
            {idx === 0 ? (
              /* 精致蒸汽机车头：圆筒锅炉 + 驾驶室 + 烟囱 + 金色轮毂 + 暖光头灯锥 */
              <>
                <mesh position={[0, 0.1, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.095, 0.095, 0.34, 14]} />
                  <meshPhysicalMaterial
                    color="#781A4E"
                    emissive={theme.foliageMid}
                    emissiveIntensity={0.35}
                    metalness={0.68}
                    roughness={0.22}
                    clearcoat={0.8}
                  />
                </mesh>
                <mesh position={[0, 0.14, -0.11]}>
                  <boxGeometry args={[0.21, 0.22, 0.18]} />
                  <meshPhysicalMaterial
                    color="#8E225C"
                    emissive={theme.foliageMid}
                    emissiveIntensity={0.32}
                    metalness={0.58}
                    roughness={0.24}
                  />
                </mesh>
                <mesh position={[0, 0.26, -0.11]}>
                  <boxGeometry args={[0.24, 0.028, 0.22]} />
                  <meshBasicMaterial color={theme.ribbonGold} toneMapped={false} />
                </mesh>
                <mesh position={[0, 0.16, -0.11]}>
                  <boxGeometry args={[0.22, 0.08, 0.1]} />
                  <meshBasicMaterial color="#FFF2BE" toneMapped={false} />
                </mesh>
                <mesh position={[0, 0.24, 0.15]}>
                  <cylinderGeometry args={[0.048, 0.032, 0.14, 10]} />
                  <meshStandardMaterial color="#FFE28C" metalness={0.85} roughness={0.18} />
                </mesh>
                <mesh position={[0, 0.1, 0.26]}>
                  <sphereGeometry args={[0.045, 10, 8]} />
                  <meshBasicMaterial
                    color={new THREE.Color('#FFF8D4').multiplyScalar(2.1)}
                    toneMapped={false}
                  />
                </mesh>
                {/* 柔和锥形车头探照光束 */}
                <mesh position={[0, 0.09, 0.56]} rotation={[-Math.PI / 2, 0, 0]}>
                  <coneGeometry args={[0.2, 0.62, 12, 1, true]} />
                  <meshBasicMaterial
                    color="#FFE8A8"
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
              /* 精致流光客车车厢：圆润拱顶 + 暖窗 + 金色饰条 */
              <>
                <mesh position={[0, 0.11, 0]}>
                  <boxGeometry args={[0.2, 0.17, 0.36]} />
                  <meshPhysicalMaterial
                    color="#962862"
                    emissive={theme.foliageMid}
                    emissiveIntensity={0.34}
                    metalness={0.58}
                    roughness={0.24}
                    clearcoat={0.75}
                  />
                </mesh>
                <mesh position={[0, 0.205, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.1, 0.1, 0.37, 10, 1, false, 0, Math.PI]} />
                  <meshStandardMaterial color="#FFE28C" metalness={0.82} roughness={0.2} />
                </mesh>
                <mesh position={[0, 0.12, 0]}>
                  <boxGeometry args={[0.21, 0.065, 0.25]} />
                  <meshBasicMaterial color="#FFF0B8" toneMapped={false} />
                </mesh>
              </>
            )}

            {/* 精致金色车轮 */}
            {[-0.1, 0.1].map((sideX) =>
              [-0.1, 0.1].map((zOff) => (
                <mesh
                  key={`wheel-${idx}-${sideX}-${zOff}`}
                  position={[sideX, 0.025, zOff]}
                  rotation={[0, Math.PI / 2, 0]}
                >
                  <torusGeometry args={[0.032, 0.01, 6, 12]} />
                  <meshStandardMaterial color="#FFE08A" metalness={0.88} roughness={0.18} />
                </mesh>
              )),
            )}
          </group>
        ))}

        <instancedMesh ref={smokeRef} args={[smokeGeo, smokeMat, SMOKE_COUNT]} frustumCulled={false} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 4. 可亲手点击「🏮 放灯」放飞的暖金许愿孔明灯                           */
/* ------------------------------------------------------------------ */

const LANTERN_POOL = 14;

interface LanternItem {
  active: boolean;
  age: number;
  baseAngle: number;
  baseRadius: number;
  y: number;
  riseSpeed: number;
  spinSpeed: number;
  phase: number;
  scale: number;
}

function FloatingSkyLanterns({ lanternToken }: { lanternToken: number }) {
  const refs = useRef<Array<THREE.Group | null>>([]);
  const lastTokenRef = useRef(lanternToken);
  const cursorRef = useRef(0);

  const items = useRef<LanternItem[]>(
    Array.from({ length: LANTERN_POOL }, (_, idx) => {
      const rand = createSeededRandom(55100 + idx * 71);
      return {
        active: false,
        age: 0,
        baseAngle: rand() * Math.PI * 2,
        baseRadius: 4.2,
        y: TREE_BASE_Y + 0.2,
        riseSpeed: 0.95,
        spinSpeed: 0.24,
        phase: rand() * Math.PI * 2,
        scale: 0.85,
      };
    }),
  );

  const shellGeo = useMemo(() => new THREE.CylinderGeometry(0.19, 0.12, 0.34, 12, 1, false), []);
  const shellMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFD28A',
        emissive: '#FF9E48',
        emissiveIntensity: 1.35,
        transparent: true,
        opacity: 0.88,
        roughness: 0.45,
        toneMapped: false,
      }),
    [],
  );
  const coreMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF6D0').multiplyScalar(1.8),
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      shellGeo.dispose();
      shellMat.dispose();
      coreMat.dispose();
    };
  }, [shellGeo, shellMat, coreMat]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (lanternToken !== lastTokenRef.current) {
      lastTokenRef.current = lanternToken;
      const slot = items.current[cursorRef.current];
      cursorRef.current = (cursorRef.current + 1) % LANTERN_POOL;
      slot.active = true;
      slot.age = 0;
      slot.baseAngle = Math.random() * Math.PI * 2;
      slot.baseRadius = 3.6 + Math.random() * 1.4;
      slot.y = TREE_BASE_Y + 0.15;
      slot.riseSpeed = 0.92 + Math.random() * 0.35;
      slot.spinSpeed = 0.22 + Math.random() * 0.14;
      slot.phase = Math.random() * Math.PI * 2;
      slot.scale = 0.56 + Math.random() * 0.18;
    }

    for (let i = 0; i < LANTERN_POOL; i += 1) {
      const it = items.current[i];
      const node = refs.current[i];
      if (!node) continue;

      if (!it.active) {
        node.visible = false;
        continue;
      }

      it.age += safeDt;
      it.y += it.riseSpeed * safeDt;
      if (it.y > 16.5) {
        it.active = false;
        node.visible = false;
        continue;
      }

      const angle = it.baseAngle + it.age * it.spinSpeed;
      const r = it.baseRadius + it.age * 0.24;
      const popIn = clamp01(it.age / 0.45);
      const fadeTop = 1 - clamp01((it.y - 13.5) / 3.0);

      node.visible = true;
      node.position.set(
        Math.cos(angle) * r + Math.sin(t * 0.8 + it.phase) * 0.22,
        it.y,
        Math.sin(angle) * r + Math.cos(t * 0.7 + it.phase) * 0.22,
      );
      node.rotation.z = Math.sin(t * 1.4 + it.phase) * 0.08;
      // 孔明灯升空可能掠过巡航机位：近相机平滑收缩隐退，防 HDR 灯芯贴脸白闪
      const nearFade = nearCameraFadeScale(
        node.position.distanceTo(state.camera.position),
        1.0,
        2.6,
      );
      node.scale.setScalar(Math.max(0.001, it.scale * popIn * fadeTop * nearFade));
    }
  });

  return (
    <group>
      {items.current.map((_, idx) => (
        <group
          key={`sky-lantern-${idx}`}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          visible={false}
        >
          <mesh geometry={shellGeo} material={shellMat} />
          <mesh position={[0, -0.08, 0]} material={coreMat}>
            <sphereGeometry args={[0.075, 8, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 5. 巨树尺度心理锚点：树底微小提灯旅人剪影 + 外围微缩暗雪松林剪影       */
/* ------------------------------------------------------------------ */

const MINI_PINE_COUNT = 20;

function PlazaScaleAnchors({
  elapsedRef,
  themeId,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: TreeThemeId;
  scatterRef: React.MutableRefObject<number>;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const lanternArmRef = useRef<THREE.Group>(null);
  const lanternGlowRef = useRef<THREE.Mesh>(null);
  const lowerPineRef = useRef<THREE.InstancedMesh>(null);
  const upperPineRef = useRef<THREE.InstancedMesh>(null);
  const capPineRef = useRef<THREE.InstancedMesh>(null);

  const lowerGeo = useMemo(() => new THREE.ConeGeometry(0.19, 0.44, 7), []);
  const upperGeo = useMemo(() => new THREE.ConeGeometry(0.135, 0.34, 7), []);
  const capGeo = useMemo(() => new THREE.ConeGeometry(0.085, 0.16, 7), []);

  const pineDarkMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#11162C',
        emissive: '#1D2548',
        emissiveIntensity: 0.32,
        roughness: 0.85,
        metalness: 0.08,
      }),
    [],
  );
  const pineFrostMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#B8C8EC',
        emissive: '#586A9C',
        emissiveIntensity: 0.25,
        roughness: 0.72,
        metalness: 0.05,
      }),
    [],
  );

  const pineConfigs = useMemo(() => {
    const rand = createSeededRandom(20271225);
    return Array.from({ length: MINI_PINE_COUNT }, (_, idx) => {
      // 刻意留出正前方观测通道（z > 0, |x| < 2.2）不遮挡镜头与提灯旅人
      const baseAngle = (idx / MINI_PINE_COUNT) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      const r = 5.65 + rand() * 4.2;
      let x = Math.cos(baseAngle) * r;
      let z = Math.sin(baseAngle) * r;
      if (z > 2.5 && Math.abs(x) < 2.6) {
        x += x >= 0 ? 2.4 : -2.4;
      }
      const scale = 0.72 + rand() * 0.68; // 总高约 0.45..0.82（不到巨树的 1/12！）
      return { x, z, scale, yaw: rand() * Math.PI * 2 };
    });
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < MINI_PINE_COUNT; i += 1) {
      const p = pineConfigs[i];
      if (lowerPineRef.current) {
        dummy.position.set(p.x, TREE_BASE_Y - 0.16 + 0.22 * p.scale, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        lowerPineRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (upperPineRef.current) {
        dummy.position.set(p.x, TREE_BASE_Y - 0.16 + 0.44 * p.scale, p.z);
        dummy.rotation.set(0, p.yaw + 0.4, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        upperPineRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (capPineRef.current) {
        dummy.position.set(p.x, TREE_BASE_Y - 0.16 + 0.58 * p.scale, p.z);
        dummy.rotation.set(0, p.yaw + 0.8, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        capPineRef.current.setMatrixAt(i, dummy.matrix);
      }
    }
    if (lowerPineRef.current) lowerPineRef.current.instanceMatrix.needsUpdate = true;
    if (upperPineRef.current) upperPineRef.current.instanceMatrix.needsUpdate = true;
    if (capPineRef.current) capPineRef.current.instanceMatrix.needsUpdate = true;
  }, [pineConfigs]);

  useEffect(() => {
    return () => {
      lowerGeo.dispose();
      upperGeo.dispose();
      capGeo.dispose();
      pineDarkMat.dispose();
      pineFrostMat.dispose();
    };
  }, [lowerGeo, upperGeo, capGeo, pineDarkMat, pineFrostMat]);

  useFrame((state) => {
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const scatter = scatterRef.current;

    if (rootRef.current) {
      const introFade = clamp01(t / 0.65);
      const vis = introFade * (1 - scatter * 0.94);
      rootRef.current.visible = vis > 0.02;
    }

    if (lanternArmRef.current) {
      lanternArmRef.current.rotation.z = Math.sin(ct * 1.9) * 0.08;
    }
    if (lanternGlowRef.current) {
      const s = 1 + Math.sin(ct * 3.8) * 0.14;
      lanternGlowRef.current.scale.setScalar(s);
    }
  });

  const theme = TREE_THEMES[themeId];
  const travelerX = 1.55;
  const travelerZ = 3.15;
  const faceTreeYaw = Math.atan2(-travelerX, -travelerZ);

  return (
    <group ref={rootRef}>
      {/* 极微小「树底仰望提灯旅人」（身高仅 0.30 单位 ≈ 巨树 1/32，瞬间赋予 30 米通天尺度震撼！） */}
      <group position={[travelerX, TREE_BASE_Y - 0.15, travelerZ]} rotation={[0, faceTreeYaw, 0]}>
        {/* 冬日风衣斗篷剪影 */}
        <mesh position={[0, 0.11, 0]}>
          <coneGeometry args={[0.062, 0.22, 10]} />
          <meshStandardMaterial color="#1A1830" emissive="#2B2446" emissiveIntensity={0.35} roughness={0.75} />
        </mesh>
        {/* 暖红/粉金围巾点缀 */}
        <mesh position={[0, 0.215, 0]}>
          <torusGeometry args={[0.032, 0.011, 6, 12]} />
          <meshStandardMaterial color={theme.foliageLight} emissive={theme.foliageMid} emissiveIntensity={0.45} />
        </mesh>
        {/* 仰望树顶的头部 */}
        <mesh position={[0, 0.26, -0.008]} rotation={[-0.45, 0, 0]}>
          <sphereGeometry args={[0.036, 10, 8]} />
          <meshStandardMaterial color="#FFE2D0" roughness={0.55} />
        </mesh>
        {/* 小绒帽 */}
        <mesh position={[0, 0.292, -0.018]} rotation={[-0.45, 0, 0]}>
          <coneGeometry args={[0.036, 0.06, 8]} />
          <meshStandardMaterial color={theme.foliageMid} emissive={theme.foliageMid} emissiveIntensity={0.3} />
        </mesh>
        {/* 轻举的暖金星光提灯 */}
        <group ref={lanternArmRef} position={[0.068, 0.185, 0.045]}>
          <mesh position={[0, -0.03, 0]}>
            <cylinderGeometry args={[0.004, 0.004, 0.06, 5]} />
            <meshBasicMaterial color="#FFE29C" />
          </mesh>
          <mesh position={[0, -0.062, 0]}>
            <sphereGeometry args={[0.022, 8, 6]} />
            <meshBasicMaterial color={new THREE.Color('#FFF3C4').multiplyScalar(2.2)} toneMapped={false} />
          </mesh>
          <mesh ref={lanternGlowRef} position={[0, -0.062, 0]}>
            <sphereGeometry args={[0.052, 8, 6]} />
            <meshBasicMaterial
              color="#FFC870"
              transparent
              opacity={0.36}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
        {/* 脚下暖金提灯微光光晕 */}
        <mesh position={[0.04, 0.006, 0.03]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.26, 18]} />
          <meshBasicMaterial
            color="#FFD58A"
            transparent
            opacity={0.22}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 外围广场一圈隐约微缩暗雪松林（不到巨树 1/12 高度，把圣诞树衬托如通天神树！） */}
      <instancedMesh
        ref={lowerPineRef}
        args={[lowerGeo, pineDarkMat, MINI_PINE_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={upperPineRef}
        args={[upperGeo, pineDarkMat, MINI_PINE_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={capPineRef}
        args={[capGeo, pineFrostMat, MINI_PINE_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}

export default function TreeBackdropWorld({
  elapsedRef,
  themeId,
  scatterRef,
  rippleToken,
  lanternToken,
  fireworkToken,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: TreeThemeId;
  scatterRef: React.MutableRefObject<number>;
  rippleToken: number;
  lanternToken: number;
  fireworkToken: number;
}) {
  return (
    <group>
      <IgnitionPulseRings
        elapsedRef={elapsedRef}
        themeId={themeId}
        rippleToken={rippleToken}
      />
      <SkyMeteors fireworkToken={fireworkToken} themeId={themeId} />
      <PlazaScaleAnchors
        elapsedRef={elapsedRef}
        themeId={themeId}
        scatterRef={scatterRef}
      />
      <BaseStarlightTrain
        elapsedRef={elapsedRef}
        themeId={themeId}
        scatterRef={scatterRef}
      />
      <FloatingSkyLanterns lanternToken={lanternToken} />
    </group>
  );
}
