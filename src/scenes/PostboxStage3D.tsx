/**
 * 📮 3D 午夜极光信笺驿站 WebGL 舞台（共享单 Canvas + EffectComposer，零卡顿）。
 *
 * - 复用 AI 电影绘景天球（PolarSkyDome）：北极星 + 柔纱极光 + 隐约雪山；
 * - 精雕 3D 复古红金铸铁邮筒（带发光投信口光缝与落雪穹顶）+ 维多利亚雪夜煤油街灯（带丁达尔暖光锥与摇曳火苗）；
 * - 两封 3D 实体鎏金信封（程序烘焙 512×320 烫金暗纹贴图 + 可翻开 3D 铰链信封盖 + 立体浮雕火漆章 + 午夜蓝信封 3D 金色星链月相锁）；
 * - 2.8s 电影开场飞信运镜：邮筒震颤透光 → 双封信封裹挟星尘滑出盘旋悬停；
 * - 指尖沿封口线一划拆封 → 实时 3D 金火花裁纸刀 → 28 片红金/蓝金立体火漆碎裂飞散 + 信封盖翻开 + 暖金信笺升起；
 * - 暗号解锁时 3D 星尘锁链瞬间绷断爆成 140 颗星屑；
 * - 签收邮戳后折出一架发光 3D 折纸星鸽纸飞机，绕煤油街灯盘旋冲入极光苍穹；
 * - 投递 2027 回信时，一封迷你 3D 鎏金信封划着弧线精准飞入邮筒投信口绽放金光！
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../state/useIslandStore';
import PolarSkyDome from './PolarSkyDome';
import {
  createCrystalGlitterMap,
  createLuxuryStarHaloTexture,
  createPinpointStarTexture,
} from './treeTextures';
import { usePostboxTheaterStore } from './postboxTheaterStore';
import type { PostboxStage } from './postboxTheaterStore';

const GROUND_Y = -2.35;
const POSTBOX_POS = new THREE.Vector3(-1.38, GROUND_Y, -1.65);
const MAIL_SLOT_WORLD = new THREE.Vector3(-1.18, GROUND_Y + 1.78, -1.25);
const LAMP_POS = new THREE.Vector3(1.68, GROUND_Y, -1.95);
const INTRO_DURATION = 2.65;

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

/* ------------------------------------------------------------------ */
/* 512×320 高精烫金信封表面程序贴图（纸纹 + 金箔框 + 邮票 + 极光邮戳）     */
/* ------------------------------------------------------------------ */

function createEnvelopeTexture(variant: 'open' | 'secret'): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 纸底渐变
    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (variant === 'open') {
      bg.addColorStop(0, '#6E1E3A');
      bg.addColorStop(0.5, '#54142E');
      bg.addColorStop(1, '#3B0D22');
    } else {
      bg.addColorStop(0, '#182452');
      bg.addColorStop(0.5, '#10183D');
      bg.addColorStop(1, '#090E27');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 细腻纸张纤维颗粒
    const rand = createSeededRandom(variant === 'open' ? 202612 : 202701);
    for (let i = 0; i < 1200; i += 1) {
      ctx.fillStyle = `rgba(255,244,232,${0.015 + rand() * 0.03})`;
      ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5);
    }

    const gold = variant === 'open' ? '#F6D38C' : '#B9D6FF';
    const goldSoft = variant === 'open' ? 'rgba(246,211,140,0.42)' : 'rgba(185,214,255,0.42)';

    // 双层高定烫金边框
    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(25, 25, w - 50, h - 50);

    // 信封下折 V 形缝合暗线
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(26, h - 26);
    ctx.lineTo(w * 0.5, h * 0.44);
    ctx.lineTo(w - 26, h - 26);
    ctx.stroke();

    // 右上角复古极光邮票
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(w - 94, 34, 54, 64);
    ctx.fillStyle = variant === 'open' ? 'rgba(255,212,130,0.16)' : 'rgba(130,196,255,0.16)';
    ctx.fillRect(w - 90, 38, 46, 56);
    ctx.fillStyle = gold;
    ctx.font = 'bold 20px serif';
    ctx.textAlign = 'center';
    ctx.fillText(variant === 'open' ? '✦' : '☽', w - 67, 72);
    ctx.font = '10px sans-serif';
    ctx.fillText('2027', w - 67, 88);

    // 圆形「AURORA POST」极光邮戳
    ctx.save();
    ctx.translate(w - 118, 72);
    ctx.rotate(-0.18);
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = goldSoft;
    ctx.font = 'bold 8px sans-serif';
    ctx.fillText('AURORA', 0, -3);
    ctx.fillText('2026.12', 0, 9);
    ctx.restore();

    // 底部居中烫金标题
    ctx.fillStyle = gold;
    ctx.textAlign = 'center';
    ctx.font = '600 22px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(variant === 'open' ? '写在登岛之前' : '零点之后的密信', w * 0.5, h - 66);

    ctx.fillStyle = goldSoft;
    ctx.font = '12px sans-serif';
    ctx.fillText(
      variant === 'open' ? 'STARLIGHT EXPRESS · OPEN LETTER' : 'MIDNIGHT SEALED · SECRET LETTER',
      w * 0.5,
      h - 42,
    );
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 1. 复古红金铸铁极光邮筒（发光投信口 + 积雪穹顶 + 投信闪光）             */
/* ------------------------------------------------------------------ */

