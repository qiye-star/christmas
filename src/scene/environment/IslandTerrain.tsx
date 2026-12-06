/**
 * 四座圆润微缩群岛 + 7 大地标信标 + 白雪石阶 / 木栈道 / 拱桥 / 雪松林 + 6 盏路灯
 * （spec §2.3 / §3.2）。
 *
 * 所有地形与建筑均为程序化几何，无外部模型或纹理；岛屿采用高分段极坐标网格与
 * 顶点色过渡（积雪 → 冰蓝岩壁 → 水下暗礁），并叠加星芒感应阵便于 Look-Dev 辨认。
 */

import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { LANDMARK_META } from '../../config/landmarkMeta';
import { PATH_NODES, findPath } from '../navigation/pathGraph';
import { travelerRuntimePosition } from '../../state/useIslandStore';
import { createIslandGeometry } from '../geometry/islandGeometry';
import { createPineGeometry } from '../geometry/pineGeometry';
import { createRoundedSlabGeometry } from '../geometry/roundedSlabGeometry';

/* ------------------------------------------------------------------ */
/* 岛屿参数                                                             */
/* ------------------------------------------------------------------ */

interface IslandSpec {
  center: [number, number];
  radius: number;
  stretch: [number, number];
  height: number;
  seed: number;
}

const ISLANDS: IslandSpec[] = [
  // 南岸入口浅滩：低矮雪台，承托邮筒 / 扭蛋 / 冰湖码头
  { center: [4.0, 3.8], radius: 6.4, stretch: [1.5, 1.1], height: 0.15, seed: 11.3 },
  // 中央粒子圣诞树主岛（Tier 2）
  { center: [0, -0.9], radius: 4.3, stretch: [1.0, 1.3], height: 2.0, seed: 23.7 },
  // 西翼暖炉与萌宠岛（Tier 2）
  { center: [-7.6, -2.0], radius: 3.5, stretch: [1.0, 1.3], height: 2.0, seed: 37.1 },
  // 北崖星穹观景岛（Tier 3）
  { center: [0, -11.4], radius: 3.7, stretch: [1.15, 1.0], height: 4.6, seed: 51.9 },
];

const PINE_PLACEMENTS: Array<{ position: [number, number, number]; scale: number; yaw: number }> = [
  // 南岸
  { position: [-1.8, 0.14, 6.2], scale: 1.0, yaw: 0.4 },
  { position: [4.8, 0.13, 8.6], scale: 1.15, yaw: 1.3 },
  { position: [9.6, 0.12, 5.4], scale: 1.0, yaw: 2.1 },
  { position: [10.9, 0.1, 1.8], scale: 0.9, yaw: 0.8 },
  // 中央
  { position: [-1.9, 1.95, 0.4], scale: 1.0, yaw: 0.7 },
  { position: [2.35, 1.95, 0.25], scale: 0.88, yaw: 1.8 },
  { position: [1.8, 1.95, -2.5], scale: 0.95, yaw: 3.0 },
  { position: [-1.6, 1.95, -3.1], scale: 1.05, yaw: 2.4 },
  // 西翼
  { position: [-9.0, 1.95, -1.4], scale: 1.08, yaw: 0.2 },
  { position: [-8.4, 1.95, -3.2], scale: 0.92, yaw: 1.2 },
  { position: [-6.6, 1.95, -3.5], scale: 0.85, yaw: 2.6 },
  { position: [-9.4, 1.9, 0.9], scale: 0.9, yaw: 1.9 },
  // 北崖
  { position: [-2.2, 4.53, -11.9], scale: 1.1, yaw: 0.9 },
  { position: [2.4, 4.53, -12.2], scale: 1.02, yaw: 2.2 },
  { position: [2.2, 4.55, -9.9], scale: 0.86, yaw: 1.5 },
  { position: [-2.7, 4.54, -9.7], scale: 0.9, yaw: 0.3 },
];

const LAMP_POSITIONS: Array<[number, number, number]> = [
  [1.5, 0.16, 7.9],
  [1.5, 0.16, 5.6],
  [1.6, 2.0, 2.6],
  [-1.9, 2.0, 0.8],
  [-2.2, 2.0, -1.6],
  [1.7, 2.0, -3.0],
];

/* ------------------------------------------------------------------ */
/* 通用小件                                                             */
/* ------------------------------------------------------------------ */

function StarBeacon({
  position,
  color,
  offset = 0,
}: {
  position: [number, number, number];
  color: string;
  offset?: number;
}) {
  const accent = useMemo(() => new THREE.Color(color), [color]);
  const ringGeometry = useMemo(() => {
    const geometry = new THREE.RingGeometry(0.68, 0.88, 48);
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }, []);
  const beamGeometry = useMemo(() => new THREE.CylinderGeometry(0.025, 0.11, 1.65, 8, 1, true), []);
  const starGeometry = useMemo(() => new THREE.OctahedronGeometry(0.145, 0), []);
  const ringMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: accent.clone().multiplyScalar(1.45),
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [accent],
  );
  const beamMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: accent.clone().multiplyScalar(1.0),
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [accent],
  );
  const starMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: accent.clone().multiplyScalar(1.5),
        toneMapped: false,
      }),
    [accent],
  );
  const ringRef = useRef<THREE.Mesh>(null);
  const starRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime + offset;
    if (ringRef.current) {
      ringRef.current.rotation.z = elapsed * 0.55;
      ringRef.current.scale.setScalar(1 + Math.sin(elapsed * 1.4) * 0.05);
    }
    if (starRef.current) {
      starRef.current.position.y = 1.72 + Math.sin(elapsed * 1.6) * 0.12;
      starRef.current.rotation.y = elapsed * 0.9;
      starRef.current.rotation.x = Math.sin(elapsed * 0.7) * 0.3;
    }
  });

  return (
    <group position={position}>
      <mesh ref={ringRef} geometry={ringGeometry} material={ringMaterial} position-y={0.07} />
      <mesh geometry={beamGeometry} material={beamMaterial} position-y={0.9} />
      <mesh ref={starRef} geometry={starGeometry} material={starMaterial} position-y={1.72} />
    </group>
  );
}

