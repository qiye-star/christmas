/**
 * 提灯小旅人（spec §3.2）。
 *
 * - 程序化 Q 版角色：暖红斗篷、毛线绒球帽、围巾与随步伐轻晃的暖光小灯笼；
 * - 沿 findPath 的 waypoints 平滑行走、自动朝向行进方向并叠加步频弹跳；
 * - 每一步留下寿命 2.5s 的金色发光脚印（InstancedMesh 池）；
 * - 走近东岸冰湖时触发果冻海涟漪；
 * - 抵达终点后调用 completeWalk 打开 Look-Dev 预览并记录探索。
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PATH_NODES } from './pathGraph';
import type { Waypoint } from './pathGraph';
import { travelerRuntimePosition, useIslandStore } from '../../state/useIslandStore';
import { triggerSeaRipple } from '../environment/seaRipple';

const FOOTPRINT_COUNT = 30;
const FOOTPRINT_LIFE = 2.5;
const WALK_SPEED = 2.35;
const WALK_PHASE_SPEED = 8.4;
const GOLD = new THREE.Color('#FFD875');

interface FootprintRecord {
  active: boolean;
  age: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

function dampAngle(current: number, target: number, lambda: number, delta: number): number {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + difference * (1 - Math.exp(-lambda * delta));
}

function createFootprintGeometry(): THREE.BufferGeometry {
  const pad = new THREE.Shape();
  pad.absellipse(0, 0.09, 0.115, 0.205, 0, Math.PI * 2, false, 0);

  const heel = new THREE.Shape();
  heel.absellipse(0, -0.175, 0.088, 0.095, 0, Math.PI * 2, false, 0);

  const geometry = new THREE.ShapeGeometry([pad, heel], 14);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0.025, 0);
  return geometry;
}

export default function Traveler() {
  const isWalking = useIslandStore((state) => state.isWalking);
  const walkWaypoints = useIslandStore((state) => state.walkWaypoints);
  const currentNodeId = useIslandStore((state) => state.currentNodeId);

  const groupRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const lanternRef = useRef<THREE.Group>(null);
  const lanternLightRef = useRef<THREE.PointLight>(null);
  const footprintsRef = useRef<THREE.InstancedMesh>(null);

  const curveRef = useRef<THREE.CatmullRomCurve3 | null>(null);
  const curveLengthRef = useRef(1);
  const progressRef = useRef(0);
  const yawRef = useRef(0);
  const walkPhaseRef = useRef(0);
  const stepAccumulatorRef = useRef(0);
  const stepSideRef = useRef(1);
  const finishedRef = useRef(false);
  const nextRippleRef = useRef(-100);
  const nextFootprintRef = useRef(0);

  const footprints = useRef<FootprintRecord[]>(
    Array.from({ length: FOOTPRINT_COUNT }, () => ({
      active: false,
      age: 0,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
    })),
  );

  const footprintGeometry = useMemo(createFootprintGeometry, []);
  const footprintMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );

  const scratchMatrix = useMemo(() => new THREE.Matrix4(), []);
  const scratchQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const scratchPosition = useMemo(() => new THREE.Vector3(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  const scratchColor = useMemo(() => new THREE.Color(), []);
  const scratchVector = useMemo(() => new THREE.Vector3(), []);

  useLayoutEffect(() => {
    const mesh = footprintsRef.current;
    if (!mesh) {
      return;
    }
    scratchPosition.set(0, -100, 0);
    scratchScale.set(0, 0, 0);
    scratchMatrix.compose(scratchPosition, scratchQuaternion.identity(), scratchScale);
    for (let index = 0; index < FOOTPRINT_COUNT; index += 1) {
      mesh.setMatrixAt(index, scratchMatrix);
      mesh.setColorAt(index, GOLD);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    scratchScale.set(1, 1, 1);
  }, [scratchMatrix, scratchPosition, scratchQuaternion, scratchScale]);

  useEffect(() => {
    if (!isWalking || walkWaypoints.length === 0) {
      curveRef.current = null;
      return;
    }

    if (walkWaypoints.length < 2) {
      curveRef.current = null;
      curveLengthRef.current = 0;
      progressRef.current = 0;
      finishedRef.current = false;
      return;
    }

    const points = walkWaypoints.map(
      (waypoint: Waypoint) => new THREE.Vector3(waypoint[0], waypoint[1], waypoint[2]),
    );
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
    curveRef.current = curve;
    curveLengthRef.current = Math.max(0.001, curve.getLength());
    progressRef.current = 0;
    stepAccumulatorRef.current = 0;
    finishedRef.current = false;
    walkPhaseRef.current = 0;

    const group = groupRef.current;
    if (group) {
      group.position.copy(points[0]);
      const tangent = curve.getTangentAt(0);
      yawRef.current = Math.atan2(tangent.x, tangent.z);
      group.rotation.y = yawRef.current;
    }
  }, [isWalking, walkWaypoints]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group || isWalking) {
      return;
    }
    const node = PATH_NODES[currentNodeId];
    group.position.set(node.position[0], node.position[1], node.position[2]);
    travelerRuntimePosition.x = node.position[0];
    travelerRuntimePosition.y = node.position[1];
    travelerRuntimePosition.z = node.position[2];
  }, [currentNodeId, isWalking]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);
    const moving = isWalking && curveRef.current !== null;

    if (isWalking && curveRef.current === null) {
      if (!finishedRef.current) {
        finishedRef.current = true;
        useIslandStore.getState().completeWalk();
      }
      return;
    }

    if (moving && curveRef.current) {
      const curve = curveRef.current;
      progressRef.current = Math.min(
        1,
        progressRef.current + (safeDelta * WALK_SPEED) / curveLengthRef.current,
      );
      const point = curve.getPointAt(progressRef.current);
      group.position.copy(point);

      const tangent = curve.getTangentAt(progressRef.current);
      const targetYaw = Math.atan2(tangent.x, tangent.z);
      yawRef.current = dampAngle(yawRef.current, targetYaw, 9, safeDelta);
      group.rotation.y = yawRef.current;

      walkPhaseRef.current += safeDelta * WALK_PHASE_SPEED;
      stepAccumulatorRef.current += safeDelta * WALK_SPEED;

      if (stepAccumulatorRef.current >= 0.58) {
        stepAccumulatorRef.current = 0;
        stepSideRef.current *= -1;
        const side = stepSideRef.current;
        const rightX = Math.cos(yawRef.current) * 0.1 * side;
        const rightZ = -Math.sin(yawRef.current) * 0.1 * side;
        const record = footprints.current[nextFootprintRef.current];
        nextFootprintRef.current = (nextFootprintRef.current + 1) % FOOTPRINT_COUNT;
        record.active = true;
        record.age = 0;
        record.x = point.x + rightX;
        record.y = point.y;
        record.z = point.z + rightZ;
        record.yaw = yawRef.current;
      }

      if (progressRef.current >= 0.999 && !finishedRef.current) {
        finishedRef.current = true;
        useIslandStore.getState().completeWalk();
      }

      const lake = PATH_NODES.lake.position;
      const lakeDistance = Math.hypot(point.x - lake[0], point.z - lake[2]);
      if (lakeDistance < 2.7 && elapsed > nextRippleRef.current) {
        nextRippleRef.current = elapsed + 4.5;
        triggerSeaRipple(10.4, -1.5, elapsed);
      }
    }

    // 行走弹跳 / 待机呼吸
    const phase = walkPhaseRef.current;
    if (bodyRef.current) {
      const walkBob = moving ? Math.abs(Math.sin(phase)) * 0.07 : Math.sin(elapsed * 1.7) * 0.018;
      bodyRef.current.position.y = walkBob;
      bodyRef.current.rotation.z = moving ? Math.sin(phase) * 0.035 : 0;
    }
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = moving ? Math.sin(phase) * 0.55 : Math.sin(elapsed * 1.4) * 0.08;
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = moving ? -Math.sin(phase) * 0.32 : Math.sin(elapsed * 1.2) * 0.06;
    }
    if (lanternRef.current) {
      lanternRef.current.rotation.z = Math.sin(phase * 1.05 + 0.6) * (moving ? 0.26 : 0.08);
      lanternRef.current.rotation.x = Math.cos(phase * 0.9) * 0.08;
    }
    if (lanternLightRef.current) {
      lanternLightRef.current.intensity = moving ? 1.0 + Math.sin(phase * 2) * 0.14 : 0.8;
    }

    travelerRuntimePosition.x = group.position.x;
    travelerRuntimePosition.y = group.position.y;
    travelerRuntimePosition.z = group.position.z;

    // 脚印衰减
    const mesh = footprintsRef.current;
    if (!mesh) {
      return;
    }
    for (let index = 0; index < FOOTPRINT_COUNT; index += 1) {
      const record = footprints.current[index];
      if (!record.active) {
        continue;
      }
      record.age += safeDelta;
      if (record.age >= FOOTPRINT_LIFE) {
        record.active = false;
        scratchScale.set(0, 0, 0);
        scratchPosition.set(record.x, -100, record.z);
        scratchMatrix.compose(scratchPosition, scratchQuaternion.identity(), scratchScale);
        mesh.setMatrixAt(index, scratchMatrix);
        continue;
      }

      const fade = Math.max(0, 1 - record.age / FOOTPRINT_LIFE);
      scratchPosition.set(record.x, record.y + 0.02, record.z);
      scratchQuaternion.setFromAxisAngle(scratchVector.set(0, 1, 0), record.yaw);
      scratchScale.set(0.92 + fade * 0.18, 1, 0.92 + fade * 0.18);
      scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale);
      mesh.setMatrixAt(index, scratchMatrix);
      scratchColor.copy(GOLD).multiplyScalar(fade * fade * 1.9);
      mesh.setColorAt(index, scratchColor);
    }
    scratchScale.set(1, 1, 1);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      <group ref={groupRef} position={PATH_NODES.postbox.position} scale={1.04}>
        <group ref={bodyRef}>
          {/* 斗篷与身体 */}
          <mesh position={[0, 0.44, 0]} scale={[1, 1.12, 0.9]}>
            <sphereGeometry args={[0.28, 18, 14]} />
            <meshStandardMaterial color="#B7372F" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.2, 0]} scale={[1.08, 0.32, 1]}>
            <sphereGeometry args={[0.27, 16, 10]} />
            <meshStandardMaterial color="#8E2620" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.62, 0.02]}>
            <torusGeometry args={[0.16, 0.035, 8, 20]} />
            <meshStandardMaterial color="#FFD875" roughness={0.55} />
          </mesh>

          {/* 头、脸与毛线帽 */}
          <mesh position={[0, 0.84, 0]}>
            <sphereGeometry args={[0.205, 20, 16]} />
            <meshStandardMaterial color="#F6D6B4" roughness={0.65} />
          </mesh>
          <mesh position={[-0.068, 0.86, 0.18]}>
            <sphereGeometry args={[0.02, 8, 6]} />
            <meshStandardMaterial color="#2A1F1A" roughness={0.5} />
          </mesh>
          <mesh position={[0.068, 0.86, 0.18]}>
            <sphereGeometry args={[0.02, 8, 6]} />
            <meshStandardMaterial color="#2A1F1A" roughness={0.5} />
          </mesh>
          <mesh position={[-0.1, 0.8, 0.17]} scale={[1, 0.6, 0.4]}>
            <sphereGeometry args={[0.025, 8, 6]} />
            <meshStandardMaterial color="#F79A9A" roughness={0.7} />
          </mesh>
          <mesh position={[0.1, 0.8, 0.17]} scale={[1, 0.6, 0.4]}>
            <sphereGeometry args={[0.025, 8, 6]} />
            <meshStandardMaterial color="#F79A9A" roughness={0.7} />
          </mesh>
          <mesh position={[0, 1.0, -0.01]} scale={[1.05, 0.9, 1.05]}>
            <sphereGeometry args={[0.205, 18, 12]} />
            <meshStandardMaterial color="#F2E1CE" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.93, 0]}>
            <torusGeometry args={[0.2, 0.032, 8, 24]} />
            <meshStandardMaterial color="#E8B65A" roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.19, -0.01]}>
            <sphereGeometry args={[0.06, 10, 8]} />
            <meshStandardMaterial color="#FF8EC7" roughness={0.8} />
          </mesh>

          {/* 围巾与飘带 */}
          <mesh position={[0, 0.68, 0.02]}>
            <torusGeometry args={[0.17, 0.042, 8, 20]} />
            <meshStandardMaterial color="#FFD875" roughness={0.68} />
          </mesh>
          <mesh position={[0.09, 0.52, 0.17]} rotation={[0.15, 0, -0.12]}>
            <boxGeometry args={[0.09, 0.28, 0.035]} />
            <meshStandardMaterial color="#FFE9A8" roughness={0.7} />
          </mesh>

          {/* 双臂 */}
          <group position={[-0.25, 0.54, 0.02]} ref={leftArmRef}>
            <mesh position={[0, -0.1, 0]} rotation={[0, 0, 0.2]}>
              <capsuleGeometry args={[0.045, 0.18, 4, 8]} />
              <meshStandardMaterial color="#A32B25" roughness={0.75} />
            </mesh>
            <mesh position={[0, -0.24, 0.02]}>
              <sphereGeometry args={[0.055, 10, 8]} />
              <meshStandardMaterial color="#F6D6B4" roughness={0.7} />
            </mesh>
          </group>

          <group position={[0.25, 0.54, 0.03]} ref={rightArmRef}>
            <mesh position={[0, -0.1, 0]} rotation={[0, 0, -0.26]}>
              <capsuleGeometry args={[0.045, 0.18, 4, 8]} />
              <meshStandardMaterial color="#A32B25" roughness={0.75} />
            </mesh>
            <mesh position={[0, -0.24, 0.02]}>
              <sphereGeometry args={[0.055, 10, 8]} />
              <meshStandardMaterial color="#F6D6B4" roughness={0.7} />
            </mesh>

            {/* 暖光小灯笼 */}
            <group ref={lanternRef} position={[0.02, -0.34, 0.04]}>
              <mesh position={[0, 0.1, 0]}>
                <torusGeometry args={[0.075, 0.012, 6, 16]} />
                <meshStandardMaterial color="#7A532B" metalness={0.6} roughness={0.4} />
              </mesh>
              <mesh position={[0, -0.02, 0]}>
                <cylinderGeometry args={[0.08, 0.09, 0.16, 12]} />
                <meshStandardMaterial
                  color="#FFE7B0"
                  emissive="#FFB347"
                  emissiveIntensity={1.6}
                  roughness={0.35}
                  transparent
                  opacity={0.92}
                />
              </mesh>
              <mesh position={[0, 0.09, 0]}>
                <coneGeometry args={[0.105, 0.07, 8]} />
                <meshStandardMaterial color="#7A532B" metalness={0.6} roughness={0.4} />
              </mesh>
              <mesh position={[0, -0.11, 0]}>
                <cylinderGeometry args={[0.085, 0.095, 0.03, 10]} />
                <meshStandardMaterial color="#7A532B" metalness={0.6} roughness={0.4} />
              </mesh>
              <mesh position={[0, -0.02, 0]}>
                <sphereGeometry args={[0.18, 12, 10]} />
                <meshBasicMaterial
                  color={new THREE.Color('#FFD9A0').multiplyScalar(1.1)}
                  transparent
                  opacity={0.05}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
              <pointLight
                ref={lanternLightRef}
                color="#FFB347"
                intensity={1.0}
                distance={3.6}
                decay={2}
              />
            </group>
          </group>

          {/* 靴子 */}
          <mesh position={[-0.105, 0.06, 0.03]}>
            <capsuleGeometry args={[0.06, 0.1, 4, 8]} />
            <meshStandardMaterial color="#4A3024" roughness={0.8} />
          </mesh>
          <mesh position={[0.105, 0.06, 0.03]}>
            <capsuleGeometry args={[0.06, 0.1, 4, 8]} />
            <meshStandardMaterial color="#4A3024" roughness={0.8} />
          </mesh>
        </group>
      </group>

      <instancedMesh
        ref={footprintsRef}
        args={[footprintGeometry, footprintMaterial, FOOTPRINT_COUNT]}
        frustumCulled={false}
        renderOrder={6}
      />
    </>
  );
}