function VintagePostbox3D({
  elapsedRef,
  replyDeliverToken,
}: {
  elapsedRef: React.MutableRefObject<number>;
  replyDeliverToken: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const slotGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const slotLightRef = useRef<THREE.PointLight>(null);
  const deliverAgeRef = useRef(-1);
  const lastReplyRef = useRef(replyDeliverToken);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;

    if (replyDeliverToken !== lastReplyRef.current) {
      lastReplyRef.current = replyDeliverToken;
      deliverAgeRef.current = 0;
    }
    if (deliverAgeRef.current >= 0) {
      deliverAgeRef.current += safeDt;
      if (deliverAgeRef.current > 1.8) deliverAgeRef.current = -1;
    }

    // 开场 0.25–1.0s 或投信落地 0.72–1.25s 时，邮筒轻轻震颤 + 投信口绽放耀眼金光
    const introPulse = t > 0.2 && t < 1.35 ? Math.sin(clamp01((t - 0.2) / 1.15) * Math.PI) : 0;
    const deliverPulse =
      deliverAgeRef.current > 0.65 && deliverAgeRef.current < 1.35
        ? Math.sin(clamp01((deliverAgeRef.current - 0.65) / 0.7) * Math.PI)
        : 0;
    const totalFlare = Math.max(introPulse, deliverPulse);

    if (groupRef.current) {
      const shake = totalFlare > 0.1 ? Math.sin(ct * 44) * 0.015 * totalFlare : 0;
      groupRef.current.rotation.z = shake;
    }
    if (slotGlowMatRef.current) {
      slotGlowMatRef.current.opacity = 0.72 + totalFlare * 0.28 + Math.sin(ct * 2.4) * 0.08;
    }
    if (slotLightRef.current) {
      slotLightRef.current.intensity = 1.6 + totalFlare * 6.5 + Math.sin(ct * 2.4) * 0.25;
    }
  });

  return (
    <group ref={groupRef} position={POSTBOX_POS} rotation={[0, 0.42, 0]}>
      {/* 铸铁台阶底座 */}
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.56, 0.64, 0.28, 20]} />
        <meshPhysicalMaterial color="#38111E" metalness={0.5} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.51, 0.54, 0.08, 20]} />
        <meshStandardMaterial color="#E6BF72" metalness={0.82} roughness={0.24} />
      </mesh>

      {/* 红金铸铁圆柱主身 */}
      <mesh position={[0, 1.24, 0]}>
        <cylinderGeometry args={[0.45, 0.48, 1.82, 24]} />
        <meshPhysicalMaterial
          color="#9E1E42"
          emissive="#3A0817"
          emissiveIntensity={0.35}
          metalness={0.45}
          roughness={0.26}
          clearcoat={0.9}
          clearcoatRoughness={0.14}
        />
      </mesh>

      {/* 上下金饰环 */}
      <mesh position={[0, 1.54, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.46, 0.024, 8, 28]} />
        <meshStandardMaterial color="#F2CC7E" metalness={0.86} roughness={0.2} />
      </mesh>
      <mesh position={[0, 2.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.49, 0.032, 8, 28]} />
        <meshStandardMaterial color="#F2CC7E" metalness={0.86} roughness={0.2} />
      </mesh>

      {/* 正面烫金名牌 */}
      <mesh position={[0, 1.25, 0.455]}>
        <boxGeometry args={[0.38, 0.24, 0.035]} />
        <meshStandardMaterial color="#F0C878" metalness={0.84} roughness={0.24} />
      </mesh>
      <mesh position={[0, 1.25, 0.476]}>
        <boxGeometry args={[0.32, 0.18, 0.01]} />
        <meshStandardMaterial color="#441224" roughness={0.45} />
      </mesh>

      {/* 投信口金框 + 发光暖金信缝 */}
      <group position={[0, 1.78, 0.44]}>
        <mesh position={[0, 0.075, 0.04]} rotation={[0.25, 0, 0]}>
          <boxGeometry args={[0.52, 0.06, 0.14]} />
          <meshStandardMaterial color="#F3CE80" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh>
          <boxGeometry args={[0.44, 0.11, 0.04]} />
          <meshBasicMaterial
            ref={slotGlowMatRef}
            color={new THREE.Color('#FFE8A6').multiplyScalar(2.1)}
            transparent
            opacity={0.8}
            toneMapped={false}
          />
        </mesh>
        <pointLight
          ref={slotLightRef}
          position={[0, 0, 0.22]}
          color="#FFD882"
          intensity={1.8}
          distance={6}
          decay={2}
        />
      </group>

      {/* 复古穹顶盖 + 积雪帽 + 金星顶饰 */}
      <mesh position={[0, 2.15, 0]}>
        <cylinderGeometry args={[0.54, 0.56, 0.11, 24]} />
        <meshPhysicalMaterial color="#8A1838" metalness={0.45} roughness={0.28} clearcoat={0.8} />
      </mesh>
      <mesh position={[0, 2.24, 0]}>
        <sphereGeometry args={[0.48, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        <meshPhysicalMaterial color="#A32046" metalness={0.42} roughness={0.26} clearcoat={0.85} />
      </mesh>
      {/* 柔和积雪帽 */}
      <mesh position={[0.02, 2.34, -0.02]}>
        <sphereGeometry args={[0.44, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42]} />
        <meshStandardMaterial color="#EEF5FF" emissive="#4E6696" emissiveIntensity={0.22} roughness={0.78} />
      </mesh>
      {/* 顶部金色星芒尖顶 */}
      <mesh position={[0, 2.76, 0]}>
        <octahedronGeometry args={[0.095, 0]} />
        <meshBasicMaterial color={new THREE.Color('#FFF1BE').multiplyScalar(1.8)} toneMapped={false} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 2. 维多利亚雪夜煤油街灯（柔边丁达尔 Shader 光锥 + 摇曳暖焰 + 情绪光色）  */
/* ------------------------------------------------------------------ */

const TYNDALL_CONE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const TYNDALL_CONE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    // 顶部亮、底部柔和淡出 + 视角菲涅耳柔边，100% 消除硬三角形光锥边缘！
    float verticalFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
    float edgeSoft = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.75);
    float alpha = verticalFade * edgeSoft * uIntensity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function SnowyStreetlamp3D() {
  const flameRef = useRef<THREE.Mesh>(null);
  const lampLightRef = useRef<THREE.PointLight>(null);
  const haloRef = useRef<THREE.Sprite>(null);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const warmIntensityRef = useRef(0);

  const coneUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#FFD98C') },
      uIntensity: { value: 0.22 },
    }),
    [],
  );

  const coneMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: coneUniforms,
        vertexShader: TYNDALL_CONE_VERTEX,
        fragmentShader: TYNDALL_CONE_FRAGMENT,
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [coneUniforms],
  );

  useEffect(() => {
    return () => {
      haloTex.dispose();
      coneMat.dispose();
    };
  }, [haloTex, coneMat]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const mood = usePostboxTheaterStore.getState().mood;
    const targetWarm = mood === 'warm_glow' ? 1 : 0;
    warmIntensityRef.current = THREE.MathUtils.damp(warmIntensityRef.current, targetWarm, 2.6, safeDt);
    const w = warmIntensityRef.current;

    const flicker = Math.sin(t * 7.2) * 0.06 + Math.sin(t * 13.5) * 0.03;
    if (flameRef.current) {
      flameRef.current.scale.set(1 + flicker * 0.5, 1.25 + flicker, 1 + flicker * 0.5);
    }
    if (lampLightRef.current) {
      lampLightRef.current.intensity = 6.2 + w * 4.0 + flicker * 2.2;
    }
    coneUniforms.uIntensity.value = 0.2 + w * 0.14 + flicker * 0.04;
    if (haloRef.current) {
      const s = 1.95 + w * 0.75 + flicker * 0.35;
      haloRef.current.scale.set(s, s, 1);
    }
  });

  return (
    <group position={LAMP_POS} rotation={[0, -0.45, 0]}>
      {/* 铸铁底座 + 纤细灯柱 */}
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.24, 0.34, 0.32, 12]} />
        <meshStandardMaterial color="#181C2E" metalness={0.72} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.95, 0]}>
        <cylinderGeometry args={[0.052, 0.088, 3.55, 10]} />
        <meshStandardMaterial color="#1E2438" metalness={0.78} roughness={0.3} />
      </mesh>
      <mesh position={[0, 3.58, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.12, 0.022, 8, 16]} />
        <meshStandardMaterial color="#E6BE72" metalness={0.85} roughness={0.22} />
      </mesh>

      {/* 六角灯笼玻璃罩 + 摇曳暖金灯火 */}
      <group position={[0, 3.92, 0]}>
        <mesh>
          <cylinderGeometry args={[0.27, 0.18, 0.56, 6]} />
          <meshPhysicalMaterial
            color="#FFEAB8"
            emissive="#FFAD42"
            emissiveIntensity={0.45}
            transparent
            opacity={0.36}
            roughness={0.12}
            metalness={0.1}
            depthWrite={false}
          />
        </mesh>
        {/* 炽热煤油火焰核心 */}
        <mesh ref={flameRef} position={[0, -0.02, 0]}>
          <sphereGeometry args={[0.095, 12, 10]} />
          <meshBasicMaterial color={new THREE.Color('#FFF4CC').multiplyScalar(2.6)} toneMapped={false} />
        </mesh>
        {/* 街灯星芒光晕 */}
        <sprite ref={haloRef} position={[0, 0, 0]} scale={[2.0, 2.0, 1]}>
          <spriteMaterial
            map={haloTex}
            color="#FFE09C"
            transparent
            opacity={0.58}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        {/* 穹顶灯帽 + 积雪 */}
        <mesh position={[0, 0.38, 0]}>
          <coneGeometry args={[0.35, 0.28, 6]} />
          <meshStandardMaterial color="#1E2438" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.44, 0]}>
          <coneGeometry args={[0.27, 0.18, 6]} />
          <meshStandardMaterial color="#EEF5FF" roughness={0.8} />
        </mesh>
        {/* 柔边菲涅耳丁达尔暖金光柱锥 */}
        <mesh position={[0, -1.95, 0]} material={coneMat}>
          <coneGeometry args={[1.8, 3.85, 28, 1, true]} />
        </mesh>
        <pointLight ref={lampLightRef} color="#FFD78E" intensity={5.8} distance={15} decay={2} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 3. 双封 3D 实体鎏金信封（开场飞出 + 可翻盖 + 火漆碎裂 + 星链崩断）      */
