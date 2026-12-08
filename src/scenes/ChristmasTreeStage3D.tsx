/**
 * 高清 WebGL 3D 电影级 20,000 粒子圣诞树剧场舞台（单 Canvas 共享 WebGLRenderer）。
 *
 * 视觉对标抖音爆火 Three.js 粒子丝带圣诞树：
 * - 默认主色「樱花粉金」（支持实时无卡顿切换 樱花粉金 / 翡翠鎏金 / 冰雪琉璃）；
 * - 20,000 颗自定义 GLSL 碎钻星芒粒子（针尖星核 + 十字星芒衍射，配合 HDR Bloom 清晰通透不发糊）；
 * - 220 颗真实 3D PBR 金属/水晶挂球（InstancedMesh）；
 * - 四段式电影分镜自动运镜：
 *   1. Shot 1 (0.0–2.4s)：贴地低机位螺旋跟拍炽热彗星光束冲顶；
 *   2. Shot 2 (2.4–3.5s)：树顶特写，立体金色五角星弹跳绽放 + 双冲击光环 + 160 颗 3D 烟花火花；
 *   3. Shot 3 (3.5–6.2s)：2 万颗松针/双股流光丝带/水晶挂球自上而下瀑布倾泻成型，镜头史诗级螺旋拉远全景；
 *   4. Shot 4 (6.2s+)：电影级柔和环绕起伏巡航，触屏拖拽随时 360° 自由接管，支持一键/双击「星海绽放 ↔ 凝聚成树」。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import type { ElementRef } from 'react';
import * as THREE from 'three';
import { TREE_THEMES, useTreeTheaterStore } from './treeTheaterStore';

/* ------------------------------------------------------------------ */
/* 时间轴与几何常量                                                     */
/* ------------------------------------------------------------------ */

const PHASE1_END = 2.4; // 光束 5.5 圈螺旋冲顶结束
const PHASE2_END = 3.5; // 顶星五角星绽放特写结束
const PHASE3_END = 6.2; // 树身 20,000 粒子瀑布生长与拉远运镜结束

const TREE_BASE_Y = -3.2;
const TREE_TOP_Y = 3.9;
const TREE_HEIGHT = TREE_TOP_Y - TREE_BASE_Y;
const STAR_APEX_Y = 4.28;
const TREE_BASE_RADIUS = 2.95;

const FOLIAGE_COUNT = 12600;
const RIBBON_COUNT = 4200;
const DIAMOND_COUNT = 1600;
const GROUND_COUNT = 1600;
const TOTAL_PARTICLES = FOLIAGE_COUNT + RIBBON_COUNT + DIAMOND_COUNT + GROUND_COUNT; // 20,000

const ORNAMENT_COUNT = 220;
const COMET_SPARK_COUNT = 480;
const APEX_BURST_COUNT = 160;
const BG_STAR_COUNT = 950;
const SNOW_COUNT = 220;
const WARM_WHITE = new THREE.Color('#FFF5D0');
const SCRATCH_COLOR = new THREE.Color();

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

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

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** 分层松枝包络半径：11 层错落外张枝桠，呈现高定立体圣诞树轮廓。 */
function treeEnvelopeRadius(hNorm: number): number {
  const cone = Math.pow(Math.max(0.001, 1 - hNorm), 0.86) * TREE_BASE_RADIUS;
  const tiers = 11;
  const tierPos = (hNorm * tiers) % 1;
  const tierFlare = 0.8 + 0.34 * Math.pow(1 - tierPos, 1.35);
  const topTaper = 1 - 0.12 * Math.pow(hNorm, 3);
  return cone * tierFlare * topTaper;
}

/* ------------------------------------------------------------------ */
/* 20,000 颗自定义 GLSL 碎钻星芒粒子 Shader                             */
/* ------------------------------------------------------------------ */

