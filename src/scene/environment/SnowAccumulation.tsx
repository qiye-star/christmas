/**
 * 实时落雪堆积系统 + 木屋旁自然长出的可爱小雪人 + 雪地视角钻石微闪（Glint）。
 *
 * - 随着雪花飘落，`hubRuntime.snowDepth` 从 0.14 柔和累积到 1.0（约 36 秒）：
 *   1. 全岛 18 处蓬松奶油雪丘随积雪变厚缓缓鼓起增厚；
 *   2. 木屋旁雪地从圆滚滚雪球底座 → 小脑袋 → 红围巾与胡萝卜鼻一步步“长”出呆萌小雪人（点击可欢快弹跳抖雪）；
 *   3. 240 颗雪地冰晶微闪（视角相关 Glint Shader）：旋转镜头时雪坡闪烁细碎银蓝钻光；
 *   4. 点击底部 `❄️` 扫雪或戳小雪人可瞬间扬起一阵晶莹雪雾并重新开始堆雪！
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { hubRuntime, triggerSnowSweep } from '../hubRuntime';
import { terrainHeightAt, WATER_LEVEL } from './seabedField';

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/* ------------------------------------------------------------------ */
/* 18 处动态蓬松积雪丘（随 snowDepth 实时膨胀堆积）                       */
/* ------------------------------------------------------------------ */

const DRIFT_SPOTS: ReadonlyArray<{ x: number; z: number; sx: number; sy: number; sz: number }> = [
  // 南岸邮筒岛
  { x: -1.1, z: 8.6, sx: 0.72, sy: 0.24, sz: 0.58 },
  { x: 1.4, z: 7.4, sx: 0.65, sy: 0.22, sz: 0.54 },
  { x: -0.4, z: 6.4, sx: 0.56, sy: 0.18, sz: 0.48 },
  // 扭蛋岛
  { x: 5.5, z: 6.3, sx: 0.66, sy: 0.22, sz: 0.58 },
  { x: 7.0, z: 5.1, sx: 0.58, sy: 0.2, sz: 0.52 },
  // 中央圣诞树岛
  { x: -1.4, z: 1.2, sx: 0.78, sy: 0.26, sz: 0.62 },
  { x: 1.9, z: 1.4, sx: 0.7, sy: 0.24, sz: 0.56 },
  { x: 2.1, z: -1.6, sx: 0.74, sy: 0.25, sz: 0.62 },
  { x: -1.8, z: -2.0, sx: 0.68, sy: 0.22, sz: 0.58 },
  { x: 0.5, z: -3.2, sx: 0.64, sy: 0.2, sz: 0.54 },
  // 西翼木屋岛
  { x: -5.8, z: 0.8, sx: 0.75, sy: 0.26, sz: 0.64 },
  { x: -8.2, z: -0.3, sx: 0.82, sy: 0.28, sz: 0.68 },
  { x: -7.4, z: -2.5, sx: 0.72, sy: 0.24, sz: 0.6 },
  { x: -5.2, z: -2.9, sx: 0.62, sy: 0.2, sz: 0.52 },
  // 北崖星穹台
  { x: -1.5, z: -10.8, sx: 0.68, sy: 0.24, sz: 0.56 },
  { x: 1.6, z: -11.0, sx: 0.72, sy: 0.25, sz: 0.58 },
  { x: -0.9, z: -9.1, sx: 0.55, sy: 0.19, sz: 0.46 },
  { x: 1.2, z: -9.3, sx: 0.58, sy: 0.2, sz: 0.48 },
];

const SNOWMAN_X = -5.15;
const SNOWMAN_Z = 1.25;
const GLINT_COUNT = 240;
const SHAKE_PUFF_COUNT = 42;

/* ------------------------------------------------------------------ */
/* 雪地视角钻石微闪 Shader（转动镜头时雪坡闪烁细碎冰晶钻光）              */
/* ------------------------------------------------------------------ */