function GuideDot({
  position,
  scale = 1,
}: {
  position: [number, number, number];
  scale?: number;
}) {
  return (
    <mesh position={position} scale={scale}>
      <sphereGeometry args={[0.045, 8, 6]} />
      <meshBasicMaterial
        color={new THREE.Color('#FFD875').multiplyScalar(1.55)}
        toneMapped={false}
      />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* 台阶 / 栈道 / 拱桥                                                   */
/* ------------------------------------------------------------------ */

function SnowStairs() {
  const waypoints = useMemo(() => findPath('postbox', 'tree', true).waypoints, []);
  const stepGeometry = useMemo(() => createRoundedSlabGeometry(2.7, 1.12, 0.22, 0.14), []);
  const stepMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#E9F3FC',
        roughness: 0.78,
        metalness: 0.03,
      }),
    [],
  );

  const steps = useMemo(() => {
    return waypoints.slice(1).map((waypoint, index) => {
      const previous = waypoints[index];
      const dx = waypoint[0] - previous[0];
      const dz = waypoint[2] - previous[2];
      return {
        position: [
          (waypoint[0] + previous[0]) / 2,
          waypoint[1] - 0.22,
          (waypoint[2] + previous[2]) / 2,
        ] as [number, number, number],
        yaw: Math.atan2(dx, dz),
      };
    });
  }, [waypoints]);

  return (
    <group>
      {steps.map((step, index) => (
        <group key={`step-${index}`}>
          <mesh
            geometry={stepGeometry}
            material={stepMaterial}
            position={step.position}
            rotation={[0, step.yaw, 0]}
          />
          {index % 2 === 0 ? (
            <GuideDot
              position={[
                step.position[0] + (index % 4 === 0 ? 1.18 : -1.18),
                step.position[1] + 0.27,
                step.position[2],
              ]}
              scale={0.7}
            />
          ) : null}
        </group>
      ))}
    </group>
  );
}

interface BoardwalkProps {
  points: Array<[number, number, number]>;
  plankGeometry: THREE.BufferGeometry;
  woodMaterial: THREE.Material;
  postGeometry: THREE.BufferGeometry;
}

function Boardwalk({ points, plankGeometry, woodMaterial, postGeometry }: BoardwalkProps) {
  const samples = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      points.map((point) => new THREE.Vector3(point[0], point[1], point[2])),
      false,
      'centripetal',
      0.5,
    );
    const length = curve.getLength();
    const count = Math.max(6, Math.ceil(length / 0.52));
    return Array.from({ length: count }, (_, index) => {
      const t = count === 1 ? 0 : index / (count - 1);
      const position = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      return {
        position: [position.x, position.y - 0.06, position.z] as [number, number, number],
        yaw: Math.atan2(tangent.x, tangent.z),
      };
    });
  }, [points]);

  return (
    <group>
      {samples.map((sample, index) => (
        <group key={`plank-${index}`}>
          <mesh
            geometry={plankGeometry}
            material={woodMaterial}
            position={sample.position}
            rotation={[0, sample.yaw, 0]}
          />
          {index % 5 === 0 ? (
            <>
              <mesh
                geometry={postGeometry}
                material={woodMaterial}
                position={[
                  sample.position[0] + Math.cos(sample.yaw) * 0.66,
                  sample.position[1] + 0.28,
                  sample.position[2] - Math.sin(sample.yaw) * 0.66,
                ]}
              />
              <mesh
                geometry={postGeometry}
                material={woodMaterial}
                position={[
                  sample.position[0] - Math.cos(sample.yaw) * 0.66,
                  sample.position[1] + 0.28,
                  sample.position[2] + Math.sin(sample.yaw) * 0.66,
                ]}
              />
            </>
          ) : null}
        </group>
      ))}
    </group>
  );
}

