/**
 * 🎰 3D 星穹天球仪扭蛋圣殿 WebGL 舞台 v2（共享单 Canvas + EffectComposer，零卡顿）。
 *
 * - AI 定制 360° 深空星穹造物大殿全景天球（`/textures/gacha-cosmos-sky.jpg`）+ 3 层巨构立体浑天星环 + 黑曜石星盘微光地面；
 * - 巨型高定星穹天球仪扭蛋机：
 *   - 超大高透光学水晶球罩（GLSL Fresnel 晶体边缘 + 隐约星轨刻线，中心高透零雾感）+ 镂空黄铜子午骨环 + 星冠八芒星尖顶；
 *   - 30 颗高精度透视水晶彩蛋（透明上半壳 + 珠光金属下半壳 + 金边卡扣 + 内部悬浮发光 3D 迷你宝藏），受全随机 3D 星风湍流永动洗牌；
 *   - 午夜蓝釉与拉丝黄铜雕塑底座 + 正面真实咬合转动的双黄铜齿轮 + 机身右侧 3D 机械下拉杆（与手势 1:1 阻尼同步 + 蓄力火花）；
 *   - 球底中央鎏金漏斗落蛋洞（6 瓣可开合机械光圈 + 金色漩涡）无缝衔接正面透明水晶弧形滑道管 → 暖光取蛋槽；
 * - 完整物理连贯演出：拉杆锁底 → 洞口开启吸入彩蛋 → 亲眼见证彩蛋滚落透明水晶管（SR 极光紫电 / SSR 中途假紫变金大爆发）→ 弹跳跃至镜头前 → 掰裂弹壳释放 3D 迷你星冠与 160 粒星尘彩带！
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  playGachaGlassKnockSfx,
  playGachaSsrUpgradeSfx,
} from '../audio/theaterSfx';
import { applyNearCameraFade } from '../scene/environment/nearCameraFade';
import {
  createLuxuryStarHaloTexture,
  createPinpointStarTexture,
} from './treeTextures';
import { useGachaTheaterStore } from './gachaTheaterStore';
import type { ExtendedFortune, GachaStage } from './gachaTheaterStore';

type RarityTierKey = 'crimson' | 'gold' | 'violet' | 'blue';

interface TierVisualSpec {
  shellHex: string;
  emissiveHex: string;
  glassHex: string;
  haloHex: string;
  ringAHex: string;
  ringBHex: string;
  bgCenterHex: string;
  bgEdgeHex: string;
  confettiHexes: readonly [string, string, string, string, string];
  metalness: number;
}

const TIER_VISUALS: Record<RarityTierKey, TierVisualSpec> = {
  crimson: {
    shellHex: '#C81434',
    emissiveHex: '#FF365E',
    glassHex: '#FFE0E8',
    haloHex: '#FF6B88',
    ringAHex: '#FF4B6E',
    ringBHex: '#FFE28A',
    bgCenterHex: '#420718',
    bgEdgeHex: '#0A0208',
    confettiHexes: ['#FF3358', '#FFE285', '#FF8BA3', '#FFF2C6', '#D91236'],
    metalness: 0.78,
  },
  gold: {
    shellHex: '#F3BF3F',
    emissiveHex: '#FFA41B',
    glassHex: '#FFF8D6',
    haloHex: '#FFE688',
    ringAHex: '#FFDE72',
    ringBHex: '#FFF5CC',
    bgCenterHex: '#3B2504',
    bgEdgeHex: '#0B0703',
    confettiHexes: ['#FFE886', '#FFBC36', '#FFF8D8', '#F2A31C', '#FFD466'],
    metalness: 0.88,
  },
  violet: {
    shellHex: '#8C44F4',
    emissiveHex: '#B668FF',
    glassHex: '#EFE2FF',
    haloHex: '#D498FF',
    ringAHex: '#C880FF',
    ringBHex: '#F2B8FF',
    bgCenterHex: '#280C4E',
    bgEdgeHex: '#070316',
    confettiHexes: ['#C882FF', '#F29EFF', '#9666FF', '#E8D2FF', '#FFE6A8'],
    metalness: 0.52,
  },
  blue: {
    shellHex: '#2476E8',
    emissiveHex: '#4AA8FF',
    glassHex: '#DCF2FF',
    haloHex: '#82D6FF',
    ringAHex: '#66C8FF',
    ringBHex: '#C2EEFF',
    bgCenterHex: '#09224E',
    bgEdgeHex: '#04091A',
    confettiHexes: ['#66CCFF', '#B0E8FF', '#4C9EFF', '#E2F6FF', '#FFE8A6'],
    metalness: 0.44,
  },
};

function resolveRarityTier(
  fortune: ExtendedFortune | null,
  isSsrFakeout: boolean,
  ssrUpgraded: boolean,
): RarityTierKey {
  if (!fortune) return 'blue';
  if (fortune.isHiddenGrand) return 'crimson';
  if (fortune.rarity === 'SSR') {
    return !isSsrFakeout || ssrUpgraded ? 'gold' : 'blue';
  }
  if (fortune.rarity === 'SR') return 'violet';
  return 'blue';
}

const GACHA_SKY_URL = '/textures/gacha-cosmos-sky.jpg';
const MACHINE_BASE_Y = -2.25;
const MACHINE_Z = -0.55;
const DOME_CENTER_LOCAL = new THREE.Vector3(0, 2.9, 0);
const DOME_RADIUS = 1.38;
const INTRO_DURATION = 2.25;

const CAPSULE_COUNT = 30;
const CONFETTI_COUNT = 160;
const STARDUST_COUNT = 84;
const LEVER_SPARK_COUNT = 26;

// 落蛋全过程时间节点（秒）：洞口吸入 → 外置透明管清晰滚落 → 取蛋盘双连弹跳 → 跃出聚焦结界
const PHASE_SUCK_END = 0.72;
const PHASE_TUBE_START = 0.64;
const PHASE_TUBE_END = 1.62;
const PHASE_TRAY_END = 2.22;
const PHASE_LEAP_END = 2.88;
const SSR_MID_TUBE_UPGRADE_T = 1.14;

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

/** 构造外置透明前滑道管（本地坐标：从球底落蛋洞穿出领口上方 → 完全外露于机身正前方 → 滑入前方伸出的暖光取蛋盘，100% 零遮挡） */
function createDropTubeCurveLocal(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.6, 0.22),
    new THREE.Vector3(0, 1.48, 0.86),
    new THREE.Vector3(0, 1.12, 1.06),
    new THREE.Vector3(0, 0.72, 1.1),
    new THREE.Vector3(0, 0.36, 1.18),
  ]);
}

/** 构造高精度带齿 3D 黄铜钟表齿轮（ExtrudeGeometry） */
function createClockworkGearGeometry(
  outerR: number,
  innerR: number,
  teeth: number,
  depth: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const rootR = outerR * 0.84;
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i += 1) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.66;
    const a4 = a0 + step * 0.78;
    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);
    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.center();
  return geo;
}

function createAnamorphicFlareTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const hGrad = ctx.createLinearGradient(0, 0, w, 0);
    hGrad.addColorStop(0, 'rgba(255, 200, 120, 0)');
    hGrad.addColorStop(0.22, 'rgba(130, 232, 255, 0.32)');
    hGrad.addColorStop(0.44, 'rgba(255, 234, 166, 0.92)');
    hGrad.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
    hGrad.addColorStop(0.56, 'rgba(255, 234, 166, 0.92)');
    hGrad.addColorStop(0.78, 'rgba(255, 166, 224, 0.32)');
    hGrad.addColorStop(1, 'rgba(255, 166, 224, 0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'destination-in';
    const vGrad = ctx.createLinearGradient(0, 0, 0, h);
    vGrad.addColorStop(0, 'rgba(255,255,255,0)');
    vGrad.addColorStop(0.36, 'rgba(255,255,255,0.45)');
    vGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
    vGrad.addColorStop(0.64, 'rgba(255,255,255,0.45)');
    vGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 黑曜石星盘微光镜面地面贴图（带暗金星轨刻度与柔和反光晕） */
function createObsidianFloorTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const base = ctx.createRadialGradient(cx, cx, 12, cx, cx, cx * 0.94);
    base.addColorStop(0, 'rgba(28, 34, 78, 0.88)');
    base.addColorStop(0.28, 'rgba(15, 18, 44, 0.72)');
    base.addColorStop(0.58, 'rgba(8, 10, 26, 0.35)');
    base.addColorStop(1, 'rgba(4, 6, 16, 0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    // 底部柔和星穹镜面倒影辉光
    const refl = ctx.createRadialGradient(cx, cx, 8, cx, cx, cx * 0.45);
    refl.addColorStop(0, 'rgba(255, 224, 150, 0.28)');
    refl.addColorStop(0.45, 'rgba(104, 212, 232, 0.14)');
    refl.addColorStop(1, 'rgba(104, 212, 232, 0)');
    ctx.fillStyle = refl;
    ctx.fillRect(0, 0, size, size);

    // 精细星盘刻线圆环与方位射线
    ctx.save();
    ctx.translate(cx, cx);
    ctx.strokeStyle = 'rgba(255, 220, 145, 0.22)';
    ctx.lineWidth = 1.5;
    [138, 198, 264, 330].forEach((r) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      const major = i % 3 === 0;
      ctx.strokeStyle = major ? 'rgba(255, 226, 156, 0.34)' : 'rgba(170, 226, 255, 0.16)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (major ? 140 : 196), Math.sin(a) * (major ? 140 : 196));
      ctx.lineTo(Math.cos(a) * (major ? 330 : 214), Math.sin(a) * (major ? 330 : 214));
      ctx.stroke();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 1. AI 定制 360° 深空星穹造物大殿全景天球                                */
/* ------------------------------------------------------------------ */

function createFallbackCosmosSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#050817');
    grad.addColorStop(0.36, '#10163A');
    grad.addColorStop(0.65, '#191D48');
    grad.addColorStop(1, '#060816');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const rand = createSeededRandom(202799);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 120; i += 1) {
      const bx = rand() * w;
      const by = rand() * h * 0.72;
      const r = 1 + rand() * 2.5;
      ctx.fillStyle = `rgba(255, 240, 210, ${0.25 + rand() * 0.65})`;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const COSMOS_DOME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const COSMOS_DOME_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uIsAiArt;
  uniform float uGoldSurge;
  varying vec2 vUv;

  void main() {
    vec3 col;
    if (uIsAiArt > 0.5) {
      // 精准对准 AI 全景图正中开阔星河极光走廊，左右对称星门衬托主体
      float p = (vUv.x - 0.75) * 1.45 + 0.5;
      float wrapU = 1.0 - abs(mod(p, 2.0) - 1.0);
      float rawV = (vUv.y - 0.30) / 0.44;
      float skyV = clamp(rawV, 0.002, 0.998);

      vec3 texCol = texture2D(uMap, vec2(wrapU, skyV)).rgb;
      col = texCol * 0.96;

      // 极光银河微动流光 + 星辰呼吸
      float auroraBand = smoothstep(0.32, 0.64, skyV) * smoothstep(0.96, 0.68, skyV);
      float shimmer = 0.5 + 0.5 * sin(vUv.x * 22.0 + uTime * 0.75 + skyV * 10.0);
      col += vec3(0.32, 0.92, 0.85) * pow(shimmer, 4.0) * auroraBand * 0.065;
      col += vec3(1.0, 0.84, 0.46) * uGoldSurge * auroraBand * 0.24;

      float topFade = 1.0 - smoothstep(0.96, 1.28, rawV);
      float botFade = smoothstep(-0.22, 0.04, rawV);
      vec3 deepVoid = vec3(0.028, 0.036, 0.088);
      col = mix(deepVoid, col, topFade * botFade);
    } else {
      col = texture2D(uMap, vUv).rgb;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function GachaCosmosSkyDome() {
  const [aiTex, setAiTex] = useState<THREE.Texture | null>(null);
  const fallbackTex = useMemo(createFallbackCosmosSkyTexture, []);

  useEffect(() => {
    let cancelled = false;
    let loaded: THREE.Texture | null = null;
    const loadSky = async () => {
      try {
        const res = await fetch(GACHA_SKY_URL, { method: 'HEAD' });
        const ct = res.headers.get('content-type') ?? '';
        if (!res.ok || !ct.startsWith('image/')) return;
        const loader = new THREE.TextureLoader();
        loader.load(GACHA_SKY_URL, (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
          loaded = tex;
          setAiTex(tex);
        });
      } catch {
        // 静默使用兜底天球
      }
    };
    void loadSky();
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, []);

  const uniforms = useMemo(
    () => ({
      uMap: { value: fallbackTex as THREE.Texture },
      uTime: { value: 0 },
      uIsAiArt: { value: 0 },
      uGoldSurge: { value: 0 },
    }),
    [fallbackTex],
  );

  useEffect(() => {
    uniforms.uMap.value = aiTex ?? fallbackTex;
    uniforms.uIsAiArt.value = aiTex ? 1 : 0;
  }, [aiTex, fallbackTex, uniforms]);

  const domeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: COSMOS_DOME_VERTEX,
        fragmentShader: COSMOS_DOME_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [uniforms],
  );

  useEffect(() => {
    return () => {
      fallbackTex.dispose();
      domeMat.dispose();
    };
  }, [fallbackTex, domeMat]);

  useFrame((state, delta) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    const st = useGachaTheaterStore.getState();
    const targetSurge = st.ssrUpgraded && (st.stage === 'dispensing' || st.stage === 'capsule_ready' || st.stage === 'popping') ? 1 : 0;
    uniforms.uGoldSurge.value = THREE.MathUtils.damp(uniforms.uGoldSurge.value, targetSurge, 4.5, Math.min(delta, 0.05));
  });

  return (
    <mesh material={domeMat} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[62, 64, 40]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* 2. 3D 巨构浑天星环圣殿背景（3 层宏伟慢旋星轨环 + SSR/SR 动态变色加速） */
/* ------------------------------------------------------------------ */

function ColossalArmillarySanctuary3D() {
  const ring1Ref = useRef<THREE.Group>(null);
  const ring2Ref = useRef<THREE.Group>(null);
  const ring3Ref = useRef<THREE.Group>(null);
  const glowMat1Ref = useRef<THREE.MeshBasicMaterial>(null);
  const glowMat2Ref = useRef<THREE.MeshBasicMaterial>(null);
  const speedBoostRef = useRef(1);
  const curColorRef = useRef(new THREE.Color('#78E8FF'));
  const targetColorRef = useRef(new THREE.Color('#78E8FF'));

  const ringNodes = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return { x: Math.cos(a) * 3.85, y: Math.sin(a) * 3.85, idx: i };
      }),
    [],
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useGachaTheaterStore.getState();
    const isSsrActive =
      store.ssrUpgraded &&
      (store.stage === 'dispensing' || store.stage === 'capsule_ready' || store.stage === 'popping');
    const isSrActive =
      store.activeFortune?.rarity === 'SR' &&
      (store.stage === 'dispensing' || store.stage === 'capsule_ready');

    const desiredBoost = isSsrActive ? 5.2 : store.stage === 'cranking' ? 1.0 + store.crankProgress * 3.2 : store.stage === 'dispensing' ? 3.2 : 1.0;
    speedBoostRef.current = THREE.MathUtils.damp(speedBoostRef.current, desiredBoost, 4.2, dt);

    if (isSsrActive) targetColorRef.current.set('#FFE486');
    else if (isSrActive) targetColorRef.current.set('#D294FF');
    else targetColorRef.current.set('#7CE8FF');
    curColorRef.current.lerp(targetColorRef.current, 1 - Math.exp(-5 * dt));

    if (glowMat1Ref.current) {
      glowMat1Ref.current.color.copy(curColorRef.current).multiplyScalar(isSsrActive ? 2.1 : 1.35);
    }
    if (glowMat2Ref.current) {
      glowMat2Ref.current.color.copy(curColorRef.current).multiplyScalar(isSsrActive ? 1.85 : 1.15);
    }

    const sp = speedBoostRef.current;
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * 0.12 * sp;
      ring1Ref.current.rotation.y += dt * 0.045 * sp;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= dt * 0.085 * sp;
      ring2Ref.current.rotation.x += dt * 0.032 * sp;
    }
    if (ring3Ref.current) {
      ring3Ref.current.rotation.z += dt * 0.055 * sp;
    }
  });

  return (
    <group position={[0, 0.65, -5.8]}>
      {/* 内层星环：镶嵌 12 颗黄道发光星珠 */}
      <group ref={ring1Ref} rotation={[0.24, -0.18, 0]}>
        <mesh>
          <torusGeometry args={[3.85, 0.055, 14, 96]} />
          <meshStandardMaterial color="#DFB86B" metalness={0.92} roughness={0.2} />
        </mesh>
        <mesh>
          <torusGeometry args={[3.68, 0.018, 8, 96]} />
          <meshBasicMaterial
            ref={glowMat1Ref}
            color="#7CE8FF"
            transparent
            opacity={0.72}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
        {ringNodes.map((n) => (
          <mesh key={`armillary-node-${n.idx}`} position={[n.x, n.y, 0]}>
            <octahedronGeometry args={[0.09, 0]} />
            <meshBasicMaterial
              color={new THREE.Color(n.idx % 3 === 0 ? '#FFE9A2' : '#96EEFF').multiplyScalar(1.8)}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* 中层倾斜巨型浑天星环 */}
      <group ref={ring2Ref} rotation={[-0.35, 0.28, 0.4]}>
        <mesh>
          <torusGeometry args={[5.15, 0.068, 14, 112]} />
          <meshStandardMaterial color="#C89F58" metalness={0.9} roughness={0.24} />
        </mesh>
        <mesh>
          <torusGeometry args={[4.92, 0.02, 8, 112]} />
          <meshBasicMaterial
            ref={glowMat2Ref}
            color="#7CE8FF"
            transparent
            opacity={0.48}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* 外层极宏伟圣殿星轨环 */}
      <group ref={ring3Ref} rotation={[0.14, 0.08, -0.22]}>
        <mesh>
          <torusGeometry args={[6.65, 0.08, 14, 128]} />
          <meshStandardMaterial color="#B98E4C" metalness={0.88} roughness={0.28} />
        </mesh>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 3. 30 颗高精度透视水晶彩蛋（全随机 3D 星风永动洗牌 + 落蛋洞漩涡吸入）   */
/* ------------------------------------------------------------------ */

interface SimCapsule {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  botColor: THREE.Color;
  glassTint: THREE.Color;
  charmColor: THREE.Color;
  phaseA: number;
  phaseB: number;
  freqA: number;
  freqB: number;
  buoyancy: number;
  isGoldSsr: boolean;
}

const CAPSULE_PALETTE: ReadonlyArray<{ bot: string; glass: string; charm: string; gold: boolean }> = [
  { bot: '#44D8C6', glass: '#B8FFF5', charm: '#FFE799', gold: false },
  { bot: '#FF7EB8', glass: '#FFD6EB', charm: '#FFF0B8', gold: false },
  { bot: '#9E7CFF', glass: '#E2D4FF', charm: '#9CF4FF', gold: false },
  { bot: '#FFD36B', glass: '#FFF3C4', charm: '#FFFFFF', gold: true },
  { bot: '#4EA8FF', glass: '#C6E4FF', charm: '#FFE69C', gold: false },
  { bot: '#FF9E6D', glass: '#FFE0CC', charm: '#FFF4C8', gold: false },
  { bot: '#6BE8B4', glass: '#D0FFE8', charm: '#FFB8E2', gold: false },
  { bot: '#FFE07A', glass: '#FFF7D6', charm: '#FFFBF0', gold: true },
];

function DomeCapsulesVortex3D({
  elapsedRef,
  knockToken,
  leverBounceToken,
  dispenseToken,
}: {
  elapsedRef: React.MutableRefObject<number>;
  knockToken: number;
  leverBounceToken: number;
  dispenseToken: number;
}) {
  const topGlassRef = useRef<THREE.InstancedMesh>(null);
  const botShellRef = useRef<THREE.InstancedMesh>(null);
  const waistRef = useRef<THREE.InstancedMesh>(null);
  const charmRef = useRef<THREE.InstancedMesh>(null);

  const capR = 0.195;
  const topGeo = useMemo(
    () => new THREE.SphereGeometry(capR, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    [],
  );
  const botGeo = useMemo(
    () => new THREE.SphereGeometry(capR, 20, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    [],
  );
  const waistGeo = useMemo(() => new THREE.TorusGeometry(capR * 0.995, 0.015, 8, 24), []);
  // 扭蛋内部 3D 发光迷你星晶宝藏
  const charmGeo = useMemo(() => new THREE.OctahedronGeometry(capR * 0.42, 0), []);

  const topGlassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.36,
        roughness: 0.04,
        metalness: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        depthWrite: false,
      }),
    [],
  );

  const botShellMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.16,
        metalness: 0.42,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      }),
    [],
  );

  const waistMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#F5D387',
        metalness: 0.95,
        roughness: 0.16,
      }),
    [],
  );

  const charmMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        toneMapped: false,
      }),
    [],
  );

  // 每次进入使用真实随机数初始化，保证全随机洗牌轨迹永不雷同！
  const sims = useMemo<SimCapsule[]>(() => {
    return Array.from({ length: CAPSULE_COUNT }, (_, i) => {
      const pal = CAPSULE_PALETTE[i % CAPSULE_PALETTE.length];
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 0.25 + Math.cbrt(Math.random()) * (DOME_RADIUS - 0.42);
      return {
        pos: new THREE.Vector3(
          r * Math.sin(phi) * Math.cos(theta),
          r * Math.cos(phi) * 0.85,
          r * Math.sin(phi) * Math.sin(theta),
        ),
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 1.4,
        ),
        rot: new THREE.Euler(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 3.2,
          (Math.random() - 0.5) * 3.2,
          (Math.random() - 0.5) * 3.2,
        ),
        botColor: new THREE.Color(pal.bot),
        glassTint: new THREE.Color(pal.glass),
        charmColor: new THREE.Color(pal.charm).multiplyScalar(1.65),
        phaseA: Math.random() * Math.PI * 2,
        phaseB: Math.random() * Math.PI * 2,
        freqA: 0.75 + Math.random() * 1.15,
        freqB: 0.65 + Math.random() * 1.05,
        buoyancy: 0.8 + Math.random() * 0.55,
        isGoldSsr: pal.gold,
      };
    });
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const charmOffsetLocal = useMemo(() => new THREE.Vector3(0, capR * 0.34, 0), []);
  const scratchVec = useMemo(() => new THREE.Vector3(), []);
  const seamQuatOffset = useMemo(
    () => new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
    [],
  );
  const lastKnockRef = useRef(knockToken);
  const lastBounceRef = useRef(leverBounceToken);
  const lastDispenseRef = useRef(dispenseToken);
  const dispenseAgeRef = useRef(-1);
  const introBurstFiredRef = useRef(false);
  const nextGustAtRef = useRef(0.6);
  const suckedStartPosRef = useRef(new THREE.Vector3(0, 0.2, 0.35));

  useEffect(() => {
    const top = topGlassRef.current;
    const bot = botShellRef.current;
    const chm = charmRef.current;
    if (!top || !bot || !chm) return;
    sims.forEach((s, i) => {
      top.setColorAt(i, s.glassTint);
      bot.setColorAt(i, s.botColor);
      chm.setColorAt(i, s.charmColor);
    });
    if (top.instanceColor) top.instanceColor.needsUpdate = true;
    if (bot.instanceColor) bot.instanceColor.needsUpdate = true;
    if (chm.instanceColor) chm.instanceColor.needsUpdate = true;
  }, [sims]);

  useEffect(() => {
    return () => {
      topGeo.dispose();
      botGeo.dispose();
      waistGeo.dispose();
      charmGeo.dispose();
      topGlassMat.dispose();
      botShellMat.dispose();
      waistMat.dispose();
      charmMat.dispose();
    };
  }, [topGeo, botGeo, waistGeo, charmGeo, topGlassMat, botShellMat, waistMat, charmMat]);

  const applyRandomShock = (strength: number) => {
    for (let i = 0; i < sims.length; i += 1) {
      const s = sims[i];
      const a = Math.random() * Math.PI * 2;
      s.vel.x += Math.cos(a) * strength * (0.5 + Math.random() * 0.8);
      s.vel.y += strength * (0.75 + Math.random() * 0.9);
      s.vel.z += Math.sin(a) * strength * (0.5 + Math.random() * 0.8);
      s.rotVel.set(
        (Math.random() - 0.5) * 9 * strength * 0.35,
        (Math.random() - 0.5) * 9 * strength * 0.35,
        (Math.random() - 0.5) * 9 * strength * 0.35,
      );
    }
  };

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.032);
    const ct = state.clock.elapsedTime;
    const introT = elapsedRef.current;
    const store = useGachaTheaterStore.getState();

    // 开场星风轰然吹起所有彩蛋
    if (introT < 0.15) introBurstFiredRef.current = false;
    if (!introBurstFiredRef.current && introT >= 0.85) {
      introBurstFiredRef.current = true;
      applyRandomShock(3.2);
    }

    if (store.knockToken !== lastKnockRef.current) {
      lastKnockRef.current = store.knockToken;
      applyRandomShock(3.8);
    }

    if (store.leverBounceToken !== lastBounceRef.current) {
      lastBounceRef.current = store.leverBounceToken;
      applyRandomShock(2.3);
    }

    // 触发抽奖：直接从 store 同步读取 dispenseToken，彻底杜绝 React prop 延迟导致的二抽跳帧！
    if (store.dispenseToken !== lastDispenseRef.current) {
      lastDispenseRef.current = store.dispenseToken;
      dispenseAgeRef.current = 0;
      const lucky = sims[0];
      suckedStartPosRef.current.copy(lucky.pos);
      const fortune = store.activeFortune;
      const startTier = resolveRarityTier(fortune, store.isSsrFakeout, false);
      lucky.botColor.set(TIER_VISUALS[startTier].shellHex);
      if (botShellRef.current) {
        botShellRef.current.setColorAt(0, lucky.botColor);
        if (botShellRef.current.instanceColor) botShellRef.current.instanceColor.needsUpdate = true;
      }
      applyRandomShock(2.2);
    }

    if (dispenseAgeRef.current >= 0) {
      dispenseAgeRef.current += dt;
      if (store.stage === 'idle' || store.stage === 'intro' || store.stage === 'cranking') {
        dispenseAgeRef.current = -1;
      }
    }

    // 定时全随机星风微脉冲，随机吹飞一批彩蛋，保证待机永不重复、永远在“洗牌”！
    if (ct >= nextGustAtRef.current) {
      nextGustAtRef.current = ct + 0.35 + Math.random() * 0.45;
      const burstCount = 5 + Math.floor(Math.random() * 6);
      for (let k = 0; k < burstCount; k += 1) {
        const idx = 1 + Math.floor(Math.random() * (sims.length - 1));
        const s = sims[idx];
        const a = Math.random() * Math.PI * 2;
        s.vel.x += Math.cos(a) * (1.2 + Math.random() * 1.8);
        s.vel.y += 1.4 + Math.random() * 2.2;
        s.vel.z += Math.sin(a) * (1.2 + Math.random() * 1.8);
        s.rotVel.x += (Math.random() - 0.5) * 4.5;
        s.rotVel.y += (Math.random() - 0.5) * 4.5;
      }
    }

    // 拉杆下拉进度越大，球内洗牌星风漩涡越猛烈！
    const leverEnergy =
      store.stage === 'cranking'
        ? 1 + store.crankProgress * 3.8
        : store.stage === 'dispensing'
          ? 3.8
          : 1.0;

    const maxR = DOME_RADIUS - capR - 0.045;
    const minPairDist = capR * 1.96;
    const holeLocalY = -DOME_RADIUS + 0.06;

    const isSuckingCapsule0 =
      dispenseAgeRef.current >= 0 &&
      dispenseAgeRef.current <= PHASE_SUCK_END &&
      store.stage === 'dispensing';
    const hideCapsule0 =
      dispenseAgeRef.current > PHASE_SUCK_END &&
      (store.stage === 'dispensing' || store.stage === 'capsule_ready' || store.stage === 'popping');

    for (let i = 0; i < sims.length; i += 1) {
      const s = sims[i];

      // #0 号幸运彩蛋在 0..0.52s 内清晰地被底部金色洞口漩涡吸进去！
      if (i === 0 && (isSuckingCapsule0 || hideCapsule0)) {
        if (isSuckingCapsule0) {
          const u = clamp01(dispenseAgeRef.current / PHASE_SUCK_END);
          const eased = easeInOutCubic(u);
          const spiralR = (1 - eased) * Math.hypot(suckedStartPosRef.current.x, suckedStartPosRef.current.z) * 0.92;
          const baseAng = Math.atan2(suckedStartPosRef.current.z, suckedStartPosRef.current.x);
          const ang = baseAng + eased * Math.PI * 2.6;
          s.pos.set(
            Math.cos(ang) * spiralR,
            THREE.MathUtils.lerp(suckedStartPosRef.current.y, holeLocalY - 0.14, eased * eased),
            Math.sin(ang) * spiralR,
          );
          s.rot.x += dt * 11;
          s.rot.y += dt * 14;
        }
        continue;
      }

      // 1) 轻柔失重重力 + 底部中央星风上升气流喷口（形成真正的立体摇奖球洗牌）
      s.vel.y -= 3.1 * dt;
      const radialXZ = Math.hypot(s.pos.x, s.pos.z);
      if (radialXZ < 0.65 && s.pos.y < 0.4) {
        const jet = (1 - radialXZ / 0.65) * 7.8 * s.buoyancy * leverEnergy;
        s.vel.y += jet * dt;
      }

      // 2) 全随机 3D 涡流场 + 切向星旋搅拌力（每个球独有相位/频率）
      const tx = -s.pos.z;
      const tz = s.pos.x;
      const tLen = Math.max(0.12, Math.hypot(tx, tz));
      const swirlDir = i % 5 === 0 ? -0.65 : 1.0; // 部分球逆流交错，洗牌更真实
      const swirlStrength = (2.6 + Math.sin(ct * s.freqA + s.phaseA) * 1.1) * leverEnergy;
      s.vel.x += (tx / tLen) * swirlStrength * swirlDir * dt;
      s.vel.z += (tz / tLen) * swirlStrength * swirlDir * dt;

      // 3D 随机类 Curl 扰动（让整颗巨大玻璃球上下左右都在鲜活翻滚）
      s.vel.x += Math.sin(ct * s.freqA + s.pos.y * 2.3 + s.phaseA) * 2.4 * leverEnergy * dt;
      s.vel.y += Math.cos(ct * s.freqB + s.pos.x * 2.1 + s.phaseB) * 2.9 * leverEnergy * dt;
      s.vel.z += Math.sin(ct * (s.freqA * 0.85) + s.pos.z * 2.2 + s.phaseB) * 2.4 * leverEnergy * dt;

      // 柔和空气阻尼 + 速度上限防穿模
      s.vel.multiplyScalar(Math.exp(-1.15 * dt));
      const spd = s.vel.length();
      const maxSpd = 2.9 * Math.min(2.4, leverEnergy);
      if (spd > maxSpd) s.vel.multiplyScalar(maxSpd / spd);

      s.pos.addScaledVector(s.vel, dt);

      // 持续自转翻滚，让里面的 3D 发光迷你宝藏闪耀折射
      s.rot.x += (s.rotVel.x + s.vel.z * 1.1) * dt;
      s.rot.y += (s.rotVel.y + leverEnergy * 0.9) * dt;
      s.rot.z += (s.rotVel.z - s.vel.x * 1.1) * dt;
      s.rotVel.multiplyScalar(Math.exp(-0.55 * dt));
      if (s.rotVel.lengthSq() < 1.2) {
        s.rotVel.x += (Math.random() - 0.5) * 1.8 * dt;
        s.rotVel.y += (Math.random() - 0.5) * 1.8 * dt;
      }

      // 底部稍微抬起避开正中心洞口，让洞口视觉清晰可见
      if (s.pos.y < -DOME_RADIUS + 0.34) {
        s.pos.y = -DOME_RADIUS + 0.34;
        if (s.vel.y < 0) s.vel.y = Math.abs(s.vel.y) * 0.72 + 0.95 * leverEnergy;
      }

      // 球形水晶玻璃壁弹性反弹
      const dist = s.pos.length();
      if (dist > maxR) {
        const nx = s.pos.x / dist;
        const ny = s.pos.y / dist;
        const nz = s.pos.z / dist;
        s.pos.set(nx * maxR, ny * maxR, nz * maxR);
        const vn = s.vel.x * nx + s.vel.y * ny + s.vel.z * nz;
        if (vn > 0) {
          s.vel.x -= 1.65 * vn * nx;
          s.vel.y -= 1.65 * vn * ny;
          s.vel.z -= 1.65 * vn * nz;
        }
      }
    }

    // 球间弹性碰撞分离（防止重叠穿模）
    for (let i = 0; i < sims.length; i += 1) {
      if (i === 0 && (isSuckingCapsule0 || hideCapsule0)) continue;
      for (let j = i + 1; j < sims.length; j += 1) {
        const a = sims[i];
        const b = sims[j];
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const dz = b.pos.z - a.pos.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > 0.00001 && dSq < minPairDist * minPairDist) {
          const d = Math.sqrt(dSq);
          const overlap = (minPairDist - d) * 0.52;
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          a.pos.x -= nx * overlap;
          a.pos.y -= ny * overlap;
          a.pos.z -= nz * overlap;
          b.pos.x += nx * overlap;
          b.pos.y += ny * overlap;
          b.pos.z += nz * overlap;

          // 弹性动量交换，洗牌碰撞感十足
          const rvx = b.vel.x - a.vel.x;
          const rvy = b.vel.y - a.vel.y;
          const rvz = b.vel.z - a.vel.z;
          const sepVel = rvx * nx + rvy * ny + rvz * nz;
          if (sepVel < 0) {
            const jImp = -0.82 * sepVel;
            a.vel.x -= jImp * nx;
            a.vel.y -= jImp * ny;
            a.vel.z -= jImp * nz;
            b.vel.x += jImp * nx;
            b.vel.y += jImp * ny;
            b.vel.z += jImp * nz;
          }
        }
      }
    }

    const top = topGlassRef.current;
    const bot = botShellRef.current;
    const waist = waistRef.current;
    const chm = charmRef.current;
    if (!top || !bot || !waist || !chm) return;

    for (let i = 0; i < sims.length; i += 1) {
      const s = sims[i];
      if (i === 0 && hideCapsule0) {
        dummy.position.set(0, -999, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        top.setMatrixAt(i, dummy.matrix);
        bot.setMatrixAt(i, dummy.matrix);
        waist.setMatrixAt(i, dummy.matrix);
        chm.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const scale =
        i === 0 && isSuckingCapsule0
          ? THREE.MathUtils.lerp(1.22, 0.88, clamp01((dispenseAgeRef.current - 0.46) / 0.26))
          : 1.0;

      dummy.position.copy(s.pos);
      dummy.rotation.copy(s.rot);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      top.setMatrixAt(i, dummy.matrix);
      bot.setMatrixAt(i, dummy.matrix);

      // 内部 3D 迷你发光星晶宝藏（悬停在透明上半壳中央，微微独立自转）
      scratchVec.copy(charmOffsetLocal).applyQuaternion(dummy.quaternion).multiplyScalar(scale);
      dummy.position.copy(s.pos).add(scratchVec);
      dummy.rotation.set(s.rot.x + ct * 1.4, s.rot.y + ct * 1.8, s.rot.z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      chm.setMatrixAt(i, dummy.matrix);

      // 中腰黄铜卡扣环
      dummy.position.copy(s.pos);
      dummy.rotation.copy(s.rot);
      dummy.quaternion.multiply(seamQuatOffset);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      waist.setMatrixAt(i, dummy.matrix);
    }
    top.instanceMatrix.needsUpdate = true;
    bot.instanceMatrix.needsUpdate = true;
    waist.instanceMatrix.needsUpdate = true;
    chm.instanceMatrix.needsUpdate = true;
  });

  return (
    <group position={DOME_CENTER_LOCAL}>
      <instancedMesh ref={botShellRef} args={[botGeo, botShellMat, CAPSULE_COUNT]} frustumCulled={false} />
      <instancedMesh ref={charmRef} args={[charmGeo, charmMat, CAPSULE_COUNT]} frustumCulled={false} />
      <instancedMesh ref={waistRef} args={[waistGeo, waistMat, CAPSULE_COUNT]} frustumCulled={false} />
      <instancedMesh ref={topGlassRef} args={[topGeo, topGlassMat, CAPSULE_COUNT]} frustumCulled={false} renderOrder={2} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 4. 光学高透水晶穹顶 GLSL 着色器（中心澄澈无雾 + 晶体 Fresnel + 暗金星轨） */
/* ------------------------------------------------------------------ */

const CRYSTAL_DOME_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CRYSTAL_DOME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 2.75);

    // 高级双光源弧面镜面高光（模拟 blown-glass 光学球面）
    vec3 l1 = normalize(vec3(0.55, 0.72, 0.42));
    vec3 l2 = normalize(vec3(-0.62, 0.35, 0.65));
    vec3 h1 = normalize(l1 + vViewDir);
    vec3 h2 = normalize(l2 + vViewDir);
    float spec1 = pow(max(dot(normalize(vNormalW), h1), 0.0), 76.0);
    float spec2 = pow(max(dot(normalize(vNormalW), h2), 0.0), 42.0);

    // 球面隐约蚀刻的暗金星轨纬线 + 经线刻度
    float latLine = smoothstep(0.992, 0.9995, abs(cos(vLocalPos.y * 9.4247)));
    float lonAngle = atan(vLocalPos.z, vLocalPos.x) + uTime * 0.05;
    float lonLine = smoothstep(0.996, 0.9998, abs(cos(lonAngle * 6.0))) * (1.0 - abs(vLocalPos.y));
    float engraving = max(latLine * 0.38, lonLine * 0.28) * (0.28 + fresnel * 0.9);

    vec3 rimCol = mix(vec3(0.58, 0.88, 1.0), vec3(1.0, 0.85, 0.56), 0.42 + uEnergy * 0.42);
    vec3 col = rimCol * (fresnel * 1.15) + vec3(1.0, 0.97, 0.90) * (spec1 * 1.35 + spec2 * 0.42);
    col += vec3(1.0, 0.86, 0.54) * engraving * 0.78;

    // 中心高度透明，绝不发灰雾蒙蒙，边缘呈现饱满水晶折射厚度！
    float alpha = clamp(0.025 + fresnel * 0.58 + spec1 * 0.65 + spec2 * 0.2 + engraving * 0.26, 0.0, 0.82);
    gl_FragColor = vec4(col, alpha);
  }