const TREE_PARTICLE_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uDpr;
  uniform float uCascade;      // Phase 3 生长进度 0..1
  uniform float uGroundFade;   // 地面星环显现度 0..1
  uniform float uScatter;      // 星海散开变形 0..1
  uniform float uRippleHead;   // 轻触上行涟漪位置（< 0 关闭）

  uniform vec3 uColDeep;
  uniform vec3 uColMid;
  uniform vec3 uColLight;
  uniform vec3 uColTip;
  uniform vec3 uColRibbonGold;
  uniform vec3 uColRibbonAccent;
  uniform vec3 uColGround;

  attribute vec3 aNebulaPos;
  attribute float aKind;       // 0=松针, 1=金丝带, 2=粉钻丝带, 3=外层星钻, 4=地面星海
  attribute float aColorSlot;  // 0..3
  attribute float aSize;
  attribute float aPhase;
  attribute float aBirth;      // 出生阈值 0..1（自树顶向树底级联）
  attribute float aHNorm;      // 高度归一化 0..1

  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  float easeOutBack(float x) {
    float c1 = 1.70158;
    float c3 = c1 + 1.0;
    float xm = clamp(x, 0.0, 1.0) - 1.0;
    return 1.0 + c3 * xm * xm * xm + c1 * xm * xm;
  }

  vec3 rotateY(vec3 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
  }

  void main() {
    float visible = 0.0;
    float birthFlash = 0.0;
    vec3 localPos = position;

    if (aKind > 3.5) {
      // 地面星环银河
      visible = uGroundFade;
      float spin = uTime * 0.14;
      localPos = rotateY(localPos, spin);
      localPos.y += sin(uTime * 1.4 + aPhase) * 0.04;
    } else {
      float localGrow = clamp((uCascade - aBirth) / 0.24, 0.0, 1.0);
      if (localGrow <= 0.001) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        vAlpha = 0.0;
        vColor = vec3(0.0);
        vFlare = 0.0;
        return;
      }

      float bloom = easeOutBack(localGrow);
      float swirl = (1.0 - localGrow) * (1.0 - localGrow) * 1.35;
      localPos = rotateY(localPos * mix(0.18, 1.0, bloom), swirl);
      localPos.y += (1.0 - localGrow) * 0.42;
      visible = clamp(localGrow * 1.45, 0.0, 1.0);
      birthFlash = localGrow < 0.99 ? sin(localGrow * 3.14159265) : 0.0;
    }

    // 轻触上行粉金涟漪能量
    float rippleEnergy = 0.0;
    if (uRippleHead >= 0.0 && aKind < 3.5) {
      float dRip = abs(aHNorm - uRippleHead);
      if (dRip < 0.2) {
        rippleEnergy = pow(1.0 - dRip / 0.2, 1.8);
        localPos.xz *= 1.0 + rippleEnergy * 0.09;
        localPos.y += rippleEnergy * 0.08;
      }
    }

    // 树身整体丝滑微自转与柔和呼吸
    float treeSpin = uTime * (aKind > 3.5 ? 0.0 : 0.16);
    vec3 treeWorld = rotateY(localPos, treeSpin);
    float breath = 1.0 + sin(uTime * 1.4 + aPhase + aHNorm * 3.2) * 0.012;
    treeWorld.xz *= breath;

    // 星海散开 / 凝聚成树（带旋涡卷曲的 3D 银河 Morph）
    vec3 nebulaWorld = rotateY(aNebulaPos, uTime * 0.055 + sin(aPhase) * 0.08);
    nebulaWorld.y += sin(uTime * 0.9 + aPhase) * 0.22;

    float scatterSmooth = uScatter * uScatter * (3.0 - 2.0 * uScatter);
    float morphTwist = sin(scatterSmooth * 3.14159265) * (1.6 + aHNorm * 1.2);
    vec3 finalPos = mix(treeWorld, nebulaWorld, scatterSmooth);
    finalPos = rotateY(finalPos, morphTwist * (aKind > 3.5 ? 0.4 : 1.0));

    // 双股丝带流动光波
    float ribbonWave = 0.0;
    if (aKind > 0.5 && aKind < 2.5) {
      ribbonWave = 0.5 + 0.5 * sin(aHNorm * 18.0 - uTime * 4.2 + aKind * 3.14159);
    }

    // 主题动态配色
    vec3 col;
    float flare = 0.08;
    if (aKind < 0.5) {
      if (aColorSlot < 0.5) col = uColDeep;
      else if (aColorSlot < 1.5) col = uColMid;
      else if (aColorSlot < 2.5) col = uColLight;
      else col = uColTip;
      flare = aColorSlot > 2.5 ? 0.35 : 0.06;
    } else if (aKind < 1.5) {
      col = mix(uColRibbonGold, vec3(1.0, 0.98, 0.92), 0.35 + ribbonWave * 0.45);
      flare = 0.65 + ribbonWave * 0.35;
    } else if (aKind < 2.5) {
      col = mix(uColRibbonAccent, uColTip, 0.25 + ribbonWave * 0.5);
      flare = 0.55 + ribbonWave * 0.35;
    } else if (aKind < 3.5) {
      col = mix(uColTip, uColRibbonGold, mod(aPhase, 1.0));
      flare = 1.0;
    } else {
      col = mix(uColGround, uColRibbonGold, aColorSlot * 0.3);
      flare = 0.28;
    }

    // 出生/涟漪瞬间提亮为耀眼碎钻金白
    float highlight = max(birthFlash * 0.85, rippleEnergy * 1.15);
    col = mix(col, mix(uColRibbonGold, vec3(1.0), 0.55), clamp(highlight, 0.0, 1.0));

    // 闪烁律动
    float twinkle = 0.62 + 0.38 * sin(uTime * (2.2 + mod(aPhase * 3.7, 2.8)) + aPhase * 6.283);
    float brightness = (aKind > 0.5 && aKind < 3.5) ? (1.2 + ribbonWave * 0.45) : 0.98;
    vColor = col * (brightness + highlight * 0.9) * (0.76 + 0.34 * twinkle);
    vAlpha = visible * (0.58 + 0.42 * twinkle) * (aKind > 3.5 ? 0.72 : 1.0);
    vFlare = flare + highlight * 0.55;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(1.6, -mvPosition.z);
    float sizeScale = 1.0 + highlight * 0.65 + scatterSmooth * 0.22 + ribbonWave * 0.2;
    gl_PointSize = clamp(aSize * sizeScale * (215.0 / dist) * uDpr, 1.6 * uDpr, 34.0 * uDpr);
  }
`;

const TREE_PARTICLE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float d2 = dot(uv, uv);
    if (d2 > 0.25) discard;

    // 针尖锐利碎钻星核 + 细丝柔和光晕 + 十字星芒衍射（高清零糊感）
    float core = exp(-d2 * 44.0);
    float halo = exp(-d2 * 9.5) * 0.36;
    float crossX = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 6.2);
    float crossY = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 6.2);
    float flare = (crossX + crossY) * vFlare * 0.68;

    float shape = core + halo + flare;
    vec3 finalColor = vColor * (0.82 + core * 0.95) + vec3(1.0) * core * 0.48;
    gl_FragColor = vec4(finalColor, clamp(shape * vAlpha, 0.0, 1.0));
  }
`;

/* ------------------------------------------------------------------ */
/* 20,000 粒子几何体生成器                                              */
/* ------------------------------------------------------------------ */