function ArchBridge() {
  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6B4A33', roughness: 0.82, metalness: 0.02 }),
    [],
  );
  const plankGeometry = useMemo(() => createRoundedSlabGeometry(1.15, 0.5, 0.12, 0.05), []);
  const railGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.82, 2.58, 0.88),
      new THREE.Vector3(-4.5, 2.82, 1.06),
      new THREE.Vector3(-5.25, 2.56, 1.28),
    ]);
    return new THREE.TubeGeometry(curve, 22, 0.045, 6, false);
  }, []);

  const samples = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.82, 2.06, 0.88),
      new THREE.Vector3(-4.2, 2.14, 0.96),
      new THREE.Vector3(-4.55, 2.18, 1.05),
      new THREE.Vector3(-4.9, 2.14, 1.16),
      new THREE.Vector3(-5.25, 2.06, 1.28),
    ]);
    const count = 16;
    return Array.from({ length: count }, (_, index) => {
      const t = index / (count - 1);
      const position = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      return {
        position: [position.x, position.y - 0.05, position.z] as [number, number, number],
        yaw: Math.atan2(tangent.x, tangent.z),
      };
    });
  }, []);

  return (
    <group>
      {samples.map((sample, index) => (
        <mesh
          key={`bridge-plank-${index}`}
          geometry={plankGeometry}
          material={woodMaterial}
          position={sample.position}
          rotation={[0, sample.yaw, 0]}
        />
      ))}
      <mesh geometry={railGeometry} material={woodMaterial} position={[0, 0, 0.62]} />
      <mesh geometry={railGeometry} material={woodMaterial} position={[0, 0, -0.62]} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 地标                                                                */
/* ------------------------------------------------------------------ */

function Postbox() {
  const pulseRef = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((state) => {
    if (pulseRef.current) {
      pulseRef.current.emissiveIntensity = 1.05 + Math.sin(state.clock.elapsedTime * 1.7) * 0.5;
    }
  });

  return (
    <group
      position={[
        PATH_NODES.postbox.position[0] - 0.75,
        PATH_NODES.postbox.position[1],
        PATH_NODES.postbox.position[2] + 0.28,
      ]}
      rotation={[0, 0.36, 0]}
    >
      <mesh position={[0, 0.55, 0]}>
        <cylinderGeometry args={[0.34, 0.4, 0.9, 18]} />
        <meshStandardMaterial color="#B3202F" roughness={0.42} metalness={0.32} />
      </mesh>
      <mesh position={[0, 1.0, 0]}>
        <sphereGeometry args={[0.35, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#9E1B2B" roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 1.06, 0]} scale={[1.08, 0.22, 1.08]}>
        <sphereGeometry args={[0.34, 16, 10]} />
        <meshStandardMaterial color="#F1F5FA" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.35, 0.34]}>
        <torusGeometry args={[0.22, 0.035, 8, 24]} />
        <meshStandardMaterial color="#E8B65A" roughness={0.3} metalness={0.65} />
      </mesh>
      <mesh position={[0, 0.63, 0.37]}>
        <boxGeometry args={[0.28, 0.05, 0.03]} />
        <meshBasicMaterial color="#1B1016" />
      </mesh>
      <mesh position={[0.32, 0.88, 0]}>
        <boxGeometry args={[0.02, 0.34, 0.16]} />
        <meshStandardMaterial color="#E8B65A" metalness={0.7} roughness={0.28} />
      </mesh>
      <mesh position={[0, 1.23, 0]}>
        <sphereGeometry args={[0.07, 12, 10]} />
        <meshStandardMaterial
          ref={pulseRef}
          color="#FFE7A8"
          emissive="#FFB347"
          emissiveIntensity={1.3}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.05, 0]} scale={[1.1, 0.18, 1.1]}>
        <sphereGeometry args={[0.55, 18, 10]} />
        <meshStandardMaterial color="#EAF3FC" roughness={0.9} />
      </mesh>
    </group>
  );
}