`;

/* ------------------------------------------------------------------ */
/* 5. 巨型星穹天球仪扭蛋机主体 + 实体黄铜机械拉杆 + 落蛋洞光圈 + 透明滑道管 */
/* ------------------------------------------------------------------ */

function CelestialGachaMachine3D({
  elapsedRef,
  knockToken,
  leverBounceToken,
  dispenseToken,
}: {
  elapsedRef: React.MutableRefObject<number>;
  knockToken: number;
  leverBounceToken: number;
  dispenseToken: number;
}) {
  const machineRootRef = useRef<THREE.Group>(null);
  const leverArmRef = useRef<THREE.Group>(null);
  const leverKnobMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const gearLeftRef = useRef<THREE.Mesh>(null);
  const gearRightRef = useRef<THREE.Mesh>(null);
  const crownHaloRef = useRef<THREE.Mesh>(null);
  const orbitRingRef = useRef<THREE.Mesh>(null);
  const vortexSpriteRef = useRef<THREE.Sprite>(null);
  const tubeGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const irisBladeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const sparkInstRef = useRef<THREE.InstancedMesh>(null);

  const knockShakeRef = useRef(0);
  const lastKnockRef = useRef(knockToken);
  const lastBounceRef = useRef(leverBounceToken);
  const lastDispenseRef = useRef(dispenseToken);
  const dispenseAgeRef = useRef(-1);
  const smoothLeverRef = useRef(0);
  const leverSpringVelRef = useRef(0);
  const smoothOrbitYawRef = useRef(0);

  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const floorTex = useMemo(createObsidianFloorTexture, []);

  // 多层次复古天文台雕塑底座轮廓（LatheGeometry，线条利落高贵，无积木感）
  const pedestalLatheGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.06, 0.0),
      new THREE.Vector2(1.08, 0.1),
      new THREE.Vector2(0.96, 0.18),
      new THREE.Vector2(0.92, 0.28),
      new THREE.Vector2(0.82, 0.44),
      new THREE.Vector2(0.73, 0.86),
      new THREE.Vector2(0.76, 1.24),
      new THREE.Vector2(0.94, 1.48),
      new THREE.Vector2(0.99, 1.56),
      new THREE.Vector2(0.88, 1.62),
      new THREE.Vector2(0.42, 1.62),
      new THREE.Vector2(0.32, 1.48),
      new THREE.Vector2(0.0, 1.48),
    ];
    const g = new THREE.LatheGeometry(pts, 56);
    g.computeVertexNormals();
    return g;
  }, []);

  // 透明水晶前落蛋滑道管（内径充足，清晰呈现滚落彩蛋）
  const dropCurve = useMemo(createDropTubeCurveLocal, []);
  const dropTubeGeo = useMemo(() => new THREE.TubeGeometry(dropCurve, 44, 0.275, 24, false), [dropCurve]);
  const dropTubeCoreGeo = useMemo(() => new THREE.TubeGeometry(dropCurve, 32, 0.036, 10, false), [dropCurve]);

  // 正面双黄铜咬合齿轮
  const gearBigGeo = useMemo(() => createClockworkGearGeometry(0.24, 0.085, 14, 0.042), []);
  const gearSmallGeo = useMemo(() => createClockworkGearGeometry(0.175, 0.06, 10, 0.042), []);

  // 水晶穹顶定制光学 GLSL 材质
  const crystalUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uEnergy: { value: 0 },
    }),
    [],
  );
  const crystalDomeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: crystalUniforms,
        vertexShader: CRYSTAL_DOME_VERTEX,
        fragmentShader: CRYSTAL_DOME_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    [crystalUniforms],
  );

  // 底座竖向雕花黄铜立柱（避开正前方透明滑道管视野）
  const pilasters = useMemo(() => {
    const angles = [0.68, 1.22, 1.85, 2.52, -0.68, -1.22, -1.85, -2.52];
    return angles.map((a, idx) => ({
      x: Math.sin(a) * 0.77,
      z: Math.cos(a) * 0.77,
      rotY: a,
      idx,
    }));
  }, []);

  // 拉杆火花粒子种子
  const sparkGeo = useMemo(() => new THREE.OctahedronGeometry(0.022, 0), []);
  const sparkMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE48C').multiplyScalar(2.0),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const sparkSeeds = useMemo(
    () =>
      Array.from({ length: LEVER_SPARK_COUNT }, (_, i) => ({
        phase: (i / LEVER_SPARK_COUNT) * Math.PI * 2,
        speed: 1.4 + (i % 5) * 0.35,
        vx: 0.45 + ((i * 19) % 10) * 0.08,
        vy: -0.45 + ((i * 13) % 10) * 0.14,
        vz: -0.25 + ((i * 7) % 10) * 0.06,
      })),
    [],
  );
  const sparkDummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    return () => {
      haloTex.dispose();
      floorTex.dispose();
      pedestalLatheGeo.dispose();
      dropTubeGeo.dispose();
      dropTubeCoreGeo.dispose();
      gearBigGeo.dispose();
      gearSmallGeo.dispose();
      crystalDomeMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    };
  }, [
    haloTex,
    floorTex,
    pedestalLatheGeo,
    dropTubeGeo,
    dropTubeCoreGeo,
    gearBigGeo,
    gearSmallGeo,
    crystalDomeMat,
    sparkGeo,
    sparkMat,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const ct = state.clock.elapsedTime;
    const store = useGachaTheaterStore.getState();

    crystalUniforms.uTime.value = ct;
    const targetEnergy =
      store.stage === 'cranking'
        ? store.crankProgress
        : store.stage === 'dispensing'
          ? 1.0
          : 0.0;
    crystalUniforms.uEnergy.value = THREE.MathUtils.damp(crystalUniforms.uEnergy.value, targetEnergy, 6, dt);

    if (store.knockToken !== lastKnockRef.current) {
      lastKnockRef.current = store.knockToken;
      knockShakeRef.current = 0.34;
    }
    if (store.leverBounceToken !== lastBounceRef.current) {
      lastBounceRef.current = store.leverBounceToken;
      leverSpringVelRef.current = -6.5;
      knockShakeRef.current = 0.22;
    }
    if (store.dispenseToken !== lastDispenseRef.current) {
      lastDispenseRef.current = store.dispenseToken;
      dispenseAgeRef.current = 0;
    }
    if (dispenseAgeRef.current >= 0) {
      dispenseAgeRef.current += dt;
      if (store.stage === 'idle' || store.stage === 'intro' || store.stage === 'cranking') {
        dispenseAgeRef.current = -1;
      }
    }

    if (knockShakeRef.current > 0) {
      knockShakeRef.current = Math.max(0, knockShakeRef.current - dt);
    }

    // 待机微倾 3D 赏机旋转 + 拍玻璃/拉杆弹性晃动
    smoothOrbitYawRef.current = THREE.MathUtils.damp(
      smoothOrbitYawRef.current,
      store.stage === 'idle' ? store.orbitYaw : 0,
      7.5,
      dt,
    );
    if (machineRootRef.current) {
      const knockWobble =
        knockShakeRef.current > 0
          ? Math.sin(knockShakeRef.current * 44) * 0.036 * (knockShakeRef.current / 0.34)
          : 0;
      const pullJitter =
        store.stage === 'cranking' && store.crankProgress > 0.25
          ? Math.sin(ct * 42) * 0.01 * store.crankProgress
          : 0;
      machineRootRef.current.rotation.y = smoothOrbitYawRef.current;
      machineRootRef.current.rotation.z = knockWobble + pullJitter;
    }

    // 实体 3D 右侧拉杆物理动画：下拉时 1:1 压下，松手/锁底回弹带真实弹簧过冲！
    const targetLever =
      store.stage === 'cranking'
        ? store.crankProgress
        : store.stage === 'dispensing' && dispenseAgeRef.current >= 0 && dispenseAgeRef.current < 0.35
          ? 1.0
          : 0.0;
    const springK = store.stage === 'cranking' ? 180 : 95;
    const springD = store.stage === 'cranking' ? 24 : 11;
    const force = (targetLever - smoothLeverRef.current) * springK;
    leverSpringVelRef.current += (force - leverSpringVelRef.current * springD) * dt;
    smoothLeverRef.current += leverSpringVelRef.current * dt;

    if (leverArmRef.current) {
      // +44°(待机昂首) → -50°(拉到底锁定)
      const angle = THREE.MathUtils.lerp(0.76, -0.88, smoothLeverRef.current);
      leverArmRef.current.rotation.z = angle;
    }
    if (leverKnobMatRef.current) {
      const pulse = 0.5 + 0.5 * Math.sin(ct * 3.4);
      leverKnobMatRef.current.emissiveIntensity =
        0.55 + pulse * 0.35 + Math.max(0, smoothLeverRef.current) * 1.15;
    }

    // 拉杆蓄力火花（拉动 > 15% 时从黄铜转轴迸射金色微火花）
    if (sparkInstRef.current) {
      const activeSparks = store.stage === 'cranking' && store.crankProgress > 0.14;
      sparkInstRef.current.visible = activeSparks;
      if (activeSparks) {
        for (let i = 0; i < LEVER_SPARK_COUNT; i += 1) {
          const sp = sparkSeeds[i];
          const life = (ct * sp.speed + sp.phase) % 1;
          const fade = Math.sin(life * Math.PI) * store.crankProgress;
          sparkDummy.position.set(
            0.96 + sp.vx * life * 0.72,
            1.14 + sp.vy * life * 0.65 - life * life * 0.45,
            0.14 + sp.vz * life * 0.5,
          );
          sparkDummy.rotation.set(ct * 8 + i, ct * 6, 0);
          sparkDummy.scale.setScalar(fade * 1.2);
          sparkDummy.updateMatrix();
          sparkInstRef.current.setMatrixAt(i, sparkDummy.matrix);
        }
        sparkInstRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    // 正面双黄铜咬合齿轮随星风和拉杆真实咬合加速旋转！
    const gearSpeed =
      store.stage === 'cranking'
        ? 1.4 + store.crankProgress * 6.5
        : store.stage === 'dispensing'
          ? 7.2
          : 0.65;
    if (gearLeftRef.current) gearLeftRef.current.rotation.z += dt * gearSpeed;
    if (gearRightRef.current) gearRightRef.current.rotation.z -= dt * gearSpeed * 1.4;

    // 顶冠迷你星环与赤道浮空星轨环慢旋
    if (crownHaloRef.current) crownHaloRef.current.rotation.z = ct * 0.9;
    if (orbitRingRef.current) {
      orbitRingRef.current.rotation.y = ct * 0.28;
      orbitRingRef.current.rotation.z = Math.sin(ct * 0.4) * 0.14 + 0.26;
    }

    // 底部中央落蛋洞 6 瓣机械光圈开合 + 金色引力漩涡点亮！
    const irisOpenTarget =
      store.stage === 'dispensing' && dispenseAgeRef.current >= 0 && dispenseAgeRef.current < PHASE_TUBE_START + 0.35
        ? 1.0
        : store.stage === 'cranking'
          ? store.crankProgress * 0.38
          : 0.0;
    irisBladeRefs.current.forEach((blade, idx) => {
      if (!blade) return;
      const a = (idx / 6) * Math.PI * 2;
      const r = THREE.MathUtils.lerp(0.14, 0.32, irisOpenTarget);
      blade.position.set(Math.cos(a) * r, 1.56, Math.sin(a) * r);
      blade.rotation.y = -a + irisOpenTarget * 0.55;
    });

    if (vortexSpriteRef.current) {
      const glow =
        store.stage === 'dispensing' && dispenseAgeRef.current >= 0 && dispenseAgeRef.current < 1.15
          ? 0.95
          : 0.24 + targetEnergy * 0.52;
      const sc = 0.68 + glow * 0.55 + Math.sin(ct * 7) * 0.05;
      vortexSpriteRef.current.scale.set(sc, sc, 1);
      (vortexSpriteRef.current.material as THREE.SpriteMaterial).opacity = glow;
    }

    // 正面透明水晶管内部能量流光（随彩蛋滚落实时变色：SR 紫电 / SSR 中途爆发纯金！）
    if (tubeGlowMatRef.current) {
      const inTube =
        store.stage === 'dispensing' &&
        dispenseAgeRef.current >= PHASE_TUBE_START - 0.1 &&
        dispenseAgeRef.current <= PHASE_TUBE_END + 0.35;
      if (inTube) {
        const tier = resolveRarityTier(store.activeFortune, store.isSsrFakeout, store.ssrUpgraded);
        tubeGlowMatRef.current.color.set(TIER_VISUALS[tier].ringAHex);
        tubeGlowMatRef.current.opacity = tier === 'gold' || tier === 'crimson' ? 0.82 : 0.48;
      } else {
        tubeGlowMatRef.current.color.set('#FFE4A4');
        tubeGlowMatRef.current.opacity = 0.08 + targetEnergy * 0.22;
      }
    }
  });

  const handleKnockDome = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const st = useGachaTheaterStore.getState().stage;
    if (st === 'idle' || st === 'revealed') {
      playGachaGlassKnockSfx();
      useGachaTheaterStore.getState().triggerDomeKnock();
    }
  };

  return (
    <group position={[0, MACHINE_BASE_Y, MACHINE_Z]}>
      {/* 黑曜石星盘微光镜面地面 */}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[24, 24]} />
        <meshBasicMaterial map={floorTex} transparent opacity={0.96} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.38, 1.42, 84]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFE49C').multiplyScalar(1.45)}
          transparent
          opacity={0.6}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.12, 2.15, 96]} />
        <meshBasicMaterial
          color={new THREE.Color('#7EE8FF').multiplyScalar(1.25)}
          transparent
          opacity={0.34}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 扭蛋机本体群组（支持微倾赏机 + 弹性震动） */}
      <group ref={machineRootRef}>
        {/* 午夜星空蓝釉高精度雕塑底座 */}
        <mesh geometry={pedestalLatheGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#151D44"
            roughness={0.18}
            metalness={0.34}
            clearcoat={1}
            clearcoatRoughness={0.1}
          />
        </mesh>

        {/* 三重拉丝鎏金雕塑环箍 */}
        <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.05, 0.04, 14, 56]} />
          <meshStandardMaterial color="#F1CB7D" metalness={0.94} roughness={0.16} />
        </mesh>
        <mesh position={[0, 0.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.84, 0.026, 12, 56]} />
          <meshStandardMaterial color="#E6BC6E" metalness={0.92} roughness={0.18} />
        </mesh>
        <mesh position={[0, 1.54, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.98, 0.052, 16, 64]} />
          <meshStandardMaterial color="#F7D78E" metalness={0.95} roughness={0.14} />
        </mesh>

        {/* 底座侧翼竖向鎏金雕花立柱 */}
        {pilasters.map((p) => (
          <mesh key={`pilaster-${p.idx}`} position={[p.x, 0.92, p.z]} rotation={[0, p.rotY, 0]}>
            <cylinderGeometry args={[0.028, 0.036, 0.98, 10]} />
            <meshStandardMaterial color="#DFB668" metalness={0.9} roughness={0.2} />
          </mesh>
        ))}

        {/* 正面左右双咬合 3D 黄铜钟表齿轮（洗牌与下拉时真实加速咬合转动！） */}
        <mesh
          ref={gearLeftRef}
          geometry={gearBigGeo}
          position={[-0.44, 1.06, 0.66]}
          rotation={[0.08, -0.45, 0]}
        >
          <meshStandardMaterial color="#F3CE80" metalness={0.94} roughness={0.18} />
        </mesh>
        <mesh
          ref={gearRightRef}
          geometry={gearSmallGeo}
          position={[0.42, 1.04, 0.67]}
          rotation={[0.08, 0.45, 0.2]}
        >
          <meshStandardMaterial color="#E6BC6E" metalness={0.94} roughness={0.2} />
        </mesh>

        {/* 正面外置透明弧形水晶落蛋滑道管 + 内部星光核心 + 黄铜管箍 */}
        <mesh geometry={dropTubeGeo} renderOrder={14}>
          <meshPhysicalMaterial
            color="#A4DCFF"
            transparent
            opacity={0.14}
            roughness={0.02}
            metalness={0.15}
            clearcoat={1}
            clearcoatRoughness={0.02}
            depthWrite={false}
          />
        </mesh>
        <mesh geometry={dropTubeCoreGeo} renderOrder={4}>
          <meshBasicMaterial
            ref={tubeGlowMatRef}
            color="#FFE4A4"
            transparent
            opacity={0.14}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        {/* 滑道管黄铜护环（贴合外置管道弧度） */}
        <mesh position={[0, 1.38, 0.94]} rotation={[1.05, 0, 0]}>
          <torusGeometry args={[0.295, 0.024, 10, 32]} />
          <meshStandardMaterial color="#F5D38A" metalness={0.94} roughness={0.16} />
        </mesh>
        <mesh position={[0, 0.88, 1.08]} rotation={[1.48, 0, 0]}>
          <torusGeometry args={[0.295, 0.024, 10, 32]} />
          <meshStandardMaterial color="#F5D38A" metalness={0.94} roughness={0.16} />
        </mesh>

        {/* 前方伸出的暖光弧形雕塑取蛋盘（彩蛋滚出管道后在此清晰弹跳两下！） */}
        <group position={[0, 0.22, 1.18]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.38, 0.038, 12, 36]} />
            <meshStandardMaterial color="#F4CE80" metalness={0.94} roughness={0.16} />
          </mesh>
          <mesh position={[0, -0.05, 0]}>
            <cylinderGeometry args={[0.37, 0.28, 0.12, 32]} />
            <meshPhysicalMaterial color="#19163A" roughness={0.22} metalness={0.45} clearcoat={0.9} />
          </mesh>
          <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.34, 32]} />
            <meshBasicMaterial
              color={new THREE.Color('#FFE49C').multiplyScalar(1.15)}
              transparent
              opacity={0.28}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <pointLight position={[0, 0.2, 0.25]} color="#FFE29E" intensity={3.2} distance={4.2} decay={2} />
        </group>

        {/* 球底中央鎏金漏斗落蛋洞口 + 6 瓣可开合机械光圈 + 金色漩涡辉光 */}
        <group position={[0, 0, 0]}>
          <mesh position={[0, 1.56, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.34, 0.038, 12, 36]} />
            <meshStandardMaterial color="#FFE196" metalness={0.96} roughness={0.12} />
          </mesh>
          {/* 深邃落蛋洞口底 */}
          <mesh position={[0, 1.535, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.31, 32]} />
            <meshBasicMaterial color="#070514" />
          </mesh>
          {/* 6 瓣机械光圈（拉杆锁底时物理外展张开！） */}
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <mesh
              key={`iris-blade-${idx}`}
              ref={(el) => {
                irisBladeRefs.current[idx] = el;
              }}
              position={[Math.cos((idx / 6) * Math.PI * 2) * 0.14, 1.56, Math.sin((idx / 6) * Math.PI * 2) * 0.14]}
              rotation={[-Math.PI / 2, -(idx / 6) * Math.PI * 2, 0]}
            >
              <circleGeometry args={[0.145, 3]} />
              <meshStandardMaterial color="#E8BC68" metalness={0.92} roughness={0.22} side={THREE.DoubleSide} />
            </mesh>
          ))}
          <sprite ref={vortexSpriteRef} position={[0, 1.62, 0]} scale={[0.9, 0.9, 1]}>
            <spriteMaterial
              map={haloTex}
              color="#FFE28F"
              transparent
              opacity={0.35}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        </group>

        {/* 实体 3D 右侧黄铜星轨机械下拉杆（1:1 实时同步下拉手势！） */}
        <group position={[0.84, 1.12, 0.1]}>
          {/* 机身侧面黄铜转轴鼓轮 */}
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.18, 0.21, 0.22, 28]} />
            <meshStandardMaterial color="#EAC06F" metalness={0.94} roughness={0.16} />
          </mesh>
          <mesh position={[0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <torusGeometry args={[0.14, 0.025, 10, 28]} />
            <meshStandardMaterial color="#FFF0BC" metalness={0.96} roughness={0.12} />
          </mesh>

          {/* 旋转拉杆臂 + 发光红金宝石水晶握球 */}
          <group ref={leverArmRef} position={[0.14, 0, 0]} rotation={[0, 0, 0.76]}>
            <mesh position={[0.42, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.032, 0.052, 0.84, 18]} />
              <meshStandardMaterial color="#F4CE7E" metalness={0.95} roughness={0.14} />
            </mesh>
            {/* 杆身装饰环 */}
            <mesh position={[0.64, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.048, 0.014, 8, 20]} />
              <meshStandardMaterial color="#FFF0B8" metalness={0.96} roughness={0.12} />
            </mesh>
            {/* 发光红金水晶宝石握柄球 */}
            <mesh position={[0.86, 0, 0]}>
              <sphereGeometry args={[0.165, 28, 20]} />
              <meshPhysicalMaterial
                ref={leverKnobMatRef}
                color="#FF5E8E"
                emissive="#FF8458"
                emissiveIntensity={0.65}
                roughness={0.08}
                metalness={0.22}
                clearcoat={1}
                clearcoatRoughness={0.05}
              />
            </mesh>
            <mesh position={[0.86, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.172, 0.016, 10, 28]} />
              <meshStandardMaterial color="#FFE6A2" metalness={0.96} roughness={0.12} />
            </mesh>
            <sprite position={[0.86, 0, 0]} scale={[0.78, 0.78, 1]}>
              <spriteMaterial
                map={haloTex}
                color="#FFBD8A"
                transparent
                opacity={0.52}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </sprite>
          </group>
        </group>

        {/* 拉杆蓄力金色微火花 */}
        <instancedMesh
          ref={sparkInstRef}
          args={[sparkGeo, sparkMat, LEVER_SPARK_COUNT]}
          frustumCulled={false}
          visible={false}
        />

        {/* 30 颗高精度透视水晶彩蛋（全随机星风洗牌 + 洞口吸入） */}
        <DomeCapsulesVortex3D
          elapsedRef={elapsedRef}
          knockToken={knockToken}
          leverBounceToken={leverBounceToken}
          dispenseToken={dispenseToken}
        />

        {/* 超大高透光学水晶球罩（GLSL Fresnel + 星轨蚀刻，中心澄澈无雾！） */}
        <mesh
          position={DOME_CENTER_LOCAL}
          material={crystalDomeMat}
          renderOrder={4}
          onClick={handleKnockDome}
          onPointerOver={(e) => {
            e.stopPropagation();
            const st = useGachaTheaterStore.getState().stage;
            if (st === 'idle' || st === 'revealed') document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = '';
          }}
        >
          <sphereGeometry args={[DOME_RADIUS, 48, 36]} />
        </mesh>

        {/* 水晶球外围雕塑黄铜子午骨环（避开正面中心视野，高级天文台质感） */}
        <group position={DOME_CENTER_LOCAL}>
          <mesh rotation={[0, Math.PI * 0.41, 0]}>
            <torusGeometry args={[DOME_RADIUS + 0.025, 0.02, 10, 72]} />
            <meshStandardMaterial color="#F2CC7E" metalness={0.95} roughness={0.16} />
          </mesh>
          <mesh rotation={[0, -Math.PI * 0.41, 0]}>
            <torusGeometry args={[DOME_RADIUS + 0.025, 0.02, 10, 72]} />
            <meshStandardMaterial color="#F2CC7E" metalness={0.95} roughness={0.16} />
          </mesh>
          {/* 悬浮慢旋的赤道星轨细环 */}
          <mesh ref={orbitRingRef} rotation={[Math.PI * 0.44, 0, 0.24]}>
            <torusGeometry args={[DOME_RADIUS + 0.14, 0.014, 8, 84]} />
            <meshBasicMaterial
              color={new THREE.Color('#FFE49E').multiplyScalar(1.4)}
              transparent
              opacity={0.58}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* 顶冠：多层哥特星冠 + 纤细立体八芒星尖顶 */}
        <group position={[0, DOME_CENTER_LOCAL.y + DOME_RADIUS - 0.04, 0]}>
          <mesh>
            <cylinderGeometry args={[0.32, 0.56, 0.16, 36]} />
            <meshStandardMaterial color="#F4CE80" metalness={0.94} roughness={0.14} />
          </mesh>
          <mesh position={[0, 0.12, 0]}>
            <sphereGeometry args={[0.24, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <meshPhysicalMaterial color="#1A2252" metalness={0.42} roughness={0.16} clearcoat={1} />
          </mesh>
          <mesh ref={crownHaloRef} position={[0, 0.42, 0]} rotation={[Math.PI * 0.36, 0, 0]}>
            <torusGeometry args={[0.26, 0.012, 8, 40]} />
            <meshStandardMaterial color="#FFE6A2" metalness={0.96} roughness={0.12} />
          </mesh>
          {/* 精致纤细立体八芒星（3 轴细长菱尖组合，绝不粗糙臃肿） */}
          <group position={[0, 0.44, 0]}>
            <mesh scale={[0.045, 0.22, 0.045]}>
              <octahedronGeometry args={[1, 0]} />
              <meshBasicMaterial color={new THREE.Color('#FFF4CC').multiplyScalar(1.9)} toneMapped={false} />
            </mesh>
            <mesh scale={[0.19, 0.04, 0.04]}>
              <octahedronGeometry args={[1, 0]} />
              <meshBasicMaterial color={new THREE.Color('#FFE69E').multiplyScalar(1.8)} toneMapped={false} />
            </mesh>
            <mesh scale={[0.04, 0.04, 0.19]}>
              <octahedronGeometry args={[1, 0]} />
              <meshBasicMaterial color={new THREE.Color('#FFE69E').multiplyScalar(1.8)} toneMapped={false} />
            </mesh>
            <sprite scale={[0.76, 0.76, 1]}>
              <spriteMaterial
                map={haloTex}
                color="#FFE8A6"
                transparent
                opacity={0.72}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </sprite>
          </group>
        </group>

        {/* 水晶球内双层柔和宝石补光，让 30 颗彩蛋和内部迷你宝藏晶莹通透 */}
        <pointLight position={[0, 3.1, 0.55]} color="#FFF0D6" intensity={3.8} distance={6.5} decay={2} />
        <pointLight position={[0, 1.85, 0.1]} color="#78ECFF" intensity={2.4} distance={4.5} decay={2} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 5.5 稀有度专属 3D 星穹聚焦结界（聚焦时隔离扭蛋机，彻底杜绝背景穿帮）      */
/* ------------------------------------------------------------------ */

const FOCUS_VEIL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FOCUS_VEIL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uCenterCol;
  uniform vec3 uEdgeCol;
  uniform vec3 uRayCol;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    float angle = atan(centered.y, centered.x);

    // 深邃径向星云底色
    float grad = smoothstep(0.0, 1.12, r);
    vec3 col = mix(uCenterCol, uEdgeCol, pow(grad, 0.85));

    // 背后缓缓旋转的柔和圣光射线（衬托悬浮水晶扭蛋与 3D 星冠）
    float raysA = 0.5 + 0.5 * sin(angle * 8.0 + uTime * 0.42);
    float raysB = 0.5 + 0.5 * sin(angle * 14.0 - uTime * 0.28);
    float rayMask = smoothstep(1.05, 0.1, r) * smoothstep(0.04, 0.28, r);
    col += uRayCol * (pow(raysA, 3.0) * 0.16 + pow(raysB, 4.0) * 0.1) * rayMask;

    // 中心聚光核心光晕
    float coreGlow = exp(-r * r * 5.2);
    col += uRayCol * coreGlow * 0.28;

    // 精致远景深空微星点阵（绝不单调死黑）
    vec2 starGrid = floor(vUv * 42.0);
    vec2 starLocal = fract(vUv * 42.0) - 0.5;
    float rnd = hash21(starGrid);
    if (rnd > 0.88) {
      float d = length(starLocal);
      float twinkle = 0.45 + 0.55 * sin(uTime * (1.8 + rnd * 3.0) + rnd * 20.0);
      float star = smoothstep(0.14, 0.015, d) * twinkle;
      col += mix(vec3(1.0), uRayCol, 0.45) * star * 0.85;
    }

    gl_FragColor = vec4(col, uOpacity);
  }
`;

