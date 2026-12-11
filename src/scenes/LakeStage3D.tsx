/**
 * ❄️ 3D 极光冰湖 · 千灯星海 WebGL 舞台（共享单 Canvas + EffectComposer，零卡顿）。
 *
 * 借鉴 Noniv/web-ocean 核心光学水体算法并移植为高兼容 WebGL2 GLSL：
 * - 6 层多向频谱波浪干涉 + 高频微涟漪法线 + Schlick Fresnel 实时采样 AI 极光雪峰全景倒影；
 * - 复刻 web-ocean 标志性「碎金波光高光 (Glitter Glints)」：北极星、极光与每一盏升空孔明灯都在波峰折射颤动光带；
 * - 实时注入 8 道 3D 物理交互水波（轻点或手指划水生澜，真实扭曲极光与灯影倒影）；
 * - 前景 3D 发光冰晶浮冰与雪覆木桩码头 + 68 盏远近景千灯星海（带湖面摇曳倒影）+ SQLite 永久保存的可点击主心愿灯；
 * - 放灯 3D 点火腾空仪式（近景燃芯火花 → 贴水拖出长长金光倒影升空汇入星河）+ 「千灯齐明」星风浪潮。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { playLakeLanternSfx } from '../audio/theaterSfx';
import { giftConfig } from '../config/giftConfig';
import { applyNearCameraFade } from '../scene/environment/nearCameraFade';
import { useIslandStore } from '../state/useIslandStore';
import {
  createLuxuryStarHaloTexture,
  createPinpointStarTexture,
} from './treeTextures';
import { useLakeTheaterStore } from './lakeTheaterStore';
import type { LakeWishItem } from './lakeTheaterStore';

const LAKE_SKY_URL = '/textures/lake-aurora-sky.jpg';
const INTRO_DURATION = 2.4;
const LAUNCH_DURATION = 4.6;
const AMBIENT_LANTERN_COUNT = 68;
const EMBER_COUNT = 110;
const MAX_RIPPLES = 8;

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

/** 构造精致优雅的传统弧面孔明灯灯身（LatheGeometry，圆润纸灯轮廓） */
function createSkyLanternBodyGeometry(scale = 1): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.22 * scale, -0.42 * scale),
    new THREE.Vector2(0.28 * scale, -0.22 * scale),
    new THREE.Vector2(0.36 * scale, 0.08 * scale),
    new THREE.Vector2(0.38 * scale, 0.34 * scale),
    new THREE.Vector2(0.31 * scale, 0.48 * scale),
    new THREE.Vector2(0.16 * scale, 0.54 * scale),
    new THREE.Vector2(0.0, 0.56 * scale),
  ];
  const g = new THREE.LatheGeometry(pts, 20);
  g.computeVertexNormals();
  return g;
}

function createFallbackLakeSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#030816');
    grad.addColorStop(0.45, '#0A1A3A');
    grad.addColorStop(0.68, '#102B4D');
    grad.addColorStop(1, '#040A19');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 极光柔带兜底
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const aur = ctx.createLinearGradient(0, h * 0.14, w, h * 0.56);
    aur.addColorStop(0, 'rgba(64,242,196,0)');
    aur.addColorStop(0.35, 'rgba(64,242,196,0.28)');
    aur.addColorStop(0.68, 'rgba(164,122,255,0.22)');
    aur.addColorStop(1, 'rgba(64,242,196,0)');
    ctx.fillStyle = aur;
    ctx.fillRect(0, h * 0.14, w, h * 0.36);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 共享加载一次 AI 极光雪峰冰湖全景贴图，供天空穹顶与水体实时 Fresnel 镜面反射共同采样！ */
function useLakeSkyTexture(): { tex: THREE.Texture; isAi: boolean } {
  const fallback = useMemo(createFallbackLakeSkyTexture, []);
  const [aiTex, setAiTex] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loaded: THREE.Texture | null = null;
    const load = async () => {
      try {
        const res = await fetch(LAKE_SKY_URL, { method: 'HEAD' });
        const ct = res.headers.get('content-type') ?? '';
        if (!res.ok || !ct.startsWith('image/')) return;
        const loader = new THREE.TextureLoader();
        loader.load(LAKE_SKY_URL, (t) => {
          if (cancelled) {
            t.dispose();
            return;
          }
          t.colorSpace = THREE.SRGBColorSpace;
          t.wrapS = THREE.MirroredRepeatWrapping;
          t.wrapT = THREE.ClampToEdgeWrapping;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.magFilter = THREE.LinearFilter;
          t.generateMipmaps = true;
          t.needsUpdate = true;
          loaded = t;
          setAiTex(t);
        });
      } catch {
        // 静默兜底
      }
    };
    void load();
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, []);

  useEffect(() => {
    return () => fallback.dispose();
  }, [fallback]);

  return { tex: aiTex ?? fallback, isAi: Boolean(aiTex) };
}

/* ------------------------------------------------------------------ */
/* 1. AI 定制 360° 极光雪峰冰湖史诗全景天球                                */
/* ------------------------------------------------------------------ */

/** 定制宣纸孔明灯 GLSL 着色器：底部暖白烛心透光 + 柔和纸面渐变 + 精致竖向竹骨纹路（告别平板霓虹感！） */
const LANTERN_PAPER_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const LANTERN_PAPER_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uGlowBoost;
  uniform float uScale;
  varying vec3 vLocalPos;
  varying vec3 vNormalV;
  varying vec3 vViewDir;

  void main() {
    vec3 p = vLocalPos / max(0.01, uScale);
    // 垂直高度 0(底口) .. 1(灯顶)
    float h = clamp((p.y + 0.42) / 0.98, 0.0, 1.0);
    // 6 根精致宣纸竖向竹骨微暗折线
    float angle = atan(p.z, p.x);
    float rib = smoothstep(0.92, 1.0, abs(cos(angle * 3.0)));
    // 边缘微暗纸面厚度感（模拟真实灯笼球面透光）
    float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
    float coreCenter = pow(ndv, 0.65);

    // 底部烛芯向顶部渐变的温暖纸光
    float flameHeat = exp(-pow(h - 0.22, 2.0) * 7.2) * (0.65 + 0.35 * coreCenter);
    vec3 paperBase = uColor * mix(0.46, 0.96, coreCenter) * mix(1.0, 0.56, pow(h, 1.35));
    vec3 candleCore = vec3(1.0, 0.96, 0.82) * flameHeat * 0.92;
    vec3 col = (paperBase + candleCore) * (1.0 - rib * 0.2) * uGlowBoost;

    gl_FragColor = vec4(col, 0.96);
  }
