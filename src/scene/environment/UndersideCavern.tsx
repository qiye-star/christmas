/**
 * 底部悬浮晶洞（spec §2.3）：位于黑色深岩底盖 y = -4.8 之下，直到 y ≈ -8.2。
 *
 * 包含倒悬的半透明发光水晶簇、中央缓慢自转的星光核心、以及环绕底盘飘浮的
 * 柔和云朵环，确保仰视果冻方块底部时不再是空洞黑屏。
 */

import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  BLOCK_BOTTOM,
  BLOCK_HALF,
  BLOCK_RADIUS,
  BLOCK_SIZE,
} from './seabedField';

const CRYSTAL_COLORS = ['#7BF5DD', '#9EFFEB', '#FFD875', '#FF9FD6', '#B99CFF'];
const CORE_Y = BLOCK_BOTTOM - 2.0;
const CLOUD_Y = BLOCK_BOTTOM - 2.9;

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function appendRoundedRect(path: THREE.Shape, size: number, radius: number): void {
  const half = size / 2;
  const x = -half;
  const y = -half;
  path.moveTo(x + radius, y);
  path.lineTo(x + size - radius, y);
  path.quadraticCurveTo(x + size, y, x + size, y + radius);
  path.lineTo(x + size, y + size - radius);
  path.quadraticCurveTo(x + size, y + size, x + size - radius, y + size);
  path.lineTo(x + radius, y + size);
  path.quadraticCurveTo(x, y + size, x, y + size - radius);
  path.lineTo(x, y + radius);
  path.quadraticCurveTo(x, y, x + radius, y);
}

/* ------------------------------------------------------------------ */
/* 倒悬水晶簇                                                          */
/* ------------------------------------------------------------------ */

function HangingCrystals() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const random = useMemo(() => createRandom(20270101), []);

  const instances = useMemo(() => {
    const result: Array<{
      position: THREE.Vector3;
      quaternion: THREE.Quaternion;
      scale: THREE.Vector3;
      color: THREE.Color;
    }> = [];

    const count = 26;
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + random() * 0.24;
      const radius = 4.2 + random() * 7.2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const heightScale = 0.65 + random() * 1.1;
      result.push({
        position: new THREE.Vector3(x, BLOCK_BOTTOM - 0.05 - random() * 0.35, z),
        quaternion: new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            Math.PI + (random() - 0.5) * 0.32,
            random() * Math.PI * 2,
            (random() - 0.5) * 0.32,
          ),
        ),
        scale: new THREE.Vector3(
          0.6 + random() * 0.55,
          heightScale,
          0.6 + random() * 0.55,
        ),
        color: new THREE.Color(CRYSTAL_COLORS[Math.floor(random() * CRYSTAL_COLORS.length)]),
      });
    }
    return result;
  }, [random]);

  const geometry = useMemo(() => {
    const crystal = new THREE.ConeGeometry(0.3, 1.9, 6, 2);
    crystal.translate(0, 0.95, 0);
    return crystal;
  }, []);

  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.12,
        metalness: 0.05,
        transparent: true,
        opacity: 0.76,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        emissive: '#4A9DC4',
        emissiveIntensity: 0.38,
        side: THREE.DoubleSide,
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
      matrix.compose(instance.position, instance.quaternion, instance.scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, instance.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [instances]);

  useFrame((state) => {
    if (meshRef.current) {
      meshRef.current.rotation.y = state.clock.elapsedTime * 0.035;
    }
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, instances.length]}
      frustumCulled={false}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 中央星光核心                                                        */
/* ------------------------------------------------------------------ */

function StarCore() {
  const groupRef = useRef<THREE.Group>(null);
  const innerRef = useRef<THREE.Mesh>(null);
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    if (groupRef.current) {
      groupRef.current.position.y = CORE_Y + Math.sin(elapsed * 0.7) * 0.12;
    }
    if (innerRef.current) {
      innerRef.current.rotation.y = elapsed * 0.4;
      innerRef.current.rotation.x = elapsed * 0.22;
    }
    if (ringARef.current) {
      ringARef.current.rotation.z = elapsed * 0.35;
      ringARef.current.rotation.x = Math.PI / 2 + Math.sin(elapsed * 0.5) * 0.2;
    }
    if (ringBRef.current) {
      ringBRef.current.rotation.z = -elapsed * 0.26;
      ringBRef.current.rotation.x = Math.PI / 2.6 + Math.cos(elapsed * 0.4) * 0.18;
    }
    if (lightRef.current) {
      lightRef.current.intensity = 5.2 + Math.sin(elapsed * 1.3) * 1.1;
    }
  });

  return (
    <group ref={groupRef} position={[0, CORE_Y, 0]}>
      <mesh ref={innerRef}>
        <icosahedronGeometry args={[0.52, 1]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFE7A0').multiplyScalar(1.7)}
          toneMapped={false}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.9, 16, 12]} />
        <meshBasicMaterial
          color="#FFD875"
          transparent
          opacity={0.09}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={ringARef} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.15, 0.022, 8, 48]} />
        <meshBasicMaterial
          color={new THREE.Color('#9EFFEB').multiplyScalar(1.25)}
          transparent
          opacity={0.72}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={ringBRef} rotation={[Math.PI / 2.6, 0, 0]}>
        <torusGeometry args={[1.72, 0.018, 8, 52]} />
        <meshBasicMaterial
          color={new THREE.Color('#FF8EC7').multiplyScalar(1.15)}
          transparent
          opacity={0.58}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <pointLight
        ref={lightRef}
        color="#FFD875"
        intensity={5.2}
        distance={13}
        decay={2}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 柔和云朵环                                                          */