function CapsuleFocusSanctuary3D({
  focusBlendRef,
  popToken,
}: {
  focusBlendRef: React.MutableRefObject<number>;
  popToken: number;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const ringInnerRef = useRef<THREE.Group>(null);
  const ringOuterRef = useRef<THREE.Mesh>(null);
  const ringInnerMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const ringOuterMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const emberRef = useRef<THREE.Points>(null);
  const emberMatRef = useRef<THREE.PointsMaterial>(null);

  const starTex = useMemo(createPinpointStarTexture, []);
  const lastPopRef = useRef(popToken);
  const popWaveAgeRef = useRef(-1);

  const veilUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uCenterCol: { value: new THREE.Color(TIER_VISUALS.blue.bgCenterHex) },
      uEdgeCol: { value: new THREE.Color(TIER_VISUALS.blue.bgEdgeHex) },
      uRayCol: { value: new THREE.Color(TIER_VISUALS.blue.ringAHex) },
    }),
    [],
  );

  const veilMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: veilUniforms,
        vertexShader: FOCUS_VEIL_VERTEX,
        fragmentShader: FOCUS_VEIL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        depthTest: true,
      }),
    [veilUniforms],
  );

  const ringNodes = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return { x: Math.cos(a) * 1.02, y: Math.sin(a) * 1.02, idx: i };
      }),
    [],
  );

  const { emberGeo, emberSeeds } = useMemo(() => {
    const rand = createSeededRandom(909027);
    const count = 72;
    const pos = new Float32Array(count * 3);
    const list = Array.from({ length: count }, (_, i) => {
      const x = (rand() - 0.5) * 5.2;
      const y = -2.4 + rand() * 5.2;
      const z = (rand() - 0.5) * 1.1;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      return { x, y, z, speed: 0.25 + rand() * 0.45, phase: rand() * Math.PI * 2 };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { emberGeo: g, emberSeeds: list };
  }, []);

  const targetCenterCol = useMemo(() => new THREE.Color(), []);
  const targetEdgeCol = useMemo(() => new THREE.Color(), []);
  const targetRayCol = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    return () => {
      starTex.dispose();
      veilMat.dispose();
      emberGeo.dispose();
    };
  }, [starTex, veilMat, emberGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const ct = state.clock.elapsedTime;
    const store = useGachaTheaterStore.getState();

    if (store.popToken !== lastPopRef.current) {
      lastPopRef.current = store.popToken;
      popWaveAgeRef.current = 0;
    }
    if (popWaveAgeRef.current >= 0) {
      popWaveAgeRef.current += dt;
      if (popWaveAgeRef.current > 1.2) popWaveAgeRef.current = -1;
    }

    const blend = focusBlendRef.current;
    if (rootRef.current) {
      rootRef.current.visible = blend > 0.005;
    }
    if (blend <= 0.005) return;

    const tier = resolveRarityTier(store.activeFortune, store.isSsrFakeout, store.ssrUpgraded);
    const spec = TIER_VISUALS[tier];

    targetCenterCol.set(spec.bgCenterHex);
    targetEdgeCol.set(spec.bgEdgeHex);
    targetRayCol.set(spec.ringAHex);

    const lerpRate = 1 - Math.exp(-8 * dt);
    veilUniforms.uTime.value = ct;
    veilUniforms.uOpacity.value = clamp01(blend * 1.04);
    veilUniforms.uCenterCol.value.lerp(targetCenterCol, lerpRate);
    veilUniforms.uEdgeCol.value.lerp(targetEdgeCol, lerpRate);
    veilUniforms.uRayCol.value.lerp(targetRayCol, lerpRate);

    // 裂壳瞬间星盘双环向外爆扩一圈光波！
    const popExpand =
      popWaveAgeRef.current >= 0 ? easeOutCubic(clamp01(popWaveAgeRef.current / 0.85)) : 0;
    const ringScale = (0.72 + blend * 0.28) * (1 + popExpand * 1.35);
    const ringAlpha = blend * (1 - popExpand * 0.82);

    if (ringInnerRef.current) {
      ringInnerRef.current.rotation.z = ct * 0.36;
      ringInnerRef.current.scale.setScalar(ringScale);
    }
    if (ringOuterRef.current) {
      ringOuterRef.current.rotation.z = -ct * 0.24;
      ringOuterRef.current.rotation.x = 0.22 + Math.sin(ct * 0.6) * 0.08;
      ringOuterRef.current.scale.setScalar(ringScale * 1.04);
    }
    if (ringInnerMatRef.current) {
      ringInnerMatRef.current.color.set(spec.ringAHex).multiplyScalar(1.65);
      ringInnerMatRef.current.opacity = ringAlpha * 0.82;
    }
    if (ringOuterMatRef.current) {
      ringOuterMatRef.current.color.set(spec.ringBHex).multiplyScalar(1.4);
      ringOuterMatRef.current.opacity = ringAlpha * 0.56;
    }

    if (emberRef.current && emberMatRef.current) {
      emberMatRef.current.color.set(spec.ringBHex);
      emberMatRef.current.opacity = blend * 0.78;
      const attr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < emberSeeds.length; i += 1) {
        const s = emberSeeds[i];
        s.y += s.speed * dt;
        if (s.y > 2.8) s.y = -2.4;
        attr.setXYZ(i, s.x + Math.sin(ct * 0.9 + s.phase) * 0.16, s.y, s.z);
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      {/* 全视野深空星云与圣光射线帷幕（位于 z=0.72，干净隔绝后方扭蛋机！） */}
      <mesh position={[0, 0.28, 0.72]} material={veilMat} renderOrder={6}>
        <planeGeometry args={[16, 16]} />
      </mesh>

      {/* 背后慢旋双层神圣星盘法阵环（z=1.35） */}
      <group position={[0, 0.28, 1.35]}>
        <group ref={ringInnerRef}>
          <mesh renderOrder={7}>
            <torusGeometry args={[1.02, 0.015, 10, 72]} />
            <meshBasicMaterial
              ref={ringInnerMatRef}
              color="#66C8FF"
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          {ringNodes.map((n) => (
            <mesh key={`focus-node-${n.idx}`} position={[n.x, n.y, 0]} renderOrder={7}>
              <octahedronGeometry args={[0.042, 0]} />
              <meshBasicMaterial
                color={new THREE.Color('#FFF6D6').multiplyScalar(1.75)}
                transparent
                opacity={0.9}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>

        <mesh ref={ringOuterRef} renderOrder={7}>
          <torusGeometry args={[1.44, 0.012, 8, 84]} />
          <meshBasicMaterial
            ref={ringOuterMatRef}
            color="#C2EEFF"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        {/* 结界内缓缓上升的同色星烬微粒 */}
        <points ref={emberRef} geometry={emberGeo} frustumCulled={false} renderOrder={7}>
          <pointsMaterial
            ref={emberMatRef}
            map={starTex}
            color="#C2EEFF"
            size={0.11}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 6. 英雄彩蛋全连续演出：透明滑道管坠落 → 取蛋槽弹跳 → 飞跃 → 3D 宝藏绽放 */
/* ------------------------------------------------------------------ */

function HeroDispensedCapsule3D({
  dispenseToken,
  popToken,
}: {
  dispenseToken: number;
  popToken: number;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const topHalfRef = useRef<THREE.Mesh>(null);
  const botHalfRef = useRef<THREE.Mesh>(null);
  const seamRef = useRef<THREE.Mesh>(null);
  const treasureRef = useRef<THREE.Group>(null);
  const coreHaloRef = useRef<THREE.Sprite>(null);
  const upgradeRingRef = useRef<THREE.Mesh>(null);
  const upgradeFlareRef = useRef<THREE.Sprite>(null);
  const trailSpriteRef = useRef<THREE.Sprite>(null);
  const confettiRef = useRef<THREE.InstancedMesh>(null);

  const topMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const botMatRef = useRef<THREE.MeshPhysicalMaterial>(null);

  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const flareTex = useMemo(createAnamorphicFlareTexture, []);

  // 世界坐标透明管道落蛋曲线（与机身透明水晶管 100% 重合！）
  const worldDropCurve = useMemo(() => {
    const localCurve = createDropTubeCurveLocal();
    const pts = localCurve.points.map(
      (p) => new THREE.Vector3(p.x, p.y + MACHINE_BASE_Y, p.z + MACHINE_Z),
    );
    return new THREE.CatmullRomCurve3(pts);
  }, []);

  const trayRestPos = useMemo(
    () => new THREE.Vector3(0, MACHINE_BASE_Y + 0.42, MACHINE_Z + 1.18),
    [],
  );
  const heroCenter = useMemo(() => new THREE.Vector3(0, 0.28, 2.55), []);

  const topGeo = useMemo(
    () => new THREE.SphereGeometry(0.56, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.5),
    [],
  );
  const botGeo = useMemo(
    () => new THREE.SphereGeometry(0.56, 36, 22, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    [],
  );
  const confettiGeo = useMemo(() => new THREE.OctahedronGeometry(0.038, 0), []);
  const confettiMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const confettiSeeds = useMemo(() => {
    const rand = createSeededRandom(2027099);
    const cols = ['#FFE596', '#7CEEFF', '#FF8EC7', '#C6A0FF', '#FFF6DA'];
    return Array.from({ length: CONFETTI_COUNT }, (_, i) => {
      const a = rand() * Math.PI * 2;
      const elev = (rand() - 0.32) * Math.PI * 0.72;
      const spd = 2.6 + rand() * 5.6;
      return {
        vx: Math.cos(a) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.45,
        vz: (0.25 + rand() * 0.95) * spd * 0.58,
        rx: (rand() - 0.5) * 14,
        ry: (rand() - 0.5) * 14,
        size: 0.52 + rand() * 1.18,
        life: 0.95 + rand() * 0.82,
        color: new THREE.Color(cols[i % cols.length]).multiplyScalar(1.9),
      };
    });
  }, []);

  const lastDispenseRef = useRef(dispenseToken);
  const dispenseAgeRef = useRef(-1);
  const upgradeAgeRef = useRef(-1);
  const upgradeFiredRef = useRef(false);
  const lastPopRef = useRef(popToken);
  const popAgeRef = useRef(-1);
  const smoothPullRef = useRef(0);
  const effectOriginRef = useRef(new THREE.Vector3());

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchEuler = useMemo(() => new THREE.Euler(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    const mesh = confettiRef.current;
    if (!mesh) return;
    confettiSeeds.forEach((s, i) => mesh.setColorAt(i, s.color));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [confettiSeeds]);

  useEffect(() => {
    return () => {
      haloTex.dispose();
      flareTex.dispose();
      topGeo.dispose();
      botGeo.dispose();
      confettiGeo.dispose();
      confettiMat.dispose();
    };
  }, [haloTex, flareTex, topGeo, botGeo, confettiGeo, confettiMat]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const ct = state.clock.elapsedTime;
    const store = useGachaTheaterStore.getState();

    smoothPullRef.current = THREE.MathUtils.damp(smoothPullRef.current, store.shellPullProgress, 16, safeDt);

    if (store.dispenseToken !== lastDispenseRef.current) {
      lastDispenseRef.current = store.dispenseToken;
      dispenseAgeRef.current = 0;
      upgradeAgeRef.current = -1;
      upgradeFiredRef.current = false;
      popAgeRef.current = -1;
    }

    if (store.popToken !== lastPopRef.current) {
      lastPopRef.current = store.popToken;
      popAgeRef.current = 0;
      effectOriginRef.current.copy(heroCenter);
      // 裂壳瞬间将 160 粒彩带实时染成当前稀有度专属配色（红/金/紫/蓝）！
      const mesh = confettiRef.current;
      if (mesh) {
        const tier = resolveRarityTier(store.activeFortune, store.isSsrFakeout, store.ssrUpgraded);
        const palette = TIER_VISUALS[tier].confettiHexes;
        const tmpCol = new THREE.Color();
        for (let i = 0; i < CONFETTI_COUNT; i += 1) {
          tmpCol.set(palette[i % palette.length]).multiplyScalar(1.9);
          mesh.setColorAt(i, tmpCol);
        }
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      store.triggerCameraShake(0.12);
    }

    if (store.stage === 'idle' || store.stage === 'intro' || store.stage === 'cranking') {
      dispenseAgeRef.current = -1;
      upgradeAgeRef.current = -1;
      upgradeFiredRef.current = false;
      popAgeRef.current = -1;
    } else if (dispenseAgeRef.current >= 0) {
      dispenseAgeRef.current += safeDt;

      // SSR 彩蛋演出：彩蛋滚到透明管道正中段瞬间触发「假紫变金」大爆发！
      if (
        store.isSsrFakeout &&
        !upgradeFiredRef.current &&
        dispenseAgeRef.current >= SSR_MID_TUBE_UPGRADE_T
      ) {
        upgradeFiredRef.current = true;
        upgradeAgeRef.current = 0;
        const tubeU = clamp01((dispenseAgeRef.current - PHASE_TUBE_START) / (PHASE_TUBE_END - PHASE_TUBE_START));
        worldDropCurve.getPoint(tubeU, effectOriginRef.current);
        store.markSsrUpgraded();
        store.triggerCameraShake(0.12);
        playGachaSsrUpgradeSfx();
      }

      // 飞抵镜头正中后进入 `capsule_ready`
      if (store.stage === 'dispensing' && dispenseAgeRef.current >= PHASE_LEAP_END) {
        store.setStage('capsule_ready');
      }
    }

    if (upgradeAgeRef.current >= 0) {
      upgradeAgeRef.current += safeDt;
      if (upgradeAgeRef.current > 1.15) upgradeAgeRef.current = -1;
    }

    if (popAgeRef.current >= 0) {
      popAgeRef.current += safeDt;
      if (popAgeRef.current > 1.85) popAgeRef.current = -1;
    }

    const inTubeOrAfter = dispenseAgeRef.current >= PHASE_TUBE_START;
    const showCapsule =
      (store.stage === 'dispensing' && inTubeOrAfter) ||
      store.stage === 'capsule_ready' ||
      (store.stage === 'popping' && popAgeRef.current >= 0 && popAgeRef.current < 0.92);

    if (rootRef.current) {
      rootRef.current.visible = showCapsule;
      if (showCapsule) {
        const tier = resolveRarityTier(store.activeFortune, store.isSsrFakeout, store.ssrUpgraded);
        const spec = TIER_VISUALS[tier];
        const isHighTier = tier === 'gold' || tier === 'crimson';

        if (topMatRef.current && botMatRef.current) {
          topMatRef.current.color.set(spec.glassHex);
          botMatRef.current.color.set(spec.shellHex);
          botMatRef.current.emissive.set(spec.emissiveHex);
          botMatRef.current.emissiveIntensity = isHighTier
            ? 0.56 + smoothPullRef.current * 0.72
            : 0.24 + smoothPullRef.current * 0.58;
          botMatRef.current.metalness = spec.metalness;
        }

        if (store.stage === 'dispensing') {
          const age = dispenseAgeRef.current;
          if (age <= PHASE_TUBE_END) {
            // 阶段 B：沿外置透明水晶滑道管清晰滚落（100% 不被机身遮挡，一眼看清！）
            const u = clamp01((age - PHASE_TUBE_START) / (PHASE_TUBE_END - PHASE_TUBE_START));
            const gravU = u * u * 0.42 + u * 0.58;
            worldDropCurve.getPoint(gravU, rootRef.current.position);
            rootRef.current.rotation.set(u * Math.PI * 4.8, u * Math.PI * 2.6, u * 1.1);
            rootRef.current.scale.setScalar(0.41);
          } else if (age <= PHASE_TRAY_END) {
            // 阶段 C：掉出管道落入前方取蛋盘，清脆弹跳两下并稳稳停住一瞬
            const u = clamp01((age - PHASE_TUBE_END) / (PHASE_TRAY_END - PHASE_TUBE_END));
            const bounce = Math.abs(Math.sin(u * Math.PI * 2.0)) * Math.pow(1 - u, 1.35) * 0.34;
            rootRef.current.position.set(
              trayRestPos.x,
              trayRestPos.y + bounce,
              trayRestPos.z + Math.sin(u * Math.PI) * 0.06,
            );
            rootRef.current.rotation.set((1 - u) * 1.8, u * 3.4, 0);
            rootRef.current.scale.setScalar(0.42 + u * 0.04);
          } else {
            // 阶段 D：从取蛋盘优雅跃起飞到镜头正前方聚焦结界！
            const u = clamp01((age - PHASE_TRAY_END) / (PHASE_LEAP_END - PHASE_TRAY_END));
            const eased = easeOutCubic(u);
            rootRef.current.position.lerpVectors(trayRestPos, heroCenter, eased);
            rootRef.current.position.y += Math.sin(u * Math.PI) * 0.72;
            rootRef.current.rotation.set(u * Math.PI * 2.0, u * Math.PI * 2.0, 0.14 * (1 - u));
            rootRef.current.scale.setScalar(THREE.MathUtils.lerp(0.46, 1.0, eased));
          }
        } else {
          // 镜头正中近景悬停 + 拉扯蓄力微颤
          const pullJitter =
            smoothPullRef.current > 0.05 ? Math.sin(ct * 55) * 0.025 * smoothPullRef.current : 0;
          rootRef.current.position.set(
            heroCenter.x + pullJitter,
            heroCenter.y + Math.sin(ct * 2.1) * 0.055,
            heroCenter.z,
          );
          rootRef.current.rotation.set(
            0.12 + Math.sin(ct * 1.1) * 0.05,
            Math.sin(ct * 0.85) * 0.24,
            Math.cos(ct * 1.0) * 0.04,
          );
          rootRef.current.scale.setScalar(1.0 + smoothPullRef.current * 0.08);
        }

        // 上下蛋壳拉裂弹飞 + 内部 3D 发光星冠宝藏独立升起！
        const popping = store.stage === 'popping' && popAgeRef.current >= 0;
        const popU = popping ? easeOutCubic(clamp01(popAgeRef.current / 0.72)) : 0;
        const sep = popping ? 0.24 + popU * 2.15 : smoothPullRef.current * 0.3;

        if (topHalfRef.current && botHalfRef.current && seamRef.current) {
          topHalfRef.current.position.set(popU * 0.36, sep, popU * 0.24);
          topHalfRef.current.rotation.set(-popU * 1.65 - smoothPullRef.current * 0.28, 0, popU * 0.9);
          botHalfRef.current.position.set(-popU * 0.32, -sep, popU * 0.16);
          botHalfRef.current.rotation.set(popU * 1.5 + smoothPullRef.current * 0.22, 0, -popU * 0.85);
          seamRef.current.visible = !popping && smoothPullRef.current < 0.25;
        }

        if (treasureRef.current) {
          treasureRef.current.rotation.y = ct * 2.2;
          treasureRef.current.rotation.x = Math.sin(ct * 1.5) * 0.2;
          treasureRef.current.position.y = popping ? 0.14 + popU * 0.52 : 0.14 + Math.sin(ct * 3) * 0.03;
          treasureRef.current.scale.setScalar(popping ? 1.0 + popU * 0.75 : 1.0 + smoothPullRef.current * 0.22);
        }

        if (coreHaloRef.current) {
          const glowStrength = popping
            ? Math.max(0, 1 - popAgeRef.current / 0.7)
            : smoothPullRef.current * 0.95 + (isHighTier ? 0.42 : 0.22);
          coreHaloRef.current.visible = glowStrength > 0.03;
          const s = 0.8 + glowStrength * 2.45;
          coreHaloRef.current.scale.set(s, s, 1);
          const haloMat = coreHaloRef.current.material as THREE.SpriteMaterial;
          haloMat.color.set(spec.haloHex);
          haloMat.opacity = Math.min(1, glowStrength);
        }

        // 管内坠落彗星光晕尾焰
        if (trailSpriteRef.current) {
          const showTrail = store.stage === 'dispensing' && dispenseAgeRef.current <= PHASE_LEAP_END;
          trailSpriteRef.current.visible = showTrail;
          if (showTrail) {
            trailSpriteRef.current.position.copy(rootRef.current.position);
            const ts = isHighTier ? 1.38 : 0.88;
            trailSpriteRef.current.scale.set(ts, ts, 1);
            (trailSpriteRef.current.material as THREE.SpriteMaterial).color.set(spec.haloHex);
          }
        }
      } else if (trailSpriteRef.current) {
        trailSpriteRef.current.visible = false;
      }
    }

    // SSR 管中变金反转冲击环 + 横向电影眩光
    const flareAge =
      popAgeRef.current >= 0 && popAgeRef.current < 0.62
        ? popAgeRef.current
        : upgradeAgeRef.current >= 0 && upgradeAgeRef.current < 0.74
          ? upgradeAgeRef.current
          : -1;

    if (upgradeFlareRef.current) {
      const show = flareAge >= 0;
      upgradeFlareRef.current.visible = show;
      if (show) {
        const fp = flareAge / 0.7;
        const env = Math.sin(clamp01(fp) * Math.PI);
        upgradeFlareRef.current.position.copy(effectOriginRef.current);
        upgradeFlareRef.current.scale.set(6.2 * (0.4 + fp * 1.15), 0.56 * (1 - fp * 0.3), 1);
        (upgradeFlareRef.current.material as THREE.SpriteMaterial).opacity = env * 0.98;
      }
    }

    if (upgradeRingRef.current) {
      const show = upgradeAgeRef.current >= 0 && upgradeAgeRef.current < 0.92;
      upgradeRingRef.current.visible = show;
      if (show) {
        const u = easeOutCubic(upgradeAgeRef.current / 0.92);
        upgradeRingRef.current.position.copy(effectOriginRef.current);
        upgradeRingRef.current.scale.setScalar(0.42 + u * 3.4);
        (upgradeRingRef.current.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.95;
      }
    }

    // 160 粒开壳星尘礼花彩带爆发
    if (confettiRef.current) {
      const age = popAgeRef.current;
      const active = age >= 0 && age < 1.8;
      confettiRef.current.visible = active;
      if (active) {
        for (let i = 0; i < CONFETTI_COUNT; i += 1) {
          const s = confettiSeeds[i];
          if (age >= s.life) {
            scratchScale.set(0, 0, 0);
            scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat.identity(), scratchScale);
            confettiRef.current.setMatrixAt(i, scratchMat);
            continue;
          }
          const drag = (1 - Math.exp(-2.05 * age)) / 2.05;
          const fade = 1 - age / s.life;
          scratchPos.set(
            heroCenter.x + s.vx * drag,
            heroCenter.y + s.vy * drag - 2.3 * age * age,
            heroCenter.z + s.vz * drag,
          );
          scratchEuler.set(s.rx * age, s.ry * age, s.rx * 0.6 * age);
          scratchQuat.setFromEuler(scratchEuler);
          scratchScale.setScalar(s.size * fade);
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          confettiRef.current.setMatrixAt(i, scratchMat);
        }
        confettiRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      <group ref={rootRef} visible={false}>
        {/* 高透光学水晶上半壳（清晰看到里面的 3D 发光星冠宝藏！） */}
        <mesh ref={topHalfRef} geometry={topGeo} renderOrder={12}>
          <meshPhysicalMaterial
            ref={topMatRef}
            color="#E8F7FF"
            transparent
            opacity={0.32}
            roughness={0.03}
            metalness={0.08}
            clearcoat={1}
            clearcoatRoughness={0.02}
            depthWrite={false}
          />
        </mesh>
        {/* 珠光金属下半壳 */}
        <mesh ref={botHalfRef} geometry={botGeo} renderOrder={10}>
          <meshPhysicalMaterial
            ref={botMatRef}
            color="#FF8EC7"
            emissive="#FF8EC7"
            emissiveIntensity={0.2}
            roughness={0.14}
            metalness={0.44}
            clearcoat={1}
            clearcoatRoughness={0.08}
          />
        </mesh>
        {/* 中腰雕塑金边卡扣 */}
        <mesh ref={seamRef} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.562, 0.028, 12, 48]} />
          <meshStandardMaterial color="#FFE69E" metalness={0.96} roughness={0.12} />
        </mesh>

        {/* 蛋壳内悬浮的 3D 发光迷你星冠宝藏（开壳瞬间璀璨升起！） */}
        <group ref={treasureRef} position={[0, 0.14, 0]}>
          <mesh scale={[0.06, 0.24, 0.06]}>
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color={new THREE.Color('#FFF6D0').multiplyScalar(1.9)} toneMapped={false} />
          </mesh>
          <mesh scale={[0.21, 0.055, 0.055]}>
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color={new THREE.Color('#FFE48C').multiplyScalar(1.8)} toneMapped={false} />
          </mesh>
          <mesh scale={[0.055, 0.055, 0.21]}>
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color={new THREE.Color('#FFE48C').multiplyScalar(1.8)} toneMapped={false} />
          </mesh>
          <mesh rotation={[Math.PI / 3, 0, 0]}>
            <torusGeometry args={[0.22, 0.015, 8, 32]} />
            <meshStandardMaterial color="#FFE8A2" metalness={0.96} roughness={0.12} />
          </mesh>
        </group>

        <sprite ref={coreHaloRef} visible={false}>
          <spriteMaterial
            map={haloTex}
            color="#FFE8A6"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        <pointLight color="#FFE39C" intensity={3.4} distance={5.2} decay={2} />
      </group>

      {/* 落蛋彗星拖尾辉光 */}
      <sprite ref={trailSpriteRef} visible={false}>
        <spriteMaterial
          map={haloTex}
          color="#96EFFF"
          transparent
          opacity={0.72}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>

      <mesh ref={upgradeRingRef} visible={false}>
        <ringGeometry args={[0.72, 0.9, 64]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFE896').multiplyScalar(2.2)}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <sprite ref={upgradeFlareRef} visible={false}>
        <spriteMaterial
          map={flareTex}
          color="#FFF5D4"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>

      <instancedMesh
        ref={confettiRef}
        args={[confettiGeo, confettiMat, CONFETTI_COUNT]}
        frustumCulled={false}
        visible={false}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 7. 星穹大殿缓慢飘升的金色微星尘                                        */
/* ------------------------------------------------------------------ */

function CosmicStardust3D() {
  const dustRef = useRef<THREE.Points>(null);
  const dustMatRef = useRef<THREE.PointsMaterial>(null);
  const starTex = useMemo(createPinpointStarTexture, []);

  const { dustGeo, seeds } = useMemo(() => {
    const rand = createSeededRandom(778899);
    const pos = new Float32Array(STARDUST_COUNT * 3);
    const list = Array.from({ length: STARDUST_COUNT }, (_, i) => {
      const x = (rand() - 0.5) * 16;
      const y = -2.5 + rand() * 10.5;
      const z = -8.5 + rand() * 11.5;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      return { x, y, z, speed: 0.14 + rand() * 0.26, phase: rand() * Math.PI * 2 };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { dustGeo: g, seeds: list };
  }, []);

  useEffect(() => {
    if (dustMatRef.current) {
      applyNearCameraFade(dustMatRef.current, 1.6, 3.6);
    }
    return () => {
      starTex.dispose();
      dustGeo.dispose();
    };
  }, [starTex, dustGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    if (dustRef.current) {
      const attr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < STARDUST_COUNT; i += 1) {
        const s = seeds[i];
        s.y += s.speed * dt;
        if (s.y > 8.0) s.y = -2.5;
        attr.setXYZ(
          i,
          s.x + Math.sin(t * 0.45 + s.phase) * 0.32,
          s.y,
          s.z + Math.cos(t * 0.4 + s.phase) * 0.25,
        );
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <points ref={dustRef} geometry={dustGeo} frustumCulled={false}>
      <pointsMaterial
        ref={dustMatRef}
        map={starTex}
        color="#FFEEC2"
        size={0.14}
        transparent
        opacity={0.62}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  );
}

/* ------------------------------------------------------------------ */
/* 8. 史诗低机位仰拍开场 + 透明落蛋管特写跟拍 + 全宽高比自适应运镜          */
/* ------------------------------------------------------------------ */

function GachaCameraRig({ elapsedRef }: { elapsedRef: React.MutableRefObject<number> }) {
  const { camera } = useThree();
  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const initializedRef = useRef(false);

  const replayToken = useGachaTheaterStore((s) => s.replayToken);
  const dispenseToken = useGachaTheaterStore((s) => s.dispenseToken);
  const cameraShakeToken = useGachaTheaterStore((s) => s.cameraShakeToken);

  const lastShakeRef = useRef(cameraShakeToken);
  const lastDispenseRef = useRef(dispenseToken);
  const dispenseAgeRef = useRef(-1);
  const shakeAgeRef = useRef(-1);
  const shakeAmpRef = useRef(0.08);

  useEffect(() => {
    initializedRef.current = false;
  }, [replayToken]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const store = useGachaTheaterStore.getState();
    const stage: GachaStage = store.stage;

    if (store.dispenseToken !== lastDispenseRef.current) {
      lastDispenseRef.current = store.dispenseToken;
      dispenseAgeRef.current = 0;
    }
    if (stage === 'idle' || stage === 'intro' || stage === 'cranking') {
      dispenseAgeRef.current = -1;
    } else if (dispenseAgeRef.current >= 0) {
      dispenseAgeRef.current += dt;
    }

    if (store.cameraShakeToken !== lastShakeRef.current) {
      lastShakeRef.current = store.cameraShakeToken;
      shakeAgeRef.current = 0;
      shakeAmpRef.current = store.cameraShakeStrength;
    }
    let sx = 0;
    let sy = 0;
    if (shakeAgeRef.current >= 0) {
      shakeAgeRef.current += dt;
      if (shakeAgeRef.current < 0.24) {
        const d = 1 - shakeAgeRef.current / 0.24;
        const amp = shakeAmpRef.current * d * d;
        sx = Math.sin(shakeAgeRef.current * 92) * amp;
        sy = Math.cos(shakeAgeRef.current * 78) * amp * 0.8;
      } else {
        shakeAgeRef.current = -1;
      }
    }

    const aspect = Math.max(0.42, state.size.width / Math.max(1, state.size.height));
    const isPortrait = aspect < 0.95;
    const targetFov = isPortrait ? 46 : 41;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(targetFov * 0.5));
    // 精准适配手机竖屏（含右侧 3D 机械拉杆），保证巨型水晶球占据视觉绝对 C 位且零裁切！
    const safeDist = Math.max(isPortrait ? 7.9 : 6.75, 1.88 / (tanHalfFov * aspect));
    const safeHeroZ = safeDist + MACHINE_Z;

    const bx = Math.sin(ct * 0.45) * 0.12;
    const by = Math.cos(ct * 0.36) * 0.05;

    if (stage === 'intro') {
      // 史诗低机位仰拍穿过巨型星环 → 推进抬升定格巨型水晶球前！
      const p = easeInOutCubic(clamp01(t / INTRO_DURATION));
      desiredPos.set(
        THREE.MathUtils.lerp(-1.6, 0, p),
        THREE.MathUtils.lerp(-1.45, 0.32, p),
        THREE.MathUtils.lerp(safeHeroZ + 2.8, safeHeroZ, p),
      );
      desiredTarget.set(0, THREE.MathUtils.lerp(1.25, 0.22, p), MACHINE_Z);
    } else if (stage === 'dispensing' && dispenseAgeRef.current >= 0 && dispenseAgeRef.current < PHASE_TRAY_END) {
      // 落蛋特写微推镜头：清晰跟拍彩蛋被吸入底部洞口 → 滚过外置透明水晶管 → 掉进前方取蛋盘弹跳！
      const dropU = clamp01(dispenseAgeRef.current / PHASE_TRAY_END);
      desiredPos.set(
        bx * 0.25,
        THREE.MathUtils.lerp(0.28, -0.72, dropU),
        safeHeroZ - THREE.MathUtils.lerp(0.85, 1.55, dropU),
      );
      desiredTarget.set(0, THREE.MathUtils.lerp(0.05, -1.35, dropU), MACHINE_Z + 0.85);
    } else if (stage === 'capsule_ready' || stage === 'popping') {
      desiredPos.set(bx * 0.4, 0.3 + by * 0.35, Math.max(5.15, safeHeroZ * 0.68));
      desiredTarget.set(0, 0.28, 2.3);
    } else if (stage === 'revealed') {
      desiredPos.set(bx * 0.6, 0.42 + by * 0.45, safeHeroZ + 0.7);
      desiredTarget.set(0, 0.28, MACHINE_Z);
    } else {
      desiredPos.set(bx, 0.32 + by, safeHeroZ);
      desiredTarget.set(0, 0.22, MACHINE_Z);
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
      camera.position.copy(desiredPos);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(desiredTarget);
      return;
    }

    const alpha = 1 - Math.exp(-5.0 * dt);
    camera.position.lerp(desiredPos, alpha);
    camera.position.x += sx;
    camera.position.y += sy;

    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4.5, dt);
      camera.updateProjectionMatrix();
    }
    camera.lookAt(desiredTarget);
  });

  return null;
}

/* ------------------------------------------------------------------ */
/* 主导出组件：挂载于共享单 WebGL Canvas 内                               */
/* ------------------------------------------------------------------ */

export default function GachaStage3D() {
  const { gl } = useThree();
  const replayToken = useGachaTheaterStore((s) => s.replayToken);
  const knockToken = useGachaTheaterStore((s) => s.knockToken);
  const leverBounceToken = useGachaTheaterStore((s) => s.leverBounceToken);
  const dispenseToken = useGachaTheaterStore((s) => s.dispenseToken);
  const popToken = useGachaTheaterStore((s) => s.popToken);
  const setStage = useGachaTheaterStore((s) => s.setStage);

  const elapsedRef = useRef(0);
  const lastReplayRef = useRef(replayToken);
  const lastDispenseRef = useRef(dispenseToken);
  const dispenseAgeRef = useRef(-1);
  const introDoneRef = useRef(false);
  const focusBlendRef = useRef(0);
  const machineStageGroupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    const prevExp = gl.toneMappingExposure;
    gl.toneMappingExposure = 1.08;
    return () => {
      gl.toneMappingExposure = prevExp;
    };
  }, [gl]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useGachaTheaterStore.getState();
    const curStage = store.stage;

    if (store.replayToken !== lastReplayRef.current) {
      lastReplayRef.current = store.replayToken;
      elapsedRef.current = 0;
      introDoneRef.current = false;
    }
    elapsedRef.current += dt;

    if (store.dispenseToken !== lastDispenseRef.current) {
      lastDispenseRef.current = store.dispenseToken;
      dispenseAgeRef.current = 0;
    }
    if (curStage === 'idle' || curStage === 'intro' || curStage === 'cranking') {
      dispenseAgeRef.current = -1;
    } else if (dispenseAgeRef.current >= 0) {
      dispenseAgeRef.current += dt;
    }

    if (!introDoneRef.current && elapsedRef.current >= INTRO_DURATION) {
      introDoneRef.current = true;
      if (curStage === 'intro') {
        setStage('idle');
      }
    }

    // 聚焦平滑切换：当扭蛋从取蛋槽跃起飞向镜头（age >= PHASE_TRAY_END）及开奖/看卡阶段，
    // 优雅隐去后方扭蛋机并展开稀有度专属 3D 星穹聚焦结界，彻底消除透明蛋壳背景穿帮！
    const wantsFocus =
      curStage === 'capsule_ready' ||
      curStage === 'popping' ||
      curStage === 'revealed' ||
      (curStage === 'dispensing' && dispenseAgeRef.current >= PHASE_TRAY_END);
    focusBlendRef.current = THREE.MathUtils.damp(
      focusBlendRef.current,
      wantsFocus ? 1 : 0,
      7.2,
      dt,
    );

    if (machineStageGroupRef.current) {
      // 帷幕完全遮蔽（> 0.94）后直接隐藏扭蛋机，性能更轻且 100% 杜绝透视穿帮
      const showMachine = focusBlendRef.current < 0.94;
      machineStageGroupRef.current.visible = showMachine;
      if (showMachine) {
        const shrink = 1 - focusBlendRef.current * 0.12;
        machineStageGroupRef.current.scale.setScalar(shrink);
      }
    }
  });

  return (
    <group>
      <ambientLight intensity={0.68} color="#C8D6FF" />
      <directionalLight position={[5.5, 9, 8.5]} intensity={1.95} color="#FFF4DF" />
      <directionalLight position={[-7, 5, -2]} intensity={1.05} color="#7CE4FF" />
      <directionalLight position={[0, -2.5, 6.5]} intensity={0.65} color="#FFE09C" />

      <group ref={machineStageGroupRef}>
        <GachaCosmosSkyDome />
        <ColossalArmillarySanctuary3D />
        <CosmicStardust3D />
        <CelestialGachaMachine3D
          elapsedRef={elapsedRef}
          knockToken={knockToken}
          leverBounceToken={leverBounceToken}
          dispenseToken={dispenseToken}
        />
      </group>
      <CapsuleFocusSanctuary3D focusBlendRef={focusBlendRef} popToken={popToken} />
      <HeroDispensedCapsule3D dispenseToken={dispenseToken} popToken={popToken} />
      <GachaCameraRig elapsedRef={elapsedRef} />
    </group>
  );
}
