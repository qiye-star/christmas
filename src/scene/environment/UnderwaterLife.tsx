/**
 * 果冻海中层秘境（spec §2.3 / §4.1）：-4.6 <= y < 0 的发光冰晶珊瑚、海藻、
 * 上升气泡、9 条环游发光光鱼，以及 5 只半透明脉冲发光水母。
 *
 * - 所有生态位置均由 `terrainHeightAt` 与 `blockSDF` 校验，确保悬浮在海床之上、
 *   圆角玻璃壁之内；
 * - 拖曳或轻触果冻海面时，读取 `seaRipple.ts` 的 `seaScatterSignal`，让距离波源
 *   `< 4.0` 单位的发光光鱼与水母加速四散避让，随后优雅游回原海域。
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { seaScatterSignal } from './seaRipple';
import {
  BLOCK_HALF,
  WATER_LEVEL,
  blockSDF,
  terrainHeightAt,
} from './seabedField';

const SCATTER_RADIUS = 4.0;

interface UnderwaterSpot {
  x: number;
  z: number;
  groundY: number;
  depth: number;
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function findUnderwaterSpots(count: number, seed: number): UnderwaterSpot[] {
  const random = createRandom(seed);
  const spots: UnderwaterSpot[] = [];
  let attempts = 0;

  while (spots.length < count && attempts < 6000) {
    attempts += 1;
    const x = (random() * 2 - 1) * (BLOCK_HALF - 1.8);
    const z = (random() * 2 - 1) * (BLOCK_HALF - 1.8);
    if (blockSDF(x, z, 1.1) > 0) {
      continue;
    }
    const groundY = terrainHeightAt(x, z);
    const depth = WATER_LEVEL - groundY;
    if (depth < 1.35 || depth > 3.0) {
      continue;
    }
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 1.05)) {
      continue;
    }
    spots.push({ x, z, groundY, depth });
  }

  return spots;
}

/* ------------------------------------------------------------------ */
/* 共用惊散动力学辅助                                                  */
/* ------------------------------------------------------------------ */

interface ScatterBody {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  velX: number;
  velY: number;
  velZ: number;
  panic: number;
  lastX: number;
  lastZ: number;
  initialized: boolean;
}

function createScatterBody(): ScatterBody {
  return {
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    velX: 0,
    velY: 0,
    velZ: 0,
    panic: 0,
    lastX: 0,
    lastZ: 0,
    initialized: false,
  };
}

function applyScatterImpulse(
  body: ScatterBody,
  curX: number,
  curZ: number,
  sourceX: number,
  sourceZ: number,
  strength: number,
  phase: number,
  maxHorizontalImpulse: number,
  verticalDive: number,
): void {
  const dx = curX - sourceX;
  const dz = curZ - sourceZ;
  const dist = Math.hypot(dx, dz);
  if (dist >= SCATTER_RADIUS) {
    return;
  }

  const prox = 1 - dist / SCATTER_RADIUS;
  const dirX = dist > 0.05 ? dx / dist : Math.cos(phase);
  const dirZ = dist > 0.05 ? dz / dist : Math.sin(phase);
  const boost = prox * THREE.MathUtils.clamp(0.55 + strength * 0.78, 0.5, 1.65);

  body.velX += dirX * maxHorizontalImpulse * boost;
  body.velZ += dirZ * maxHorizontalImpulse * boost;
  body.velY -= verticalDive * boost;
  body.panic = Math.min(1, Math.max(body.panic, 0.45 + 0.55 * prox));
}

function stepScatterBody(
  body: ScatterBody,
  baseX: number,
  baseZ: number,
  safeDelta: number,
  dragRate: number,
  panicDecayRate: number,
  minClearDepth: number,
): { x: number; z: number } {
  body.panic = THREE.MathUtils.damp(body.panic, 0, panicDecayRate, safeDelta);

  body.offsetX += body.velX * safeDelta;
  body.offsetY += body.velY * safeDelta;
  body.offsetZ += body.velZ * safeDelta;

  const drag = Math.exp(-dragRate * safeDelta);
  body.velX *= drag;
  body.velY *= drag;
  body.velZ *= drag;

  const returnRate = THREE.MathUtils.lerp(1.35, 0.35, body.panic);
  body.offsetX = THREE.MathUtils.damp(body.offsetX, 0, returnRate, safeDelta);
  body.offsetY = THREE.MathUtils.damp(body.offsetY, 0, returnRate * 1.25, safeDelta);
  body.offsetZ = THREE.MathUtils.damp(body.offsetZ, 0, returnRate, safeDelta);

  let x = baseX + body.offsetX;
  let z = baseZ + body.offsetZ;

  // 防止被水波惊散时穿出圆角玻璃壁或搁浅到岛坡上
  if (blockSDF(x, z, 0.72) > 0 || terrainHeightAt(x, z) > WATER_LEVEL - minClearDepth) {
    body.offsetX *= 0.76;
    body.offsetZ *= 0.76;
    body.velX *= -0.35;
    body.velZ *= -0.35;
    x = baseX + body.offsetX;
    z = baseZ + body.offsetZ;
  }

  return { x, z };
}

