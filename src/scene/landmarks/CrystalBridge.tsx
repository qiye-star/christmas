/**
 * 可旋转水晶星桥（spec §2.3 / §3.2）。
 *
 * 初始偏转 90°，桥面横在水面上；点击星光齿轮或桥体后平滑旋转接通北崖。
 * 接通时桥沿光带点亮，并更新 store.bridgeRotated 以放行 observatory 寻路。
 */

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { createRoundedSlabGeometry } from '../geometry/roundedSlabGeometry';

const PIVOT: [number, number, number] = [0, 3.2, -4.8];
const BRIDGE_LENGTH = 5.4;
const BRIDGE_RISE = 1.6;
const STRIP_COOL = new THREE.Color('#39E5C9');
const STRIP_WARM = new THREE.Color('#FFE494');

function dampAngle(current: number, target: number, lambda: number, delta: number): number {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + difference * (1 - Math.exp(-lambda * delta));
}

interface BridgeSamples {
  deck: Array<{ position: [number, number, number]; yaw: number }>;
  railCurve: THREE.CatmullRomCurve3;
  stripCurve: THREE.CatmullRomCurve3;
}

function buildBridgeSamples(): BridgeSamples {
  const centerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.28, -1.2),
    new THREE.Vector3(0, 0.68, -2.5),
    new THREE.Vector3(0, 1.08, -3.7),
    new THREE.Vector3(0, 1.42, -4.7),
    new THREE.Vector3(0, BRIDGE_RISE, -BRIDGE_LENGTH),
  ]);

  const count = 22;
  const deck = Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    const point = centerCurve.getPointAt(t);
    const tangent = centerCurve.getTangentAt(t);
    return {
      position: [point.x, point.y - 0.09, point.z] as [number, number, number],
      yaw: Math.atan2(tangent.x, tangent.z),
    };
  });

  const railCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.86, 0.5, 0),
    new THREE.Vector3(0.86, 0.86, -1.6),
    new THREE.Vector3(0.86, 1.35, -3.2),
    new THREE.Vector3(0.86, 1.92, -4.8),
    new THREE.Vector3(0.86, 2.14, -BRIDGE_LENGTH),
  ]);

  const stripCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.88, 0.14, 0),
    new THREE.Vector3(-0.88, 0.5, -1.6),
    new THREE.Vector3(-0.88, 0.98, -3.2),
    new THREE.Vector3(-0.88, 1.56, -4.8),
    new THREE.Vector3(-0.88, 1.8, -BRIDGE_LENGTH),
  ]);

  return { deck, railCurve, stripCurve };
}