const GLINT_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uSnowDepth;
  uniform float uDpr;

  attribute float aPhase;
  attribute float aSize;

  varying float vSparkle;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec3 V = normalize(cameraPosition - worldPos.xyz);
    // 视角相关冰晶折射角：轻微旋转镜头即呈现真实的雪地钻石闪烁
    float viewHash = sin(dot(V, vec3(19.3, 11.7, 23.1)) + aPhase * 12.566);
    float timeHash = sin(uTime * 2.1 + aPhase * 6.283);
    float glint = pow(max(0.0, viewHash * 0.62 + timeHash * 0.38), 7.0);

    vSparkle = glint * (0.45 + uSnowDepth * 0.75);

    vec4 mvPosition = viewMatrix * worldPos;
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(2.0, -mvPosition.z);
    gl_PointSize = clamp(aSize * (135.0 / dist) * uDpr * (0.65 + vSparkle * 0.9), 1.5, 14.0 * uDpr);
  }
`;

const GLINT_FRAGMENT = /* glsl */ `
  varying float vSparkle;

  void main() {
    if (vSparkle < 0.04) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;
    float core = exp(-d2 * 38.0);
    float crossX = exp(-abs(uv.y) * 24.0) * exp(-abs(uv.x) * 6.0);
    float crossY = exp(-abs(uv.x) * 24.0) * exp(-abs(uv.y) * 6.0);
    float alpha = clamp((core + (crossX + crossY) * 0.75) * vSparkle, 0.0, 1.0);
    vec3 col = mix(vec3(0.84, 0.96, 1.0), vec3(1.0, 0.97, 0.92), core);
    gl_FragColor = vec4(col * 1.45, alpha);
  }
