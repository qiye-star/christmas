/**
 * 圣诞树剧场纯黑星夜空间微生态（已移除极光、雪山、弯月与冰湖背景，保留极致纯净深空反差）：
 *
 * - 保留纯黑深空中的偶发/许愿 6 颗流星雨（`SkyMeteors`）；
 * - 保留树底绕轨发光微缩星光小火车（`BaseStarlightTrain`）；
 * - 保留可亲手点击「🏮 放灯」放飞的暖金许愿孔明灯（`FloatingSkyLanterns`）；
 * - 保留开场 0.0–1.5s 树底纯光环破空点火涟漪（`IgnitionRing`）。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TREE_THEMES } from './treeTheaterStore';
import type { TreeThemeId } from './treeTheaterStore';

const TREE_BASE_Y = -3.25;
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

  useFrame((_, delta) => {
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
      mesh.scale.setScalar(0.35 + easeOutCubic(p) * 5.2);
      mat.color.set(k === 0 ? theme.ribbonGold : theme.ribbonAccent).multiplyScalar(1.5);
      mat.opacity = (1 - easeOutCubic(p)) * (0.85 - k * 0.16);
    }

    if (tapRingRef.current) {
      if (tapAgeRef.current < 0) {
        tapRingRef.current.visible = false;
      } else {
        const p = tapAgeRef.current / 1.5;
        tapRingRef.current.visible = true;
        tapRingRef.current.scale.setScalar(0.6 + easeOutCubic(p) * 6.0);
        tapRingMat.color.set(theme.ribbonGold).multiplyScalar(1.4);
        tapRingMat.opacity = (1 - easeOutCubic(p)) * 0.65;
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

  useFrame((_, delta) => {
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
      scratchScale.set(fade * 0.85, 0.6 + fade * 0.8, fade * 0.85);
      scratchMat.compose(scratchPos, quat, scratchScale);
      mesh.setMatrixAt(i, scratchMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={meshRef} args={[geo, mat, METEOR_POOL]} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ */
/* 3. 树底绕轨发光微缩星光小火车（车头灯 + 3 节车厢 + 粉金星尘烟圈）       */
/* ------------------------------------------------------------------ */