export default function CrystalBridge() {
  const bridgeRotated = useIslandStore((state) => state.bridgeRotated);
  const bridgeGroup = useRef<THREE.Group>(null);
  const gearGroup = useRef<THREE.Group>(null);
  const hintRef = useRef<THREE.Mesh>(null);
  const rotation = useRef(bridgeRotated ? 0 : Math.PI / 2);
  const glow = useRef(bridgeRotated ? 1 : 0);

  const samples = useMemo(buildBridgeSamples, []);
  const deckGeometry = useMemo(() => createRoundedSlabGeometry(1.72, 0.48, 0.1, 0.05), []);
  const crystalMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#BFEFFF',
        transparent: true,
        opacity: 0.5,
        roughness: 0.12,
        metalness: 0.12,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        emissive: '#2A6F86',
        emissiveIntensity: 0.35,
        depthWrite: false,
      }),
    [],
  );
  const crystalRailMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#D7F6FF',
        transparent: true,
        opacity: 0.44,
        roughness: 0.08,
        metalness: 0.18,
        emissive: '#39E5C9',
        emissiveIntensity: 0.42,
        depthWrite: false,
      }),
    [],
  );
  const stripMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#39E5C9').multiplyScalar(0.7),
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const stripGeometry = useMemo(
    () => new THREE.TubeGeometry(samples.stripCurve, 60, 0.028, 6, false),
    [samples],
  );
  const railGeometry = useMemo(
    () => new THREE.TubeGeometry(samples.railCurve, 60, 0.055, 8, false),
    [samples],
  );

  const gearMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFE7A8',
        emissive: '#FFB347',
        emissiveIntensity: 0.95,
        metalness: 0.55,
        roughness: 0.3,
      }),
    [],
  );
  const gearGlowMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFD875').multiplyScalar(1.2),
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const hintMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFD875').multiplyScalar(1.2),
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );
  const shardMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#9EFFEB').multiplyScalar(1.25),
        toneMapped: false,
      }),
    [],
  );

  const toggleBridge = () => {
    useIslandStore.getState().toggleBridgeRotated();
  };

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);
    const targetRotation = bridgeRotated ? 0 : Math.PI / 2;
    rotation.current = dampAngle(rotation.current, targetRotation, 3.4, safeDelta);
    const targetGlow = bridgeRotated ? 1 : 0;
    glow.current = THREE.MathUtils.damp(glow.current, targetGlow, 3.2, safeDelta);

    if (bridgeGroup.current) {
      bridgeGroup.current.rotation.y = rotation.current;
    }

    const glowValue = glow.current;
    stripMaterial.color
      .copy(STRIP_COOL)
      .lerp(STRIP_WARM, glowValue)
      .multiplyScalar(0.45 + glowValue * 1.6);
    stripMaterial.opacity = 0.16 + glowValue * 0.5;
    crystalMaterial.emissiveIntensity = 0.25 + glowValue * 0.7;
    crystalRailMaterial.emissiveIntensity = 0.35 + glowValue * 0.7;

    if (gearGroup.current) {
      gearGroup.current.rotation.z = elapsed * 0.65;
      gearGroup.current.position.y = Math.sin(elapsed * 1.4) * 0.08;
    }
    if (hintRef.current) {
      hintRef.current.rotation.z = -elapsed * 0.3;
      const pulse = 1 + Math.sin(elapsed * 2.1) * 0.08;
      hintRef.current.scale.setScalar(pulse * (0.88 + (1 - glowValue) * 0.16));
      hintMaterial.opacity = 0.14 + (1 - glowValue) * 0.34;
    }
  });

  return (
    <group>
      <mesh position={[PIVOT[0], PIVOT[1] - 0.22, PIVOT[2]]}>
        <cylinderGeometry args={[0.55, 0.68, 0.44, 24]} />
        <meshStandardMaterial color="#B9D6E8" roughness={0.5} metalness={0.25} />
      </mesh>

      <group ref={bridgeGroup} position={PIVOT}>
        <group
          onClick={(event) => {
            event.stopPropagation();
            toggleBridge();
          }}
          onPointerOver={() => {
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = '';
          }}
        >
          {samples.deck.map((sample, index) => (
            <mesh
              key={`crystal-deck-${index}`}
              geometry={deckGeometry}
              material={crystalMaterial}
              position={sample.position}
              rotation={[0, sample.yaw, 0]}
            />
          ))}

          <mesh geometry={railGeometry} material={crystalRailMaterial} />
          <mesh
            geometry={railGeometry}
            material={crystalRailMaterial}
            scale={[-1, 1, 1]}
          />
          <mesh geometry={stripGeometry} material={stripMaterial} />
          <mesh geometry={stripGeometry} material={stripMaterial} scale={[-1, 1, 1]} />

          {[0.18, 0.34, 0.5, 0.66, 0.82].map((t, index) => {
            const point = samples.railCurve.getPointAt(t);
            return (
              <mesh
                key={`shard-${index}`}
                position={[point.x + 0.12, point.y + 0.12, point.z]}
                rotation={[elapsedSafe(index), 0.4, 0]}
                scale={0.9 + (index % 3) * 0.2}
                material={shardMaterial}
              >
                <octahedronGeometry args={[0.09, 0]} />
              </mesh>
            );
          })}
        </group>
      </group>

      <group position={[1.95, 3.55, -4.65]}>
        <group
          ref={gearGroup}
          onClick={(event) => {
            event.stopPropagation();
            toggleBridge();
          }}
          onPointerOver={() => {
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = '';
          }}
        >
          <mesh material={gearMaterial}>
            <torusGeometry args={[0.36, 0.09, 10, 32]} />
          </mesh>
          {Array.from({ length: 8 }, (_, index) => {
            const angle = (index / 8) * Math.PI * 2;
            return (
              <mesh
                key={`gear-tooth-${index}`}
                position={[Math.cos(angle) * 0.46, Math.sin(angle) * 0.46, 0]}
                rotation={[0, 0, angle]}
                material={gearMaterial}
              >
                <boxGeometry args={[0.16, 0.12, 0.14]} />
              </mesh>
            );
          })}
          <mesh material={gearGlowMaterial}>
            <octahedronGeometry args={[0.17, 0]} />
          </mesh>
          <mesh material={gearMaterial}>
            <sphereGeometry args={[0.08, 12, 10]} />
          </mesh>
        </group>

        <mesh ref={hintRef} material={hintMaterial} rotation={[0, 0, 0]}>
          <torusGeometry args={[0.62, 0.02, 8, 40]} />
        </mesh>
      </group>
    </group>
  );
}

/** 让星桥碎晶的初始姿态有细微错落（纯静态值）。 */
function elapsedSafe(index: number): number {
  return index * 0.37;
}