`;

export default function SnowAccumulation() {
  const driftsRef = useRef<THREE.InstancedMesh>(null);
  const puffRef = useRef<THREE.InstancedMesh>(null);
  const snowmanBaseRef = useRef<THREE.Mesh>(null);
  const snowmanHeadRef = useRef<THREE.Group>(null);
  const snowmanAccessoryRef = useRef<THREE.Group>(null);
  const snowmanGroupRef = useRef<THREE.Group>(null);

  const lastShakeSeqRef = useRef(hubRuntime.snowShakeSeq);
  const hopAnimRef = useRef(0);

  const driftGeo = useMemo(() => new THREE.SphereGeometry(1, 14, 10), []);
  const driftMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#F6FAFF',
        emissive: '#B8DCFF',
        emissiveIntensity: 0.08,
        roughness: 0.44,
        metalness: 0.02,
        sheen: 0.48,
        sheenColor: new THREE.Color('#E0F4FF'),
        clearcoat: 0.34,
        clearcoatRoughness: 0.26,
      }),
    [],
  );

  const puffGeo = useMemo(() => new THREE.IcosahedronGeometry(0.06, 0), []);
  const puffMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#F4FAFF',
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      }),
    [],
  );

  const puffs = useRef(
    Array.from({ length: SHAKE_PUFF_COUNT }, () => ({
      active: false,
      age: 0,
      life: 1.1,
      x: 0,
      y: -99,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 1,
    })),
  );

  const driftAnchors = useMemo(
    () =>
      DRIFT_SPOTS.map((d) => ({
        ...d,
        y: terrainHeightAt(d.x, d.z),
      })),
    [],
  );

  const snowmanGroundY = useMemo(() => terrainHeightAt(SNOWMAN_X, SNOWMAN_Z) - 0.02, []);

  // 240 颗贴合岛屿雪坡的冰晶钻光点
  const glintGeo = useMemo(() => {
    let seed = 20261231;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const positions: number[] = [];
    const phases: number[] = [];
    const sizes: number[] = [];
    let guard = 0;
    while (positions.length / 3 < GLINT_COUNT && guard < 4000) {
      guard += 1;
      const x = (rand() - 0.5) * 23;
      const z = (rand() - 0.5) * 23;
      const h = terrainHeightAt(x, z);
      if (h > WATER_LEVEL + 0.14) {
        positions.push(x, h + 0.045, z);
        phases.push(rand());
        sizes.push(0.75 + rand() * 0.9);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    return geo;
  }, []);

  const glintUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSnowDepth: { value: hubRuntime.snowDepth },
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
    }),
    [],
  );

  const glintMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: glintUniforms,
        vertexShader: GLINT_VERTEX,
        fragmentShader: GLINT_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [glintUniforms],
  );

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    return () => {
      driftGeo.dispose();
      driftMat.dispose();
      puffGeo.dispose();
      puffMat.dispose();
      glintGeo.dispose();
      glintMat.dispose();
    };
  }, [driftGeo, driftMat, puffGeo, puffMat, glintGeo, glintMat]);

  const spawnShakeBurst = (originX?: number, originY?: number, originZ?: number) => {
    const list = puffs.current;
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      const anchor = driftAnchors[i % driftAnchors.length];
      p.active = true;
      p.age = 0;
      p.life = 0.75 + Math.random() * 0.55;
      p.x = (originX ?? anchor.x) + (Math.random() - 0.5) * 0.6;
      p.y = (originY ?? anchor.y + 0.16) + Math.random() * 0.25;
      p.z = (originZ ?? anchor.z) + (Math.random() - 0.5) * 0.6;
      p.vx = (Math.random() - 0.5) * 1.6;
      p.vy = 1.4 + Math.random() * 1.9;
      p.vz = (Math.random() - 0.5) * 1.6;
      p.size = 0.7 + Math.random() * 0.9;
    }
  };

  const handleSnowmanClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    hopAnimRef.current = 1.0;
    spawnShakeBurst(SNOWMAN_X, snowmanGroundY + 0.45, SNOWMAN_Z);
    if (hubRuntime.snowDepth > 0.85) {
      triggerSnowSweep();
    }
  };

  useFrame((state, delta) => {
    if (hubRuntime.paused) {
      return;
    }
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);

    // 监听底部「拂去积雪」按钮
    if (hubRuntime.snowShakeSeq !== lastShakeSeqRef.current) {
      lastShakeSeqRef.current = hubRuntime.snowShakeSeq;
      spawnShakeBurst();
    }

    const depth = hubRuntime.snowDepth;
    glintUniforms.uTime.value = elapsed;
    glintUniforms.uSnowDepth.value = depth;
    glintUniforms.uDpr.value = state.gl.getPixelRatio();

    // 1. 动态蓬松积雪丘随落雪缓慢隆起增厚
    const driftMesh = driftsRef.current;
    if (driftMesh) {
      const widthGrow = 0.62 + depth * 0.52;
      const heightGrow = 0.22 + depth * 1.18;
      for (let i = 0; i < driftAnchors.length; i += 1) {
        const a = driftAnchors[i];
        scratchPos.set(a.x, a.y + a.sy * heightGrow * 0.16, a.z);
        scratchScale.set(a.sx * widthGrow, a.sy * heightGrow, a.sz * widthGrow);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        driftMesh.setMatrixAt(i, scratchMat);
      }
      driftMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. 木屋旁小雪人分阶段自然长成（底座雪球 → 脑袋 → 红围巾与胡萝卜鼻）
    if (hopAnimRef.current > 0) {
      hopAnimRef.current = Math.max(0, hopAnimRef.current - safeDelta * 1.8);
    }
    const hop = Math.sin(hopAnimRef.current * Math.PI) * 0.24;

    if (snowmanGroupRef.current) {
      snowmanGroupRef.current.position.y = snowmanGroundY + hop;
      snowmanGroupRef.current.rotation.z =
        Math.sin(elapsed * 1.8) * 0.03 + Math.sin(hopAnimRef.current * Math.PI * 3) * 0.14;
    }

    const baseGrow = easeOutBack(clamp01((depth - 0.1) / 0.34));
    const headGrow = easeOutBack(clamp01((depth - 0.36) / 0.34));
    const accGrow = easeOutBack(clamp01((depth - 0.62) / 0.3));

    if (snowmanBaseRef.current) {
      snowmanBaseRef.current.visible = baseGrow > 0.02;
      snowmanBaseRef.current.scale.setScalar(Math.max(0.001, baseGrow));
    }
    if (snowmanHeadRef.current) {
      snowmanHeadRef.current.visible = headGrow > 0.02;
      snowmanHeadRef.current.scale.setScalar(Math.max(0.001, headGrow));
    }
    if (snowmanAccessoryRef.current) {
      snowmanAccessoryRef.current.visible = accGrow > 0.02;
      snowmanAccessoryRef.current.scale.setScalar(Math.max(0.001, accGrow));
    }

    // 3. 抖雪雪雾粒子更新
    const puffMesh = puffRef.current;
    if (puffMesh) {
      const list = puffs.current;
      for (let i = 0; i < list.length; i += 1) {
        const p = list[i];
        if (!p.active) {
          scratchScale.set(0, 0, 0);
          scratchMat.compose(scratchPos.set(0, -99, 0), scratchQuat, scratchScale);
          puffMesh.setMatrixAt(i, scratchMat);
          continue;
        }
        p.age += safeDelta;
        if (p.age >= p.life) {
          p.active = false;
          scratchScale.set(0, 0, 0);
          scratchMat.compose(scratchPos.set(0, -99, 0), scratchQuat, scratchScale);
          puffMesh.setMatrixAt(i, scratchMat);
          continue;
        }
        const t = p.age;
        const fade = 1 - t / p.life;
        scratchPos.set(p.x + p.vx * t, p.y + p.vy * t - 2.6 * t * t, p.z + p.vz * t);
        scratchScale.setScalar(p.size * fade);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        puffMesh.setMatrixAt(i, scratchMat);
      }
      puffMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* 18 处随落雪缓缓隆起的蓬松奶油雪丘 */}
      <instancedMesh
        ref={driftsRef}
        args={[driftGeo, driftMat, driftAnchors.length]}
        receiveShadow
        castShadow
        frustumCulled={false}
      />

      {/* 雪地视角相关钻石冰晶微闪 */}
      <points geometry={glintGeo} material={glintMat} frustumCulled={false} renderOrder={3} />

      {/* 抖雪雪雾粒子 */}
      <instancedMesh
        ref={puffRef}
        args={[puffGeo, puffMat, SHAKE_PUFF_COUNT]}
        frustumCulled={false}
      />

      {/* 木屋旁随积雪自然长出的呆萌小雪人（可点击弹跳抖雪） */}
      <group
        ref={snowmanGroupRef}
        position={[SNOWMAN_X, snowmanGroundY, SNOWMAN_Z]}
        rotation={[0, 0.65, 0]}
        onClick={handleSnowmanClick}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <mesh ref={snowmanBaseRef} position={[0, 0.22, 0]} material={driftMat} castShadow receiveShadow>
          <sphereGeometry args={[0.25, 14, 12]} />
        </mesh>

        <group ref={snowmanHeadRef} position={[0, 0.52, 0]}>
          <mesh material={driftMat} castShadow receiveShadow>
            <sphereGeometry args={[0.17, 14, 12]} />
          </mesh>

          <group ref={snowmanAccessoryRef}>
            {/* 亮晶晶煤球小眼 */}
            <mesh position={[0.055, 0.04, 0.145]}>
              <sphereGeometry args={[0.02, 8, 6]} />
              <meshBasicMaterial color="#141C2E" />
            </mesh>
            <mesh position={[-0.055, 0.04, 0.145]}>
              <sphereGeometry args={[0.02, 8, 6]} />
              <meshBasicMaterial color="#141C2E" />
            </mesh>
            {/* 圆润胡萝卜小鼻 */}
            <mesh position={[0, 0.0, 0.18]} rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.026, 0.11, 8]} />
              <meshStandardMaterial color="#FF7A33" roughness={0.48} />
            </mesh>
            {/* 樱花粉红冬日围巾 */}
            <mesh position={[0, -0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.15, 0.036, 8, 18]} />
              <meshStandardMaterial color="#FF6B9D" emissive="#A62856" emissiveIntensity={0.22} roughness={0.62} />
            </mesh>
            {/* 小毛线帽 */}
            <mesh position={[0, 0.15, -0.02]} rotation={[-0.18, 0, 0.1]}>
              <coneGeometry args={[0.135, 0.2, 12]} />
              <meshStandardMaterial color="#FF6B9D" roughness={0.65} />
            </mesh>
            <mesh position={[0.02, 0.25, -0.05]}>
              <sphereGeometry args={[0.042, 8, 6]} />
              <meshStandardMaterial color="#FFF8FC" roughness={0.7} />
            </mesh>
          </group>
        </group>

        {/* 宽松隐形点击碰撞球 */}
        <mesh position={[0, 0.36, 0]}>
          <sphereGeometry args={[0.48, 8, 6]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}