`;

function createLanternPaperMaterial(colorHex: string, scale: number, glowBoost = 1.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uGlowBoost: { value: glowBoost },
      uScale: { value: scale },
    },
    vertexShader: LANTERN_PAPER_VERTEX,
    fragmentShader: LANTERN_PAPER_FRAGMENT,
    transparent: true,
    side: THREE.DoubleSide,
  });
}

const LAKE_SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LAKE_SKY_FRAGMENT = /* glsl */ `
  uniform sampler2D uSkyMap;
  uniform float uTime;
  uniform float uGrandWave;
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    // 适当收束水平映射，让手机竖屏也能一眼饱览两侧翡翠极光帷幕与 V 形雪峰峡谷！
    float az = atan(d.x, -d.z);
    float u = 0.5 + az / 2.25;
    float elev = clamp(d.y, -0.25, 0.95);
    float v = clamp(0.35 + elev * 0.88, 0.004, 0.996);

    vec3 col = texture2D(uSkyMap, vec2(u, v)).rgb * 0.92;

    // 叠加流动翡翠青 + 极光紫罗兰丝带帷幕（让雪峰上空极光更灵动震撼！）
    float wave1 = sin(az * 3.8 + uTime * 0.26) * 0.08 + sin(az * 8.2 - uTime * 0.38) * 0.03;
    float curtain1 = exp(-pow((d.y - (0.31 + wave1)) * 7.5, 2.0));
    float streaks = 0.58 + 0.42 * sin(az * 26.0 + uTime * 0.85 + d.y * 12.0);
    vec3 auroraCol = mix(vec3(0.14, 0.92, 0.74), vec3(0.58, 0.34, 0.95), smoothstep(0.24, 0.44, d.y));
    col += auroraCol * curtain1 * streaks * 0.24;

    // 「千灯齐明」浪潮时，低空泛起温暖璀璨的金色星海余晖
    float lanternGlowBand = smoothstep(0.38, 0.0, abs(d.y - 0.1));
    col += vec3(1.0, 0.72, 0.3) * lanternGlowBand * uGrandWave * 0.22;

    // 地平线以下融入深蓝冰湖雾色
    float horizonBlend = smoothstep(-0.08, 0.02, d.y);
    col = mix(vec3(0.015, 0.04, 0.1), col, horizonBlend);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function LakeAuroraSkyDome({ skyTex }: { skyTex: THREE.Texture }) {
  const uniforms = useMemo(
    () => ({
      uSkyMap: { value: skyTex },
      uTime: { value: 0 },
      uGrandWave: { value: 0 },
    }),
    [skyTex],
  );

  useEffect(() => {
    uniforms.uSkyMap.value = skyTex;
  }, [skyTex, uniforms]);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: LAKE_SKY_VERTEX,
        fragmentShader: LAKE_SKY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [uniforms],
  );

  useEffect(() => () => mat.dispose(), [mat]);

  useFrame((state, delta) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    const now = performance.now();
    const active = useLakeTheaterStore.getState().grandWaveActiveUntil > now;
    uniforms.uGrandWave.value = THREE.MathUtils.damp(
      uniforms.uGrandWave.value,
      active ? 1 : 0,
      2.4,
      Math.min(delta, 0.05),
    );
  });

  return (
    <mesh material={mat} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[96, 64, 40]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* 2. 借鉴 Noniv/web-ocean 的 3D 频谱极光冰湖（GLSL 水体 + 碎金波光 + 实时交互水波） */
/* ------------------------------------------------------------------ */

const LAKE_WATER_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec4 uRipples[8]; // (x, z, age, strength)
  varying vec3 vWorldPos;
  varying float vWaveH;

  // 6 层多向频谱波浪高度叠加（借鉴多级联频谱海洋干涉思想，柔和优雅不暴躁）
  float spectralWaveHeight(vec2 p, float t) {
    float h = 0.0;
    h += sin(dot(p, vec2(0.42, 0.24)) + t * 0.92) * 0.052;
    h += sin(dot(p, vec2(-0.31, 0.56)) + t * 1.18 + 1.3) * 0.038;
    h += sin(dot(p, vec2(0.78, -0.45)) + t * 1.48 + 2.7) * 0.022;
    h += sin(dot(p, vec2(-0.88, -0.62)) + t * 1.72 + 0.5) * 0.016;
    h += sin(dot(p, vec2(1.45, 0.96)) - t * 2.15) * 0.009;
    h += sin(dot(p, vec2(-1.62, 1.24)) + t * 2.45 + 1.9) * 0.007;
    return h;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // 远距离衰减波幅，避免地平线处锯齿闪烁
    float distFade = exp(-length(wp.xz) * 0.014);
    float h = spectralWaveHeight(wp.xz, uTime) * distFade;

    // 实时物理交互水波起伏
    for (int i = 0; i < 8; i++) {
      vec4 rp = uRipples[i];
      if (rp.w > 0.001 && rp.z < 4.5) {
        float d = length(wp.xz - rp.xy);
        float radius = rp.z * 3.8;
        float band = exp(-pow(d - radius, 2.0) * 1.35);
        float decay = exp(-rp.z * 0.78) * rp.w;
        h += sin((d - radius) * 5.8) * band * decay * 0.13;
      }
    }

    wp.y += h;
    vWorldPos = wp.xyz;
    vWaveH = h;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const LAKE_WATER_FRAGMENT = /* glsl */ `
  uniform sampler2D uSkyMap;
  uniform float uTime;
  uniform float uGrandWave;
  uniform vec4 uRipples[8];
  uniform vec3 uHeroPos;
  uniform vec3 uHeroCol;
  uniform float uHeroIntensity;

  varying vec3 vWorldPos;
  varying float vWaveH;

  // 紧凑高速 2D 梯度噪声，用于生成 web-ocean 风格高频微涟漪法线与碎金波光
  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // 解析频谱斜率 + 高频微涟漪扰动 + 8 道交互水波法线
  vec3 computeWaterNormal(vec2 p, float t, float camDist, out float rippleHighlight) {
    float distAtten = 1.0 / (1.0 + camDist * 0.032);
    vec2 slope = vec2(0.0);

    // 6 层频谱主波解析导数
    slope += vec2(0.42, 0.24) * cos(dot(p, vec2(0.42, 0.24)) + t * 0.92) * 0.056;
    slope += vec2(-0.31, 0.56) * cos(dot(p, vec2(-0.31, 0.56)) + t * 1.18 + 1.3) * 0.042;
    slope += vec2(0.78, -0.45) * cos(dot(p, vec2(0.78, -0.45)) + t * 1.48 + 2.7) * 0.028;
    slope += vec2(-0.88, -0.62) * cos(dot(p, vec2(-0.88, -0.62)) + t * 1.72 + 0.5) * 0.022;
    slope += vec2(1.45, 0.96) * cos(dot(p, vec2(1.45, 0.96)) - t * 2.15) * 0.015;
    slope += vec2(-1.62, 1.24) * cos(dot(p, vec2(-1.62, 1.24)) + t * 2.45 + 1.9) * 0.013;

    // 2 层交叉滚动微涟漪（更细腻的高频微面，打造 web-ocean 级别碎金波光！）
    float eps = 0.05;
    vec2 q1 = p * 2.8 + vec2(t * 0.34, -t * 0.26);
    vec2 q2 = p * 6.4 + vec2(-t * 0.44, t * 0.33);
    float n0 = vnoise(q1) * 0.6 + vnoise(q2) * 0.4;
    float nx = vnoise(q1 + vec2(eps, 0.0)) * 0.6 + vnoise(q2 + vec2(eps * 2.0, 0.0)) * 0.4;
    float nz = vnoise(q1 + vec2(0.0, eps)) * 0.6 + vnoise(q2 + vec2(0.0, eps * 2.0)) * 0.4;
    slope += vec2(nx - n0, nz - n0) * 1.45 * distAtten;

    // 交互物理环形水波斜率与星光波峰高亮
    rippleHighlight = 0.0;
    for (int i = 0; i < 8; i++) {
      vec4 rp = uRipples[i];
      if (rp.w > 0.001 && rp.z < 4.5) {
        vec2 delta = p - rp.xy;
        float d = length(delta) + 0.0001;
        float radius = rp.z * 3.8;
        float diff = d - radius;
        float band = exp(-diff * diff * 1.55);
        float decay = exp(-rp.z * 0.78) * rp.w;
        float waveGrad = cos(diff * 5.8) * band * decay * 0.46;
        slope += (delta / d) * waveGrad;
        rippleHighlight += pow(max(0.0, sin(diff * 5.8) * 0.5 + 0.5), 3.0) * band * decay;
      }
    }

    return normalize(vec3(-slope.x, 1.0, -slope.y));
  }

  vec3 sampleSkyReflection(vec3 R) {
    vec3 d = normalize(vec3(R.x, max(0.008, R.y), R.z));
    float az = atan(d.x, -d.z);
    float u = 0.5 + az / 2.25;
    float v = clamp(0.35 + d.y * 0.88, 0.004, 0.996);
    vec3 sky = texture2D(uSkyMap, vec2(u, v)).rgb;
    // 倒影中也保留流动翡翠极光倒影色！
    float wave1 = sin(az * 3.8 + uTime * 0.26) * 0.08;
    float curtain = exp(-pow((d.y - (0.31 + wave1)) * 7.2, 2.0));
    sky += vec3(0.14, 0.88, 0.72) * curtain * 0.22;
    return sky;
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    float camDist = length(cameraPosition - vWorldPos);

    float rippleSpark = 0.0;
    vec3 N = computeWaterNormal(vWorldPos.xz, uTime, camDist, rippleSpark);
    vec3 R = reflect(-V, N);

    // 1. Schlick Fresnel 物理菲涅尔反射（克制不发白，保留深邃冰蓝镜面质感！）
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.4);

    // 2. 实时采样 AI 极光雪峰与翡翠极光倒影（克制压暗 0.74，防止泛白！）
    vec3 skyRefl = sampleSkyReflection(R) * 0.74;

    // 3. 深邃午夜冰湖冰蓝次表面散射底色
    vec3 deepLake = vec3(0.008, 0.026, 0.072);
    vec3 glacialSss = vec3(0.03, 0.16, 0.28) * smoothstep(-0.04, 0.07, vWaveH) * (0.4 + 0.6 * (1.0 - ndv));
    vec3 waterBody = deepLake + glacialSss;

    vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.92, 0.12, 0.82));

    // 4. 借鉴 web-ocean 的「克制碎金微面波光 (Pinpoint Glitter Glints)」：
    // 高次幂尖锐微光点，绝不糊成一片死白！
    vec3 moonDir = normalize(vec3(-0.08, 0.36, -1.0));
    vec3 Hmoon = normalize(moonDir + V);
    float moonGlint = pow(max(dot(N, Hmoon), 0.0), 320.0) * 0.62 + pow(max(dot(N, Hmoon), 0.0), 48.0) * 0.055;
    col += vec3(0.55, 0.92, 1.0) * moonGlint * (0.45 + fresnel * 0.55);

    // 漫天孔明灯星海的细腻碎金点点（千灯齐明时化作金色碎星波浪）
    vec3 lanternSwarmDir = normalize(vec3(0.04, 0.25, -1.0));
    vec3 Hswarm = normalize(lanternSwarmDir + V);
    float goldGlitter =
      pow(max(dot(N, Hswarm), 0.0), 260.0) * (0.58 + uGrandWave * 0.95) +
      pow(max(dot(N, Hswarm), 0.0), 36.0) * (0.045 + uGrandWave * 0.11);
    vec3 sideL = normalize(vec3(-0.28, 0.22, -1.0));
    vec3 sideR = normalize(vec3(0.3, 0.23, -1.0));
    float sideGlitter =
      pow(max(dot(N, normalize(sideL + V)), 0.0), 220.0) +
      pow(max(dot(N, normalize(sideR + V)), 0.0), 220.0);
    col += vec3(1.0, 0.78, 0.38) * (goldGlitter + sideGlitter * (0.38 + uGrandWave * 0.58));

    // 正在点火放飞的 3D 主角孔明灯实时水面暖金光柱倒影（柔和不爆白！）
    if (uHeroIntensity > 0.01) {
      vec3 toHero = uHeroPos - vWorldPos;
      float heroDist = length(toHero);
      vec3 Lhero = toHero / max(0.01, heroDist);
      vec3 Hhero = normalize(Lhero + V);
      float heroSpec = pow(max(dot(N, Hhero), 0.0), 140.0) * 0.95 + pow(max(dot(N, Hhero), 0.0), 22.0) * 0.14;
      float atten = 1.0 / (1.0 + heroDist * heroDist * 0.045);
      col += uHeroCol * heroSpec * atten * uHeroIntensity;
    }

    // 5. 交互划水/轻点激起的精致冰青星光涟漪
    col += vec3(0.38, 0.94, 1.0) * rippleSpark * 0.55;

    // 6. 远处无界冰雾柔化，与 AI 雪峰全景地平线无缝相融
    float fogFactor = smoothstep(28.0, 82.0, camDist);
    vec3 horizonFog = vec3(0.02, 0.052, 0.118) + vec3(0.11, 0.075, 0.028) * uGrandWave;
    col = mix(col, horizonFog, fogFactor);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function SpectralGlacialLake3D({
  skyTex,
  heroPosRef,
  heroColRef,
  heroIntensityRef,
}: {
  skyTex: THREE.Texture;
  heroPosRef: React.MutableRefObject<THREE.Vector3>;
  heroColRef: React.MutableRefObject<THREE.Color>;
  heroIntensityRef: React.MutableRefObject<number>;
}) {
  const lastDragRippleRef = useRef(0);

  const uniforms = useMemo(
    () => ({
      uSkyMap: { value: skyTex },
      uTime: { value: 0 },
      uGrandWave: { value: 0 },
      uRipples: {
        value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, 99, 0)),
      },
      uHeroPos: { value: new THREE.Vector3(0, 2, 0) },
      uHeroCol: { value: new THREE.Color('#FFD875') },
      uHeroIntensity: { value: 0 },
    }),
    [skyTex],
  );

  useEffect(() => {
    uniforms.uSkyMap.value = skyTex;
  }, [skyTex, uniforms]);

  const waterMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: LAKE_WATER_VERTEX,
        fragmentShader: LAKE_WATER_FRAGMENT,
        fog: false,
      }),
    [uniforms],
  );

  useEffect(() => () => waterMat.dispose(), [waterMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const nowSec = performance.now() * 0.001;
    uniforms.uTime.value = state.clock.elapsedTime;

    const lakeStore = useLakeTheaterStore.getState();
    const waveActive = lakeStore.grandWaveActiveUntil > performance.now();
    uniforms.uGrandWave.value = THREE.MathUtils.damp(
      uniforms.uGrandWave.value,
      waveActive ? 1 : 0,
      2.2,
      dt,
    );

    uniforms.uHeroPos.value.copy(heroPosRef.current);
    uniforms.uHeroCol.value.copy(heroColRef.current);
    uniforms.uHeroIntensity.value = heroIntensityRef.current;

    const rippleArr = uniforms.uRipples.value as THREE.Vector4[];
    for (let i = 0; i < MAX_RIPPLES; i += 1) {
      const rp = lakeStore.ripples[i];
      if (rp) {
        const age = Math.max(0, nowSec - rp.bornAt);
        rippleArr[i].set(rp.x, rp.z, age, age < 4.5 ? rp.strength : 0);
      } else {
        rippleArr[i].set(0, 0, 99, 0);
      }
    }
  });

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    useLakeTheaterStore.getState().addWaterRipple(e.point.x, e.point.z, 1.15);
    playLakeLanternSfx();
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.buttons === 0) return;
    const now = performance.now();
    if (now - lastDragRippleRef.current < 110) return;
    lastDragRippleRef.current = now;
    useLakeTheaterStore.getState().addWaterRipple(e.point.x, e.point.z, 0.72);
  };

  return (
    <mesh
      position={[0, 0, -24]}
      rotation={[-Math.PI / 2, 0, 0]}
      material={waterMat}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
    >
      <planeGeometry args={[170, 170, 132, 132]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* 3. 前景 3D 发光冰晶浮冰群 + 雪覆木桩与暖灯小码头（拉出电影纵深尺度）      */
/* ------------------------------------------------------------------ */

interface FloeSpec {
  x: number;
  z: number;
  rx: number;
  rz: number;
  h: number;
  rotY: number;
  phase: number;
}

// 兼顾 390px 手机竖屏与桌面宽屏的前景构图：左右两侧错落漂浮晶莹冰晶浮冰，留出正中宽阔镜面倒影走廊！
const ICE_FLOES: readonly FloeSpec[] = [
  { x: -1.75, z: 5.2, rx: 0.72, rz: 0.56, h: 0.17, rotY: 0.4, phase: 0.2 },
  { x: 1.82, z: 4.8, rx: 0.78, rz: 0.58, h: 0.18, rotY: -0.9, phase: 0.9 },
  { x: -2.45, z: 1.8, rx: 1.15, rz: 0.85, h: 0.22, rotY: 1.2, phase: 1.5 },
  { x: 2.55, z: 1.4, rx: 1.2, rz: 0.88, h: 0.22, rotY: 0.7, phase: 2.8 },
  { x: -1.25, z: 7.4, rx: 0.52, rz: 0.42, h: 0.14, rotY: -0.6, phase: 2.3 },
  { x: 1.32, z: 7.2, rx: 0.5, rz: 0.38, h: 0.14, rotY: 1.6, phase: 3.6 },
  { x: -4.8, z: -2.8, rx: 1.8, rz: 1.25, h: 0.26, rotY: 0.2, phase: 4.1 },
  { x: 5.1, z: -3.2, rx: 1.75, rz: 1.2, h: 0.26, rotY: -0.5, phase: 5.0 },
];

function ForegroundIceFloes3D() {
  const floeRefs = useRef<Array<THREE.Group | null>>([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    ICE_FLOES.forEach((f, idx) => {
      const grp = floeRefs.current[idx];
      if (!grp) return;
      // 随湖面频谱波浪真实起伏与微倾
      grp.position.y = Math.sin(t * 1.15 + f.phase) * 0.045;
      grp.rotation.x = Math.sin(t * 0.95 + f.phase) * 0.024;
      grp.rotation.z = Math.cos(t * 0.88 + f.phase) * 0.024;
    });
  });

  return (
    <group>
      {ICE_FLOES.map((f, idx) => (
        <group
          key={`ice-floe-${idx}`}
          ref={(el) => {
            floeRefs.current[idx] = el;
          }}
          position={[f.x, 0, f.z]}
          rotation={[0, f.rotY, 0]}
        >
          {/* 半透明冰晶蓝浮冰基底 */}
          <mesh scale={[f.rx, f.h, f.rz]} position={[0, -0.02, 0]}>
            <cylinderGeometry args={[0.92, 1.06, 1, 7]} />
            <meshPhysicalMaterial
              color="#7FD8FF"
              emissive="#1A6A9C"
              emissiveIntensity={0.32}
              roughness={0.14}
              metalness={0.08}
              clearcoat={1}
              clearcoatRoughness={0.06}
              transparent
              opacity={0.82}
            />
          </mesh>
          {/* 积雪浮冰顶冠 */}
          <mesh scale={[f.rx * 0.86, f.h * 0.36, f.rz * 0.86]} position={[0, f.h * 0.45, 0]}>
            <cylinderGeometry args={[0.82, 0.94, 1, 7]} />
            <meshStandardMaterial color="#EAF6FF" roughness={0.55} metalness={0.04} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 4. 68 盏 3D 千灯星海（实体纸灯 + 烛芯 + 实时湖面摇曳倒影 + 千灯齐明浪潮） */
/* ------------------------------------------------------------------ */

interface AmbientLanternSeed {
  x: number;
  z: number;
  baseY: number;
  speed: number;
  scale: number;
  phase: number;
  color: THREE.Color;
}

function AmbientLanternFleet3D() {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const coreRef = useRef<THREE.InstancedMesh>(null);
  const reflRef = useRef<THREE.InstancedMesh>(null);

  const bodyGeo = useMemo(() => createSkyLanternBodyGeometry(0.46), []);
  const coreGeo = useMemo(() => new THREE.SphereGeometry(0.11, 10, 8), []);
  const reflGeo = useMemo(() => new THREE.PlaneGeometry(0.55, 1.15), []);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);

  const bodyMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.92,
        toneMapped: false,
      }),
    [],
  );
  const coreMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFFBF0').multiplyScalar(2.2),
        toneMapped: false,
      }),
    [],
  );
  const reflMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: haloTex,
        color: '#FFFFFF',
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [haloTex],
  );

  const seeds = useMemo<AmbientLanternSeed[]>(() => {
    const rand = createSeededRandom(20270815);
    const palette = ['#FFD475', '#FFBF66', '#FFE39C', '#FFA5C8', '#FFD07A', '#9AEFE0'];
    return Array.from({ length: AMBIENT_LANTERN_COUNT }, (_, i) => {
      // 扇形铺满整个雪峰峡谷与湖面远中近景，形成《魔发奇缘》级层次感！
      const layer = i < 18 ? 0 : i < 42 ? 1 : 2;
      const spreadX = layer === 0 ? 14 : layer === 1 ? 28 : 48;
      const z =
        layer === 0
          ? -4 - rand() * 14
          : layer === 1
            ? -18 - rand() * 20
            : -38 - rand() * 28;
      const x = (rand() - 0.5) * spreadX;
      const scale = layer === 0 ? 0.72 + rand() * 0.42 : layer === 1 ? 0.65 + rand() * 0.45 : 0.6 + rand() * 0.5;
      return {
        x,
        z,
        baseY: 0.8 + rand() * 22,
        speed: 0.32 + rand() * 0.48,
        scale,
        phase: rand() * Math.PI * 2,
        color: new THREE.Color(palette[i % palette.length]).multiplyScalar(1.38),
      };
    });
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const grandBoostRef = useRef(0);

  useEffect(() => {
    const b = bodyRef.current;
    const r = reflRef.current;
    if (!b || !r) return;
    seeds.forEach((s, i) => {
      b.setColorAt(i, s.color);
      r.setColorAt(i, s.color);
    });
    if (b.instanceColor) b.instanceColor.needsUpdate = true;
    if (r.instanceColor) r.instanceColor.needsUpdate = true;
  }, [seeds]);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      coreGeo.dispose();
      reflGeo.dispose();
      haloTex.dispose();
      bodyMat.dispose();
      coreMat.dispose();
      reflMat.dispose();
    };
  }, [bodyGeo, coreGeo, reflGeo, haloTex, bodyMat, coreMat, reflMat]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const activeWave = useLakeTheaterStore.getState().grandWaveActiveUntil > performance.now();
    grandBoostRef.current = THREE.MathUtils.damp(grandBoostRef.current, activeWave ? 1 : 0, 2.2, dt);

    const b = bodyRef.current;
    const c = coreRef.current;
    const r = reflRef.current;
    if (!b || !c || !r) return;

    const surge = grandBoostRef.current;
    reflMat.opacity = 0.34 + surge * 0.24;

    for (let i = 0; i < seeds.length; i += 1) {
      const s = seeds[i];
      const maxH = 24;
      const y = ((s.baseY + t * s.speed * (1 + surge * 1.45)) % maxH) + 0.65;
      const swayX = s.x + Math.sin(t * 0.55 + s.phase) * 0.65;
      const swayZ = s.z + Math.cos(t * 0.42 + s.phase) * 0.45;
      const fadeIn = clamp01((y - 0.65) / 1.8);
      const fadeOut = clamp01((maxH + 0.65 - y) / 3.5);
      const sc = s.scale * fadeIn * fadeOut * (1 + surge * 0.22);

      // 空中真灯
      dummy.position.set(swayX, y, swayZ);
      dummy.rotation.set(
        Math.sin(t * 1.1 + s.phase) * 0.06,
        t * 0.25 + s.phase,
        Math.cos(t * 0.95 + s.phase) * 0.06,
      );
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      b.setMatrixAt(i, dummy.matrix);

      dummy.position.set(swayX, y - 0.06 * sc, swayZ);
      dummy.scale.setScalar(sc * (0.92 + Math.sin(t * 7.5 + s.phase) * 0.14));
      dummy.updateMatrix();
      c.setMatrixAt(i, dummy.matrix);

      // 湖面同步摇曳倒影（低空灯在湖面上映出纤长温暖光柱！）
      const reflStrength = clamp01(1 - y / 14) * fadeIn;
      if (reflStrength > 0.04) {
        dummy.position.set(
          swayX + Math.sin(t * 2.8 + s.phase) * 0.18,
          0.03,
          swayZ + Math.min(2.2, y * 0.16),
        );
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(
          sc * (1.2 + (1 - reflStrength) * 0.9),
          sc * (2.6 + y * 0.35) * reflStrength,
          1,
        );
      } else {
        dummy.position.set(0, -99, 0);
        dummy.scale.setScalar(0);
      }
      dummy.updateMatrix();
      r.setMatrixAt(i, dummy.matrix);
    }

    b.instanceMatrix.needsUpdate = true;
    c.instanceMatrix.needsUpdate = true;
    r.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={bodyRef} args={[bodyGeo, bodyMat, AMBIENT_LANTERN_COUNT]} frustumCulled={false} />
      <instancedMesh ref={coreRef} args={[coreGeo, coreMat, AMBIENT_LANTERN_COUNT]} frustumCulled={false} />
      <instancedMesh ref={reflRef} args={[reflGeo, reflMat, AMBIENT_LANTERN_COUNT]} frustumCulled={false} renderOrder={2} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 5. 可点击互动的 3D 主心愿孔明灯（内置种子灯 + SQLite 永久保存的心愿灯）   */
/* ------------------------------------------------------------------ */

function SingleInteractiveLantern3D({
  item,
  index,
  bodyGeo,
  haloTex,
  isLaunching,
}: {
  item: LakeWishItem;
  index: number;
  bodyGeo: THREE.LatheGeometry;
  haloTex: THREE.CanvasTexture;
  isLaunching: boolean;
}) {
  const grpRef = useRef<THREE.Group>(null);
  const reflRef = useRef<THREE.Mesh>(null);
  const flameRef = useRef<THREE.Mesh>(null);
  const selectedId = useLakeTheaterStore((s) => s.selectedWish?.id);
  const isSelected = selectedId === item.id;

  // 分布在中景最佳可点击视域内（不会飘出视野，轻点即看心愿卡）
  const layout = useMemo(() => {
    const hash = (item.seed * 9301 + 49297) % 233280;
    const lane = (index % 5) - 2; // -2, -1, 0, 1, 2
    const x = lane * 2.15 + (((hash % 100) / 100) - 0.5) * 0.85;
    const z = -2.8 - (index % 4) * 2.4 - ((hash % 40) / 40) * 1.4;
    const baseY = 2.0 + (index % 3) * 1.35 + ((hash % 50) / 50) * 0.8;
    const phase = (item.seed % 628) / 100;
    return { x, z, baseY, phase };
  }, [item.seed, index]);

  const paperMat = useMemo(() => createLanternPaperMaterial(item.color, 0.82, 1.08), [item.color]);
  useEffect(() => () => paperMat.dispose(), [paperMat]);

  useFrame((state) => {
    if (isLaunching) {
      if (grpRef.current) grpRef.current.visible = false;
      if (reflRef.current) reflRef.current.visible = false;
      return;
    }
    if (grpRef.current) grpRef.current.visible = true;
    if (reflRef.current) reflRef.current.visible = true;

    const t = state.clock.elapsedTime;
    paperMat.uniforms.uGlowBoost.value = isSelected ? 1.32 : 1.06 + Math.sin(t * 5.2 + layout.phase) * 0.08;
    const x = layout.x + Math.sin(t * 0.58 + layout.phase) * 0.52;
    const y = layout.baseY + Math.sin(t * 0.72 + layout.phase * 1.4) * 0.45;
    const z = layout.z + Math.cos(t * 0.45 + layout.phase) * 0.35;

    if (grpRef.current) {
      grpRef.current.position.set(x, y, z);
      grpRef.current.rotation.set(
        Math.sin(t * 1.2 + layout.phase) * 0.06,
        t * 0.35 + layout.phase,
        Math.cos(t * 1.0 + layout.phase) * 0.06,
      );
      const sc = isSelected ? 1.26 : 1.0;
      grpRef.current.scale.setScalar(sc);
    }
    if (flameRef.current) {
      flameRef.current.scale.setScalar(0.92 + Math.sin(t * 8.5 + layout.phase) * 0.14);
    }
    if (reflRef.current) {
      reflRef.current.position.set(x + Math.sin(t * 2.5 + layout.phase) * 0.14, 0.04, z + 0.55);
      reflRef.current.scale.set(1.25, 2.8 + y * 0.35, 1);
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    playLakeLanternSfx();
    useLakeTheaterStore.getState().selectWish(item);
  };

  return (
    <group>
      <group
        ref={grpRef}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        {/* 精致透光宣纸孔明灯灯身（带烛芯温差渐变与竹骨细纹） */}
        <mesh geometry={bodyGeo} material={paperMat} />
        {/* 底部竹编金圈 */}
        <mesh position={[0, -0.34, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.2, 0.016, 8, 24]} />
          <meshStandardMaterial color="#E5BA6A" metalness={0.85} roughness={0.25} />
        </mesh>
        {/* 内部跳动暖白烛芯 */}
        <mesh ref={flameRef} position={[0, -0.1, 0]}>
          <sphereGeometry args={[0.12, 12, 10]} />
          <meshBasicMaterial color={new THREE.Color('#FFFBF0').multiplyScalar(2.4)} toneMapped={false} />
        </mesh>
        {/* 柔和灯晕与选中高亮星环 */}
        <sprite scale={[isSelected ? 2.4 : 1.7, isSelected ? 2.4 : 1.7, 1]}>
          <spriteMaterial
            map={haloTex}
            color={item.color}
            transparent
            opacity={isSelected ? 0.85 : 0.55}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
      </group>

      {/* 湖面同步暖光倒影光柱 */}
      <mesh ref={reflRef} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <planeGeometry args={[0.72, 1.3]} />
        <meshBasicMaterial
          map={haloTex}
          color={item.color}
          transparent
          opacity={0.44}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function UserWishLanterns3D() {
  const wishes = useIslandStore((s) => s.wishes);
  const launchingId = useLakeTheaterStore((s) => s.launchingLantern?.id ?? null);

  const bodyGeo = useMemo(() => createSkyLanternBodyGeometry(0.82), []);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      haloTex.dispose();
    };
  }, [bodyGeo, haloTex]);

  const items = useMemo<LakeWishItem[]>(() => {
    const seeds: LakeWishItem[] = giftConfig.seedWishes.map((w, idx) => ({
      id: w.id,
      author: w.author,
      text: w.text,
      color: w.color,
      seed: 101 + idx * 37,
      isSeed: true,
    }));
    const userItems: LakeWishItem[] = wishes.map((w) => ({
      id: w.id,
      author: w.author,
      text: w.text,
      color: w.color,
      seed: w.seed,
    }));
    return [...seeds, ...userItems];
  }, [wishes]);

  return (
    <group>
      {items.map((item, idx) => (
        <SingleInteractiveLantern3D
          key={item.id}
          item={item}
          index={idx}
          bodyGeo={bodyGeo}
          haloTex={haloTex}
          isLaunching={launchingId === item.id}
        />
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 6. 放飞仪式主角 3D 孔明灯（近景点火火星 → 贴水拖出长长倒影升空汇入星海） */
/* ------------------------------------------------------------------ */

function HeroLaunchingLantern3D({
  heroPosRef,
  heroColRef,
  heroIntensityRef,
}: {
  heroPosRef: React.MutableRefObject<THREE.Vector3>;
  heroColRef: React.MutableRefObject<THREE.Color>;
  heroIntensityRef: React.MutableRefObject<number>;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const haloMatRef = useRef<THREE.SpriteMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const sparkRef = useRef<THREE.InstancedMesh>(null);

  const bodyGeo = useMemo(() => createSkyLanternBodyGeometry(1.05), []);
  const heroPaperMat = useMemo(() => createLanternPaperMaterial('#FFD875', 1.05, 1.15), []);
  const sparkGeo = useMemo(() => new THREE.OctahedronGeometry(0.032, 0), []);
  const sparkMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE494').multiplyScalar(2.1),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);

  const sparkSeeds = useMemo(() => {
    const rand = createSeededRandom(558899);
    return Array.from({ length: 48 }, () => ({
      a: rand() * Math.PI * 2,
      r: 0.15 + rand() * 0.55,
      vy: -0.4 - rand() * 0.9,
      phase: rand(),
      speed: 0.9 + rand() * 0.8,
      size: 0.55 + rand() * 0.9,
    }));
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const rippleFiredRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      heroPaperMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      haloTex.dispose();
    };
  }, [bodyGeo, heroPaperMat, sparkGeo, sparkMat, haloTex]);

  useFrame((state) => {
    const store = useLakeTheaterStore.getState();
    const launching = store.launchingLantern;
    if (!launching) {
      if (rootRef.current) rootRef.current.visible = false;
      if (sparkRef.current) sparkRef.current.visible = false;
      heroIntensityRef.current = 0;
      return;
    }

    const elapsed = (performance.now() - launching.startedAt) * 0.001;
    if (elapsed >= LAUNCH_DURATION) {
      store.clearLanternLaunch();
      heroIntensityRef.current = 0;
      return;
    }

    // 点火起飞瞬间在灯下湖面荡开一道温暖水波！
    if (rippleFiredRef.current !== launching.id && elapsed > 0.35) {
      rippleFiredRef.current = launching.id;
      store.addWaterRipple(0, 4.8, 1.35);
    }

    const ct = state.clock.elapsedTime;
    const igniteU = clamp01(elapsed / 0.95);
    const climbU = clamp01((elapsed - 0.85) / (LAUNCH_DURATION - 0.85));
    const climbEased = easeInOutCubic(climbU);

    // 0..0.95s：近景悬停在湖面上方点火充热；0.85..4.6s：优雅腾空飘向远方雪峰银河
    const x = Math.sin(climbU * Math.PI * 1.4) * 1.45;
    const y = THREE.MathUtils.lerp(1.18, 9.8, climbEased) + Math.sin(ct * 2.8) * 0.06 * (1 - climbU);
    const z = THREE.MathUtils.lerp(5.2, -13.5, climbEased);
    const sc =
      THREE.MathUtils.lerp(0.65, 1.08, easeOutCubic(igniteU)) *
      THREE.MathUtils.lerp(1.0, 0.72, climbEased);

    if (rootRef.current) {
      rootRef.current.visible = true;
      rootRef.current.position.set(x, y, z);
      rootRef.current.rotation.set(
        Math.sin(ct * 1.6) * 0.06,
        ct * 0.5,
        Math.cos(ct * 1.3) * 0.06,
      );
      rootRef.current.scale.setScalar(sc);
    }

    heroPosRef.current.set(x, y, z);
    heroColRef.current.set(launching.color);
    heroIntensityRef.current = easeOutCubic(igniteU) * (1 - clamp01((elapsed - 3.6) / 1.0)) * 2.2;

    heroPaperMat.uniforms.uColor.value.set(launching.color);
    heroPaperMat.uniforms.uGlowBoost.value = 0.72 + igniteU * 0.52;
    if (haloMatRef.current) {
      haloMatRef.current.color.set(launching.color);
      haloMatRef.current.opacity = 0.25 + igniteU * 0.65;
    }
    if (lightRef.current) {
      lightRef.current.color.set(launching.color);
      lightRef.current.intensity = 1.5 + igniteU * 4.5 + Math.sin(ct * 9) * 0.4;
    }

    // 底部燃芯飘落的金色火星尾焰
    if (sparkRef.current) {
      sparkRef.current.visible = true;
      for (let i = 0; i < sparkSeeds.length; i += 1) {
        const s = sparkSeeds[i];
        const life = (ct * s.speed + s.phase) % 1;
        const fade = Math.sin(life * Math.PI) * igniteU;
        dummy.position.set(
          x + Math.cos(s.a + ct * 1.5) * s.r * life,
          y - 0.35 * sc + s.vy * life * 1.4,
          z + Math.sin(s.a + ct * 1.5) * s.r * life,
        );
        dummy.rotation.set(ct * 6 + i, ct * 5, 0);
        dummy.scale.setScalar(s.size * fade);
        dummy.updateMatrix();
        sparkRef.current.setMatrixAt(i, dummy.matrix);
      }
      sparkRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <group ref={rootRef} visible={false}>
        <mesh geometry={bodyGeo} material={heroPaperMat} />
        <mesh position={[0, -0.44, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.24, 0.02, 8, 28]} />
          <meshStandardMaterial color="#F2CC7E" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[0, -0.14, 0]}>
          <sphereGeometry args={[0.16, 14, 12]} />
          <meshBasicMaterial color={new THREE.Color('#FFFDF4').multiplyScalar(2.6)} toneMapped={false} />
        </mesh>
        <sprite scale={[2.9, 2.9, 1]}>
          <spriteMaterial
            ref={haloMatRef}
            map={haloTex}
            color="#FFD875"
            transparent
            opacity={0.78}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        <pointLight ref={lightRef} color="#FFD875" intensity={4.5} distance={14} decay={2} />
      </group>

      <instancedMesh
        ref={sparkRef}
        args={[sparkGeo, sparkMat, 48]}
        frustumCulled={false}
        visible={false}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 7. 湖面缓慢飘升的暖金星屑与微光雪尘                                     */
/* ------------------------------------------------------------------ */

function LakeStarEmbers3D() {
  const ptsRef = useRef<THREE.Points>(null);
  const ptsMatRef = useRef<THREE.PointsMaterial>(null);
  const starTex = useMemo(createPinpointStarTexture, []);

  const { geo, seeds } = useMemo(() => {
    const rand = createSeededRandom(314159);
    const pos = new Float32Array(EMBER_COUNT * 3);
    const list = Array.from({ length: EMBER_COUNT }, (_, i) => {
      const x = (rand() - 0.5) * 32;
      const y = 0.25 + rand() * 14;
      const z = 7 - rand() * 34;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      return { x, y, z, speed: 0.22 + rand() * 0.42, phase: rand() * Math.PI * 2 };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { geo: g, seeds: list };
  }, []);

  useEffect(() => {
    if (ptsMatRef.current) {
      applyNearCameraFade(ptsMatRef.current, 2.0, 4.6);
    }
    return () => {
      starTex.dispose();
      geo.dispose();
    };
  }, [starTex, geo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const waveBoost = useLakeTheaterStore.getState().grandWaveActiveUntil > performance.now() ? 2.4 : 1.0;

    if (ptsRef.current) {
      const attr = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < EMBER_COUNT; i += 1) {
        const s = seeds[i];
        s.y += s.speed * waveBoost * dt;
        if (s.y > 14.5) s.y = 0.25;
        attr.setXYZ(
          i,
          s.x + Math.sin(t * 0.55 + s.phase) * 0.42,
          s.y,
          s.z + Math.cos(t * 0.48 + s.phase) * 0.35,
        );
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <points ref={ptsRef} geometry={geo} frustumCulled={false}>
      <pointsMaterial
        ref={ptsMatRef}
        map={starTex}
        color="#FFEAB2"
        size={0.18}
        transparent
        opacity={0.72}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  );
}

/* ------------------------------------------------------------------ */
/* 8. 2.4s 贴水低掠电影开场运镜 + 自由轻滑环视 + 放灯抬头追拍              */
/* ------------------------------------------------------------------ */

function LakeCameraRig({
  elapsedRef,
  heroPosRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  heroPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const { camera } = useThree();
  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const initializedRef = useRef(false);
  const smoothYawRef = useRef(0);
  const lastReplayRef = useRef(useLakeTheaterStore.getState().replayToken);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const ct = state.clock.elapsedTime;
    const store = useLakeTheaterStore.getState();

    if (store.replayToken !== lastReplayRef.current) {
      lastReplayRef.current = store.replayToken;
      initializedRef.current = false;
    }

    const aspect = Math.max(0.42, state.size.width / Math.max(1, state.size.height));
    const isPortrait = aspect < 0.95;
    const targetFov = isPortrait ? 52 : 46;

    smoothYawRef.current = THREE.MathUtils.damp(smoothYawRef.current, store.cameraYaw, 5.2, dt);
    const bx = Math.sin(ct * 0.35) * 0.16;
    const by = Math.cos(ct * 0.28) * 0.08;

    const introT = elapsedRef.current;
    if (introT < INTRO_DURATION) {
      // 史诗贴水低掠开场：紧贴泛着碎金波光的冰湖水面滑行掠过浮冰 → 缓缓昂首望向雪峰极光千灯！
      const p = easeInOutCubic(clamp01(introT / INTRO_DURATION));
      desiredPos.set(
        THREE.MathUtils.lerp(-1.2, 0, p),
        THREE.MathUtils.lerp(0.62, 2.35, p),
        THREE.MathUtils.lerp(13.8, 10.6, p),
      );
      desiredTarget.set(
        THREE.MathUtils.lerp(0.6, 0, p),
        THREE.MathUtils.lerp(0.35, 2.45, p),
        -18,
      );
    } else if (store.launchingLantern) {
      // 放灯仪式追拍：镜头温柔随新点亮的孔明灯昂首目送它汇入银河！
      const hp = heroPosRef.current;
      desiredPos.set(bx * 0.5, 2.25 + by * 0.4, 10.8);
      desiredTarget.set(hp.x * 0.55, Math.max(1.6, hp.y * 0.65 + 0.8), Math.min(-4, hp.z));
    } else {
      const lookX = Math.sin(smoothYawRef.current) * 26;
      const lookZ = -Math.cos(smoothYawRef.current) * 26;
      desiredPos.set(bx, 2.35 + by, 10.6);
      desiredTarget.set(lookX, 2.45, lookZ);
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

    const alpha = 1 - Math.exp(-3.8 * dt);
    camera.position.lerp(desiredPos, alpha);
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4.2, dt);
      camera.updateProjectionMatrix();
    }
    camera.lookAt(desiredTarget);
  });

  return null;
}

/* ------------------------------------------------------------------ */
/* 主导出组件：挂载于共享单 WebGL Canvas 内                               */
/* ------------------------------------------------------------------ */

export default function LakeStage3D() {
  const { gl } = useThree();
  const { tex: skyTex } = useLakeSkyTexture();

  const elapsedRef = useRef(0);
  const lastReplayRef = useRef(useLakeTheaterStore.getState().replayToken);
  const introMarkedRef = useRef(false);

  const heroPosRef = useRef(new THREE.Vector3(0, 2, 0));
  const heroColRef = useRef(new THREE.Color('#FFD875'));
  const heroIntensityRef = useRef(0);

  useEffect(() => {
    const prevExp = gl.toneMappingExposure;
    gl.toneMappingExposure = 1.06;
    return () => {
      gl.toneMappingExposure = prevExp;
    };
  }, [gl]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useLakeTheaterStore.getState();
    if (store.replayToken !== lastReplayRef.current) {
      lastReplayRef.current = store.replayToken;
      elapsedRef.current = 0;
      introMarkedRef.current = false;
    }
    elapsedRef.current += dt;

    if (!introMarkedRef.current && elapsedRef.current >= INTRO_DURATION) {
      introMarkedRef.current = true;
      store.markIntroDone();
    }
  });

  return (
    <group>
      <ambientLight intensity={0.55} color="#A6C8F8" />
      <directionalLight position={[-6, 12, -14]} intensity={1.35} color="#8CE6FF" />
      <directionalLight position={[6, 8, 10]} intensity={0.95} color="#FFE4B4" />

      <LakeAuroraSkyDome skyTex={skyTex} />
      <SpectralGlacialLake3D
        skyTex={skyTex}
        heroPosRef={heroPosRef}
        heroColRef={heroColRef}
        heroIntensityRef={heroIntensityRef}
      />
      <ForegroundIceFloes3D />
      <AmbientLanternFleet3D />
      <UserWishLanterns3D />
      <HeroLaunchingLantern3D
        heroPosRef={heroPosRef}
        heroColRef={heroColRef}
        heroIntensityRef={heroIntensityRef}
      />
      <LakeStarEmbers3D />
      <LakeCameraRig elapsedRef={elapsedRef} heroPosRef={heroPosRef} />
    </group>
  );
}