/* ------------------------------------------------------------------ */

const WAX_SHARD_COUNT = 28;
const CHAIN_SHARD_COUNT = 130;

function FloatingEnvelopes3D({
  elapsedRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
}) {
  const secretUnlocked = useIslandStore((s) => s.secretUnlocked);
  const demoMidnightMode = useIslandStore((s) => s.demoMidnightMode);
  const isSecretLetterUnlocked = useIslandStore((s) => s.isSecretLetterUnlocked);

  const stage = usePostboxTheaterStore((s) => s.stage);
  const openUnsealed = usePostboxTheaterStore((s) => s.openUnsealed);
  const secretUnsealed = usePostboxTheaterStore((s) => s.secretUnsealed);
  const sealShatterToken = usePostboxTheaterStore((s) => s.sealShatterToken);
  const sealShatterTarget = usePostboxTheaterStore((s) => s.sealShatterTarget);
  const chainShatterToken = usePostboxTheaterStore((s) => s.chainShatterToken);
  const setStage = usePostboxTheaterStore((s) => s.setStage);

  const isSecretReady = secretUnlocked || demoMidnightMode || isSecretLetterUnlocked();

  const openEnvRef = useRef<THREE.Group>(null);
  const openFlapRef = useRef<THREE.Group>(null);
  const openSheetRef = useRef<THREE.Mesh>(null);
  const secretEnvRef = useRef<THREE.Group>(null);
  const secretFlapRef = useRef<THREE.Group>(null);
  const secretSheetRef = useRef<THREE.Mesh>(null);
  const chainGroupRef = useRef<THREE.Group>(null);
  const padlockRef = useRef<THREE.Group>(null);
  const sliceSparkRef = useRef<THREE.Group>(null);

  const waxShardsRef = useRef<THREE.InstancedMesh>(null);
  const chainShardsRef = useRef<THREE.InstancedMesh>(null);

  const openTex = useMemo(() => createEnvelopeTexture('open'), []);
  const secretTex = useMemo(() => createEnvelopeTexture('secret'), []);
  const glitterMap = useMemo(createCrystalGlitterMap, []);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);

  // 三角形信封折盖（原点在顶边铰链 y=0，向下延伸至 y=-0.58）
  const flapGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.85, 0);
    shape.lineTo(0.85, 0);
    shape.lineTo(0, -0.58);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    g.translate(0, 0, -0.008);
    return g;
  }, []);

  const waxShardGeo = useMemo(() => new THREE.TetrahedronGeometry(0.055, 0), []);
  const waxShardMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#D83B5E',
        emissive: '#FF9E5E',
        emissiveIntensity: 0.85,
        metalness: 0.65,
        roughness: 0.18,
      }),
    [],
  );

  const chainShardGeo = useMemo(() => new THREE.OctahedronGeometry(0.042, 0), []);
  const chainShardMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE69E').multiplyScalar(1.9),
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const waxShardSeeds = useMemo(() => {
    const rand = createSeededRandom(314159);
    return Array.from({ length: WAX_SHARD_COUNT }, () => {
      const a = rand() * Math.PI * 2;
      const spd = 1.4 + rand() * 3.1;
      return {
        vx: Math.cos(a) * spd,
        vy: 0.8 + rand() * 2.4,
        vz: 0.8 + rand() * 2.2,
        rx: (rand() - 0.5) * 14,
        ry: (rand() - 0.5) * 14,
        size: 0.65 + rand() * 0.9,
        life: 0.9 + rand() * 0.55,
      };
    });
  }, []);

  const chainShardSeeds = useMemo(() => {
    const rand = createSeededRandom(271828);
    return Array.from({ length: CHAIN_SHARD_COUNT }, () => {
      const a = rand() * Math.PI * 2;
      const spd = 1.8 + rand() * 4.5;
      return {
        ox: (rand() - 0.5) * 1.4,
        oy: (rand() - 0.5) * 0.9,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.8 + 0.9,
        vz: (rand() - 0.2) * 2.8,
        size: 0.55 + rand() * 1.0,
        life: 1.0 + rand() * 0.75,
      };
    });
  }, []);

  const lastSealTokenRef = useRef(sealShatterToken);
  const sealBurstAgeRef = useRef(-1);
  const sealOriginRef = useRef(new THREE.Vector3(0, 0.35, 2.35));

  const lastChainTokenRef = useRef(chainShatterToken);
  const chainBurstAgeRef = useRef(-1);
  const chainOriginRef = useRef(new THREE.Vector3(0, 0.35, 2.35));

  const openFlapAngleRef = useRef(0);
  const secretFlapAngleRef = useRef(0);

  const targetPosA = useMemo(() => new THREE.Vector3(), []);
  const targetPosB = useMemo(() => new THREE.Vector3(), []);
  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchEuler = useMemo(() => new THREE.Euler(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    return () => {
      openTex.dispose();
      secretTex.dispose();
      glitterMap.dispose();
      haloTex.dispose();
      flapGeo.dispose();
      waxShardGeo.dispose();
      waxShardMat.dispose();
      chainShardGeo.dispose();
      chainShardMat.dispose();
    };
  }, [
    openTex,
    secretTex,
    glitterMap,
    haloTex,
    flapGeo,
    waxShardGeo,
    waxShardMat,
    chainShardGeo,
    chainShardMat,
  ]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const store = usePostboxTheaterStore.getState();
    const livePortrait = state.size.width > 0 && state.size.height > state.size.width * 1.1;

    // 触发火漆碎裂粒子
    if (sealShatterToken !== lastSealTokenRef.current) {
      lastSealTokenRef.current = sealShatterToken;
      sealBurstAgeRef.current = 0;
      waxShardMat.color.set(sealShatterTarget === 'open' ? '#DE355C' : '#4E7CFF');
      waxShardMat.emissive.set(sealShatterTarget === 'open' ? '#FFAE6B' : '#96C4FF');
      const src = sealShatterTarget === 'open' ? openEnvRef.current : secretEnvRef.current;
      if (src) {
        sealOriginRef.current.copy(src.position);
        sealOriginRef.current.z += 0.14;
      }
    }
    if (sealBurstAgeRef.current >= 0) {
      sealBurstAgeRef.current += safeDt;
      if (sealBurstAgeRef.current > 1.65) sealBurstAgeRef.current = -1;
    }

    // 触发蓝信封星链崩裂星屑
    if (chainShatterToken !== lastChainTokenRef.current) {
      lastChainTokenRef.current = chainShatterToken;
      chainBurstAgeRef.current = 0;
      if (secretEnvRef.current) {
        chainOriginRef.current.copy(secretEnvRef.current.position);
        chainOriginRef.current.z += 0.12;
      }
    }
    if (chainBurstAgeRef.current >= 0) {
      chainBurstAgeRef.current += safeDt;
      if (chainBurstAgeRef.current > 1.85) chainBurstAgeRef.current = -1;
    }

    // 计算两封信的目标悬浮位置与缩放（实时读取视口比例，竖屏优雅错落叠排、横屏左右并排）
    const hoverOpen = Math.sin(ct * 1.45) * 0.075;
    const hoverSecret = Math.cos(ct * 1.35 + 1.1) * 0.075;

    let openScale = livePortrait ? 0.84 : 0.92;
    let secretScale = livePortrait ? 0.84 : 0.92;
    let openRotY = 0.14 + Math.sin(ct * 0.75) * 0.08;
    let secretRotY = -0.14 + Math.cos(ct * 0.7) * 0.08;
    let openRotZ = 0.04;
    let secretRotZ = -0.04;

    if (store.stage === 'intro') {
      // 0.35s–2.45s：两封信先后从红金邮筒投信口飞出、优雅盘旋滑向镜头前方
      const pA = easeInOutCubic(clamp01((t - 0.35) / 1.75));
      const pB = easeInOutCubic(clamp01((t - 0.65) / 1.85));

      const restA = livePortrait
        ? new THREE.Vector3(-0.08, 1.02, 1.45)
        : new THREE.Vector3(-1.24, 0.36, 1.35);
      const restB = livePortrait
        ? new THREE.Vector3(0.08, -0.34, 1.55)
        : new THREE.Vector3(1.24, 0.24, 1.35);

      const arcA = Math.sin(pA * Math.PI);
      const arcB = Math.sin(pB * Math.PI);

      targetPosA.lerpVectors(MAIL_SLOT_WORLD, restA, pA);
      targetPosA.y += arcA * 1.35;
      targetPosA.x += arcA * 0.85;

      targetPosB.lerpVectors(MAIL_SLOT_WORLD, restB, pB);
      targetPosB.y += arcB * 1.15;
      targetPosB.x += arcB * 1.25;

      openScale *= Math.max(0.01, easeOutCubic(clamp01((t - 0.3) / 0.65)));
      secretScale *= Math.max(0.01, easeOutCubic(clamp01((t - 0.6) / 0.65)));
      openRotY = (1 - pA) * Math.PI * 1.6 + 0.14;
      secretRotY = -(1 - pB) * Math.PI * 1.6 - 0.14;

      if (openEnvRef.current) {
        openEnvRef.current.position.copy(targetPosA);
        openEnvRef.current.scale.setScalar(openScale);
        openEnvRef.current.rotation.set(0.04, openRotY, openRotZ);
      }
      if (secretEnvRef.current) {
        secretEnvRef.current.position.copy(targetPosB);
        secretEnvRef.current.scale.setScalar(secretScale);
        secretEnvRef.current.rotation.set(0.04, secretRotY, secretRotZ);
      }
    } else {
      if (store.stage === 'choose') {
        if (livePortrait) {
          targetPosA.set(-0.08, 1.02 + hoverOpen, 1.45);
          targetPosB.set(0.08, -0.34 + hoverSecret, 1.55);
        } else {
          targetPosA.set(-1.24, 0.36 + hoverOpen, 1.35);
          targetPosB.set(1.24, 0.24 + hoverSecret, 1.35);
        }
      } else if (store.stage === 'inspect_open') {
        targetPosA.set(0, 0.56 + hoverOpen * 0.5, 2.38);
        openScale = livePortrait ? 0.92 : 1.12;
        openRotY = Math.sin(ct * 0.85) * 0.14;
        openRotZ = 0;

        targetPosB.set(2.8, -0.6, -0.6);
        secretScale = 0.45;
      } else if (store.stage === 'inspect_secret') {
        targetPosB.set(0, isSecretReady ? 0.56 + hoverSecret * 0.5 : 0.96 + hoverSecret * 0.45, 2.38);
        secretScale = livePortrait ? (isSecretReady ? 0.92 : 0.8) : 1.08;
        secretRotY = Math.sin(ct * 0.85) * 0.14;
        secretRotZ = 0;

        targetPosA.set(-2.8, -0.6, -0.6);
        openScale = 0.45;
      } else if (store.stage === 'reading_open') {
        targetPosA.set(-1.15, 1.65 + hoverOpen * 0.4, -0.3);
        openScale = 0.58;
        openRotY = 0.35;
        targetPosB.set(2.9, -1.2, -1.6);
        secretScale = 0.35;
      } else if (store.stage === 'reading_secret') {
        targetPosB.set(1.05, 1.65 + hoverSecret * 0.4, -0.3);
        secretScale = 0.58;
        secretRotY = -0.35;
        targetPosA.set(-2.9, -1.2, -1.6);
        openScale = 0.35;
      } else if (store.stage === 'reply') {
        // 投递回信界面：两封信退让到两侧高空，把复古邮筒正中让出来
        targetPosA.set(-2.85, 1.85 + hoverOpen, -0.8);
        targetPosB.set(2.85, 1.75 + hoverSecret, -0.8);
        openScale = 0.42;
        secretScale = 0.42;
      }

      const lambda = 1 - Math.exp(-5.4 * safeDt);
      if (openEnvRef.current) {
        openEnvRef.current.position.lerp(targetPosA, lambda);
        const curS = THREE.MathUtils.lerp(openEnvRef.current.scale.x, openScale, lambda);
        openEnvRef.current.scale.setScalar(curS);
        openEnvRef.current.rotation.y = THREE.MathUtils.lerp(openEnvRef.current.rotation.y, openRotY, lambda);
        openEnvRef.current.rotation.z = THREE.MathUtils.lerp(openEnvRef.current.rotation.z, openRotZ, lambda);
      }
      if (secretEnvRef.current) {
        secretEnvRef.current.position.lerp(targetPosB, lambda);
        const curS = THREE.MathUtils.lerp(secretEnvRef.current.scale.x, secretScale, lambda);
        secretEnvRef.current.scale.setScalar(curS);
        secretEnvRef.current.rotation.y = THREE.MathUtils.lerp(secretEnvRef.current.rotation.y, secretRotY, lambda);
        secretEnvRef.current.rotation.z = THREE.MathUtils.lerp(secretEnvRef.current.rotation.z, secretRotZ, lambda);
      }
    }

    // 3D 信封盖铰链翻开 + 内页鎏金信笺升起
    const targetFlapOpen = store.openUnsealed ? -2.45 : 0;
    const targetFlapSecret = store.secretUnsealed ? -2.45 : 0;
    openFlapAngleRef.current = THREE.MathUtils.damp(openFlapAngleRef.current, targetFlapOpen, 5.2, safeDt);
    secretFlapAngleRef.current = THREE.MathUtils.damp(secretFlapAngleRef.current, targetFlapSecret, 5.2, safeDt);

    if (openFlapRef.current) {
      openFlapRef.current.rotation.x = openFlapAngleRef.current;
    }
    if (secretFlapRef.current) {
      secretFlapRef.current.rotation.x = secretFlapAngleRef.current;
    }
    if (openSheetRef.current) {
      const lift = clamp01(-openFlapAngleRef.current / 2.2);
      openSheetRef.current.visible = lift > 0.08;
      openSheetRef.current.position.y = -0.05 + lift * 0.42;
    }
    if (secretSheetRef.current) {
      const lift = clamp01(-secretFlapAngleRef.current / 2.2);
      secretSheetRef.current.visible = lift > 0.08;
      secretSheetRef.current.position.y = -0.05 + lift * 0.42;
    }

    if (padlockRef.current) {
      padlockRef.current.rotation.z = Math.sin(ct * 1.8) * 0.14;
    }

    // 实时 3D 划封口火花裁纸刀
    if (sliceSparkRef.current) {
      const slicing =
        (store.stage === 'inspect_open' || (store.stage === 'inspect_secret' && isSecretReady)) &&
        store.sliceProgress > 0.02 &&
        store.sliceProgress < 0.99;
      sliceSparkRef.current.visible = slicing;
      if (slicing) {
        const activeGroup = store.stage === 'inspect_open' ? openEnvRef.current : secretEnvRef.current;
        if (activeGroup) {
          const sx = THREE.MathUtils.lerp(-0.82, 0.82, store.sliceProgress) * activeGroup.scale.x;
          sliceSparkRef.current.position.set(
            activeGroup.position.x + sx,
            activeGroup.position.y + 0.03 * activeGroup.scale.y,
            activeGroup.position.z + 0.14,
          );
          sliceSparkRef.current.scale.setScalar(0.85 + Math.sin(ct * 35) * 0.25);
        }
      }
    }

    // 更新火漆碎裂 3D 晶屑
    if (waxShardsRef.current) {
      const age = sealBurstAgeRef.current;
      const active = age >= 0 && age < 1.6;
      waxShardsRef.current.visible = active;
      if (active) {
        for (let i = 0; i < WAX_SHARD_COUNT; i += 1) {
          const s = waxShardSeeds[i];
          if (age >= s.life) {
            scratchScale.set(0, 0, 0);
            scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat.identity(), scratchScale);
            waxShardsRef.current.setMatrixAt(i, scratchMat);
            continue;
          }
          const fade = 1 - age / s.life;
          scratchPos.set(
            sealOriginRef.current.x + s.vx * age,
            sealOriginRef.current.y + s.vy * age - 3.6 * age * age,
            sealOriginRef.current.z + s.vz * age,
          );
          scratchEuler.set(s.rx * age, s.ry * age, s.rx * 0.5 * age);
          scratchQuat.setFromEuler(scratchEuler);
          scratchScale.setScalar(s.size * fade);
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          waxShardsRef.current.setMatrixAt(i, scratchMat);
        }
        waxShardsRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    // 更新星链崩断 130 颗星海碎钻
    if (chainShardsRef.current) {
      const age = chainBurstAgeRef.current;
      const active = age >= 0 && age < 1.8;
      chainShardsRef.current.visible = active;
      if (active) {
        for (let i = 0; i < CHAIN_SHARD_COUNT; i += 1) {
          const s = chainShardSeeds[i];
          if (age >= s.life) {
            scratchScale.set(0, 0, 0);
            scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat.identity(), scratchScale);
            chainShardsRef.current.setMatrixAt(i, scratchMat);
            continue;
          }
          const drag = (1 - Math.exp(-2.1 * age)) / 2.1;
          const fade = 1 - age / s.life;
          scratchPos.set(
            chainOriginRef.current.x + s.ox + s.vx * drag,
            chainOriginRef.current.y + s.oy + s.vy * drag - 1.1 * age * age,
            chainOriginRef.current.z + s.vz * drag,
          );
          scratchQuat.identity();
          scratchScale.setScalar(s.size * fade);
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          chainShardsRef.current.setMatrixAt(i, scratchMat);
        }
        chainShardsRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  const handleClickEnvelope = (target: 'open' | 'secret') => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (stage === 'choose' || stage === 'intro') {
      const alreadyUnsealed = target === 'open' ? openUnsealed : secretUnsealed;
      if (alreadyUnsealed && (target === 'open' || isSecretReady)) {
        setStage(target === 'open' ? 'reading_open' : 'reading_secret');
      } else {
        setStage(target === 'open' ? 'inspect_open' : 'inspect_secret');
      }
    }
  };

  return (
    <group>
      {/* 1. 暖红烫金实体信封（公开信） */}
      <group
        ref={openEnvRef}
        onClick={handleClickEnvelope('open')}
        onPointerOver={(e) => {
          e.stopPropagation();
          if (stage === 'choose') document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        {/* 信封主体 */}
        <mesh>
          <boxGeometry args={[1.72, 1.12, 0.046]} />
          <meshPhysicalMaterial
            map={openTex}
            metalness={0.35}
            roughness={0.32}
            roughnessMap={glitterMap}
            clearcoat={0.65}
            clearcoatRoughness={0.22}
          />
        </mesh>

        {/* 信封内部升起的暖金星光信笺 */}
        <mesh ref={openSheetRef} position={[0, 0, 0.008]} visible={false}>
          <boxGeometry args={[1.52, 0.96, 0.018]} />
          <meshStandardMaterial
            color="#FFF6E2"
            emissive="#FFD486"
            emissiveIntensity={0.45}
            roughness={0.5}
          />
        </mesh>

        {/* 可翻开 3D 铰链信封盖 */}
        <group ref={openFlapRef} position={[0, 0.56, 0.026]}>
          <mesh geometry={flapGeo}>
            <meshPhysicalMaterial
              color="#762140"
              emissive="#2B0715"
              emissiveIntensity={0.25}
              metalness={0.36}
              roughness={0.3}
              clearcoat={0.7}
            />
          </mesh>
          {/* 立体浮雕红金火漆章（拆封后隐藏） */}
          {!openUnsealed ? (
            <group position={[0, -0.54, 0.024]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.17, 0.185, 0.044, 24]} />
                <meshPhysicalMaterial
                  color="#C8284D"
                  emissive="#7A102B"
                  emissiveIntensity={0.5}
                  metalness={0.35}
                  roughness={0.22}
                  clearcoat={1}
                />
              </mesh>
              <mesh position={[0, 0, 0.022]}>
                <torusGeometry args={[0.125, 0.016, 8, 24]} />
                <meshStandardMaterial color="#FFE196" metalness={0.88} roughness={0.18} />
              </mesh>
              <mesh position={[0, 0, 0.028]}>
                <octahedronGeometry args={[0.055, 0]} />
                <meshBasicMaterial color={new THREE.Color('#FFF4CC').multiplyScalar(1.6)} toneMapped={false} />
              </mesh>
            </group>
          ) : null}
        </group>
      </group>

      {/* 2. 午夜蓝银实体星封（零点密信） */}
      <group
        ref={secretEnvRef}
        onClick={handleClickEnvelope('secret')}
        onPointerOver={(e) => {
          e.stopPropagation();
          if (stage === 'choose') document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <mesh>
          <boxGeometry args={[1.72, 1.12, 0.046]} />
          <meshPhysicalMaterial
            map={secretTex}
            metalness={0.42}
            roughness={0.28}
            roughnessMap={glitterMap}
            clearcoat={0.75}
            clearcoatRoughness={0.18}
          />
        </mesh>

        <mesh ref={secretSheetRef} position={[0, 0, 0.008]} visible={false}>
          <boxGeometry args={[1.52, 0.96, 0.018]} />
          <meshStandardMaterial
            color="#EAF2FF"
            emissive="#8EB8FF"
            emissiveIntensity={0.5}
            roughness={0.45}
          />
        </mesh>

        <group ref={secretFlapRef} position={[0, 0.56, 0.026]}>
          <mesh geometry={flapGeo}>
            <meshPhysicalMaterial
              color="#1A295C"
              emissive="#0C1438"
              emissiveIntensity={0.3}
              metalness={0.42}
              roughness={0.26}
              clearcoat={0.75}
            />
          </mesh>
          {/* 蓝金火漆章（解锁后可划开） */}
          {!secretUnsealed && isSecretReady ? (
            <group position={[0, -0.54, 0.024]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.17, 0.185, 0.044, 24]} />
                <meshPhysicalMaterial
                  color="#3E64DF"
                  emissive="#2542A8"
                  emissiveIntensity={0.65}
                  metalness={0.45}
                  roughness={0.2}
                  clearcoat={1}
                />
              </mesh>
              <mesh position={[0, 0, 0.022]}>
                <torusGeometry args={[0.125, 0.016, 8, 24]} />
                <meshStandardMaterial color="#CFE2FF" metalness={0.9} roughness={0.16} />
              </mesh>
              <mesh position={[0, 0, 0.028]}>
                <octahedronGeometry args={[0.055, 0]} />
                <meshBasicMaterial color={new THREE.Color('#E8F4FF').multiplyScalar(1.8)} toneMapped={false} />
              </mesh>
            </group>
          ) : null}
        </group>

        {/* 未解锁时精致贴合信封的 3D 金色星尘细链 + 精雕八角星辰徽章锁 */}
        {!isSecretReady ? (
          <group ref={chainGroupRef} position={[0, 0, 0.032]}>
            {/* 贴合 1.72×1.12 对角线倾角 atan2(1.72,1.12)=0.994 rad，严丝合缝穿过四角 */}
            <mesh rotation={[0, 0, 0.994]}>
              <cylinderGeometry args={[0.011, 0.011, 1.94, 8]} />
              <meshBasicMaterial
                color={new THREE.Color('#FFE49C').multiplyScalar(1.45)}
                toneMapped={false}
              />
            </mesh>
            <mesh rotation={[0, 0, -0.994]}>
              <cylinderGeometry args={[0.011, 0.011, 1.94, 8]} />
              <meshBasicMaterial
                color={new THREE.Color('#C4DCFF').multiplyScalar(1.4)}
                toneMapped={false}
              />
            </mesh>
            {/* 沿星链精准对齐点缀的微光珍珠节 */}
            {[-0.64, -0.34, 0.34, 0.64].map((f) => (
              <group key={`bead-pair-${f}`}>
                <mesh position={[f * 0.82, f * 0.535, 0.01]}>
                  <octahedronGeometry args={[0.025, 0]} />
                  <meshBasicMaterial color={new THREE.Color('#FFF4D0').multiplyScalar(1.7)} toneMapped={false} />
                </mesh>
                <mesh position={[f * 0.82, -f * 0.535, 0.01]}>
                  <octahedronGeometry args={[0.025, 0]} />
                  <meshBasicMaterial color={new THREE.Color('#DCEBFF').multiplyScalar(1.7)} toneMapped={false} />
                </mesh>
              </group>
            ))}
            {/* 中央精雕八角星辰月相徽章锁 */}
            <group ref={padlockRef} position={[0, 0.01, 0.035]}>
              <mesh position={[0, 0.11, 0]}>
                <torusGeometry args={[0.075, 0.015, 8, 20, Math.PI]} />
                <meshStandardMaterial color="#FFE6A4" metalness={0.92} roughness={0.14} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, Math.PI / 8]}>
                <cylinderGeometry args={[0.145, 0.155, 0.055, 8]} />
                <meshPhysicalMaterial
                  color="#E8B95D"
                  emissive="#8F5C18"
                  emissiveIntensity={0.4}
                  metalness={0.9}
                  roughness={0.18}
                  clearcoat={1}
                />
              </mesh>
              <mesh position={[0, 0, 0.03]}>
                <torusGeometry args={[0.105, 0.013, 8, 24]} />
                <meshStandardMaterial color="#FFF0C0" metalness={0.92} roughness={0.14} />
              </mesh>
              <mesh position={[0, 0, 0.036]}>
                <octahedronGeometry args={[0.042, 0]} />
                <meshBasicMaterial color={new THREE.Color('#FFF8DC').multiplyScalar(2.0)} toneMapped={false} />
              </mesh>
            </group>
          </group>
        ) : null}
      </group>

      {/* 指尖划封口金火花光球 */}
      <group ref={sliceSparkRef} visible={false}>
        <sprite scale={[0.95, 0.95, 1]}>
          <spriteMaterial
            map={haloTex}
            color="#FFF4C8"
            transparent
            opacity={0.96}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        <pointLight color="#FFE39C" intensity={4.5} distance={4.5} decay={2} />
      </group>

      {/* 3D 火漆碎裂晶屑 & 星链崩裂星屑 */}
      <instancedMesh
        ref={waxShardsRef}
        args={[waxShardGeo, waxShardMat, WAX_SHARD_COUNT]}
        frustumCulled={false}
        visible={false}
      />
      <instancedMesh
        ref={chainShardsRef}
        args={[chainShardGeo, chainShardMat, CHAIN_SHARD_COUNT]}
        frustumCulled={false}
        visible={false}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 4. 签收起飞：发光 3D 折纸星鸽纸飞机（绕街灯盘旋升入极光夜空）           */
/* ------------------------------------------------------------------ */

function OrigamiStarPlane3D({ paperPlaneToken }: { paperPlaneToken: number }) {
  const planeRef = useRef<THREE.Group>(null);
  const trailRef = useRef<THREE.Points>(null);
  const ageRef = useRef(-1);
  const lastTokenRef = useRef(paperPlaneToken);

  const planeGeo = useMemo(() => {
    // 手工雕塑 4 面折叠尖翼纸飞机几何体（机头朝 +Z）
    const verts = new Float32Array([
      // 左翼
      0, 0, 0.55,   -0.42, 0.08, -0.35,   0, 0.02, -0.22,
      // 右翼
      0, 0, 0.55,    0, 0.02, -0.22,      0.42, 0.08, -0.35,
      // 左机腹折翼
      0, 0, 0.55,    0, -0.14, -0.28,    -0.12, 0.02, -0.26,
      // 右机腹折翼
      0, 0, 0.55,    0.12, 0.02, -0.26,   0, -0.14, -0.28,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }, []);

  const TRAIL_LEN = 56;
  const trailGeo = useMemo(() => {
    const pos = new Float32Array(TRAIL_LEN * 3);
    pos.fill(-999);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  const trailPoints = useRef<Array<[number, number, number]>>([]);
  const pinpointTex = useMemo(createPinpointStarTexture, []);

  useEffect(() => {
    return () => {
      planeGeo.dispose();
      trailGeo.dispose();
      pinpointTex.dispose();
    };
  }, [planeGeo, trailGeo, pinpointTex]);

  const posNow = useMemo(() => new THREE.Vector3(), []);
  const posNext = useMemo(() => new THREE.Vector3(), []);

  const evalPlanePos = (u: number, out: THREE.Vector3) => {
    const angle = u * Math.PI * 2.35 - 0.4;
    const radius = THREE.MathUtils.lerp(1.4, 5.2, easeInOutCubic(u));
    const y = THREE.MathUtils.lerp(0.15, 7.6, Math.pow(u, 1.15)) + Math.sin(u * Math.PI * 3) * 0.25;
    return out.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius - 0.6);
  };

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);
    if (paperPlaneToken !== lastTokenRef.current) {
      lastTokenRef.current = paperPlaneToken;
      ageRef.current = 0;
      trailPoints.current = [];
    }

    if (ageRef.current < 0 || ageRef.current > 4.2) {
      if (planeRef.current) planeRef.current.visible = false;
      if (trailRef.current) trailRef.current.visible = false;
      return;
    }

    ageRef.current += safeDt;
    const u = clamp01(ageRef.current / 4.2);
    evalPlanePos(u, posNow);
    evalPlanePos(Math.min(1, u + 0.02), posNext);

    if (planeRef.current) {
      planeRef.current.visible = true;
      planeRef.current.position.copy(posNow);
      planeRef.current.lookAt(posNext);
      planeRef.current.rotateZ(-0.35);
      const fade = u < 0.12 ? u / 0.12 : u > 0.82 ? (1 - u) / 0.18 : 1;
      planeRef.current.scale.setScalar(Math.max(0.01, fade * 0.92));
    }

    trailPoints.current.unshift([posNow.x, posNow.y, posNow.z]);
    if (trailPoints.current.length > TRAIL_LEN) trailPoints.current.pop();

    if (trailRef.current) {
      trailRef.current.visible = true;
      const attr = trailGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < TRAIL_LEN; i += 1) {
        const pt = trailPoints.current[i];
        if (pt) attr.setXYZ(i, pt[0], pt[1], pt[2]);
        else attr.setXYZ(i, 0, -999, 0);
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <group>
      <group ref={planeRef} visible={false}>
        <mesh geometry={planeGeo}>
          <meshStandardMaterial
            color="#FFF7E2"
            emissive="#FFD580"
            emissiveIntensity={1.15}
            roughness={0.25}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
        <pointLight color="#FFE49C" intensity={3.2} distance={6} decay={2} />
      </group>
      <points ref={trailRef} geometry={trailGeo} frustumCulled={false} visible={false}>
        <pointsMaterial
          map={pinpointTex}
          color="#FFE39A"
          size={0.26}
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 5. 投递给 2027 的回信：迷你 3D 鎏金信封弧线飞入邮筒投信口               */
/* ------------------------------------------------------------------ */

function ReplyFlightEnvelope3D({ replyDeliverToken }: { replyDeliverToken: number }) {
  const meshRef = useRef<THREE.Group>(null);
  const ageRef = useRef(-1);
  const lastTokenRef = useRef(replyDeliverToken);
  const startPos = useMemo(() => new THREE.Vector3(0.2, -0.75, 3.1), []);
  const pos = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);
    if (replyDeliverToken !== lastTokenRef.current) {
      lastTokenRef.current = replyDeliverToken;
      ageRef.current = 0;
    }
    if (ageRef.current < 0 || ageRef.current > 0.85) {
      if (meshRef.current) meshRef.current.visible = false;
      return;
    }

    ageRef.current += safeDt;
    const u = clamp01(ageRef.current / 0.85);
    const eased = easeInOutCubic(u);
    pos.lerpVectors(startPos, MAIL_SLOT_WORLD, eased);
    pos.y += Math.sin(u * Math.PI) * 1.15;

    if (meshRef.current) {
      meshRef.current.visible = true;
      meshRef.current.position.copy(pos);
      meshRef.current.rotation.set(u * Math.PI * 1.4, u * Math.PI * 2.2, Math.sin(u * Math.PI) * 0.4);
      const sc = THREE.MathUtils.lerp(0.68, 0.16, eased);
      meshRef.current.scale.setScalar(sc);
    }
  });

  return (
    <group ref={meshRef} visible={false}>
      <mesh>
        <boxGeometry args={[0.92, 0.6, 0.036]} />
        <meshStandardMaterial
          color="#FFF3D4"
          emissive="#FFCE72"
          emissiveIntensity={1.1}
          metalness={0.45}
          roughness={0.25}
          toneMapped={false}
        />
      </mesh>
      <pointLight color="#FFE49C" intensity={3.5} distance={5} decay={2} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 6. 情绪联动飘雪 + 远空流星 + 微光积雪广场地面                           */
/* ------------------------------------------------------------------ */

const POSTBOX_SNOW_COUNT = 85;

function PostboxAtmosphere3D() {
  const { gl } = useThree();
  const snowRef = useRef<THREE.Points>(null);
  const meteorRef = useRef<THREE.Mesh>(null);
  const meteorAgeRef = useRef(-1);
  const lastMoodRef = useRef('neutral');

  const snowTex = useMemo(createPinpointStarTexture, []);
  const groundPoolTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
      g.addColorStop(0, 'rgba(255, 218, 140, 0.42)');
      g.addColorStop(0.45, 'rgba(255, 198, 118, 0.16)');
      g.addColorStop(1, 'rgba(255, 198, 118, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.needsUpdate = true;
    return t;
  }, []);
  const { snowGeo, seeds } = useMemo(() => {
    const rand = createSeededRandom(889977);
    const pos = new Float32Array(POSTBOX_SNOW_COUNT * 3);
    const list = Array.from({ length: POSTBOX_SNOW_COUNT }, (_, i) => {
      const x = (rand() - 0.5) * 14;
      const y = GROUND_Y + rand() * 9.5;
      const z = (rand() - 0.5) * 12;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      return {
        x,
        y,
        z,
        speed: 0.42 + rand() * 0.48,
        phase: rand() * Math.PI * 2,
      };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { snowGeo: g, seeds: list };
  }, []);

  const snowMat = useMemo(
    () =>
      new THREE.PointsMaterial({
        map: snowTex,
        color: '#FFF4FA',
        size: 0.15,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [snowTex],
  );

  useEffect(() => {
    return () => {
      snowTex.dispose();
      groundPoolTex.dispose();
      snowGeo.dispose();
      snowMat.dispose();
    };
  }, [snowTex, groundPoolTex, snowGeo, snowMat]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const mood = usePostboxTheaterStore.getState().mood;

    if (mood === 'meteor' && lastMoodRef.current !== 'meteor') {
      meteorAgeRef.current = 0;
    }
    lastMoodRef.current = mood;

    // 飘雪速度随阅读情绪变化（snow_slow 时极柔和慢雪）
    const speedFactor = mood === 'snow_slow' ? 0.35 : 1.0;
    if (snowRef.current) {
      const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < POSTBOX_SNOW_COUNT; i += 1) {
        const s = seeds[i];
        s.y -= s.speed * speedFactor * safeDt;
        if (s.y < GROUND_Y) s.y = GROUND_Y + 9.2;
        const wx = s.x + Math.sin(t * 0.7 + s.phase) * 0.35;
        const wz = s.z + Math.cos(t * 0.6 + s.phase) * 0.35;
        attr.setXYZ(i, wx, s.y, wz);
      }
      attr.needsUpdate = true;
    }

    // 情绪触发流星划过极光夜空
    if (meteorRef.current) {
      if (meteorAgeRef.current >= 0 && meteorAgeRef.current < 1.35) {
        meteorAgeRef.current += safeDt;
        const u = meteorAgeRef.current / 1.35;
        meteorRef.current.visible = true;
        meteorRef.current.position.set(
          THREE.MathUtils.lerp(11, -10, u),
          THREE.MathUtils.lerp(8.2, 3.4, u),
          -14,
        );
        const fade = Math.sin(u * Math.PI);
        meteorRef.current.scale.set(fade, 0.7 + fade * 0.8, fade);
      } else {
        meteorRef.current.visible = false;
      }
    }

    void gl;
  });

  return (
    <group>
      {/* 微光积雪广场地面 */}
      <mesh position={[0, GROUND_Y - 0.05, -0.8]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[8.5, 48]} />
        <meshStandardMaterial
          color="#1D2744"
          emissive="#101830"
          emissiveIntensity={0.4}
          roughness={0.86}
          metalness={0.08}
        />
      </mesh>
      {/* 街灯脚下柔和径向渐变暖金雪光晕（零硬边） */}
      <mesh position={[LAMP_POS.x, GROUND_Y + 0.01, LAMP_POS.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[5.2, 5.2]} />
        <meshBasicMaterial
          map={groundPoolTex}
          transparent
          opacity={0.78}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <points ref={snowRef} geometry={snowGeo} material={snowMat} frustumCulled={false} />

      {/* 情绪联动流星 */}
      <mesh ref={meteorRef} rotation={[0, 0, 1.32]} visible={false}>
        <cylinderGeometry args={[0.012, 0.065, 3.6, 5]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFF3CE').multiplyScalar(1.9)}
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 7. 电影级 3D 邮筒舞台运镜（开场推轨 → 选信 → 拆封特写 → 读信景深）      */
/* ------------------------------------------------------------------ */

function PostboxCameraRig({
  elapsedRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
}) {
  const { camera } = useThree();
  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const initializedRef = useRef(false);
  const replayToken = usePostboxTheaterStore((s) => s.replayToken);

  useEffect(() => {
    initializedRef.current = false;
  }, [replayToken]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const stage: PostboxStage = usePostboxTheaterStore.getState().stage;
    const livePortrait = state.size.width > 0 && state.size.height > state.size.width * 1.1;

    const breatheX = Math.sin(ct * 0.45) * 0.12;
    const breatheY = Math.cos(ct * 0.38) * 0.06;

    if (stage === 'intro') {
      // 0–2.65s：低角贴雪推进复古邮筒 → 随两封信优雅拉回全景
      const p = easeInOutCubic(clamp01(t / INTRO_DURATION));
      const startPos = new THREE.Vector3(-0.35, -1.35, 2.2);
      const endPos = new THREE.Vector3(0.08, 0.36, livePortrait ? 8.35 : 6.1);
      const startTarget = new THREE.Vector3(POSTBOX_POS.x, GROUND_Y + 1.65, POSTBOX_POS.z);
      const endTarget = new THREE.Vector3(0.05, 0.16, 0.1);

      desiredPos.lerpVectors(startPos, endPos, p);
      desiredTarget.lerpVectors(startTarget, endTarget, p);
    } else if (stage === 'choose') {
      desiredPos.set(0.08 + breatheX, 0.36 + breatheY, livePortrait ? 8.35 : 6.1);
      desiredTarget.set(0.05, 0.16, 0.1);
    } else if (stage === 'inspect_open' || stage === 'inspect_secret') {
      desiredPos.set(breatheX * 0.5, 0.44 + breatheY * 0.4, livePortrait ? 6.3 : 5.1);
      desiredTarget.set(0, 0.48, 2.2);
    } else if (stage === 'reading_open' || stage === 'reading_secret') {
      desiredPos.set(0.35 + breatheX, 0.55 + breatheY, livePortrait ? 7.6 : 6.1);
      desiredTarget.set(0, 0.5, -0.8);
    } else if (stage === 'reply') {
      // 投递回信视角：精准对准复古邮筒发光投信口，观赏迷你信封飞入！
      desiredPos.set(-0.35 + breatheX * 0.6, 0.25 + breatheY * 0.5, livePortrait ? 6.2 : 4.7);
      desiredTarget.set(POSTBOX_POS.x * 0.72, GROUND_Y + 1.45, POSTBOX_POS.z);
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
      camera.position.copy(desiredPos);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = livePortrait ? 46 : 42;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(desiredTarget);
      return;
    }

    const alpha = 1 - Math.exp(-4.5 * safeDt);
    camera.position.lerp(desiredPos, alpha);
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = livePortrait ? 46 : 42;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4.5, safeDt);
        camera.updateProjectionMatrix();
      }
    }
    camera.lookAt(desiredTarget);
  });

  return null;
}

/* ------------------------------------------------------------------ */
/* 主导出组件：挂载于共享单 WebGL Canvas 内                               */
/* ------------------------------------------------------------------ */

export default function PostboxStage3D() {
  const { gl } = useThree();
  const replayToken = usePostboxTheaterStore((s) => s.replayToken);
  const paperPlaneToken = usePostboxTheaterStore((s) => s.paperPlaneToken);
  const replyDeliverToken = usePostboxTheaterStore((s) => s.replyDeliverToken);
  const markIntroDone = usePostboxTheaterStore((s) => s.markIntroDone);

  const elapsedRef = useRef(0);
  const lastReplayRef = useRef(replayToken);
  const introMarkedRef = useRef(false);
  const zeroScatterRef = useRef(0);

  useEffect(() => {
    const prevExp = gl.toneMappingExposure;
    gl.toneMappingExposure = 1.02;
    return () => {
      gl.toneMappingExposure = prevExp;
    };
  }, [gl]);

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);
    if (replayToken !== lastReplayRef.current) {
      lastReplayRef.current = replayToken;
      elapsedRef.current = 0;
      introMarkedRef.current = false;
    }
    elapsedRef.current += safeDt;

    if (!introMarkedRef.current && elapsedRef.current >= INTRO_DURATION) {
      introMarkedRef.current = true;
      markIntroDone();
    }
  });

  return (
    <group>
      <ambientLight intensity={0.55} color="#C6D6FA" />
      <directionalLight position={[4, 7, 9]} intensity={1.45} color="#FFF3DF" />
      <directionalLight position={[-6, 5, -4]} intensity={0.62} color="#9AC4FF" />

      {/* 复用 AI 北极星 + 极光 + 隐约雪山 360° 全景天球 */}
      <PolarSkyDome themeId="sakura" scatterRef={zeroScatterRef} />

      <PostboxAtmosphere3D />
      <VintagePostbox3D elapsedRef={elapsedRef} replyDeliverToken={replyDeliverToken} />
      <SnowyStreetlamp3D />
      <FloatingEnvelopes3D elapsedRef={elapsedRef} />
      <OrigamiStarPlane3D paperPlaneToken={paperPlaneToken} />
      <ReplyFlightEnvelope3D replyDeliverToken={replyDeliverToken} />
      <PostboxCameraRig elapsedRef={elapsedRef} />
    </group>
  );
}
