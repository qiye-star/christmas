/**
 * 中层海底隐藏彩蛋：发光漂流瓶（spec §4.1）。
 *
 * 位于东岸珊瑚礁群旁（x=9.4, z=7.2，海床深度约 -2.78，紧邻 (9.37, 7.51) 珊瑚丛；
 * 避开东南扭蛋岛丘边界），切至「🫧 透视海底」或俯瞰水下均清晰可见。
 * 兼容穿透透明果冻海顶面点击：除 R3F `onClick` 外，补充针对瓶身碰撞体的轻量射线检测，
 * 确保透过 JellySea 水面点击也能稳定触发 `discoverHiddenBottle()`。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { BLOCK_BOTTOM, blockSDF, terrainHeightAt } from '../environment/seabedField';

export const HIDDEN_BOTTLE_POSITION: [number, number, number] = [9.4, -1.65, 7.2];
const SPARKLE_COUNT = 10;

function isOccludedByTerrainOrCap(
  cameraPos: THREE.Vector3,
  targetPos: THREE.Vector3,
): boolean {
  if (cameraPos.y < BLOCK_BOTTOM && targetPos.y > BLOCK_BOTTOM) {
    const tCap = (BLOCK_BOTTOM - cameraPos.y) / (targetPos.y - cameraPos.y);
    if (tCap > 0 && tCap < 1) {
      const capX = cameraPos.x + (targetPos.x - cameraPos.x) * tCap;
      const capZ = cameraPos.z + (targetPos.z - cameraPos.z) * tCap;
      if (blockSDF(capX, capZ) <= 0) {
        return true;
      }
    }
  }

  const probe = new THREE.Vector3();
  const samples = 8;
  for (let index = 1; index < samples; index += 1) {
    const t = index / samples;
    probe.lerpVectors(cameraPos, targetPos, t);
    if (blockSDF(probe.x, probe.z) <= 0 && probe.y >= BLOCK_BOTTOM) {
      if (probe.y < terrainHeightAt(probe.x, probe.z) - 0.08) {
        return true;
      }
    }
  }
  return false;
}

export default function HiddenBottle() {
  const hiddenBottleFound = useIslandStore((state) => state.hiddenBottleFound);
  const { camera, gl } = useThree();

  const groupRef = useRef<THREE.Group>(null);
  const bottleTiltRef = useRef<THREE.Group>(null);
  const hitboxRef = useRef<THREE.Mesh>(null);
  const sparklesRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const lastTriggerTimeRef = useRef(0);

  const sparkleData = useMemo(
    () =>
      Array.from({ length: SPARKLE_COUNT }, (_, index) => ({
        angle: (index / SPARKLE_COUNT) * Math.PI * 2,
        radius: 0.36 + (index % 3) * 0.14,
        speed: 0.55 + (index % 4) * 0.18,
        phase: index * 1.15,
        size: index % 2 === 0 ? 0.024 : 0.017,
      })),
    [],
  );

  const sparkleGoldColor = useMemo(() => new THREE.Color('#FFD875').multiplyScalar(1.45), []);
  const sparkleMintColor = useMemo(() => new THREE.Color('#9EFFEB').multiplyScalar(1.25), []);
  const haloColor = useMemo(() => new THREE.Color('#FFE494').multiplyScalar(1.2), []);

  const triggerBottle = () => {
    const now = performance.now();
    if (now - lastTriggerTimeRef.current < 180) {
      return;
    }
    lastTriggerTimeRef.current = now;
    useIslandStore.getState().discoverHiddenBottle();
  };

  const handleR3FClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    triggerBottle();
  };

  useEffect(() => {
    const domElement = gl.domElement;
    const pointerDownPos = { x: 0, y: 0, active: false };
    const ndc = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();

    const handlePointerDown = (event: PointerEvent) => {
      pointerDownPos.x = event.clientX;
      pointerDownPos.y = event.clientY;
      pointerDownPos.active = true;
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (!pointerDownPos.active) {
        return;
      }
      pointerDownPos.active = false;
      const moved = Math.hypot(event.clientX - pointerDownPos.x, event.clientY - pointerDownPos.y);
      if (moved > 8 || !hitboxRef.current) {
        return;
      }

      const rect = domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);

      const hits = raycaster.intersectObject(hitboxRef.current, false);
      if (hits.length === 0) {
        return;
      }
      if (isOccludedByTerrainOrCap(camera.position, hits[0].point)) {
        return;
      }
      triggerBottle();
    };

    domElement.addEventListener('pointerdown', handlePointerDown, { passive: true });
    domElement.addEventListener('pointerup', handlePointerUp, { passive: true });
    return () => {
      domElement.removeEventListener('pointerdown', handlePointerDown);
      domElement.removeEventListener('pointerup', handlePointerUp);
    };
  }, [camera, gl]);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    if (groupRef.current) {
      groupRef.current.position.y =
        HIDDEN_BOTTLE_POSITION[1] + Math.sin(elapsed * 1.15) * 0.11;
    }
    if (bottleTiltRef.current) {
      bottleTiltRef.current.rotation.z = -0.35 + Math.sin(elapsed * 0.85) * 0.08;
      bottleTiltRef.current.rotation.y = elapsed * 0.28;
    }
    if (sparklesRef.current) {
      sparklesRef.current.children.forEach((child, index) => {
        const meta = sparkleData[index];
        if (!meta) {
          return;
        }
        const angle = meta.angle + elapsed * meta.speed;
        const rise = ((elapsed * 0.24 + meta.phase) % 1) - 0.5;
        child.position.set(
          Math.cos(angle) * meta.radius,
          rise * 0.72,
          Math.sin(angle) * meta.radius,
        );
        const pulse = 0.65 + 0.55 * Math.sin(elapsed * 3.2 + meta.phase);
        child.scale.setScalar(pulse);
      });
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = elapsed * 0.55;
      haloRef.current.scale.setScalar(1 + Math.sin(elapsed * 1.9) * 0.07);
    }
    if (lightRef.current) {
      lightRef.current.intensity = (hiddenBottleFound ? 2.2 : 1.7) + Math.sin(elapsed * 2.1) * 0.35;
    }
  });

  return (
    <group ref={groupRef} position={HIDDEN_BOTTLE_POSITION}>
      {/* 慷慨的透明点击碰撞球，方便透视海底与手机端触控 */}
      <mesh
        ref={hitboxRef}
        onClick={handleR3FClick}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <sphereGeometry args={[0.72, 12, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <group ref={bottleTiltRef} rotation={[0.2, 0.35, -0.35]} scale={1.18}>
        {/* 瓶内金色小卷轴与丝带 */}
        <mesh position={[0, -0.04, 0]} rotation={[0.08, 0.2, 0.14]}>
          <cylinderGeometry args={[0.068, 0.068, 0.27, 12]} />
          <meshStandardMaterial
            color="#FFF2C6"
            emissive="#FFD875"
            emissiveIntensity={0.7}
            roughness={0.55}
          />
        </mesh>
        <mesh position={[0, -0.04, 0]} rotation={[0.08, 0.2, 0.14]}>
          <cylinderGeometry args={[0.072, 0.072, 0.036, 12]} />
          <meshStandardMaterial
            color="#FF7EB3"
            emissive="#FF7EB3"
            emissiveIntensity={0.45}
            roughness={0.45}
          />
        </mesh>

        {/* 瓶内星光核心 */}
        <mesh position={[0, -0.05, 0]}>
          <sphereGeometry args={[0.042, 10, 8]} />
          <meshBasicMaterial color={sparkleGoldColor} toneMapped={false} />
        </mesh>

        {/* 玻璃瓶身 */}
        <mesh position={[0, -0.06, 0]} renderOrder={3}>
          <cylinderGeometry args={[0.145, 0.155, 0.38, 18]} />
          <meshPhysicalMaterial
            color="#C9FFF4"
            emissive="#39E5C9"
            emissiveIntensity={0.32}
            transparent
            opacity={0.46}
            roughness={0.08}
            metalness={0.06}
            clearcoat={1}
            clearcoatRoughness={0.08}
            depthWrite={false}
          />
        </mesh>
        {/* 瓶底圆润底座 */}
        <mesh position={[0, -0.25, 0]} renderOrder={3}>
          <sphereGeometry args={[0.154, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <meshPhysicalMaterial
            color="#C9FFF4"
            emissive="#39E5C9"
            emissiveIntensity={0.32}
            transparent
            opacity={0.48}
            roughness={0.08}
            clearcoat={1}
            depthWrite={false}
          />
        </mesh>
        {/* 瓶肩与瓶颈 */}
        <mesh position={[0, 0.17, 0]} renderOrder={3}>
          <cylinderGeometry args={[0.065, 0.145, 0.1, 16]} />
          <meshPhysicalMaterial
            color="#C9FFF4"
            emissive="#39E5C9"
            emissiveIntensity={0.32}
            transparent
            opacity={0.46}
            roughness={0.08}
            clearcoat={1}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 0.27, 0]} renderOrder={3}>
          <cylinderGeometry args={[0.062, 0.065, 0.11, 14]} />
          <meshPhysicalMaterial
            color="#D6FFF7"
            emissive="#58F0D8"
            emissiveIntensity={0.35}
            transparent
            opacity={0.5}
            roughness={0.08}
            clearcoat={1}
            depthWrite={false}
          />
        </mesh>
        {/* 瓶口玻璃圈 */}
        <mesh position={[0, 0.325, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.068, 0.015, 8, 18]} />
          <meshStandardMaterial color="#D8FFF8" roughness={0.18} metalness={0.1} />
        </mesh>

        {/* 软木塞 */}
        <mesh position={[0, 0.35, 0]}>
          <cylinderGeometry args={[0.056, 0.046, 0.09, 12]} />
          <meshStandardMaterial color="#B98252" roughness={0.85} />
        </mesh>
      </group>

      {/* 柔和金色外环光晕 */}
      <mesh ref={haloRef} rotation={[Math.PI / 2.3, 0.2, 0]}>
        <torusGeometry args={[0.42, 0.014, 8, 36]} />
        <meshBasicMaterial
          color={haloColor}
          transparent
          opacity={hiddenBottleFound ? 0.56 : 0.4}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 漂浮金色星屑粒子 */}
      <group ref={sparklesRef}>
        {sparkleData.map((meta, index) => (
          <mesh key={`bottle-sparkle-${index}`}>
            <octahedronGeometry args={[meta.size, 0]} />
            <meshBasicMaterial
              color={index % 3 === 0 ? sparkleMintColor : sparkleGoldColor}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      <pointLight ref={lightRef} color="#FFD875" intensity={1.8} distance={4.8} decay={2} />
    </group>
  );
}
