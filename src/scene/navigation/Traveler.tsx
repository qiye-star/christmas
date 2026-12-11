/**
 * 提灯小旅人 + 发光雪精灵跟班（spec §3.2 / §4.1 / §7.1）。
 *
 * - 程序化 Q 版角色包裹于 `<ModelSlot id="traveler" />` 内，放置 `.glb` 时零闪烁升级；
 * - 伴随一只平滑尾随并环绕飘飞的发光雪精灵跟班；
 * - 沿 `findPath` 的 waypoints 平滑行走、踩出寿命 2.5s 的金色脚印，靠近东岸触发涟漪；
 * - 静止 >= 3s 自动进入待机演出：左右张望、轻晃灯笼、每 ~2.6s 呼出柔和暖白气粒子；
 * - 点击主角或雪精灵触发随机友情吐槽气泡与开心小跳动画。
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import ModelSlot from '../components/ModelSlot';
import { PATH_NODES } from './pathGraph';
import type { Waypoint } from './pathGraph';
import { travelerRuntimePosition, useIslandStore } from '../../state/useIslandStore';
import { hubRuntime } from '../hubRuntime';
import { triggerSeaRipple } from '../environment/seaRipple';
import { applyNearCameraFade } from '../environment/nearCameraFade';
import { createPinpointStarTexture } from '../../scenes/treeTextures';

const FOOTPRINT_COUNT = 36;
const FOOTPRINT_LIFE = 4.6;
const PATH_PREVIEW_POINTS = 64;
const PATH_PREVIEW_LIFE = 1.65;
const WALK_SPEED = 2.35;
const WALK_PHASE_SPEED = 8.4;
const IDLE_THRESHOLD_SEC = 3.0;
const BREATH_INTERVAL_SEC = 2.6;
const BREATH_COUNT = 6;
const BREATH_LIFE = 1.2;
const HOP_DURATION_SEC = 0.48;

const GOLD = new THREE.Color('#FFD875');
const SPRITE_CORE_COOL = new THREE.Color('#C8FFF4');
const SPRITE_CORE_WARM = new THREE.Color('#FFE9B0');
const SPRITE_EMISSIVE_COOL = new THREE.Color('#6CF7DD');
const SPRITE_EMISSIVE_WARM = new THREE.Color('#FFB86C');

interface FootprintRecord {
  active: boolean;
  age: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface BreathPuffRecord {
  active: boolean;
  age: number;
  offsetX: number;
  driftX: number;
  driftZ: number;
  scale: number;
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
  const walkRevision = useIslandStore((state) => state.walkRevision);
  const currentNodeId = useIslandStore((state) => state.currentNodeId);

  const groupRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const lanternRef = useRef<THREE.Group>(null);
  const lanternLightRef = useRef<THREE.PointLight>(null);
  const footprintsRef = useRef<THREE.InstancedMesh>(null);
  const pathPreviewRef = useRef<THREE.Points>(null);
  const pathPreviewMatRef = useRef<THREE.PointsMaterial>(null);
  const pathPreviewAgeRef = useRef(-1);
  const wasWalkingRef = useRef(false);

  const spriteGroupRef = useRef<THREE.Group>(null);
  const spriteHaloRef = useRef<THREE.Mesh>(null);
  const spriteOrbitRef = useRef<THREE.Group>(null);
  const spriteCoreMaterialRef = useRef<THREE.MeshStandardMaterial>(null);

  const breathMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const breathMaterials = useMemo(
    () =>
      Array.from({ length: BREATH_COUNT }, () =>
        new THREE.MeshBasicMaterial({
          color: '#F5FAFF',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      ),
    [],
  );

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

  const idleDurationRef = useRef(0);
  const breathCooldownRef = useRef(0.4);
  const nextBreathRef = useRef(0);
  const hopProgressRef = useRef(1);
  const spriteSpinRef = useRef(0);
  const spriteMixRef = useRef(0);

  const breathPuffs = useRef<BreathPuffRecord[]>(
    Array.from({ length: BREATH_COUNT }, () => ({
      active: false,
      age: 0,
      offsetX: 0,
      driftX: 0,
      driftZ: 0.18,
      scale: 1,
    })),
  );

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
  const pinpointStarTex = useMemo(createPinpointStarTexture, []);
  const pathPreviewGeometry = useMemo(() => {
    const pos = new Float32Array(PATH_PREVIEW_POINTS * 3);
    pos.fill(-999);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      pinpointStarTex.dispose();
      pathPreviewGeometry.dispose();
    };
  }, [pinpointStarTex, pathPreviewGeometry]);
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

  const lanternGlowColor = useMemo(() => new THREE.Color('#FFD9A0').multiplyScalar(1.1), []);
  const spriteRingColor = useMemo(() => new THREE.Color('#9EFFEB').multiplyScalar(1.2), []);
  const spriteMoteColor = useMemo(() => new THREE.Color('#FFD875').multiplyScalar(1.4), []);
  const spriteAuraColor = useMemo(() => new THREE.Color('#B8FFF0').multiplyScalar(1.15), []);

  const scratchMatrix = useMemo(() => new THREE.Matrix4(), []);
  const scratchQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const scratchPosition = useMemo(() => new THREE.Vector3(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  const scratchColor = useMemo(() => new THREE.Color(), []);
  const scratchVector = useMemo(() => new THREE.Vector3(), []);
  const spriteTarget = useMemo(() => new THREE.Vector3(), []);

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
    if (pathPreviewMatRef.current) {
      applyNearCameraFade(pathPreviewMatRef.current, 1.6, 3.6);
    }
  }, []);

  useEffect(() => {
    if (!isWalking || walkWaypoints.length === 0) {
      curveRef.current = null;
      wasWalkingRef.current = false;
      return;
    }

    idleDurationRef.current = 0;

    if (walkWaypoints.length < 2) {
      curveRef.current = null;
      curveLengthRef.current = 0;
      progressRef.current = 0;
      finishedRef.current = false;
      wasWalkingRef.current = false;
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

    // 刷新 1.65s 星尘指引流光路线预览（让起步与中途改道清晰可见！）
    const attr = pathPreviewGeometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < PATH_PREVIEW_POINTS; i += 1) {
      const u = i / Math.max(1, PATH_PREVIEW_POINTS - 1);
      const p = curve.getPointAt(u);
      attr.setXYZ(i, p.x, p.y + 0.17, p.z);
    }
    attr.needsUpdate = true;
    pathPreviewAgeRef.current = 0;

    const group = groupRef.current;
    if (group) {
      if (!wasWalkingRef.current) {
        // 首次起步对齐起点；中途改道时保留当前实时朝向与步伐相位，让人物自然圆润转弯！
        walkPhaseRef.current = 0;
        group.position.copy(points[0]);
        const tangent = curve.getTangentAt(0);
        yawRef.current = Math.atan2(tangent.x, tangent.z);
        group.rotation.y = yawRef.current;
      }
    }
    wasWalkingRef.current = true;
  }, [isWalking, walkWaypoints, walkRevision, pathPreviewGeometry]);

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

  const handleTravelerClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    hopProgressRef.current = 0;
    spriteSpinRef.current = Math.PI * 2;
    useIslandStore.getState().triggerTravelerQuip();
  };

  useFrame((state, delta) => {
    if (hubRuntime.paused) {
      return;
    }
    const group = groupRef.current;
    if (!group) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);

    // 1.65s 星尘改道指引路线流光淡出
    if (pathPreviewRef.current && pathPreviewMatRef.current) {
      if (pathPreviewAgeRef.current >= 0 && pathPreviewAgeRef.current < PATH_PREVIEW_LIFE) {
        pathPreviewAgeRef.current += safeDelta;
        const u = Math.min(1, pathPreviewAgeRef.current / PATH_PREVIEW_LIFE);
        const visibleCount = Math.max(2, Math.floor(Math.min(1, u * 3.1) * PATH_PREVIEW_POINTS));
        pathPreviewGeometry.setDrawRange(0, visibleCount);
        const fade = u < 0.22 ? u / 0.22 : 1 - Math.pow((u - 0.22) / 0.78, 1.5);
        pathPreviewRef.current.visible = fade > 0.01;
        pathPreviewMatRef.current.opacity = Math.max(0, fade * 0.82);
      } else {
        pathPreviewRef.current.visible = false;
      }
    }

    const moving = isWalking && curveRef.current !== null;

    if (isWalking && curveRef.current === null) {
      if (!finishedRef.current) {
        finishedRef.current = true;
        useIslandStore.getState().completeWalk();
      }
      return;
    }

    if (moving && curveRef.current) {
      idleDurationRef.current = 0;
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
    } else if (!isWalking) {
      idleDurationRef.current += safeDelta;
    }

    // 点击小跳动画
    let hopY = 0;
    let hopStretchY = 1;
    let hopStretchXZ = 1;
    if (hopProgressRef.current < 1) {
      hopProgressRef.current = Math.min(1, hopProgressRef.current + safeDelta / HOP_DURATION_SEC);
      const arc = Math.sin(hopProgressRef.current * Math.PI);
      hopY = arc * 0.34;
      hopStretchY = 1 + arc * 0.14;
      hopStretchXZ = 1 - arc * 0.07;
    }

    // 静止 >= 3s 后进入待机张望 & 哈气
    const idleActive = !moving && idleDurationRef.current >= IDLE_THRESHOLD_SEC;
    const idleBlend = idleActive
      ? Math.min(1, (idleDurationRef.current - IDLE_THRESHOLD_SEC) / 0.65)
      : 0;

    if (idleActive) {
      breathCooldownRef.current -= safeDelta;
      if (breathCooldownRef.current <= 0) {
        breathCooldownRef.current = BREATH_INTERVAL_SEC;
        const puff = breathPuffs.current[nextBreathRef.current];
        nextBreathRef.current = (nextBreathRef.current + 1) % BREATH_COUNT;
        puff.active = true;
        puff.age = 0;
        puff.offsetX = (Math.random() - 0.5) * 0.04;
        puff.driftX = (Math.random() - 0.5) * 0.1;
        puff.driftZ = 0.18 + Math.random() * 0.08;
        puff.scale = 0.85 + Math.random() * 0.3;
      }
    } else {
      breathCooldownRef.current = 0.35;
    }

    // 更新呼吸白气粒子
    for (let index = 0; index < BREATH_COUNT; index += 1) {
      const puff = breathPuffs.current[index];
      const mesh = breathMeshRefs.current[index];
      const material = breathMaterials[index];
      if (!mesh || !material) {
        continue;
      }
      if (!puff.active) {
        mesh.visible = false;
        continue;
      }
      puff.age += safeDelta;
      if (puff.age >= BREATH_LIFE) {
        puff.active = false;
        mesh.visible = false;
        material.opacity = 0;
        continue;
      }
      const t = puff.age / BREATH_LIFE;
      mesh.visible = true;
      mesh.position.set(
        puff.offsetX + puff.driftX * t,
        0.82 + t * 0.42 + Math.sin(t * Math.PI) * 0.04,
        0.21 + puff.driftZ * t,
      );
      mesh.scale.setScalar((0.028 + t * 0.062) * puff.scale);
      material.opacity = Math.sin(Math.min(1, t * 3.5) * (Math.PI / 2)) * (1 - t) * 0.44;
    }

    // 行走弹跳 / 待机呼吸 / 张望 / 小跳
    const phase = walkPhaseRef.current;
    if (bodyRef.current) {
      const walkBob = moving
        ? Math.abs(Math.sin(phase)) * 0.07
        : Math.sin(elapsed * 1.7) * 0.018;
      bodyRef.current.position.y = walkBob + hopY;
      bodyRef.current.scale.set(hopStretchXZ, hopStretchY, hopStretchXZ);
      bodyRef.current.rotation.z = moving
        ? Math.sin(phase) * 0.035
        : Math.sin(elapsed * 0.9) * 0.025 * idleBlend;
      bodyRef.current.rotation.y = moving ? 0 : Math.sin(elapsed * 0.82) * 0.16 * idleBlend;
    }
    if (headGroupRef.current) {
      headGroupRef.current.rotation.y = moving
        ? 0
        : Math.sin(elapsed * 1.18 + 0.5) * 0.22 * idleBlend;
      headGroupRef.current.rotation.z = moving
        ? 0
        : Math.cos(elapsed * 0.9) * 0.055 * idleBlend;
    }
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = moving
        ? Math.sin(phase) * 0.55
        : Math.sin(elapsed * 1.4) * (0.08 + idleBlend * 0.04);
    }
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = moving
        ? -Math.sin(phase) * 0.32
        : Math.sin(elapsed * 1.2) * (0.06 + idleBlend * 0.04);
    }
    if (lanternRef.current) {
      const swingSpeed = moving ? phase : elapsed * 1.65;
      const swingAmp = moving ? 0.26 : 0.08 + idleBlend * 0.14;
      lanternRef.current.rotation.z = Math.sin(swingSpeed * 1.05 + 0.6) * swingAmp;
      lanternRef.current.rotation.x = Math.cos(swingSpeed * 0.9) * (0.08 + idleBlend * 0.07);
    }
    if (lanternLightRef.current) {
      lanternLightRef.current.intensity = moving
        ? 1.0 + Math.sin(phase * 2) * 0.14
        : 0.8 + idleBlend * Math.sin(elapsed * 2.4) * 0.08;
    }

    travelerRuntimePosition.x = group.position.x;
    travelerRuntimePosition.y = group.position.y;
    travelerRuntimePosition.z = group.position.z;

    // 雪精灵跟班平滑绕飞尾随
    const sprite = spriteGroupRef.current;
    if (sprite) {
      const targetMix = useIslandStore.getState().atmosphereMode === 'newyear' ? 1 : 0;
      spriteMixRef.current = THREE.MathUtils.damp(spriteMixRef.current, targetMix, 2.0, safeDelta);
      if (spriteCoreMaterialRef.current) {
        spriteCoreMaterialRef.current.color
          .copy(SPRITE_CORE_COOL)
          .lerp(SPRITE_CORE_WARM, spriteMixRef.current);
        spriteCoreMaterialRef.current.emissive
          .copy(SPRITE_EMISSIVE_COOL)
          .lerp(SPRITE_EMISSIVE_WARM, spriteMixRef.current);
      }

      const orbitAngle = elapsed * (moving ? 1.55 : 1.05);
      const orbitRadius = moving ? 0.56 : 0.68;
      const behindX = -Math.sin(yawRef.current) * (moving ? 0.34 : 0.12);
      const behindZ = -Math.cos(yawRef.current) * (moving ? 0.34 : 0.12);

      spriteTarget.set(
        group.position.x + Math.cos(orbitAngle) * orbitRadius + behindX,
        group.position.y + 1.18 + Math.sin(elapsed * 2.2) * 0.14 + hopY * 0.85,
        group.position.z + Math.sin(orbitAngle) * orbitRadius + behindZ,
      );

      const followLambda = moving ? 5.4 : 3.6;
      sprite.position.x = THREE.MathUtils.damp(sprite.position.x, spriteTarget.x, followLambda, safeDelta);
      sprite.position.y = THREE.MathUtils.damp(sprite.position.y, spriteTarget.y, followLambda, safeDelta);
      sprite.position.z = THREE.MathUtils.damp(sprite.position.z, spriteTarget.z, followLambda, safeDelta);

      spriteSpinRef.current = THREE.MathUtils.damp(spriteSpinRef.current, 0, 5.5, safeDelta);
      const faceX = group.position.x - sprite.position.x;
      const faceZ = group.position.z - sprite.position.z;
      const lookYaw = Math.atan2(faceX, faceZ) + spriteSpinRef.current;
      sprite.rotation.y = dampAngle(sprite.rotation.y, lookYaw, 6, safeDelta);
      sprite.rotation.z = Math.sin(elapsed * 2.0) * 0.08;

      if (spriteHaloRef.current) {
        spriteHaloRef.current.rotation.z = elapsed * 1.4;
      }
      if (spriteOrbitRef.current) {
        spriteOrbitRef.current.rotation.y = elapsed * 2.2;
      }
    }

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

  const proceduralTraveler = (
    <group>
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

      {/* 头、脸与毛线帽（待机张望枢纽） */}
      <group ref={headGroupRef}>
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
      </group>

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
              color={lanternGlowColor}
              transparent
              opacity={0.05}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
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
  );

  return (
    <>
      <group
        ref={groupRef}
        position={PATH_NODES.postbox.position}
        scale={1.04}
        onClick={handleTravelerClick}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <group ref={bodyRef}>
          <ModelSlot id="traveler" fallback={proceduralTraveler} />
          <pointLight
            ref={lanternLightRef}
            position={[0.27, 0.24, 0.08]}
            color="#FFB347"
            intensity={1.0}
            distance={3.6}
            decay={2}
          />
        </group>

        {/* 待机呼出的暖白气粒子 */}
        {breathMaterials.map((material, index) => (
          <mesh
            key={`breath-${index}`}
            ref={(node) => {
              breathMeshRefs.current[index] = node;
            }}
            material={material}
            visible={false}
          >
            <sphereGeometry args={[1, 8, 6]} />
          </mesh>
        ))}
      </group>

      {/* 发光雪精灵跟班 */}
      <group
        ref={spriteGroupRef}
        position={[
          PATH_NODES.postbox.position[0] + 0.6,
          PATH_NODES.postbox.position[1] + 1.2,
          PATH_NODES.postbox.position[2] - 0.15,
        ]}
        onClick={handleTravelerClick}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <mesh>
          <sphereGeometry args={[0.125, 16, 12]} />
          <meshStandardMaterial
            ref={spriteCoreMaterialRef}
            color="#C8FFF4"
            emissive="#6CF7DD"
            emissiveIntensity={0.95}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0, 0.145, -0.02]} rotation={[-0.25, 0, 0]}>
          <coneGeometry args={[0.055, 0.14, 7]} />
          <meshStandardMaterial
            color="#E8FFFF"
            emissive="#9EFFEB"
            emissiveIntensity={0.75}
            roughness={0.3}
          />
        </mesh>
        <mesh position={[-0.042, 0.015, 0.11]}>
          <sphereGeometry args={[0.018, 8, 6]} />
          <meshBasicMaterial color="#1B2436" />
        </mesh>
        <mesh position={[0.042, 0.015, 0.11]}>
          <sphereGeometry args={[0.018, 8, 6]} />
          <meshBasicMaterial color="#1B2436" />
        </mesh>
        <mesh position={[-0.068, -0.018, 0.098]} scale={[1.1, 0.65, 0.5]}>
          <sphereGeometry args={[0.019, 8, 6]} />
          <meshBasicMaterial color="#FF9EC7" />
        </mesh>
        <mesh position={[0.068, -0.018, 0.098]} scale={[1.1, 0.65, 0.5]}>
          <sphereGeometry args={[0.019, 8, 6]} />
          <meshBasicMaterial color="#FF9EC7" />
        </mesh>

        {/* 柔和发光外晕 */}
        <mesh>
          <sphereGeometry args={[0.23, 14, 10]} />
          <meshBasicMaterial
            color={spriteAuraColor}
            transparent
            opacity={0.14}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        {/* 环绕小星环与微光粒 */}
        <mesh ref={spriteHaloRef} rotation={[Math.PI / 2.6, 0.25, 0]}>
          <torusGeometry args={[0.21, 0.012, 8, 28]} />
          <meshBasicMaterial
            color={spriteRingColor}
            transparent
            opacity={0.72}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <group ref={spriteOrbitRef}>
          <mesh position={[0.23, 0.03, 0]}>
            <sphereGeometry args={[0.02, 6, 5]} />
            <meshBasicMaterial color={spriteMoteColor} toneMapped={false} />
          </mesh>
          <mesh position={[-0.21, -0.04, 0.08]}>
            <sphereGeometry args={[0.016, 6, 5]} />
            <meshBasicMaterial color={spriteRingColor} toneMapped={false} />
          </mesh>
        </group>
      </group>

      <points
        ref={pathPreviewRef}
        geometry={pathPreviewGeometry}
        frustumCulled={false}
        visible={false}
        renderOrder={7}
      >
        <pointsMaterial
          ref={pathPreviewMatRef}
          map={pinpointStarTex}
          color="#FFE39C"
          size={0.28}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      <instancedMesh
        ref={footprintsRef}
        args={[footprintGeometry, footprintMaterial, FOOTPRINT_COUNT]}
        frustumCulled={false}
        renderOrder={6}
      />
    </>
  );
}