const TRAIN_RADIUS = 3.58;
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
  const rootRef = useRef<THREE.Group>(null);
  const carsRef = useRef<Array<THREE.Group | null>>([]);
  const smokeRef = useRef<THREE.InstancedMesh>(null);

  const smokeGeo = useMemo(() => new THREE.SphereGeometry(0.055, 8, 6), []);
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
    const showP = clamp01((t - 5.8) / 1.4);
    const scatter = scatterRef.current;
    const visScale = easeOutBack(showP) * (1 - scatter * 0.92);

    if (rootRef.current) {
      rootRef.current.visible = visScale > 0.02;
      rootRef.current.scale.setScalar(Math.max(0.001, visScale));
    }
    if (visScale <= 0.02) return;

    const headAngle = state.clock.elapsedTime * 0.28;
    const spacings = [0, -0.175, -0.34, -0.505];

    for (let i = 0; i < spacings.length; i += 1) {
      const car = carsRef.current[i];
      if (!car) continue;
      const a = headAngle + spacings[i];
      car.position.set(Math.cos(a) * TRAIN_RADIUS, TREE_BASE_Y - 0.06, Math.sin(a) * TRAIN_RADIUS);
      car.rotation.y = -a;
    }

    smokeTimerRef.current -= safeDt;
    if (smokeTimerRef.current <= 0) {
      smokeTimerRef.current = 0.14;
      const slot = smokePool.current[smokeCursorRef.current];
      smokeCursorRef.current = (smokeCursorRef.current + 1) % SMOKE_COUNT;
      slot.active = true;
      slot.age = 0;
      slot.life = 1.45;
      slot.x = Math.cos(headAngle + 0.03) * TRAIN_RADIUS;
      slot.y = TREE_BASE_Y + 0.25;
      slot.z = Math.sin(headAngle + 0.03) * TRAIN_RADIUS;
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
        scratchScale.setScalar(size);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        smMesh.setMatrixAt(i, scratchMat);
      }
      smMesh.instanceMatrix.needsUpdate = true;
    }
  });

  const theme = TREE_THEMES[themeId];

  return (
    <group ref={rootRef}>
      <mesh position={[0, TREE_BASE_Y - 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[TRAIN_RADIUS - 0.04, TRAIN_RADIUS + 0.04, 96]} />
        <meshBasicMaterial
          color={theme.ribbonGold}
          transparent
          opacity={0.42}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {[0, 1, 2, 3].map((idx) => (
        <group
          key={`train-car-${idx}`}
          ref={(el) => {
            carsRef.current[idx] = el;
          }}
        >
          <mesh position={[0, 0.07, 0]}>
            <boxGeometry args={[0.2, 0.16, idx === 0 ? 0.44 : 0.36]} />
            <meshStandardMaterial
              color={idx === 0 ? '#781D4E' : '#962862'}
              emissive={theme.foliageMid}
              emissiveIntensity={0.35}
              metalness={0.55}
              roughness={0.25}
            />
          </mesh>
          <mesh position={[0, 0.165, 0]}>
            <boxGeometry args={[0.22, 0.028, idx === 0 ? 0.46 : 0.38]} />
            <meshBasicMaterial color={theme.ribbonGold} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <boxGeometry args={[0.21, 0.06, idx === 0 ? 0.2 : 0.24]} />
            <meshBasicMaterial color="#FFF0B8" toneMapped={false} />
          </mesh>
          {idx === 0 ? (
            <>
              <mesh position={[0, 0.22, 0.12]}>
                <cylinderGeometry args={[0.042, 0.032, 0.14, 8]} />
                <meshStandardMaterial color="#FFE08A" metalness={0.8} roughness={0.2} />
              </mesh>
              <mesh position={[0, 0.08, 0.24]}>
                <sphereGeometry args={[0.042, 8, 6]} />
                <meshBasicMaterial
                  color={new THREE.Color('#FFF8D0').multiplyScalar(2.0)}
                  toneMapped={false}
                />
              </mesh>
            </>
          ) : null}
        </group>
      ))}

      <instancedMesh ref={smokeRef} args={[smokeGeo, smokeMat, SMOKE_COUNT]} frustumCulled={false} />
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
      slot.baseRadius = 3.8 + Math.random() * 1.4;
      slot.y = TREE_BASE_Y + 0.2;
      slot.riseSpeed = 0.88 + Math.random() * 0.35;
      slot.spinSpeed = 0.22 + Math.random() * 0.14;
      slot.phase = Math.random() * Math.PI * 2;
      slot.scale = 0.82 + Math.random() * 0.24;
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
      if (it.y > 14.5) {
        it.active = false;
        node.visible = false;
        continue;
      }

      const angle = it.baseAngle + it.age * it.spinSpeed;
      const r = it.baseRadius + it.age * 0.24;
      const popIn = clamp01(it.age / 0.45);
      const fadeTop = 1 - clamp01((it.y - 11.5) / 3.0);

      node.visible = true;
      node.position.set(
        Math.cos(angle) * r + Math.sin(t * 0.8 + it.phase) * 0.22,
        it.y,
        Math.sin(angle) * r + Math.cos(t * 0.7 + it.phase) * 0.22,
      );
      node.rotation.z = Math.sin(t * 1.4 + it.phase) * 0.08;
      node.scale.setScalar(Math.max(0.001, it.scale * popIn * fadeTop));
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
      <BaseStarlightTrain
        elapsedRef={elapsedRef}
        themeId={themeId}
        scatterRef={scatterRef}
      />
      <FloatingSkyLanterns lanternToken={lanternToken} />
    </group>
  );
}