/* ------------------------------------------------------------------ */
/* 发光冰晶珊瑚                                                        */
/* ------------------------------------------------------------------ */

const CORAL_COLORS = ['#7BF5DD', '#FF9FD6', '#FFD875', '#9EFFEB', '#B99CFF'];

function CoralReef() {
  const random = useMemo(() => createRandom(20270101), []);
  const spots = useMemo(() => findUnderwaterSpots(26, 314159), []);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const instances = useMemo(() => {
    const result: Array<{
      position: [number, number, number];
      quaternion: THREE.Quaternion;
      scale: THREE.Vector3;
      color: THREE.Color;
    }> = [];

    for (const spot of spots) {
      const clusterCount = 3 + Math.floor(random() * 3);
      for (let index = 0; index < clusterCount; index += 1) {
        const angle = random() * Math.PI * 2;
        const radius = random() * 0.42;
        const scale = new THREE.Vector3(
          0.55 + random() * 0.55,
          0.6 + random() * 0.65,
          0.55 + random() * 0.55,
        );
        const quaternion = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            (random() - 0.5) * 0.55,
            random() * Math.PI * 2,
            (random() - 0.5) * 0.55,
          ),
        );
        result.push({
          position: [
            spot.x + Math.cos(angle) * radius,
            spot.groundY + 0.05,
            spot.z + Math.sin(angle) * radius,
          ],
          quaternion,
          scale,
          color: new THREE.Color(CORAL_COLORS[Math.floor(random() * CORAL_COLORS.length)]),
        });
      }
    }

    return result;
  }, [random, spots]);

  const geometry = useMemo(() => {
    const coral = new THREE.ConeGeometry(0.2, 0.92, 5, 2);
    coral.translate(0, 0.46, 0);
    return coral;
  }, []);

  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.18,
        metalness: 0.04,
        transparent: true,
        opacity: 0.82,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        emissive: '#256A7E',
        emissiveIntensity: 0.42,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }
    const matrix = new THREE.Matrix4();
    instances.forEach((instance, index) => {
      matrix.compose(
        new THREE.Vector3(...instance.position),
        instance.quaternion,
        instance.scale,
      );
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, instance.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [instances]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, instances.length]}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 海藻                                                                */
/* ------------------------------------------------------------------ */