/* ------------------------------------------------------------------ */

const CLOUD_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aSize;
  attribute float aWarm;
  varying float vAlpha;
  varying float vWarm;

  void main() {
    vec3 p = position;
    p.y += sin(uTime * 0.35 + aPhase) * 0.22;
    p.x += cos(uTime * 0.2 + aPhase * 1.3) * 0.16;
    p.z += sin(uTime * 0.18 + aPhase * 0.9) * 0.16;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * (1100.0 / max(0.1, -mvPosition.z)), 24.0, 240.0);
    gl_Position = projectionMatrix * mvPosition;
    vAlpha = 0.55 + 0.45 * sin(uTime * 0.5 + aPhase);
    vWarm = aWarm;
  }
`;

const CLOUD_FRAGMENT = /* glsl */ `
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;
  varying float vAlpha;
  varying float vWarm;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered) * 2.0;
    if (distanceToCenter > 1.0) discard;
    float soft = smoothstep(1.0, 0.0, distanceToCenter);
    float core = smoothstep(0.72, 0.0, distanceToCenter);
    vec3 color = mix(uCoolColor, uWarmColor, 0.2 + vWarm * 0.5);
    gl_FragColor = vec4(color, (soft * 0.115 + core * 0.045) * vAlpha);
    #include <colorspace_fragment>
  }
`;

function CloudRing() {
  const pointsRef = useRef<THREE.Points>(null);

  const geometry = useMemo(() => {
    const random = createRandom(424242);
    const count = 20;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const warms = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + random() * 0.2;
      const radius = 7.6 + random() * 2.8;
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = CLOUD_Y + (random() - 0.5) * 0.8;
      positions[index * 3 + 2] = Math.sin(angle) * radius;
      phases[index] = random() * Math.PI * 2;
      sizes[index] = 1.0 + random() * 1.1;
      warms[index] = index % 3 === 0 ? 1 : 0;
    }

    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    buffer.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    buffer.setAttribute('aWarm', new THREE.BufferAttribute(warms, 1));
    return buffer;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCoolColor: { value: new THREE.Color('#CFE7FF') },
      uWarmColor: { value: new THREE.Color('#FFD9F0') },
    }),
    [],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: CLOUD_VERTEX,
        fragmentShader: CLOUD_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [uniforms],
  );

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    uniforms.uTime.value = elapsed;
    if (pointsRef.current) {
      pointsRef.current.rotation.y = elapsed * 0.035;
    }
  });

  return (
    <points
      ref={pointsRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 洞底星尘                                                            */
/* ------------------------------------------------------------------ */

const DUST_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aSize;
  attribute float aWarm;
  varying float vTwinkle;
  varying float vWarm;

  void main() {
    vec3 p = position;
    p.y += sin(uTime * 0.4 + aPhase) * 0.12;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * (86.0 / max(0.1, -mvPosition.z)), 1.0, 9.0);
    gl_Position = projectionMatrix * mvPosition;
    vTwinkle = 0.35 + 0.65 * sin(uTime * 1.5 + aPhase * 3.0);
    vWarm = aWarm;
  }
`;

const DUST_FRAGMENT = /* glsl */ `
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;
  varying float vTwinkle;
  varying float vWarm;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered) * 2.0;
    if (distanceToCenter > 1.0) discard;
    float soft = smoothstep(1.0, 0.0, distanceToCenter);
    vec3 color = mix(uCoolColor, uWarmColor, vWarm);
    gl_FragColor = vec4(color, soft * soft * vTwinkle * 0.55);
    #include <colorspace_fragment>
  }
`;

function CavernDust() {
  const geometry = useMemo(() => {
    const random = createRandom(778899);
    const count = 150;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const warms = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * (BLOCK_HALF - 1.2);
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = BLOCK_BOTTOM - 0.15 - random() * 3.0;
      positions[index * 3 + 2] = Math.sin(angle) * radius;
      phases[index] = random() * Math.PI * 2;
      sizes[index] = 1.0 + random() * 2.2;
      warms[index] = random() > 0.72 ? 1 : 0;
    }

    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    buffer.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    buffer.setAttribute('aWarm', new THREE.BufferAttribute(warms, 1));
    return buffer;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCoolColor: { value: new THREE.Color('#8FD6FF') },
      uWarmColor: { value: new THREE.Color('#FFD875') },
    }),
    [],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: DUST_VERTEX,
        fragmentShader: DUST_FRAGMENT,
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
    />
  );
}

/* ------------------------------------------------------------------ */
/* 底盖                                                                */
/* ------------------------------------------------------------------ */

function RockCap() {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    appendRoundedRect(shape, BLOCK_SIZE - 0.03, BLOCK_RADIUS - 0.015);
    const cap = new THREE.ShapeGeometry(shape, 32);
    cap.rotateX(Math.PI / 2);
    return cap;
  }, []);

  return (
    <mesh geometry={geometry} position={[0, BLOCK_BOTTOM + 0.004, 0]}>
      <meshStandardMaterial
        color="#242C40"
        roughness={0.96}
        metalness={0.06}
        emissive="#0B1526"
        emissiveIntensity={0.55}
        side={THREE.DoubleSide}
        envMapIntensity={0.24}
      />
    </mesh>
  );
}

export default function UndersideCavern() {
  return (
    <group>
      <RockCap />
      <HangingCrystals />
      <StarCore />
      <CloudRing />
      <CavernDust />
      <pointLight
        position={[0, BLOCK_BOTTOM - 1.3, 0]}
        color="#5AA6C8"
        intensity={3.4}
        distance={15}
        decay={2}
      />
    </group>
  );
}