function GachaMachine() {
  const balls = useMemo(() => {
    let seed = 77;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const palette = ['#FF8EC7', '#4FFFB0', '#FFD875', '#B388FF', '#FF7EB3', '#9EFFEB'];
    return Array.from({ length: 9 }, (_, index) => {
      const angle = random() * Math.PI * 2;
      const radius = random() * 0.31;
      return {
        id: index,
        position: [Math.cos(angle) * radius, 0.95 + random() * 0.24, Math.sin(angle) * radius] as [
          number,
          number,
          number,
        ],
        color: palette[index % palette.length],
      };
    });
  }, []);

  return (
    <group
      position={[
        PATH_NODES.gacha.position[0] + 0.42,
        PATH_NODES.gacha.position[1],
        PATH_NODES.gacha.position[2] + 0.24,
      ]}
    >
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.95, 1.02, 0.2, 28]} />
        <meshStandardMaterial color="#E7F2FC" roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.43, 0.52, 0.5, 22]} />
        <meshStandardMaterial color="#8C6AD6" roughness={0.35} metalness={0.25} />
      </mesh>
      <mesh position={[0, 1.02, 0]}>
        <sphereGeometry args={[0.58, 24, 18]} />
        <meshPhysicalMaterial
          color="#CBEFFF"
          transparent
          opacity={0.26}
          roughness={0.06}
          metalness={0.1}
          depthWrite={false}
        />
      </mesh>
      {balls.map((ball) => (
        <mesh key={ball.id} position={ball.position}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshStandardMaterial color={ball.color} roughness={0.32} metalness={0.1} />
        </mesh>
      ))}
      <mesh position={[0, 1.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.6, 0.022, 8, 40]} />
        <meshStandardMaterial color="#E8B65A" metalness={0.7} roughness={0.28} />
      </mesh>
      {[
        [0.5, 0.5],
        [-0.5, 0.5],
        [0.5, -0.5],
        [-0.5, -0.5],
      ].map(([x, z], index) => (
        <mesh key={`gacha-frame-${index}`} position={[x, 1.08, z]}>
          <cylinderGeometry args={[0.014, 0.014, 0.92, 6]} />
          <meshStandardMaterial color="#C9A45C" metalness={0.7} roughness={0.32} />
        </mesh>
      ))}
      <mesh position={[0, 1.57, 0]}>
        <cylinderGeometry args={[0.4, 0.44, 0.1, 20]} />
        <meshStandardMaterial
          color="#FFE7A8"
          emissive="#FFB347"
          emissiveIntensity={0.5}
          metalness={0.5}
          roughness={0.3}
        />
      </mesh>
      <mesh position={[0.45, 0.78, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 0.34, 8]} />
        <meshStandardMaterial color="#E8B65A" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[0.45, 0.78, 0.46]}>
        <torusGeometry args={[0.09, 0.022, 8, 16]} />
        <meshStandardMaterial color="#E8B65A" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.34, 0.43]}>
        <boxGeometry args={[0.32, 0.2, 0.06]} />
        <meshStandardMaterial color="#231B33" roughness={0.7} />
      </mesh>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
        const angle = (index / 8) * Math.PI * 2;
        return (
          <mesh
            key={`gacha-bulb-${index}`}
            position={[Math.cos(angle) * 0.88, 0.23, Math.sin(angle) * 0.88]}
          >
            <sphereGeometry args={[0.035, 8, 6]} />
            <meshBasicMaterial
              color={new THREE.Color(index % 2 === 0 ? '#FFD875' : '#FF8EC7').multiplyScalar(1.5)}
              toneMapped={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function FloatingLanterns() {
  const groupRef = useRef<THREE.Group>(null);
  const positions = useMemo<Array<[number, number, number]>>(
    () => [
      [12.2, 0.36, -1.7],
      [12.7, 0.34, -0.2],
      [11.7, 0.32, 0.8],
    ],
    [],
  );

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) {
      return;
    }
    group.children.forEach((child, index) => {
      const phase = state.clock.elapsedTime * 0.9 + index * 1.7;
      child.position.y = positions[index][1] + Math.sin(phase) * 0.08;
      child.rotation.y += 0.002;
    });
  });

  return (
    <group ref={groupRef}>
      {positions.map((position, index) => (
        <group key={`lantern-${index}`} position={position}>
          <mesh>
            <boxGeometry args={[0.26, 0.34, 0.26]} />
            <meshStandardMaterial
              color="#FFD9A0"
              emissive="#FFB347"
              emissiveIntensity={1.45}
              transparent
              opacity={0.88}
              roughness={0.4}
            />
          </mesh>
          <mesh position={[0, 0.23, 0]}>
            <coneGeometry args={[0.22, 0.12, 4]} />
            <meshStandardMaterial color="#8B4C2E" roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function LakeDock() {
  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6B4A33', roughness: 0.85 }),
    [],
  );
  const plankGeometry = useMemo(() => createRoundedSlabGeometry(1.2, 0.5, 0.1, 0.05), []);
  const postGeometry = useMemo(() => new THREE.CylinderGeometry(0.045, 0.06, 0.62, 7), []);
  const pierPoints = useMemo<Array<[number, number, number]>>(
    () => [
      [8.4, 0.2, -0.8],
      [9.4, 0.2, -1.15],
      [10.3, 0.2, -1.3],
      [11.15, 0.2, -1.22],
    ],
    [],
  );

  return (
    <group>
      <Boardwalk
        points={pierPoints}
        plankGeometry={plankGeometry}
        woodMaterial={woodMaterial}
        postGeometry={postGeometry}
      />

      {[
        [10.85, 0.2, -0.55],
        [10.85, 0.2, -1.95],
      ].map((position, index) => (
        <group key={`dock-lamp-${index}`} position={position as [number, number, number]}>
          <mesh position-y={0.48}>
            <cylinderGeometry args={[0.035, 0.05, 0.95, 7]} />
            <meshStandardMaterial color="#4B3828" roughness={0.8} />
          </mesh>
          <mesh position-y={1.0}>
            <sphereGeometry args={[0.16, 14, 10]} />
            <meshStandardMaterial
              color="#FFE7B0"
              emissive="#FFB347"
              emissiveIntensity={1.55}
              roughness={0.4}
            />
          </mesh>
          <mesh position-y={1.19}>
            <coneGeometry args={[0.22, 0.16, 8]} />
            <meshStandardMaterial color="#F1F5FA" roughness={0.85} />
          </mesh>
        </group>
      ))}

      <FloatingLanterns />
      <StarBeacon position={[10.35, 0.2, -2.2]} color={LANDMARK_META.lake.accent} offset={1.2} />
    </group>
  );
}

function GiftBoxes() {
  const gifts = [
    { position: [1.1, 0.22, 1.05] as [number, number, number], size: [0.52, 0.46, 0.52], color: '#B3202F', ribbon: '#FFD875' },
    { position: [-1.2, 0.2, 1.15] as [number, number, number], size: [0.42, 0.4, 0.42], color: '#2D6A67', ribbon: '#FFE9F4' },
    { position: [1.55, 0.2, -0.15] as [number, number, number], size: [0.38, 0.44, 0.38], color: '#8C6AD6', ribbon: '#FFD875' },
  ];

  return (
    <group>
      {gifts.map((gift, index) => (
        <group key={`gift-${index}`} position={gift.position}>
          <RoundedBox args={gift.size as [number, number, number]} radius={0.05} smoothness={3}>
            <meshStandardMaterial color={gift.color} roughness={0.48} metalness={0.08} />
          </RoundedBox>
          <mesh position={[0, 0.01, 0]}>
            <boxGeometry args={[gift.size[0] * 1.02, gift.size[1] * 1.02, 0.07]} />
            <meshStandardMaterial color={gift.ribbon} roughness={0.32} metalness={0.28} />
          </mesh>
          <mesh position={[0, 0.01, 0]}>
            <boxGeometry args={[0.07, gift.size[1] * 1.02, gift.size[2] * 1.02]} />
            <meshStandardMaterial color={gift.ribbon} roughness={0.32} metalness={0.28} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function TreeLandmark() {
  const treeGeometry = useMemo(createPineGeometry, []);
  const treeMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }),
    [],
  );
  const spiral = useMemo(() => {
    const count = 360;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const gold = new THREE.Color('#FFD875');
    const mint = new THREE.Color('#9EFFEB');
    for (let index = 0; index < count; index += 1) {
      const t = index / (count - 1);
      const angle = t * Math.PI * 11;
      const radius = (1 - t * 0.78) * 1.38;
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = 0.32 + t * 3.78;
      positions[index * 3 + 2] = Math.sin(angle) * radius;
      const color = index % 3 === 0 ? mint : gold;
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  }, []);
  const spiralMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.1,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        sizeAttenuation: true,
      }),
    [],
  );
  const spiralRef = useRef<THREE.Points>(null);
  const starRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    if (spiralRef.current) {
      spiralRef.current.rotation.y = elapsed * 0.14;
    }
    if (starRef.current) {
      starRef.current.rotation.y = elapsed * 0.8;
      starRef.current.position.y = 4.42 + Math.sin(elapsed * 1.3) * 0.08;
    }
  });

  return (
    <group
      position={[
        PATH_NODES.tree.position[0] + 0.1,
        PATH_NODES.tree.position[1] - 0.18,
        PATH_NODES.tree.position[2] - 1.25,
      ]}
    >
      <mesh geometry={treeGeometry} material={treeMaterial} scale={[1.9, 2.12, 1.9]} />
      <points ref={spiralRef} geometry={spiral} material={spiralMaterial} />
      <mesh ref={starRef} position={[0, 4.42, 0]}>
        <octahedronGeometry args={[0.26, 0]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFD875').multiplyScalar(1.3)}
          toneMapped={false}
        />
      </mesh>
      <GiftBoxes />
    </group>
  );
}

function SmokePuffs() {
  const groupRef = useRef<THREE.Group>(null);
  const materials = useMemo(
    () =>
      Array.from({ length: 4 }, () =>
        new THREE.MeshBasicMaterial({
          color: '#D9E4F0',
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
        }),
      ),
    [],
  );

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    group.children.forEach((child, index) => {
      const progress = (elapsed * 0.18 + index * 0.25) % 1;
      child.position.y = 1.95 + progress * 1.25;
      child.position.x = 0.55 + Math.sin(progress * 5 + index) * 0.16;
      child.scale.setScalar(0.14 + progress * 0.3);
      const material = materials[index];
      material.opacity = (1 - progress) * 0.22;
    });
  });

  return (
    <group ref={groupRef}>
      {materials.map((material, index) => (
        <mesh key={`smoke-${index}`} material={material}>
          <sphereGeometry args={[1, 10, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function CabinLandmark() {
  const bodyGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-1.05, 0);
    shape.lineTo(1.05, 0);
    shape.lineTo(0, 1.65);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 1.7,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.06,
      bevelThickness: 0.06,
      curveSegments: 4,
    });
    geometry.translate(0, 0, -0.85);
    geometry.computeVertexNormals();
    return geometry;
  }, []);
  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6A4630', roughness: 0.85 }),
    [],
  );
  const snowMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#F1F5FA', roughness: 0.82 }),
    [],
  );
  const windowMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFD9A0',
        emissive: '#FFB347',
        emissiveIntensity: 0.95,
        roughness: 0.35,
      }),
    [],
  );
  const bulbs = useMemo(() => {
    const positions: Array<[number, number, number, string]> = [];
    for (let index = 0; index < 6; index += 1) {
      const t = index / 5;
      positions.push([1.02 - t * 1.02, 0.16 + t * 1.52, 0.96, index % 2 === 0 ? '#FFD875' : '#FF8EC7']);
      positions.push([-1.02 + t * 1.02, 0.16 + t * 1.52, 0.96, index % 2 === 0 ? '#9EFFEB' : '#FFD875']);
    }
    return positions;
  }, []);

  return (
    <group
      position={[
        PATH_NODES.cabin.position[0] - 1.0,
        PATH_NODES.cabin.position[1] - 0.2,
        PATH_NODES.cabin.position[2] - 0.8,
      ]}
      rotation={[0, 0.5, 0]}
    >
      <mesh geometry={bodyGeometry} material={woodMaterial} />
      <mesh position={[0, 0.06, 0]} scale={[1.25, 0.2, 1.25]} material={snowMaterial}>
        <sphereGeometry args={[1.1, 18, 10]} />
      </mesh>

      <RoundedBox
        args={[1.5, 0.1, 1.96]}
        radius={0.04}
        smoothness={3}
        position={[-0.52, 0.92, 0]}
        rotation={[0, 0, 0.96]}
      >
        <meshStandardMaterial color="#F1F5FA" roughness={0.82} />
      </RoundedBox>
      <RoundedBox
        args={[1.5, 0.1, 1.96]}
        radius={0.04}
        smoothness={3}
        position={[0.52, 0.92, 0]}
        rotation={[0, 0, -0.96]}
      >
        <meshStandardMaterial color="#F1F5FA" roughness={0.82} />
      </RoundedBox>

      <mesh position={[0, 0.42, 0.89]}>
        <boxGeometry args={[0.5, 0.82, 0.04]} />
        <meshStandardMaterial color="#3B261A" roughness={0.7} />
      </mesh>
      <mesh position={[0.16, 0.38, 0.92]}>
        <sphereGeometry args={[0.025, 8, 6]} />
        <meshStandardMaterial color="#FFD875" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[-0.42, 0.74, 0.88]} material={windowMaterial}>
        <boxGeometry args={[0.3, 0.32, 0.035]} />
      </mesh>
      <mesh position={[0.42, 0.74, 0.88]} material={windowMaterial}>
        <boxGeometry args={[0.3, 0.32, 0.035]} />
      </mesh>

      <mesh position={[0.55, 1.48, -0.34]}>
        <cylinderGeometry args={[0.13, 0.16, 0.6, 10]} />
        <meshStandardMaterial color="#55483E" roughness={0.9} />
      </mesh>
      <mesh position={[0.55, 1.8, -0.34]}>
        <cylinderGeometry args={[0.16, 0.14, 0.08, 10]} />
        <meshStandardMaterial color="#F1F5FA" roughness={0.85} />
      </mesh>
      <SmokePuffs />

      {bulbs.map((bulb, index) => (
        <mesh key={`bulb-${index}`} position={[bulb[0], bulb[1], bulb[2]]}>
          <sphereGeometry args={[0.035, 8, 6]} />
          <meshBasicMaterial
            color={new THREE.Color(bulb[3]).multiplyScalar(1.05)}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function PetCorner() {
  const catMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#F4E9D8', roughness: 0.88 }),
    [],
  );
  const patchMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#D9A066', roughness: 0.9 }),
    [],
  );
  const darkMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#2A1F1A', roughness: 0.6 }),
    [],
  );
  const tailGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, 0.14, -0.24),
      new THREE.Vector3(0.28, 0.16, -0.42),
      new THREE.Vector3(0.42, 0.44, -0.34),
      new THREE.Vector3(0.34, 0.62, -0.16),
    ]);
    return new THREE.TubeGeometry(curve, 16, 0.045, 6, false);
  }, []);
  const planetRef = useRef<THREE.Group>(null);
  const steamRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    if (planetRef.current) {
      planetRef.current.rotation.y = elapsed * 0.4;
      planetRef.current.position.y = 1.55 + Math.sin(elapsed * 0.9) * 0.06;
    }
    if (steamRef.current) {
      steamRef.current.children.forEach((child, index) => {
        const progress = (elapsed * 0.32 + index * 0.33) % 1;
        child.position.y = 0.5 + progress * 0.45;
        child.scale.setScalar(0.06 + progress * 0.07);
      });
    }
  });

  return (
    <group
      position={[
        PATH_NODES.pet.position[0] - 0.8,
        PATH_NODES.pet.position[1] - 0.2,
        PATH_NODES.pet.position[2] - 0.6,
      ]}
    >
      <mesh position={[0, 0.04, 0]} scale={[1.15, 0.18, 0.95]}>
        <sphereGeometry args={[1, 18, 10]} />
        <meshStandardMaterial color="#EAF3FC" roughness={0.9} />
      </mesh>

      <group position={[0, 0.17, 0]}>
        <mesh position={[0, 0.3, 0]} scale={[1, 0.92, 1.1]} material={catMaterial}>
          <sphereGeometry args={[0.3, 16, 12]} />
        </mesh>
        <mesh position={[0, 0.58, 0.1]} material={catMaterial}>
          <sphereGeometry args={[0.23, 16, 12]} />
        </mesh>
        <mesh position={[-0.13, 0.76, 0.1]} material={patchMaterial}>
          <coneGeometry args={[0.08, 0.16, 5]} />
        </mesh>
        <mesh position={[0.13, 0.76, 0.1]} material={patchMaterial}>
          <coneGeometry args={[0.08, 0.16, 5]} />
        </mesh>
        <mesh position={[-0.09, 0.6, 0.3]} material={darkMaterial}>
          <sphereGeometry args={[0.022, 8, 6]} />
        </mesh>
        <mesh position={[0.09, 0.6, 0.3]} material={darkMaterial}>
          <sphereGeometry args={[0.022, 8, 6]} />
        </mesh>
        <mesh position={[0, 0.55, 0.32]}>
          <sphereGeometry args={[0.018, 8, 6]} />
          <meshStandardMaterial color="#FF8EC7" roughness={0.5} />
        </mesh>
        <mesh geometry={tailGeometry} material={patchMaterial} />
        <mesh position={[0, 0.24, 0.06]} material={patchMaterial}>
          <sphereGeometry args={[0.14, 12, 8]} />
        </mesh>
      </group>

      <group position={[0.72, 0.2, 0.35]}>
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.18, 0.14, 0.42, 16]} />
          <meshPhysicalMaterial
            color="#FFE5F1"
            transparent
            opacity={0.5}
            roughness={0.12}
            metalness={0.05}
          />
        </mesh>
        <mesh position={[0, 0.18, 0]}>
          <cylinderGeometry args={[0.15, 0.12, 0.3, 16]} />
          <meshStandardMaterial
            color="#FF8EC7"
            emissive="#FF7EB3"
            emissiveIntensity={0.35}
            roughness={0.4}
          />
        </mesh>
        <mesh position={[0, 0.45, 0]}>
          <sphereGeometry args={[0.16, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#FFF7EC" roughness={0.6} />
        </mesh>
        <mesh position={[0.06, 0.56, 0]} rotation={[0, 0, -0.18]}>
          <cylinderGeometry args={[0.014, 0.014, 0.5, 6]} />
          <meshStandardMaterial color="#FFD875" roughness={0.5} />
        </mesh>
        <group ref={steamRef}>
          {[0, 1, 2].map((index) => (
            <mesh key={`steam-${index}`} position={[0.02 + index * 0.04, 0.5, 0]}>
              <sphereGeometry args={[1, 8, 6]} />
              <meshBasicMaterial color="#FFEFF5" transparent opacity={0.18} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>

      <group ref={planetRef} position={[-0.95, 1.55, -0.2]}>
        <mesh>
          <torusGeometry args={[0.42, 0.028, 8, 32]} />
          <meshBasicMaterial
            color={new THREE.Color('#FF8EC7').multiplyScalar(1.3)}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2.8, 0, 0]}>
          <torusGeometry args={[0.5, 0.018, 8, 32]} />
          <meshBasicMaterial
            color={new THREE.Color('#FFD875').multiplyScalar(1.2)}
            toneMapped={false}
          />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.14, 14, 10]} />
          <meshStandardMaterial color="#FFB7D8" emissive="#FF7EB3" emissiveIntensity={0.6} />
        </mesh>
      </group>
    </group>
  );
}