function KelpForest() {
  const spots = useMemo(() => findUnderwaterSpots(14, 271828), []);
  const groups = useRef<Array<THREE.Group | null>>([]);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#2F8A79',
        emissive: '#0E4A44',
        emissiveIntensity: 0.5,
        roughness: 0.72,
        metalness: 0.02,
        transparent: true,
        opacity: 0.86,
      }),
    [],
  );

  const blades = useMemo(() => {
    const random = createRandom(1618033);
    return spots.map(() => {
      const height = 0.85 + random() * 0.55;
      return Array.from({ length: 3 }, (_, index) => {
        const angle = (index / 3) * Math.PI * 2 + random() * 0.7;
        const lean = 0.14 + random() * 0.2;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(
            Math.cos(angle) * lean * 0.4,
            height * 0.36,
            Math.sin(angle) * lean * 0.4,
          ),
          new THREE.Vector3(
            Math.cos(angle) * lean,
            height * 0.72,
            Math.sin(angle) * lean,
          ),
          new THREE.Vector3(
            Math.cos(angle) * lean * 1.35,
            height,
            Math.sin(angle) * lean * 1.35,
          ),
        ]);
        return new THREE.TubeGeometry(curve, 10, 0.032, 5, false);
      });
    });
  }, [spots]);

  useEffect(() => {
    return () => {
      material.dispose();
      blades.forEach((group) => group.forEach((geo) => geo.dispose()));
    };
  }, [material, blades]);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    groups.current.forEach((group, index) => {
      if (!group) {
        return;
      }
      group.rotation.z = Math.sin(elapsed * 0.8 + index * 1.3) * 0.085;
      group.rotation.x = Math.cos(elapsed * 0.65 + index * 0.9) * 0.06;
    });
  });

  return (
    <group>
      {spots.map((spot, spotIndex) => (
        <group
          key={`kelp-${spotIndex}`}
          position={[spot.x, spot.groundY + 0.02, spot.z]}
          ref={(node) => {
            groups.current[spotIndex] = node;
          }}
        >
          {blades[spotIndex].map((geometry, bladeIndex) => (
            <mesh
              key={`kelp-blade-${spotIndex}-${bladeIndex}`}
              geometry={geometry}
              material={material}
              renderOrder={2}
            />
          ))}
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 上升气泡                                                            */
/* ------------------------------------------------------------------ */

const BUBBLE_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aGold;
  varying float vTwinkle;
  varying float vGold;

  void main() {
    vec3 p = position;
    float rise = mod(p.y + uTime * aSpeed + 3.4, 3.5);
    p.y = -3.4 + rise;
    p.x += sin(uTime * 0.9 + aPhase * 2.4) * 0.09;
    p.z += cos(uTime * 0.7 + aPhase * 1.8) * 0.09;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * (92.0 / max(0.1, -mvPosition.z)), 1.0, 14.0);
    gl_Position = projectionMatrix * mvPosition;
    vTwinkle = 0.45 + 0.55 * sin(uTime * 1.6 + aPhase * 3.0);
    vGold = aGold;
  }
`;

const BUBBLE_FRAGMENT = /* glsl */ `
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;
  varying float vTwinkle;
  varying float vGold;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered) * 2.0;
    if (distanceToCenter > 1.0) discard;
    float ring = smoothstep(1.0, 0.72, distanceToCenter) * smoothstep(0.38, 0.72, distanceToCenter);
    float core = smoothstep(1.0, 0.0, distanceToCenter);
    vec3 color = mix(uCoolColor, uWarmColor, vGold);
    gl_FragColor = vec4(color, core * 0.12 + ring * 0.42 * vTwinkle);
    #include <colorspace_fragment>
  }
`;

function JellyBubbles() {
  const geometry = useMemo(() => {
    const random = createRandom(900913);
    const count = 170;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    const gold = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * (BLOCK_HALF - 2.2);
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = -0.2 - random() * 3.0;
      positions[index * 3 + 2] = Math.sin(angle) * radius;
      phases[index] = random() * Math.PI * 2;
      speeds[index] = 0.18 + random() * 0.32;
      sizes[index] = 0.9 + random() * 2.2;
      gold[index] = random() > 0.8 ? 1 : 0;
    }

    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    buffer.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    buffer.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    buffer.setAttribute('aGold', new THREE.BufferAttribute(gold, 1));
    return buffer;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCoolColor: { value: new THREE.Color('#B8FFF0') },
      uWarmColor: { value: new THREE.Color('#FFD875') },
    }),
    [],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: BUBBLE_VERTEX,
        fragmentShader: BUBBLE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [uniforms],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <points
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 迷你发光光鱼（受水面扰动惊散避让）                                   */
/* ------------------------------------------------------------------ */

interface FishSchool {
  centerX: number;
  centerZ: number;
  radius: number;
  count: number;
  speed: number;
  phase: number;
  color: string;
}

const FISH_SCHOOLS: FishSchool[] = [
  { centerX: 9.3, centerZ: -8.4, radius: 2.6, count: 3, speed: 0.24, phase: 0.2, color: '#7BF5DD' },
  { centerX: -9.6, centerZ: 6.8, radius: 2.1, count: 2, speed: 0.2, phase: 2.4, color: '#FFD875' },
  { centerX: 10.4, centerZ: 9.8, radius: 1.5, count: 2, speed: 0.28, phase: 4.1, color: '#FF9FD6' },
  { centerX: -9.6, centerZ: -8.8, radius: 1.5, count: 2, speed: 0.22, phase: 5.3, color: '#B99CFF' },
];

interface FishRuntime {
  group: THREE.Group | null;
  tail: THREE.Mesh | null;
  school: FishSchool;
  angleOffset: number;
  depth: number;
  scale: number;
  phase: number;
  scatter: ScatterBody;
}

function GlowFish() {
  const runtime = useRef<FishRuntime[]>([]);
  const lastSeqRef = useRef(seaScatterSignal.current.seq);

  const bodyGeometry = useMemo(() => {
    const geometry = new THREE.CapsuleGeometry(0.085, 0.16, 4, 8);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }, []);
  const tailGeometry = useMemo(() => {
    const geometry = new THREE.ConeGeometry(0.09, 0.18, 4);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }, []);
  const dorsalGeometry = useMemo(() => {
    const geometry = new THREE.ConeGeometry(0.05, 0.13, 3);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }, []);

  useEffect(() => {
    return () => {
      bodyGeometry.dispose();
      tailGeometry.dispose();
      dorsalGeometry.dispose();
    };
  }, [bodyGeometry, tailGeometry, dorsalGeometry]);

  const fishes = useMemo(() => {
    const list: FishRuntime[] = [];
    FISH_SCHOOLS.forEach((school, schoolIndex) => {
      for (let index = 0; index < school.count; index += 1) {
        list.push({
          group: null,
          tail: null,
          school,
          angleOffset: (index / school.count) * Math.PI * 2 + school.phase,
          depth: 0.62 + ((index + schoolIndex) % 3) * 0.22,
          scale: 0.9 + ((index * 7 + schoolIndex * 3) % 4) * 0.12,
          phase: index * 1.9 + schoolIndex,
          scatter: createScatterBody(),
        });
      }
    });
    return list;
  }, []);

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.05);
    const signal = seaScatterSignal.current;
    const hasNewImpulse = signal.seq !== lastSeqRef.current;
    if (hasNewImpulse) {
      lastSeqRef.current = signal.seq;
    }

    runtime.current.forEach((fish) => {
      if (!fish.group) {
        return;
      }

      const angle = fish.angleOffset + elapsed * fish.school.speed;
      const baseX = fish.school.centerX + Math.cos(angle) * fish.school.radius;
      const baseZ = fish.school.centerZ + Math.sin(angle) * fish.school.radius;

      if (!fish.scatter.initialized) {
        fish.scatter.lastX = baseX;
        fish.scatter.lastZ = baseZ;
        fish.scatter.initialized = true;
      }

      if (hasNewImpulse) {
        applyScatterImpulse(
          fish.scatter,
          fish.scatter.lastX,
          fish.scatter.lastZ,
          signal.x,
          signal.z,
          signal.strength,
          fish.phase,
          4.4,
          0.55,
        );
      }

      const pos = stepScatterBody(
        fish.scatter,
        baseX,
        baseZ,
        safeDelta,
        3.1,
        1.05,
        0.48,
      );

      const ground = terrainHeightAt(pos.x, pos.z);
      const targetY =
        Math.max(ground + 0.48, WATER_LEVEL - fish.depth + fish.scatter.offsetY);
      const y = Math.min(WATER_LEVEL - 0.22, targetY);
      fish.group.position.set(
        pos.x,
        y + Math.sin(elapsed * 1.6 + fish.phase) * 0.05,
        pos.z,
      );

      // 朝向瞬时合成速度方向（正常环游切线 + 受惊飞窜方向）
      const vx =
        safeDelta > 0.0001
          ? (pos.x - fish.scatter.lastX) / safeDelta
          : -Math.sin(angle) * fish.school.speed;
      const vz =
        safeDelta > 0.0001
          ? (pos.z - fish.scatter.lastZ) / safeDelta
          : Math.cos(angle) * fish.school.speed;
      if (Math.hypot(vx, vz) > 0.01) {
        const desiredYaw = Math.atan2(vx, vz);
        let diff = desiredYaw - fish.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        fish.group.rotation.y += diff * Math.min(1, safeDelta * (8 + fish.scatter.panic * 10));
      }

      fish.scatter.lastX = pos.x;
      fish.scatter.lastZ = pos.z;

      if (fish.tail) {
        const tailFreq = 7.5 + fish.scatter.panic * 14.0;
        const tailAmp = 0.55 + fish.scatter.panic * 0.35;
        fish.tail.rotation.y = Math.sin(elapsed * tailFreq + fish.phase) * tailAmp;
      }
    });
  });

  return (
    <group>
      {fishes.map((fish, index) => (
        <group
          key={`fish-${index}`}
          ref={(node) => {
            fish.group = node;
            runtime.current[index] = fish;
          }}
          scale={fish.scale}
          renderOrder={2}
        >
          <mesh geometry={bodyGeometry} renderOrder={2}>
            <meshStandardMaterial
              color={fish.school.color}
              emissive={fish.school.color}
              emissiveIntensity={0.95}
              roughness={0.32}
              metalness={0.15}
              toneMapped={false}
            />
          </mesh>
          <mesh
            geometry={tailGeometry}
            position={[0, 0, -0.19]}
            ref={(node) => {
              fish.tail = node;
            }}
          >
            <meshStandardMaterial
              color={fish.school.color}
              emissive={fish.school.color}
              emissiveIntensity={0.7}
              transparent
              opacity={0.82}
              roughness={0.4}
              toneMapped={false}
            />
          </mesh>
          <mesh geometry={dorsalGeometry} position={[0, 0.09, -0.02]}>
            <meshStandardMaterial
              color={fish.school.color}
              emissive={fish.school.color}
              emissiveIntensity={0.6}
              transparent
              opacity={0.7}
              roughness={0.45}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0.07, 0.025, 0.1]}>
            <sphereGeometry args={[0.014, 6, 5]} />
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 半透明脉冲发光水母（MeshPhysicalMaterial 伞帽 + 摆动触须 + 惊散）   */
/* ------------------------------------------------------------------ */

interface JellyfishConfig {
  centerX: number;
  centerZ: number;
  driftRadius: number;
  depth: number;
  scale: number;
  speed: number;
  phase: number;
  color: string;
  coreColor: string;
}

const JELLYFISH_CONFIGS: JellyfishConfig[] = [
  {
    centerX: -8.6,
    centerZ: 7.4,
    driftRadius: 1.15,
    depth: 1.35,
    scale: 1.05,
    speed: 0.14,
    phase: 0.4,
    color: '#FF9FD6',
    coreColor: '#FFE5F4',
  },
  {
    centerX: 8.8,
    centerZ: -7.5,
    driftRadius: 1.25,
    depth: 1.45,
    scale: 1.12,
    speed: 0.12,
    phase: 1.9,
    color: '#7BF5DD',
    coreColor: '#B8FFF0',
  },
  {
    centerX: 10.2,
    centerZ: 2.8,
    driftRadius: 0.95,
    depth: 1.2,
    scale: 0.92,
    speed: 0.16,
    phase: 3.1,
    color: '#FFD875',
    coreColor: '#FFF3BA',
  },
  {
    centerX: 9.8,
    centerZ: 9.2,
    driftRadius: 1.0,
    depth: 1.4,
    scale: 0.98,
    speed: 0.13,
    phase: 4.4,
    color: '#B99CFF',
    coreColor: '#E4D4FF',
  },
  {
    centerX: -9.4,
    centerZ: -8.2,
    driftRadius: 1.1,
    depth: 1.38,
    scale: 1.02,
    speed: 0.15,
    phase: 5.7,
    color: '#8CE8FF',
    coreColor: '#D6FAFF',
  },
];

interface JellyfishRuntime {
  config: JellyfishConfig;
  group: THREE.Group | null;
  bellGroup: THREE.Group | null;
  tentacles: Array<THREE.Group | null>;
  bellMaterial: THREE.MeshPhysicalMaterial;
  coreMaterial: THREE.MeshBasicMaterial;
  tentacleMaterial: THREE.MeshStandardMaterial;
  pulsePhase: number;
  scatter: ScatterBody;
}

function GlowJellyfish() {
  const lastSeqRef = useRef(seaScatterSignal.current.seq);

  const domeGeometry = useMemo(
    () => new THREE.SphereGeometry(0.28, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
    [],
  );
  const coreGeometry = useMemo(() => {
    const geometry = new THREE.SphereGeometry(0.115, 12, 10);
    geometry.scale(1, 0.72, 1);
    return geometry;
  }, []);
  const rimGeometry = useMemo(() => {
    const geometry = new THREE.TorusGeometry(0.262, 0.018, 8, 28);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }, []);

  const tentacleGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.035, -0.18, 0.02),
      new THREE.Vector3(-0.03, -0.38, -0.025),
      new THREE.Vector3(0.025, -0.58, 0.015),
    ]);
    return new THREE.TubeGeometry(curve, 12, 0.014, 5, false);
  }, []);

  const oralArmGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.025, -0.16, 0.025),
      new THREE.Vector3(0.025, -0.34, -0.02),
      new THREE.Vector3(-0.015, -0.48, 0.01),
    ]);
    return new THREE.TubeGeometry(curve, 10, 0.021, 5, false);
  }, []);

  const jellies = useMemo<JellyfishRuntime[]>(() => {
    return JELLYFISH_CONFIGS.map((config) => {
      const bellMaterial = new THREE.MeshPhysicalMaterial({
        color: config.color,
        emissive: new THREE.Color(config.color),
        emissiveIntensity: 0.58,
        roughness: 0.12,
        metalness: 0.02,
        transparent: true,
        opacity: 0.64,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        iridescence: 0.55,
        iridescenceIOR: 1.32,
        sheen: 0.75,
        sheenColor: new THREE.Color(config.coreColor),
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const coreMaterial = new THREE.MeshBasicMaterial({
        color: new THREE.Color(config.coreColor).multiplyScalar(1.22),
        transparent: true,
        opacity: 0.85,
        toneMapped: false,
      });

      const tentacleMaterial = new THREE.MeshStandardMaterial({
        color: config.color,
        emissive: config.color,
        emissiveIntensity: 0.75,
        roughness: 0.35,
        transparent: true,
        opacity: 0.64,
        toneMapped: false,
      });

      return {
        config,
        group: null,
        bellGroup: null,
        tentacles: [],
        bellMaterial,
        coreMaterial,
        tentacleMaterial,
        pulsePhase: config.phase,
        scatter: createScatterBody(),
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      domeGeometry.dispose();
      coreGeometry.dispose();
      rimGeometry.dispose();
      tentacleGeometry.dispose();
      oralArmGeometry.dispose();
      jellies.forEach((jelly) => {
        jelly.bellMaterial.dispose();
        jelly.coreMaterial.dispose();
        jelly.tentacleMaterial.dispose();
      });
    };
  }, [
    domeGeometry,
    coreGeometry,
    rimGeometry,
    tentacleGeometry,
    oralArmGeometry,
    jellies,
  ]);

  const tentacleAnchors = useMemo(
    () =>
      Array.from({ length: 6 }, (_, index) => {
        const angle = (index / 6) * Math.PI * 2;
        return {
          x: Math.cos(angle) * 0.16,
          z: Math.sin(angle) * 0.16,
          angle,
        };
      }),
    [],
  );

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.05);
    const signal = seaScatterSignal.current;
    const hasNewImpulse = signal.seq !== lastSeqRef.current;
    if (hasNewImpulse) {
      lastSeqRef.current = signal.seq;
    }

    jellies.forEach((jelly, jellyIdx) => {
      if (!jelly.group) {
        return;
      }

      const { config, scatter } = jelly;
      const driftAngle = config.phase + elapsed * config.speed;
      const baseX = config.centerX + Math.cos(driftAngle) * config.driftRadius;
      const baseZ = config.centerZ + Math.sin(driftAngle * 0.85) * config.driftRadius;

      if (!scatter.initialized) {
        scatter.lastX = baseX;
        scatter.lastZ = baseZ;
        scatter.initialized = true;
      }

      if (hasNewImpulse) {
        applyScatterImpulse(
          scatter,
          scatter.lastX,
          scatter.lastZ,
          signal.x,
          signal.z,
          signal.strength,
          config.phase,
          2.6,
          0.38,
        );
      }

      const pos = stepScatterBody(
        scatter,
        baseX,
        baseZ,
        safeDelta,
        2.3,
        0.9,
        0.65,
      );

      jelly.pulsePhase += safeDelta * (2.2 + scatter.panic * 4.4);
      const pulse = Math.sin(jelly.pulsePhase);
      const pulseGlow = 0.5 + 0.5 * pulse;

      const ground = terrainHeightAt(pos.x, pos.z);
      const floatBob = Math.sin(jelly.pulsePhase - 0.65) * 0.095;
      const desiredY = WATER_LEVEL - config.depth + scatter.offsetY + floatBob;
      const y = THREE.MathUtils.clamp(desiredY, ground + 0.68, WATER_LEVEL - 0.44);

      jelly.group.position.set(pos.x, y, pos.z);

      // 朝游动/避让方向柔和倾斜伞帽
      const vx = safeDelta > 0.0001 ? (pos.x - scatter.lastX) / safeDelta : 0;
      const vz = safeDelta > 0.0001 ? (pos.z - scatter.lastZ) / safeDelta : 0;
      const tiltZ = THREE.MathUtils.clamp(-vx * 0.14, -0.35, 0.35);
      const tiltX = THREE.MathUtils.clamp(vz * 0.14, -0.35, 0.35);
      jelly.group.rotation.z = THREE.MathUtils.damp(jelly.group.rotation.z, tiltZ, 4.5, safeDelta);
      jelly.group.rotation.x = THREE.MathUtils.damp(jelly.group.rotation.x, tiltX, 4.5, safeDelta);
      jelly.group.rotation.y = elapsed * 0.18 + jellyIdx * 1.1;

      scatter.lastX = pos.x;
      scatter.lastZ = pos.z;

      if (jelly.bellGroup) {
        const scaleXZ = 1 - 0.14 * pulse;
        const scaleY = 1 + 0.19 * pulse;
        jelly.bellGroup.scale.set(scaleXZ, scaleY, scaleXZ);
      }

      jelly.bellMaterial.emissiveIntensity =
        0.48 + pulseGlow * 0.45 + scatter.panic * 0.55;
      jelly.coreMaterial.opacity = 0.72 + pulseGlow * 0.22;
      jelly.tentacleMaterial.emissiveIntensity =
        0.55 + pulseGlow * 0.4 + scatter.panic * 0.5;

      const tentacleSpeed = 2.6 + scatter.panic * 5.0;
      const tentacleAmp = 0.16 + scatter.panic * 0.22;
      jelly.tentacles.forEach((node, tentacleIndex) => {
        if (!node) {
          return;
        }
        const tPhase = elapsed * tentacleSpeed + tentacleIndex * 1.05 + config.phase;
        node.rotation.x = Math.sin(tPhase) * tentacleAmp + pulse * 0.08;
        node.rotation.z = Math.cos(tPhase * 0.85) * tentacleAmp;
      });
    });
  });

  return (
    <group>
      {jellies.map((jelly, jellyIndex) => (
        <group
          key={`jellyfish-${jellyIndex}`}
          ref={(node) => {
            jelly.group = node;
          }}
          scale={jelly.config.scale}
          renderOrder={2}
        >
          <group
            ref={(node) => {
              jelly.bellGroup = node;
            }}
          >
            <mesh
              geometry={domeGeometry}
              material={jelly.bellMaterial}
              position={[0, -0.05, 0]}
              renderOrder={2}
            />
            <mesh
              geometry={rimGeometry}
              material={jelly.tentacleMaterial}
              position={[0, -0.045, 0]}
              renderOrder={2}
            />
            <mesh
              geometry={coreGeometry}
              material={jelly.coreMaterial}
              position={[0, 0.055, 0]}
              renderOrder={2}
            />
          </group>

          {tentacleAnchors.map((anchor, tentacleIndex) => (
            <group
              key={`jelly-tentacle-${jellyIndex}-${tentacleIndex}`}
              position={[anchor.x, -0.04, anchor.z]}
              rotation={[0, anchor.angle, 0]}
              ref={(node) => {
                jelly.tentacles[tentacleIndex] = node;
              }}
            >
              <mesh
                geometry={tentacleGeometry}
                material={jelly.tentacleMaterial}
                renderOrder={2}
              />
            </group>
          ))}

          {[-1, 1].map((side, oralIndex) => (
            <group
              key={`jelly-oral-${jellyIndex}-${oralIndex}`}
              position={[side * 0.045, -0.02, 0]}
              ref={(node) => {
                jelly.tentacles[6 + oralIndex] = node;
              }}
            >
              <mesh
                geometry={oralArmGeometry}
                material={jelly.tentacleMaterial}
                renderOrder={2}
              />
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

export default function UnderwaterLife() {
  return (
    <group>
      <CoralReef />
      <KelpForest />
      <JellyBubbles />
      <GlowFish />
      <GlowJellyfish />
    </group>
  );
}