function createTreeParticlesGeometry(): THREE.BufferGeometry {
  const rand = createSeededRandom(20261225);
  const positions = new Float32Array(TOTAL_PARTICLES * 3);
  const nebulaPos = new Float32Array(TOTAL_PARTICLES * 3);
  const kinds = new Float32Array(TOTAL_PARTICLES);
  const colorSlots = new Float32Array(TOTAL_PARTICLES);
  const sizes = new Float32Array(TOTAL_PARTICLES);
  const phases = new Float32Array(TOTAL_PARTICLES);
  const births = new Float32Array(TOTAL_PARTICLES);
  const hNorms = new Float32Array(TOTAL_PARTICLES);

  let cursor = 0;

  const writeNebulaPoint = (idx: number, isGround: boolean) => {
    const u = rand();
    const v = rand();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const armOffset = (idx % 3) * ((Math.PI * 2) / 3);
    const radius = isGround ? 6.5 + rand() * 8.5 : 4.2 + Math.pow(rand(), 0.58) * 11.5;
    const swirlTheta = theta + radius * 0.22 + armOffset;
    const flatten = isGround ? 0.25 : 0.72;
    nebulaPos[idx * 3] = Math.sin(phi) * Math.cos(swirlTheta) * radius;
    nebulaPos[idx * 3 + 1] = Math.cos(phi) * radius * flatten + 0.6;
    nebulaPos[idx * 3 + 2] = Math.sin(phi) * Math.sin(swirlTheta) * radius;
  };

  // 1. 12,600 颗分层立体松针粒子（11 层外张枝桠 + 内深外浅立体光影）
  for (let i = 0; i < FOLIAGE_COUNT; i += 1) {
    const hNorm = 1 - Math.pow(rand(), 0.62); // 底部更宽更密，树顶不堆积过曝
    const maxR = treeEnvelopeRadius(hNorm);
    const branchCount = Math.max(5, Math.round(13 - hNorm * 6));
    const branchAngle = (Math.floor(rand() * branchCount) / branchCount) * Math.PI * 2 + hNorm * 4.5;
    const angularJitter = (rand() - 0.5) * ((Math.PI * 2) / branchCount) * 1.15;
    const theta = branchAngle + angularJitter;

    const shellBias = Math.pow(rand(), 0.44);
    const r = maxR * (0.24 + 0.78 * shellBias);
    const droop = -shellBias * (1 - hNorm) * 0.22;
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT + droop + (rand() - 0.5) * 0.14;

    positions[cursor * 3] = Math.cos(theta) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(theta) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = 0;
    colorSlots[cursor] =
      shellBias > 0.88 ? 3 : shellBias > 0.6 ? 2 : shellBias > 0.34 ? 1 : 0;
    sizes[cursor] = 0.085 + rand() * 0.105 + (shellBias > 0.86 ? 0.04 : 0);
    phases[cursor] = rand();
    // 自树顶向树底瀑布式倾泻出生
    births[cursor] = clamp01((1 - hNorm) * 0.72 + rand() * 0.16);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  // 2. 4,200 颗双股流光 3D 螺旋丝带（金丝带 + 粉钻丝带）
  const turns = 5.6;
  for (let i = 0; i < RIBBON_COUNT; i += 1) {
    const strand = i % 2;
    const t = i / RIBBON_COUNT;
    const hNorm = clamp01(t + (rand() - 0.5) * 0.012);
    const angle = hNorm * turns * Math.PI * 2 + strand * Math.PI + (rand() - 0.5) * 0.14;
    const r = treeEnvelopeRadius(hNorm) * (1.04 + strand * 0.03) + (rand() - 0.5) * 0.11;
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT + (rand() - 0.5) * 0.1;

    positions[cursor * 3] = Math.cos(angle) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(angle) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = strand === 0 ? 1 : 2;
    colorSlots[cursor] = strand;
    sizes[cursor] = 0.13 + rand() * 0.11;
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.68 + 0.04 + rand() * 0.1);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  // 3. 1,600 颗外层十字星芒碎钻光点
  for (let i = 0; i < DIAMOND_COUNT; i += 1) {
    const hNorm = 1 - Math.pow(rand(), 0.72);
    const theta = rand() * Math.PI * 2;
    const r = treeEnvelopeRadius(hNorm) * (0.94 + rand() * 0.16);
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT + (rand() - 0.5) * 0.16;

    positions[cursor * 3] = Math.cos(theta) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(theta) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = 3;
    colorSlots[cursor] = i % 4;
    sizes[cursor] = 0.16 + rand() * 0.16;
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.74 + 0.06 + rand() * 0.12);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  // 4. 1,600 颗地面旋转星轨银河与树底倒影粒子
  for (let i = 0; i < GROUND_COUNT; i += 1) {
    const ringMode = i < 650;
    const arm = i % 4;
    const rFrac = ringMode ? 0.36 + (i % 5) * 0.15 + (rand() - 0.5) * 0.04 : Math.pow(rand(), 0.65);
    const radius = rFrac * 5.8;
    const angle = ringMode
      ? rand() * Math.PI * 2
      : (arm / 4) * Math.PI * 2 + radius * 0.95 + (rand() - 0.5) * 0.55;

    positions[cursor * 3] = Math.cos(angle) * radius;
    positions[cursor * 3 + 1] = TREE_BASE_Y - 0.16 + (rand() - 0.5) * 0.08;
    positions[cursor * 3 + 2] = Math.sin(angle) * radius;
    writeNebulaPoint(cursor, true);

    kinds[cursor] = 4;
    colorSlots[cursor] = i % 4;
    sizes[cursor] = ringMode ? 0.11 + rand() * 0.09 : 0.08 + rand() * 0.1;
    phases[cursor] = rand();
    births[cursor] = 0;
    hNorms[cursor] = 0;
    cursor += 1;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aNebulaPos', new THREE.BufferAttribute(nebulaPos, 3));
  geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  geometry.setAttribute('aColorSlot', new THREE.BufferAttribute(colorSlots, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aBirth', new THREE.BufferAttribute(births, 1));
  geometry.setAttribute('aHNorm', new THREE.BufferAttribute(hNorms, 1));
  return geometry;
}

/* ------------------------------------------------------------------ */
/* Phase 1：炽热 3D 螺旋冲顶光束（Tube 渐显 + 480 颗拖尾火花）           */
/* ------------------------------------------------------------------ */

function SpiralCometBeam({
  elapsedRef,
  themeId,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
}) {
  const headRef = useRef<THREE.Group>(null);
  const tubeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const sparksRef = useRef<THREE.Points>(null);

  const { tubeGeometry, curve, totalIndices, sparkGeo, sparkData } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const turns = 5.4;
    const steps = 180;
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const angle = u * turns * Math.PI * 2;
      const r = treeEnvelopeRadius(u) * 1.06 * (1 - Math.pow(u, 5) * 0.85);
      const y = TREE_BASE_Y + u * (STAR_APEX_Y - TREE_BASE_Y);
      pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    const spline = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(spline, 220, 0.055, 8, false);
    const indexCount = tube.index ? tube.index.count : 0;

    const rand = createSeededRandom(778899);
    const sparkPos = new Float32Array(COMET_SPARK_COUNT * 3);
    const sparkMeta: Array<{
      u: number;
      base: THREE.Vector3;
      drift: THREE.Vector3;
    }> = [];
    for (let i = 0; i < COMET_SPARK_COUNT; i += 1) {
      const u = rand();
      const p = spline.getPoint(u);
      const jitter = new THREE.Vector3(
        (rand() - 0.5) * 0.28,
        (rand() - 0.5) * 0.24,
        (rand() - 0.5) * 0.28,
      );
      p.add(jitter);
      sparkPos[i * 3] = p.x;
      sparkPos[i * 3 + 1] = p.y;
      sparkPos[i * 3 + 2] = p.z;
      sparkMeta.push({
        u,
        base: p,
        drift: new THREE.Vector3(
          (rand() - 0.5) * 0.6,
          0.25 + rand() * 0.55,
          (rand() - 0.5) * 0.6,
        ),
      });
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));

    return {
      tubeGeometry: tube,
      curve: spline,
      totalIndices: indexCount,
      sparkGeo: sGeo,
      sparkData: sparkMeta,
    };
  }, []);

  const sparkMat = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: '#FFE5A8',
        size: 0.14,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      tubeGeometry.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    };
  }, [tubeGeometry, sparkGeo, sparkMat]);

  const headPoint = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const t = elapsedRef.current;
    const theme = TREE_THEMES[themeId];
    const progress = easeInOutCubic(clamp01(t / PHASE1_END));
    const fadeOut =
      t <= PHASE1_END ? 1 : t < PHASE3_END - 0.6 ? 1 - easeOutCubic((t - PHASE1_END) / 2.2) : 0;

    // 按进度展开 3D 螺旋光束管道
    const drawCount = Math.floor(progress * totalIndices);
    tubeGeometry.setDrawRange(0, fadeOut > 0.01 ? drawCount : 0);

    if (tubeMatRef.current) {
      tubeMatRef.current.color.set(theme.ribbonGold).multiplyScalar(1.85);
      tubeMatRef.current.opacity = fadeOut * 0.92;
      tubeMatRef.current.visible = fadeOut > 0.01;
    }

    if (headRef.current) {
      const showHead = t <= PHASE1_END + 0.12;
      headRef.current.visible = showHead;
      if (showHead) {
        curve.getPoint(progress, headPoint);
        headRef.current.position.copy(headPoint);
        headRef.current.scale.setScalar(0.85 + Math.sin(t * 18) * 0.18);
      }
    }

    if (sparksRef.current) {
      sparksRef.current.visible = fadeOut > 0.01;
      sparkMat.color.set(theme.ribbonAccent).lerp(WARM_WHITE, 0.45).multiplyScalar(1.5);
      sparkMat.opacity = fadeOut * 0.9;
      const attr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < COMET_SPARK_COUNT; i += 1) {
        const s = sparkData[i];
        if (s.u > progress) {
          attr.setXYZ(i, 0, -999, 0);
          continue;
        }
        const age = Math.max(0, t - s.u * PHASE1_END);
        const driftScale = Math.min(1.4, age * 0.55);
        attr.setXYZ(
          i,
          s.base.x + s.drift.x * driftScale,
          s.base.y + s.drift.y * driftScale,
          s.base.z + s.drift.z * driftScale,
        );
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <group>
      <mesh geometry={tubeGeometry}>
        <meshBasicMaterial
          ref={tubeMatRef}
          color="#FFE394"
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <points ref={sparksRef} geometry={sparkGeo} material={sparkMat} frustumCulled={false} />
      <group ref={headRef}>
        <mesh>
          <sphereGeometry args={[0.16, 14, 10]} />
          <meshBasicMaterial color={new THREE.Color('#FFF9E2').multiplyScalar(2.6)} toneMapped={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.34, 14, 10]} />
          <meshBasicMaterial
            color={new THREE.Color('#FF92CA').multiplyScalar(1.6)}
            transparent
            opacity={0.55}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <pointLight color="#FFE39E" intensity={8} distance={10} decay={2} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Phase 2：树顶 3D 切面金色五角星 + 冲击光环 + 160 颗 3D 绽放火花       */
