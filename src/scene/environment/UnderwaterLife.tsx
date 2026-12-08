/**
 * 果冻海中层秘境（spec §2.3）：-4.6 <= y < 0 的发光冰晶珊瑚、海藻、
 * 上升气泡与 9 条沿海床缓坡环绕游动的迷你光鱼。
 *
 * 所有生态位置均由 `terrainHeightAt` 反推水深后落位，确保始终悬浮在
 * 水下海床之上、透出水面仍清晰可见。
 */

import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  BLOCK_HALF,
  WATER_LEVEL,
  blockSDF,
  terrainHeightAt,
} from './seabedField';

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
/* 迷你发光光鱼                                                        */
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
  { centerX: 10.8, centerZ: 10.6, radius: 1.5, count: 2, speed: 0.28, phase: 4.1, color: '#FF9FD6' },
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
}

function GlowFish() {
  const runtime = useRef<FishRuntime[]>([]);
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
        });
      }
    });
    return list;
  }, []);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    runtime.current.forEach((fish) => {
      if (!fish.group) {
        return;
      }
      const angle = fish.angleOffset + elapsed * fish.school.speed;
      const x = fish.school.centerX + Math.cos(angle) * fish.school.radius;
      const z = fish.school.centerZ + Math.sin(angle) * fish.school.radius;
      const ground = terrainHeightAt(x, z);
      const targetY = Math.max(ground + 0.5, WATER_LEVEL - fish.depth);
      const y = Math.min(WATER_LEVEL - 0.22, targetY);
      fish.group.position.set(x, y + Math.sin(elapsed * 1.6 + fish.phase) * 0.05, z);

      const tangentX = -Math.sin(angle) * fish.school.speed;
      const tangentZ = Math.cos(angle) * fish.school.speed;
      fish.group.rotation.y = Math.atan2(tangentX, tangentZ);

      if (fish.tail) {
        fish.tail.rotation.y = Math.sin(elapsed * 7.5 + fish.phase) * 0.55;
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

export default function UnderwaterLife() {
  return (
    <group>
      <CoralReef />
      <KelpForest />
      <JellyBubbles />
      <GlowFish />
    </group>
  );
}