function Observatory() {
  const archGeometry = useMemo(() => new THREE.TorusGeometry(1.5, 0.09, 10, 40, Math.PI), []);
  const archGlow = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFE7A8',
        emissive: '#FFD875',
        emissiveIntensity: 1.55,
        metalness: 0.35,
        roughness: 0.3,
      }),
    [],
  );
  const pillarMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#CFE3F2',
        emissive: '#39E5C9',
        emissiveIntensity: 0.32,
        roughness: 0.45,
        metalness: 0.15,
      }),
    [],
  );
  const ringRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (ringRef.current) {
      ringRef.current.rotation.y = state.clock.elapsedTime * 0.32;
    }
  });

  return (
    <group
      position={[
        PATH_NODES.observatory.position[0],
        PATH_NODES.observatory.position[1],
        PATH_NODES.observatory.position[2] - 0.9,
      ]}
    >
      <mesh position={[0, -0.06, 0]}>
        <cylinderGeometry args={[1.6, 1.78, 0.28, 32]} />
        <meshStandardMaterial color="#E8F2FC" roughness={0.8} />
      </mesh>

      <mesh position={[-1.5, 1.16, 0]} material={pillarMaterial}>
        <cylinderGeometry args={[0.09, 0.12, 2.3, 12]} />
      </mesh>
      <mesh position={[1.5, 1.16, 0]} material={pillarMaterial}>
        <cylinderGeometry args={[0.09, 0.12, 2.3, 12]} />
      </mesh>
      <mesh position={[0, 2.3, 0]} geometry={archGeometry} material={archGlow} />
      <mesh position={[0, 3.86, 0]}>
        <octahedronGeometry args={[0.22, 0]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFD875').multiplyScalar(1.8)}
          toneMapped={false}
        />
      </mesh>

      <group ref={ringRef} position={[0, 0.22, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.05, 0.025, 8, 44]} />
          <meshBasicMaterial
            color={new THREE.Color('#9EFFEB').multiplyScalar(1.3)}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position-y={0.18}>
          <torusGeometry args={[0.78, 0.018, 8, 36]} />
          <meshBasicMaterial
            color={new THREE.Color('#FF8EC7').multiplyScalar(1.15)}
            toneMapped={false}
          />
        </mesh>
      </group>

      <mesh position={[0, 0.18, 0]}>
        <cylinderGeometry args={[0.55, 0.7, 0.16, 24]} />
        <meshStandardMaterial color="#8B93B8" roughness={0.6} metalness={0.3} />
      </mesh>
      {[
        [-0.22, 0.45, 0.06],
        [0.02, 0.5, -0.16],
        [0.24, 0.42, 0.12],
      ].map((position, index) => (
        <group key={`launcher-${index}`} position={position as [number, number, number]}>
          <mesh rotation={[0.16, 0, 0.1]}>
            <cylinderGeometry args={[0.07, 0.09, 0.62, 10]} />
            <meshStandardMaterial color="#5B4A6E" roughness={0.5} metalness={0.35} />
          </mesh>
          <mesh position={[0, 0.36, 0]}>
            <sphereGeometry args={[0.055, 10, 8]} />
            <meshBasicMaterial
              color={new THREE.Color('#FFD875').multiplyScalar(1.6)}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      <StarBeacon position={[1.95, 0, -0.35]} color={LANDMARK_META.observatory.accent} offset={2.4} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 路灯                                                                */
/* ------------------------------------------------------------------ */

function StreetLamp({ position }: { position: [number, number, number] }) {
  const litRef = useRef(0);
  const lightRef = useRef<THREE.PointLight>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const glassMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#3A2A1A',
        emissive: '#FFB347',
        emissiveIntensity: 0.45,
        roughness: 0.4,
      }),
    [],
  );
  const haloMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFD9A0').multiplyScalar(1.15),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const dx = travelerRuntimePosition.x - position[0];
    const dy = travelerRuntimePosition.y - position[1];
    const dz = travelerRuntimePosition.z - position[2];
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (distance < 2.8) {
      litRef.current = Math.min(1, litRef.current + delta * 2.6);
    }

    const lit = litRef.current;
    const flicker = 0.06 * Math.sin(elapsed * 1.9 + position[0] * 2.3) * lit;
    glassMaterial.emissiveIntensity = 0.25 + lit * 0.9 + flicker;
    haloMaterial.opacity = lit * 0.07;
    if (lightRef.current) {
      lightRef.current.intensity = lit * 1.3;
    }
    if (haloRef.current) {
      haloRef.current.scale.setScalar(0.7 + lit * 0.15);
    }
  });

  return (
    <group position={position}>
      <mesh position-y={0.9}>
        <cylinderGeometry args={[0.035, 0.055, 1.8, 8]} />
        <meshStandardMaterial color="#2B3344" metalness={0.6} roughness={0.42} />
      </mesh>
      <mesh position-y={1.82} material={glassMaterial}>
        <boxGeometry args={[0.21, 0.28, 0.21]} />
      </mesh>
      <mesh position-y={2.02}>
        <coneGeometry args={[0.2, 0.16, 6]} />
        <meshStandardMaterial color="#F1F5FA" roughness={0.82} />
      </mesh>
      <mesh position-y={1.63}>
        <cylinderGeometry args={[0.17, 0.12, 0.07, 8]} />
        <meshStandardMaterial color="#2B3344" metalness={0.6} roughness={0.42} />
      </mesh>
      <mesh ref={haloRef} position-y={1.82} material={haloMaterial}>
        <sphereGeometry args={[0.26, 12, 10]} />
      </mesh>
      <pointLight
        ref={lightRef}
        position-y={1.82}
        color="#FFB347"
        intensity={0}
        distance={5.5}
        decay={2}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 雪丘与礁石细节                                                       */
/* ------------------------------------------------------------------ */

const SNOW_MOUNDS: Array<{ position: [number, number, number]; scale: [number, number, number] }> = [
  { position: [-2.4, 0.17, 7.6], scale: [0.95, 0.2, 0.72] },
  { position: [3.3, 0.17, 8.8], scale: [1.15, 0.18, 0.82] },
  { position: [9.9, 0.16, 4.4], scale: [1.2, 0.2, 0.85] },
  { position: [10.7, 0.15, 2.7], scale: [0.85, 0.17, 0.65] },
  { position: [2.6, 2.02, 2.7], scale: [0.9, 0.22, 0.7] },
  { position: [-2.9, 2.02, 2.1], scale: [0.8, 0.2, 0.62] },
  { position: [2.1, 2.02, -3.2], scale: [0.92, 0.2, 0.7] },
  { position: [-2.2, 2.02, -2.9], scale: [0.72, 0.17, 0.58] },
  { position: [-9.1, 2.02, -2.8], scale: [0.82, 0.2, 0.68] },
  { position: [-7.2, 2.02, -4.4], scale: [0.9, 0.18, 0.7] },
  { position: [-9.8, 2.01, 0.4], scale: [0.7, 0.16, 0.56] },
  { position: [-2.0, 4.61, -10.8], scale: [0.8, 0.18, 0.62] },
  { position: [1.9, 4.61, -12.3], scale: [0.9, 0.2, 0.7] },
  { position: [2.8, 4.6, -9.8], scale: [0.72, 0.16, 0.58] },
];

const BOULDERS: Array<{ position: [number, number, number]; scale: [number, number, number] }> = [
  { position: [-1.3, 0.18, 9.4], scale: [0.32, 0.2, 0.26] },
  { position: [10.9, 0.15, 5.6], scale: [0.26, 0.16, 0.22] },
  { position: [3.6, 2.02, 3.7], scale: [0.34, 0.2, 0.28] },
  { position: [-2.5, 2.02, -3.6], scale: [0.28, 0.18, 0.24] },
  { position: [-9.6, 2.02, 1.7], scale: [0.3, 0.19, 0.24] },
  { position: [-4.9, 2.02, -3.2], scale: [0.24, 0.15, 0.2] },
  { position: [2.5, 4.6, -12.7], scale: [0.32, 0.2, 0.26] },
  { position: [-2.8, 4.6, -9.5], scale: [0.24, 0.15, 0.2] },
];

function TerrainDetails() {
  const moundGeometry = useMemo(() => new THREE.SphereGeometry(1, 16, 10), []);
  const boulderGeometry = useMemo(() => new THREE.SphereGeometry(1, 14, 10), []);
  const moundMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#DDEBF7', roughness: 0.92, metalness: 0.02 }),
    [],
  );
  const boulderMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#8FA9C2', roughness: 0.88, metalness: 0.05 }),
    [],
  );

  return (
    <group>
      {SNOW_MOUNDS.map((mound, index) => (
        <mesh
          key={`snow-mound-${index}`}
          geometry={moundGeometry}
          material={moundMaterial}
          position={mound.position}
          scale={mound.scale}
        />
      ))}
      {BOULDERS.map((boulder, index) => (
        <mesh
          key={`boulder-${index}`}
          geometry={boulderGeometry}
          material={boulderMaterial}
          position={boulder.position}
          scale={boulder.scale}
        />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 岛屿主体                                                             */
/* ------------------------------------------------------------------ */

export default function IslandTerrain() {
  const islandGeometries = useMemo(
    () => ISLANDS.map((spec) => createIslandGeometry(spec)),
    [],
  );
  const terrainMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.03,
      }),
    [],
  );
  const pineGeometry = useMemo(createPineGeometry, []);
  const pineMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 }),
    [],
  );
  const pineRef = useRef<THREE.InstancedMesh>(null);

  const woodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6B4A33', roughness: 0.84, metalness: 0.02 }),
    [],
  );
  const plankGeometry = useMemo(() => createRoundedSlabGeometry(1.15, 0.46, 0.12, 0.06), []);
  const postGeometry = useMemo(() => new THREE.CylinderGeometry(0.04, 0.055, 0.56, 7), []);
  const boardwalkPoints = useMemo<Array<[number, number, number]>>(
    () => [
      [0, 0.2, 8.8],
      [2.6, 0.2, 7.8],
      [6.2, 0.2, 5.8],
      [7.7, 0.2, 2.8],
      [8.4, 0.2, -0.8],
    ],
    [],
  );

  useLayoutEffect(() => {
    const mesh = pineRef.current;
    if (!mesh) {
      return;
    }
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    PINE_PLACEMENTS.forEach((placement, index) => {
      quaternion.setFromEuler(new THREE.Euler(0, placement.yaw, 0));
      position.set(placement.position[0], placement.position[1], placement.position[2]);
      scale.set(placement.scale, placement.scale * 1.08, placement.scale);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <group>
      {islandGeometries.map((geometry, index) => (
        <mesh
          key={`island-${index}`}
          geometry={geometry}
          material={terrainMaterial}
          receiveShadow
        />
      ))}

      <instancedMesh
        ref={pineRef}
        args={[pineGeometry, pineMaterial, PINE_PLACEMENTS.length]}
        frustumCulled={false}
      />

      <TerrainDetails />
      <SnowStairs />
      <Boardwalk
        points={boardwalkPoints}
        plankGeometry={plankGeometry}
        woodMaterial={woodMaterial}
        postGeometry={postGeometry}
      />
      <ArchBridge />

      <Postbox />
      <GachaMachine />
      <LakeDock />
      <TreeLandmark />
      <CabinLandmark />
      <PetCorner />
      <Observatory />

      <StarBeacon position={[0.85, 0.2, 9.55]} color={LANDMARK_META.postbox.accent} offset={0.4} />
      <StarBeacon position={[8.15, 0.2, 7.25]} color={LANDMARK_META.gacha.accent} offset={2.9} />
      <StarBeacon position={[1.8, 2.2, 1.05]} color={LANDMARK_META.tree.accent} offset={4.2} />
      <StarBeacon position={[-7.6, 2.2, 2.55]} color={LANDMARK_META.cabin.accent} offset={1.6} />
      <StarBeacon position={[-4.45, 2.2, -5.9]} color={LANDMARK_META.pet.accent} offset={3.5} />

      {LAMP_POSITIONS.map((position, index) => (
        <StreetLamp key={`lamp-${index}`} position={position} />
      ))}

      {/* 地标暖光：树顶 / 木屋窗口 / 星桥转轴 */}
      <pointLight position={[0, 5.6, 0.2]} color="#FFD875" intensity={3} distance={11} decay={2} />
      <pointLight position={[-7.2, 3.4, 1.2]} color="#FFB347" intensity={3} distance={7} decay={2} />
      <pointLight position={[0, 3.6, -4.8]} color="#9EFFEB" intensity={2.5} distance={6} decay={2} />
    </group>
  );
}