/* ------------------------------------------------------------------ */

function ApexStarBurst({
  elapsedRef,
  themeId,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
  scatterRef: React.MutableRefObject<number>;
}) {
  const starGroupRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const raysRef = useRef<THREE.Group>(null);
  const sparksRef = useRef<THREE.InstancedMesh>(null);

  const starGeo = useMemo(() => {
    const shape = new THREE.Shape();
    const outerR = 0.56;
    const innerR = 0.22;
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 3,
    });
    geo.center();
    return geo;
  }, []);

  const starMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFE9A8',
        emissive: '#FFC95E',
        emissiveIntensity: 1.05,
        metalness: 0.72,
        roughness: 0.16,
      }),
    [],
  );

  const ring1Mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE496').multiplyScalar(1.8),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const ring2Mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FF88C8').multiplyScalar(1.7),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const sparkGeo = useMemo(() => new THREE.OctahedronGeometry(0.055, 0), []);
  const sparkMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF2C0').multiplyScalar(2.0),
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const bursts = useMemo(() => {
    const rand = createSeededRandom(20270505);
    return Array.from({ length: APEX_BURST_COUNT }, () => {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const speed = 2.6 + rand() * 5.2;
      return {
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.cos(phi) * speed * 0.9 + 0.8,
        vz: Math.sin(phi) * Math.sin(theta) * speed,
        life: 0.9 + rand() * 0.95,
        size: 0.6 + rand() * 1.1,
      };
    });
  }, []);

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    return () => {
      starGeo.dispose();
      starMat.dispose();
      ring1Mat.dispose();
      ring2Mat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    };
  }, [starGeo, starMat, ring1Mat, ring2Mat, sparkGeo, sparkMat]);

  useFrame((state) => {
    const t = elapsedRef.current;
    const theme = TREE_THEMES[themeId];
    const scatter = scatterRef.current;

    starMat.color.set(theme.starCore);
    starMat.emissive.set(theme.ribbonGold);
    ring2Mat.color.set(theme.starGlow).multiplyScalar(1.55);

    if (t < PHASE1_END) {
      if (starGroupRef.current) starGroupRef.current.visible = false;
      if (ring1Ref.current) ring1Ref.current.visible = false;
      if (ring2Ref.current) ring2Ref.current.visible = false;
      if (sparksRef.current) sparksRef.current.visible = false;
      return;
    }

    const since = t - PHASE1_END;
    const grow = since < 0.75 ? easeOutBack(since / 0.75) : 1;
    const pulse = 1 + Math.sin(t * 2.4) * 0.045;

    if (starGroupRef.current) {
      starGroupRef.current.visible = true;
      starGroupRef.current.position.y = STAR_APEX_Y + scatter * 0.9;
      // 柔和朝向镜头偏航 + ±20° 灵动轻摆，360° 运镜任意视角都保持清晰立体五角星轮廓（绝不转成侧边竖条）
      const camYaw = Math.atan2(state.camera.position.x, state.camera.position.z);
      starGroupRef.current.rotation.y = camYaw + Math.sin(t * 1.15) * 0.34;
      starGroupRef.current.rotation.z = Math.sin(t * 0.85) * 0.07;
      starGroupRef.current.scale.setScalar(Math.max(0.001, grow * pulse * (1 + scatter * 0.18)));
    }

    if (raysRef.current) {
      raysRef.current.rotation.z = t * 0.25;
    }

    // 双扩张冲击光环
    if (ring1Ref.current) {
      const p1 = clamp01(since / 1.15);
      ring1Ref.current.visible = p1 < 1;
      ring1Ref.current.scale.setScalar(0.2 + easeOutCubic(p1) * 4.8);
      ring1Mat.opacity = (1 - easeOutCubic(p1)) * 0.95;
    }
    if (ring2Ref.current) {
      const p2 = clamp01((since - 0.14) / 1.25);
      ring2Ref.current.visible = p2 > 0 && p2 < 1;
      ring2Ref.current.scale.setScalar(0.2 + easeOutCubic(p2) * 5.6);
      ring2Mat.opacity = (1 - easeOutCubic(p2)) * 0.75;
    }

    // 160 颗 3D 烟花火花飞溅
    if (sparksRef.current) {
      const showSparks = since < 2.1;
      sparksRef.current.visible = showSparks;
      if (showSparks) {
        for (let i = 0; i < APEX_BURST_COUNT; i += 1) {
          const b = bursts[i];
          if (since >= b.life) {
            scratchScale.set(0, 0, 0);
            scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat, scratchScale);
            sparksRef.current.setMatrixAt(i, scratchMat);
            continue;
          }
          const drag = (1 - Math.exp(-2.3 * since)) / 2.3;
          const x = b.vx * drag;
          const y = STAR_APEX_Y + b.vy * drag - 1.35 * since * since;
          const z = b.vz * drag;
          const fade = Math.max(0, 1 - since / b.life);
          const s = b.size * fade;
          scratchPos.set(x, y, z);
          scratchScale.set(s, s, s);
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          sparksRef.current.setMatrixAt(i, scratchMat);
        }
        sparksRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      <group ref={starGroupRef} position={[0, STAR_APEX_Y, 0]}>
        <mesh geometry={starGeo} material={starMat} />
        <group ref={raysRef}>
          {[0, 1, 2, 3].map((idx) => (
            <mesh key={`star-ray-${idx}`} rotation={[0, 0, (idx * Math.PI) / 4]}>
              <planeGeometry args={[1.65, 0.032]} />
              <meshBasicMaterial
                color={new THREE.Color('#FFF2C6').multiplyScalar(1.3)}
                transparent
                opacity={0.32}
                blending={THREE.AdditiveBlending}
                side={THREE.DoubleSide}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
        <pointLight color="#FFE4A0" intensity={4.8} distance={13} decay={2} />
      </group>

      <mesh
        ref={ring1Ref}
        position={[0, STAR_APEX_Y, 0]}
        rotation={[Math.PI / 2.4, 0.25, 0]}
        material={ring1Mat}
      >
        <torusGeometry args={[1, 0.022, 10, 64]} />
      </mesh>
      <mesh
        ref={ring2Ref}
        position={[0, STAR_APEX_Y, 0]}
        rotation={[Math.PI / 1.7, -0.35, 0]}
        material={ring2Mat}
      >
        <torusGeometry args={[1, 0.018, 10, 64]} />
      </mesh>

      <instancedMesh
        ref={sparksRef}
        args={[sparkGeo, sparkMat, APEX_BURST_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 220 颗真实 3D PBR 金属与水晶挂球（InstancedMesh）                     */
/* ------------------------------------------------------------------ */

function CrystalOrnaments({
  elapsedRef,
  themeId,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
  scatterRef: React.MutableRefObject<number>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.IcosahedronGeometry(0.072, 2), []);
  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        emissive: '#FF9CD0',
        emissiveIntensity: 0.26,
        metalness: 0.84,
        roughness: 0.12,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
      }),
    [],
  );

  const items = useMemo(() => {
    const rand = createSeededRandom(20268888);
    return Array.from({ length: ORNAMENT_COUNT }, (_, idx) => {
      const hNorm = 0.06 + (1 - Math.pow(rand(), 0.74)) * 0.88;
      const angle = idx * 2.39996 + (rand() - 0.5) * 0.35;
      const r = treeEnvelopeRadius(hNorm) * (0.86 + rand() * 0.18);
      const y = TREE_BASE_Y + hNorm * TREE_HEIGHT;

      const nebTheta = rand() * Math.PI * 2;
      const nebPhi = Math.acos(2 * rand() - 1);
      const nebR = 4.6 + rand() * 7.8;

      return {
        treePos: new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r),
        nebulaPos: new THREE.Vector3(
          Math.sin(nebPhi) * Math.cos(nebTheta) * nebR,
          Math.cos(nebPhi) * nebR * 0.72 + 0.6,
          Math.sin(nebPhi) * Math.sin(nebTheta) * nebR,
        ),
        scale: 0.65 + rand() * 0.65,
        birth: clamp01((1 - hNorm) * 0.7 + 0.05 + rand() * 0.12),
        colorIdx: idx % 4,
        phase: rand() * Math.PI * 2,
      };
    });
  }, []);

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);
  const scratchCol = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const theme = TREE_THEMES[themeId];
    material.emissive.set(theme.foliageMid);
    for (let i = 0; i < ORNAMENT_COUNT; i += 1) {
      scratchCol.set(theme.ornaments[items[i].colorIdx]);
      mesh.setColorAt(i, scratchCol);
    }
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [themeId, items, material, scratchCol]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const t = elapsedRef.current;
    const p3 = clamp01((t - PHASE2_END) / (PHASE3_END - PHASE2_END));
    const scatter = scatterRef.current;
    const scatterSmooth = scatter * scatter * (3 - 2 * scatter);
    const spin = t * 0.16;
    const cosS = Math.cos(spin);
    const sinS = Math.sin(spin);

    for (let i = 0; i < ORNAMENT_COUNT; i += 1) {
      const it = items[i];
      const localGrow = clamp01((p3 - it.birth) / 0.22);
      if (localGrow <= 0.001) {
        scratchScale.set(0, 0, 0);
        scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat, scratchScale);
        mesh.setMatrixAt(i, scratchMat);
        continue;
      }

      const tx = it.treePos.x * cosS - it.treePos.z * sinS;
      const tz = it.treePos.x * sinS + it.treePos.z * cosS;
      scratchPos.set(
        THREE.MathUtils.lerp(tx, it.nebulaPos.x, scatterSmooth),
        THREE.MathUtils.lerp(it.treePos.y, it.nebulaPos.y + Math.sin(t + it.phase) * 0.25, scatterSmooth),
        THREE.MathUtils.lerp(tz, it.nebulaPos.z, scatterSmooth),
      );
      const pop = easeOutBack(localGrow) * it.scale * (1 + Math.sin(t * 2.2 + it.phase) * 0.06);
      scratchScale.setScalar(pop);
      scratchMat.compose(scratchPos, scratchQuat, scratchScale);
      mesh.setMatrixAt(i, scratchMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, ORNAMENT_COUNT]}
      frustumCulled={false}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 3D 深空繁星 + 飘落六角雪晶 + 流星                                     */
/* ------------------------------------------------------------------ */

function createSnowCrystalTexture(): THREE.CanvasTexture {
  const size = 128;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.translate(half, half);
    const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, half * 0.85);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.28, 'rgba(255,232,248,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.85, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,250,255,0.96)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    const arm = 46;
    for (let i = 0; i < 6; i += 1) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -arm);
      ctx.moveTo(0, -arm * 0.62);
      ctx.lineTo(arm * 0.28, -arm * 0.86);
      ctx.moveTo(0, -arm * 0.62);
      ctx.lineTo(-arm * 0.28, -arm * 0.86);
      ctx.moveTo(0, -arm * 0.34);
      ctx.lineTo(arm * 0.2, -arm * 0.5);
      ctx.moveTo(0, -arm * 0.34);
      ctx.lineTo(-arm * 0.2, -arm * 0.5);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function TreeAtmosphereBackdrop({ themeId }: { themeId: keyof typeof TREE_THEMES }) {
  const snowRef = useRef<THREE.Points>(null);
  const bgStarsRef = useRef<THREE.Points>(null);

  const snowTexture = useMemo(createSnowCrystalTexture, []);

  const bgGeo = useMemo(() => {
    const rand = createSeededRandom(314159);
    const pos = new Float32Array(BG_STAR_COUNT * 3);
    for (let i = 0; i < BG_STAR_COUNT; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const r = 24 + rand() * 34;
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const { snowGeo, snowSeeds } = useMemo(() => {
    const rand = createSeededRandom(271828);
    const pos = new Float32Array(SNOW_COUNT * 3);
    const seeds = Array.from({ length: SNOW_COUNT }, (_, i) => {
      const x = (rand() - 0.5) * 20;
      const y = -5 + rand() * 14;
      const z = (rand() - 0.5) * 20;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      return {
        x,
        y,
        z,
        speed: 0.45 + rand() * 0.65,
        sway: 0.4 + rand() * 0.7,
        phase: rand() * Math.PI * 2,
      };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { snowGeo: g, snowSeeds: seeds };
  }, []);

  useEffect(() => {
    return () => {
      snowTexture.dispose();
      bgGeo.dispose();
      snowGeo.dispose();
    };
  }, [snowTexture, bgGeo, snowGeo]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const safeDt = Math.min(delta, 0.05);
    if (bgStarsRef.current) {
      bgStarsRef.current.rotation.y = t * 0.015;
    }
    if (snowRef.current) {
      const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_COUNT; i += 1) {
        const s = snowSeeds[i];
        s.y -= s.speed * safeDt;
        if (s.y < -5.2) {
          s.y = 9.2;
        }
        attr.setXYZ(
          i,
          s.x + Math.sin(t * s.sway + s.phase) * 0.45,
          s.y,
          s.z + Math.cos(t * s.sway * 0.8 + s.phase) * 0.45,
        );
      }
      attr.needsUpdate = true;
    }
  });

  const theme = TREE_THEMES[themeId];

  return (
    <group>
      <points ref={bgStarsRef} geometry={bgGeo} frustumCulled={false}>
        <pointsMaterial
          color="#FFF2FB"
          size={0.14}
          transparent
          opacity={0.78}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points ref={snowRef} geometry={snowGeo} frustumCulled={false}>
        <pointsMaterial
          map={snowTexture}
          color={theme.foliageTip}
          size={0.38}
          transparent
          opacity={0.72}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 四段式电影分镜运镜 + 随时自由 360° 接管控制器                         */
/* ------------------------------------------------------------------ */

function CinematicTreeCamera({
  elapsedRef,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  scatterRef: React.MutableRefObject<number>;
}) {
  const { camera, size } = useThree();
  const controlsRef = useRef<ElementRef<typeof OrbitControls>>(null);
  const autoCamera = useTreeTheaterStore((s) => s.autoCamera);
  const setAutoCamera = useTreeTheaterStore((s) => s.setAutoCamera);

  const isPortrait = size.width > 0 && size.height > size.width * 1.1;
  const heroDist = isPortrait ? 14.8 : 11.2;

  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = isPortrait ? 52 : 44;
      camera.updateProjectionMatrix();
    }
  }, [camera, isPortrait]);

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const controls = controlsRef.current;
    const scatter = scatterRef.current;

    if (!autoCamera) {
      controls?.update();
      return;
    }

    if (t < PHASE1_END) {
      // Shot 1: 贴地仰拍螺旋跟拍彗星冲顶
      const p = easeInOutCubic(t / PHASE1_END);
      const angle = -0.55 + p * 2.35;
      const radius = THREE.MathUtils.lerp(isPortrait ? 7.6 : 6.2, isPortrait ? 6.2 : 5.0, p);
      const camY = THREE.MathUtils.lerp(-2.35, 3.4, p);
      const lookY = THREE.MathUtils.lerp(-2.1, 4.15, p);
      desiredPos.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius);
      desiredTarget.set(0, lookY, 0);
    } else if (t < PHASE2_END) {
      // Shot 2: 树顶五角星特写定格 + 细微推进呼吸
      const p = easeOutCubic((t - PHASE1_END) / (PHASE2_END - PHASE1_END));
      const angle = 1.8 + p * 0.48;
      const radius = THREE.MathUtils.lerp(isPortrait ? 6.2 : 5.0, isPortrait ? 5.6 : 4.5, p);
      const camY = THREE.MathUtils.lerp(3.4, 4.15, p);
      desiredPos.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius);
      desiredTarget.set(0, 4.12, 0);
    } else if (t < PHASE3_END) {
      // Shot 3: 史诗级螺旋拉远全景，俯仰拉平展露整棵圣诞树
      const p = easeInOutCubic((t - PHASE2_END) / (PHASE3_END - PHASE2_END));
      const angle = 2.28 + p * 1.42;
      const radius = THREE.MathUtils.lerp(isPortrait ? 5.6 : 4.5, heroDist, p);
      const camY = THREE.MathUtils.lerp(4.15, 1.05, p);
      const lookY = THREE.MathUtils.lerp(4.12, 0.45, p);
      desiredPos.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius);
      desiredTarget.set(0, lookY, 0);
    } else {
      // Shot 4: 电影级柔和起伏环绕巡航（星海散开时自动缓步深入银河内部）
      const cruiseT = t - PHASE3_END;
      const angle = 3.7 + cruiseT * 0.19;
      const baseR = THREE.MathUtils.lerp(heroDist, heroDist * 0.66, scatter);
      const radius = baseR + Math.sin(cruiseT * 0.42) * 0.85;
      const camY = 1.05 + Math.sin(cruiseT * 0.36) * 1.45;
      const lookY = 0.45 + Math.sin(cruiseT * 0.28) * 0.32;
      desiredPos.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius);
      desiredTarget.set(0, lookY, 0);
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
      camera.position.copy(desiredPos);
      if (controls) {
        controls.target.copy(desiredTarget);
        controls.update();
      } else {
        camera.lookAt(desiredTarget);
      }
      return;
    }

    const alpha = 1 - Math.exp(-5.4 * safeDt);
    camera.position.lerp(desiredPos, alpha);
    if (controls) {
      controls.target.lerp(desiredTarget, alpha);
      controls.update();
    } else {
      camera.lookAt(desiredTarget);
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.055}
      rotateSpeed={0.75}
      minDistance={4.2}
      maxDistance={22}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI * 0.68}
      onStart={() => {
        if (useTreeTheaterStore.getState().autoCamera) {
          setAutoCamera(false);
        }
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 主舞台组件（挂载于单 WebGL Canvas 内）                                */
/* ------------------------------------------------------------------ */

export default function ChristmasTreeStage3D() {
  const { gl } = useThree();
  const themeId = useTreeTheaterStore((s) => s.themeId);
  const scattered = useTreeTheaterStore((s) => s.scattered);
  const replayToken = useTreeTheaterStore((s) => s.replayToken);
  const rippleToken = useTreeTheaterStore((s) => s.rippleToken);
  const setPhaseReady = useTreeTheaterStore((s) => s.setPhaseReady);

  const elapsedRef = useRef(0);
  const scatterRef = useRef(0);
  const rippleHeadRef = useRef(-1);
  const phaseReadyRef = useRef(false);
  const lastReplayRef = useRef(replayToken);
  const lastRippleRef = useRef(rippleToken);

  const particleGeo = useMemo(createTreeParticlesGeometry, []);
  const uniforms = useMemo(() => {
    const t = TREE_THEMES.sakura;
    return {
      uTime: { value: 0 },
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uCascade: { value: 0 },
      uGroundFade: { value: 0 },
      uScatter: { value: 0 },
      uRippleHead: { value: -1 },
      uColDeep: { value: new THREE.Color(t.foliageDeep) },
      uColMid: { value: new THREE.Color(t.foliageMid) },
      uColLight: { value: new THREE.Color(t.foliageLight) },
      uColTip: { value: new THREE.Color(t.foliageTip) },
      uColRibbonGold: { value: new THREE.Color(t.ribbonGold) },
      uColRibbonAccent: { value: new THREE.Color(t.ribbonAccent) },
      uColGround: { value: new THREE.Color(t.groundColor) },
    };
  }, []);

  const particleMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: TREE_PARTICLE_VERTEX,
        fragmentShader: TREE_PARTICLE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [uniforms],
  );

  useEffect(() => {
    const prevExposure = gl.toneMappingExposure;
    gl.toneMappingExposure = 1.06;
    return () => {
      gl.toneMappingExposure = prevExposure;
      particleGeo.dispose();
      particleMat.dispose();
    };
  }, [gl, particleGeo, particleMat]);

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);

    if (replayToken !== lastReplayRef.current) {
      lastReplayRef.current = replayToken;
      elapsedRef.current = 0;
      rippleHeadRef.current = -1;
      phaseReadyRef.current = false;
    }

    if (rippleToken !== lastRippleRef.current) {
      lastRippleRef.current = rippleToken;
      rippleHeadRef.current = 0;
    }

    elapsedRef.current += safeDt;
    const t = elapsedRef.current;

    if (!phaseReadyRef.current && t >= PHASE3_END - 0.15) {
      phaseReadyRef.current = true;
      setPhaseReady(true);
    }

    // 平滑插值星海散开状态
    const targetScatter = scattered ? 1 : 0;
    scatterRef.current = THREE.MathUtils.damp(scatterRef.current, targetScatter, 3.2, safeDt);

    if (rippleHeadRef.current >= 0) {
      rippleHeadRef.current += safeDt / 1.1;
      if (rippleHeadRef.current > 1.25) {
        rippleHeadRef.current = -1;
      }
    }

    const theme = TREE_THEMES[themeId];
    uniforms.uTime.value = t;
    uniforms.uDpr.value = gl.getPixelRatio();
    uniforms.uCascade.value = clamp01((t - PHASE2_END) / (PHASE3_END - PHASE2_END));
    uniforms.uGroundFade.value =
      t < PHASE1_END
        ? easeOutCubic(t / 0.9) * 0.42
        : 0.42 + 0.58 * easeOutCubic((t - PHASE2_END) / 1.8);
    uniforms.uScatter.value = scatterRef.current;
    uniforms.uRippleHead.value = rippleHeadRef.current;

    (uniforms.uColDeep.value as THREE.Color).lerp(SCRATCH_COLOR.set(theme.foliageDeep), 0.14);
    (uniforms.uColMid.value as THREE.Color).lerp(SCRATCH_COLOR.set(theme.foliageMid), 0.14);
    (uniforms.uColLight.value as THREE.Color).lerp(SCRATCH_COLOR.set(theme.foliageLight), 0.14);
    (uniforms.uColTip.value as THREE.Color).lerp(SCRATCH_COLOR.set(theme.foliageTip), 0.14);
    (uniforms.uColRibbonGold.value as THREE.Color).lerp(SCRATCH_COLOR.set(theme.ribbonGold), 0.14);
    (uniforms.uColRibbonAccent.value as THREE.Color).lerp(SCRATCH_COLOR.set(theme.ribbonAccent), 0.14);
    (uniforms.uColGround.value as THREE.Color).lerp(SCRATCH_COLOR.set(theme.groundColor), 0.14);
  });

  const theme = TREE_THEMES[themeId];

  return (
    <>
      <color attach="background" args={[theme.bgColor]} />
      <fogExp2 attach="fog" args={[theme.bgColor, 0.018]} />

      <ambientLight intensity={0.45} color="#FFD8EE" />
      <directionalLight position={[8, 12, 10]} intensity={1.2} color="#FFF0F8" />
      <pointLight position={[-6, 2, -6]} intensity={2.6} color={theme.foliageMid} distance={20} />

      <TreeAtmosphereBackdrop themeId={themeId} />
      <SpiralCometBeam elapsedRef={elapsedRef} themeId={themeId} />
      <points geometry={particleGeo} material={particleMat} frustumCulled={false} />
      <CrystalOrnaments elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <ApexStarBurst elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <CinematicTreeCamera elapsedRef={elapsedRef} scatterRef={scatterRef} />

      <EffectComposer multisampling={0}>
        <Bloom
          luminanceThreshold={0.36}
          luminanceSmoothing={0.32}
          intensity={1.12}
          radius={0.62}
          mipmapBlur
        />
        <Vignette eskil={false} offset={0.24} darkness={0.62} />
      </EffectComposer>
    </>
  );
}
