/**
 * 高清 WebGL 3D 高定电影级 26,000 粒子圣诞树剧场舞台（共享单 Canvas + EffectComposer）。
 *
 * 视觉精修亮点：
 * - 珠宝级 20 切面 3D 菱形立体五角星（非平面拉伸）：手工构造正反 20 块锐利钻石三角切面，
 *   配外圈细金丝镂空星框、36 颗环绕碎钻微粒与柔和径向柔光精灵；
 * - 11.5 圈双股交织丝绸螺旋彗星流光（主香槟金 + 副樱花粉钻），配 680 颗拖尾星火；
 * - 26,000 颗自定义 GLSL 碎钻星芒粒子 + 7 层垂坠悬链线 3D 珍珠挂链（420 颗珠光珍珠）
 *   + 多造型高定挂件（140 颗切面水晶水滴 + 90 颗迷你立体星星挂坠 + 110 颗珍珠挂球）
 *   + 树底透明水晶礼盒微光剪影 + 前景电影大光圈虚化星尘 + 雪花落入银河激起粉金涟漪；
 * - 四段式电影分镜运镜（贴地螺旋追光 → 顶星切面特写 → 史诗拉远全景 → 电影巡航 / 自由接管）。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { ElementRef } from 'react';
import * as THREE from 'three';
import { TREE_THEMES, useTreeTheaterStore } from './treeTheaterStore';

/* ------------------------------------------------------------------ */
/* 时间轴与几何常量                                                     */
/* ------------------------------------------------------------------ */

const PHASE1_END = 2.85; // 第 1 幕：贴地广角仰望 + 11.5 圈双股彗星穿越机追光
const PHASE2_END = 4.15; // 第 2 幕：20 切面钻石五角星急停长焦微距 + 子弹时间冲击
const PHASE3_FLYBY_END = 5.55; // 第 3 幕前半：贴枝斜下掠影珍珠挂链与水晶水滴
const PHASE3_END = 7.4; // 第 3 幕后半：希区柯克式摇臂大拉远定格全景

const TREE_BASE_Y = -3.25;
const TREE_TOP_Y = 3.95;
const TREE_HEIGHT = TREE_TOP_Y - TREE_BASE_Y;
const STAR_APEX_Y = 4.35;
const TREE_BASE_RADIUS = 3.0;

const FOLIAGE_COUNT = 16000;
const RIBBON_COUNT = 5400;
const DIAMOND_COUNT = 2400;
const GROUND_COUNT = 2200;
const TOTAL_PARTICLES = FOLIAGE_COUNT + RIBBON_COUNT + DIAMOND_COUNT + GROUND_COUNT; // 26,000

const TEARDROP_COUNT = 140;
const MINISTAR_COUNT = 90;
const BAUBLE_COUNT = 110;
const COMET_SPARK_COUNT = 680;
const APEX_BURST_COUNT = 180;
const BG_STAR_COUNT = 900;
const SNOW_COUNT = 115;
const SNOW_RIPPLE_POOL = 18;
const BOKEH_COUNT = 28;

const WARM_WHITE = new THREE.Color('#FFF6DC');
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

/** 13 层立体错落松枝包络半径，呈现高定礼服裙摆般的华丽树形。 */
function treeEnvelopeRadius(hNorm: number): number {
  const cone = Math.pow(Math.max(0.001, 1 - hNorm), 0.85) * TREE_BASE_RADIUS;
  const tiers = 13;
  const tierPos = (hNorm * tiers) % 1;
  const tierFlare = 0.78 + 0.36 * Math.pow(1 - tierPos, 1.4);
  const topTaper = 1 - 0.12 * Math.pow(hNorm, 3);
  return cone * tierFlare * topTaper;
}

/* ------------------------------------------------------------------ */
/* 手工雕塑 20 切面 3D 菱形钻石五角星几何体（正反双棱脊，绝非平面拉伸）     */
/* ------------------------------------------------------------------ */

function createFaceted3DStarGeometry(
  outerR = 0.62,
  innerR = 0.245,
  depth = 0.21,
): THREE.BufferGeometry {
  const vertices: Array<[number, number, number]> = [];
  const ring: Array<[number, number]> = [];

  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
    ring.push([Math.cos(angle) * r, Math.sin(angle) * r]);
  }

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
  ) => {
    vertices.push(a, b, c);
  };

  const frontApex: [number, number, number] = [0, 0, depth];
  const backApex: [number, number, number] = [0, 0, -depth];

  // 正面 10 块 + 背面 10 块 = 20 块锐利钻石切面（非索引几何体保证每面独立锐利法线）
  for (let i = 0; i < 10; i += 1) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % 10];
    const v1: [number, number, number] = [p1[0], p1[1], 0];
    const v2: [number, number, number] = [p2[0], p2[1], 0];
    pushTri(frontApex, v1, v2);
    pushTri(backApex, v2, v1);
  }

  const flat = new Float32Array(vertices.length * 3);
  for (let i = 0; i < vertices.length; i += 1) {
    flat[i * 3] = vertices[i][0];
    flat[i * 3 + 1] = vertices[i][1];
    flat[i * 3 + 2] = vertices[i][2];
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(flat, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** 精细金丝镂空外框星环几何体（环绕在 20 切面主星外侧）。 */
function createStarFiligreeFrameGeometry(outerR = 0.78, innerR = 0.31): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const idx = i % 10;
    const r = idx % 2 === 0 ? outerR : innerR;
    const angle = (idx / 10) * Math.PI * 2 + Math.PI / 2;
    pts.push(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.05);
  return new THREE.TubeGeometry(curve, 120, 0.012, 6, true);
}

/** 切面水晶水滴挂坠几何体。 */
function createTeardropGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.14),
    new THREE.Vector2(0.052, -0.095),
    new THREE.Vector2(0.072, -0.03),
    new THREE.Vector2(0.054, 0.045),
    new THREE.Vector2(0.022, 0.115),
    new THREE.Vector2(0.0, 0.145),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.computeVertexNormals();
  return geo;
}

/** 柔和星芒径向柔光精灵贴图（替代生硬矩形光条）。 */
function createSoftStarHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rad = ctx.createRadialGradient(half, half, 0, half, half, half);
    rad.addColorStop(0, 'rgba(255, 250, 232, 0.92)');
    rad.addColorStop(0.16, 'rgba(255, 224, 152, 0.45)');
    rad.addColorStop(0.45, 'rgba(255, 168, 214, 0.14)');
    rad.addColorStop(1, 'rgba(255, 168, 214, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, size, size);

    // 极细柔和 6 芒光学星辉（中心亮、两端渐隐至 0）
    ctx.save();
    ctx.translate(half, half);
    for (let i = 0; i < 3; i += 1) {
      const g = ctx.createLinearGradient(-half * 0.9, 0, half * 0.9, 0);
      g.addColorStop(0, 'rgba(255,244,210,0)');
      g.addColorStop(0.42, 'rgba(255,244,210,0.28)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.68)');
      g.addColorStop(0.58, 'rgba(255,244,210,0.28)');
      g.addColorStop(1, 'rgba(255,244,210,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, half * 0.9, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(Math.PI / 3);
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 26,000 颗自定义 GLSL 碎钻星芒粒子 Shader                             */
/* ------------------------------------------------------------------ */

const TREE_PARTICLE_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uDpr;
  uniform float uCascade;
  uniform float uGroundFade;
  uniform float uScatter;
  uniform float uRippleHead;

  uniform vec3 uColDeep;
  uniform vec3 uColMid;
  uniform vec3 uColLight;
  uniform vec3 uColTip;
  uniform vec3 uColRibbonGold;
  uniform vec3 uColRibbonAccent;
  uniform vec3 uColGround;

  attribute vec3 aNebulaPos;
  attribute float aKind;       // 0=松针, 1=金丝带, 2=粉钻丝带, 3=外层星钻, 4=地面星海
  attribute float aColorSlot;
  attribute float aSize;
  attribute float aPhase;
  attribute float aBirth;
  attribute float aHNorm;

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
      visible = uGroundFade;
      localPos = rotateY(localPos, uTime * 0.14);
      localPos.y += sin(uTime * 1.4 + aPhase) * 0.035;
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
      float swirl = (1.0 - localGrow) * (1.0 - localGrow) * 1.5;
      localPos = rotateY(localPos * mix(0.16, 1.0, bloom), swirl);
      localPos.y += (1.0 - localGrow) * 0.45;
      visible = clamp(localGrow * 1.45, 0.0, 1.0);
      birthFlash = localGrow < 0.99 ? sin(localGrow * 3.14159265) : 0.0;
    }

    float rippleEnergy = 0.0;
    if (uRippleHead >= 0.0 && aKind < 3.5) {
      float dRip = abs(aHNorm - uRippleHead);
      if (dRip < 0.2) {
        rippleEnergy = pow(1.0 - dRip / 0.2, 1.8);
        localPos.xz *= 1.0 + rippleEnergy * 0.095;
        localPos.y += rippleEnergy * 0.08;
      }
    }

    float treeSpin = uTime * (aKind > 3.5 ? 0.0 : 0.155);
    vec3 treeWorld = rotateY(localPos, treeSpin);
    float breath = 1.0 + sin(uTime * 1.35 + aPhase + aHNorm * 3.2) * 0.011;
    treeWorld.xz *= breath;

    vec3 nebulaWorld = rotateY(aNebulaPos, uTime * 0.055 + sin(aPhase) * 0.08);
    nebulaWorld.y += sin(uTime * 0.9 + aPhase) * 0.22;

    float scatterSmooth = uScatter * uScatter * (3.0 - 2.0 * uScatter);
    float morphTwist = sin(scatterSmooth * 3.14159265) * (1.7 + aHNorm * 1.25);
    vec3 finalPos = mix(treeWorld, nebulaWorld, scatterSmooth);
    finalPos = rotateY(finalPos, morphTwist * (aKind > 3.5 ? 0.4 : 1.0));

    float ribbonWave = 0.0;
    if (aKind > 0.5 && aKind < 2.5) {
      ribbonWave = 0.5 + 0.5 * sin(aHNorm * 22.0 - uTime * 4.4 + aKind * 3.14159);
    }

    vec3 col;
    float flare = 0.07;
    if (aKind < 0.5) {
      if (aColorSlot < 0.5) col = uColDeep;
      else if (aColorSlot < 1.5) col = uColMid;
      else if (aColorSlot < 2.5) col = uColLight;
      else col = uColTip;
      flare = aColorSlot > 2.5 ? 0.38 : 0.05;
    } else if (aKind < 1.5) {
      col = mix(uColRibbonGold, vec3(1.0, 0.98, 0.92), 0.35 + ribbonWave * 0.45);
      flare = 0.68 + ribbonWave * 0.35;
    } else if (aKind < 2.5) {
      col = mix(uColRibbonAccent, uColTip, 0.28 + ribbonWave * 0.5);
      flare = 0.58 + ribbonWave * 0.35;
    } else if (aKind < 3.5) {
      col = mix(uColTip, uColRibbonGold, mod(aPhase, 1.0));
      flare = 1.0;
    } else {
      col = mix(uColGround, uColRibbonGold, aColorSlot * 0.32);
      flare = 0.26;
    }

    float highlight = max(birthFlash * 0.85, rippleEnergy * 1.15);
    col = mix(col, mix(uColRibbonGold, vec3(1.0), 0.55), clamp(highlight, 0.0, 1.0));

    float twinkle = 0.6 + 0.4 * sin(uTime * (2.2 + mod(aPhase * 3.9, 3.0)) + aPhase * 6.283);
    float brightness = (aKind > 0.5 && aKind < 3.5) ? (1.16 + ribbonWave * 0.45) : 0.94;
    vColor = col * (brightness + highlight * 0.88) * (0.74 + 0.36 * twinkle);
    vAlpha = visible * (0.56 + 0.44 * twinkle) * (aKind > 3.5 ? 0.72 : 1.0);
    vFlare = flare + highlight * 0.55;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(1.6, -mvPosition.z);
    float sizeScale = 1.0 + highlight * 0.62 + scatterSmooth * 0.22 + ribbonWave * 0.18;
    gl_PointSize = clamp(aSize * sizeScale * (212.0 / dist) * uDpr, 1.5 * uDpr, 32.0 * uDpr);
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

    float core = exp(-d2 * 46.0);
    float halo = exp(-d2 * 10.0) * 0.34;
    float crossX = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 6.4);
    float crossY = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 6.4);
    float flare = (crossX + crossY) * vFlare * 0.65;

    float shape = core + halo + flare;
    vec3 finalColor = vColor * (0.82 + core * 0.92) + vec3(1.0) * core * 0.45;
    gl_FragColor = vec4(finalColor, clamp(shape * vAlpha, 0.0, 1.0));
  }
`;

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
    const radius = isGround ? 6.5 + rand() * 8.5 : 4.2 + Math.pow(rand(), 0.58) * 11.8;
    const swirlTheta = theta + radius * 0.22 + armOffset;
    const flatten = isGround ? 0.24 : 0.72;
    nebulaPos[idx * 3] = Math.sin(phi) * Math.cos(swirlTheta) * radius;
    nebulaPos[idx * 3 + 1] = Math.cos(phi) * radius * flatten + 0.6;
    nebulaPos[idx * 3 + 2] = Math.sin(phi) * Math.sin(swirlTheta) * radius;
  };

  // 1. 16,000 颗 13 层立体松针粒子（丰富明暗层次 + 自然下垂枝尖）
  for (let i = 0; i < FOLIAGE_COUNT; i += 1) {
    const hNorm = 1 - Math.pow(rand(), 0.62);
    const maxR = treeEnvelopeRadius(hNorm);
    const branchCount = Math.max(5, Math.round(14 - hNorm * 6));
    const branchAngle = (Math.floor(rand() * branchCount) / branchCount) * Math.PI * 2 + hNorm * 5.2;
    const angularJitter = (rand() - 0.5) * ((Math.PI * 2) / branchCount) * 1.1;
    const theta = branchAngle + angularJitter;

    const shellBias = Math.pow(rand(), 0.42);
    const r = maxR * (0.2 + 0.82 * shellBias);
    const droop = -shellBias * shellBias * (1 - hNorm) * 0.28;
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT + droop + (rand() - 0.5) * 0.13;

    positions[cursor * 3] = Math.cos(theta) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(theta) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = 0;
    colorSlots[cursor] =
      shellBias > 0.88 ? 3 : shellBias > 0.58 ? 2 : shellBias > 0.32 ? 1 : 0;
    sizes[cursor] = 0.078 + rand() * 0.098 + (shellBias > 0.87 ? 0.042 : 0);
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.72 + rand() * 0.16);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  // 2. 5,400 颗 8.5 圈双股流光 3D 螺旋丝带
  const turns = 8.5;
  for (let i = 0; i < RIBBON_COUNT; i += 1) {
    const strand = i % 2;
    const t = i / RIBBON_COUNT;
    const hNorm = clamp01(t + (rand() - 0.5) * 0.01);
    const angle = hNorm * turns * Math.PI * 2 + strand * Math.PI + (rand() - 0.5) * 0.12;
    const r = treeEnvelopeRadius(hNorm) * (1.035 + strand * 0.025) + (rand() - 0.5) * 0.09;
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT + (rand() - 0.5) * 0.085;

    positions[cursor * 3] = Math.cos(angle) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(angle) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = strand === 0 ? 1 : 2;
    colorSlots[cursor] = strand;
    sizes[cursor] = 0.12 + rand() * 0.1;
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.68 + 0.04 + rand() * 0.1);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  // 3. 2,400 颗外层十字星芒碎钻光点
  for (let i = 0; i < DIAMOND_COUNT; i += 1) {
    const hNorm = 1 - Math.pow(rand(), 0.72);
    const theta = rand() * Math.PI * 2;
    const r = treeEnvelopeRadius(hNorm) * (0.95 + rand() * 0.15);
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT + (rand() - 0.5) * 0.14;

    positions[cursor * 3] = Math.cos(theta) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(theta) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = 3;
    colorSlots[cursor] = i % 4;
    sizes[cursor] = 0.14 + rand() * 0.15;
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.74 + 0.06 + rand() * 0.12);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  // 4. 2,200 颗地面旋转星轨银河与雪花光环倒影
  for (let i = 0; i < GROUND_COUNT; i += 1) {
    const ringMode = i < 900;
    const arm = i % 4;
    const rFrac = ringMode ? 0.34 + (i % 6) * 0.13 + (rand() - 0.5) * 0.03 : Math.pow(rand(), 0.62);
    const radius = rFrac * 6.0;
    const angle = ringMode
      ? rand() * Math.PI * 2
      : (arm / 4) * Math.PI * 2 + radius * 1.05 + (rand() - 0.5) * 0.5;

    positions[cursor * 3] = Math.cos(angle) * radius;
    positions[cursor * 3 + 1] = TREE_BASE_Y - 0.16 + (rand() - 0.5) * 0.07;
    positions[cursor * 3 + 2] = Math.sin(angle) * radius;
    writeNebulaPoint(cursor, true);

    kinds[cursor] = 4;
    colorSlots[cursor] = i % 4;
    sizes[cursor] = ringMode ? 0.1 + rand() * 0.085 : 0.075 + rand() * 0.095;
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
/* Phase 1：11.5 圈双股交织丝绸螺旋彗星流光（主金光 + 副粉钻星带）         */
/* ------------------------------------------------------------------ */

function SpiralCometBeam({
  elapsedRef,
  themeId,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
}) {
  const headMainRef = useRef<THREE.Group>(null);
  const headSubRef = useRef<THREE.Group>(null);
  const tubeMainMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const tubeSubMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const sparksRef = useRef<THREE.Points>(null);

  const {
    tubeMainGeo,
    tubeSubGeo,
    curveMain,
    curveSub,
    totalMainIndices,
    totalSubIndices,
    sparkGeo,
    sparkData,
  } = useMemo(() => {
    const turns = 11.5;
    const steps = 340;
    const mainPts: THREE.Vector3[] = [];
    const subPts: THREE.Vector3[] = [];

    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      // 越往树顶微加速收紧，形成极富张力的丝绸旋涡冲顶轨迹
      const angle = Math.pow(u, 0.94) * turns * Math.PI * 2;
      const rBase = THREE.MathUtils.lerp(TREE_BASE_RADIUS * 1.12, 0.04, Math.pow(u, 0.88));
      const y = TREE_BASE_Y + u * (STAR_APEX_Y - TREE_BASE_Y);
      mainPts.push(new THREE.Vector3(Math.cos(angle) * rBase, y, Math.sin(angle) * rBase));
      const subAngle = angle + Math.PI;
      const rSub = rBase * 0.94;
      subPts.push(new THREE.Vector3(Math.cos(subAngle) * rSub, y - 0.06 * (1 - u), Math.sin(subAngle) * rSub));
    }

    const splineMain = new THREE.CatmullRomCurve3(mainPts);
    const splineSub = new THREE.CatmullRomCurve3(subPts);
    const tMain = new THREE.TubeGeometry(splineMain, 380, 0.046, 7, false);
    const tSub = new THREE.TubeGeometry(splineSub, 340, 0.028, 6, false);

    const rand = createSeededRandom(778899);
    const sparkPos = new Float32Array(COMET_SPARK_COUNT * 3);
    const sparkMeta: Array<{ u: number; base: THREE.Vector3; drift: THREE.Vector3 }> = [];
    for (let i = 0; i < COMET_SPARK_COUNT; i += 1) {
      const u = rand();
      const sourceCurve = i % 3 === 0 ? splineSub : splineMain;
      const p = sourceCurve.getPoint(u);
      p.x += (rand() - 0.5) * 0.26;
      p.y += (rand() - 0.5) * 0.22;
      p.z += (rand() - 0.5) * 0.26;
      sparkPos[i * 3] = p.x;
      sparkPos[i * 3 + 1] = p.y;
      sparkPos[i * 3 + 2] = p.z;
      sparkMeta.push({
        u,
        base: p,
        drift: new THREE.Vector3(
          (rand() - 0.5) * 0.65,
          0.25 + rand() * 0.55,
          (rand() - 0.5) * 0.65,
        ),
      });
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));

    return {
      tubeMainGeo: tMain,
      tubeSubGeo: tSub,
      curveMain: splineMain,
      curveSub: splineSub,
      totalMainIndices: tMain.index ? tMain.index.count : 0,
      totalSubIndices: tSub.index ? tSub.index.count : 0,
      sparkGeo: sGeo,
      sparkData: sparkMeta,
    };
  }, []);

  const sparkMat = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: '#FFE5A8',
        size: 0.13,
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
      tubeMainGeo.dispose();
      tubeSubGeo.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    };
  }, [tubeMainGeo, tubeSubGeo, sparkGeo, sparkMat]);

  const headPointMain = useMemo(() => new THREE.Vector3(), []);
  const headPointSub = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const t = elapsedRef.current;
    const theme = TREE_THEMES[themeId];
    const progress = easeInOutCubic(clamp01(t / PHASE1_END));
    const subProgress = clamp01((progress - 0.04) / 0.96);
    const fadeOut =
      t <= PHASE1_END ? 1 : t < PHASE3_END - 0.5 ? 1 - easeOutCubic((t - PHASE1_END) / 2.2) : 0;

    tubeMainGeo.setDrawRange(0, fadeOut > 0.01 ? Math.floor(progress * totalMainIndices) : 0);
    tubeSubGeo.setDrawRange(0, fadeOut > 0.01 ? Math.floor(subProgress * totalSubIndices) : 0);

    if (tubeMainMatRef.current) {
      tubeMainMatRef.current.color.set(theme.ribbonGold).multiplyScalar(1.85);
      tubeMainMatRef.current.opacity = fadeOut * 0.92;
      tubeMainMatRef.current.visible = fadeOut > 0.01;
    }
    if (tubeSubMatRef.current) {
      tubeSubMatRef.current.color.set(theme.ribbonAccent).multiplyScalar(1.65);
      tubeSubMatRef.current.opacity = fadeOut * 0.78;
      tubeSubMatRef.current.visible = fadeOut > 0.01;
    }

    const showHead = t <= PHASE1_END + 0.12;
    if (headMainRef.current) {
      headMainRef.current.visible = showHead;
      if (showHead) {
        curveMain.getPoint(progress, headPointMain);
        headMainRef.current.position.copy(headPointMain);
        headMainRef.current.scale.setScalar(0.88 + Math.sin(t * 20) * 0.16);
      }
    }
    if (headSubRef.current) {
      headSubRef.current.visible = showHead && subProgress > 0.02;
      if (showHead && subProgress > 0.02) {
        curveSub.getPoint(subProgress, headPointSub);
        headSubRef.current.position.copy(headPointSub);
        headSubRef.current.scale.setScalar(0.75 + Math.cos(t * 18) * 0.14);
      }
    }

    if (sparksRef.current) {
      sparksRef.current.visible = fadeOut > 0.01;
      sparkMat.color.set(theme.ribbonAccent).lerp(WARM_WHITE, 0.48).multiplyScalar(1.45);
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
      <mesh geometry={tubeMainGeo}>
        <meshBasicMaterial
          ref={tubeMainMatRef}
          color="#FFE394"
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={tubeSubGeo}>
        <meshBasicMaterial
          ref={tubeSubMatRef}
          color="#FF78C2"
          transparent
          opacity={0.78}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <points ref={sparksRef} geometry={sparkGeo} material={sparkMat} frustumCulled={false} />
      <group ref={headMainRef}>
        <mesh>
          <sphereGeometry args={[0.15, 14, 10]} />
          <meshBasicMaterial color={new THREE.Color('#FFF9E2').multiplyScalar(2.4)} toneMapped={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.32, 14, 10]} />
          <meshBasicMaterial
            color={new THREE.Color('#FF92CA').multiplyScalar(1.5)}
            transparent
            opacity={0.5}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <pointLight color="#FFE39E" intensity={7.5} distance={11} decay={2} />
      </group>
      <group ref={headSubRef}>
        <mesh>
          <sphereGeometry args={[0.1, 12, 8]} />
          <meshBasicMaterial color={new THREE.Color('#FFD2EC').multiplyScalar(2.1)} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Phase 2：珠宝级 20 切面 3D 钻石五角星 + 金丝镂空框 + 36 颗微钻环      */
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
  const starInnerRef = useRef<THREE.Mesh>(null);
  const filigreeRef = useRef<THREE.Mesh>(null);
  const haloSpriteRef = useRef<THREE.Sprite>(null);
  const microDiamondsRef = useRef<THREE.Points>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const sparksRef = useRef<THREE.InstancedMesh>(null);

  const starGeo = useMemo(() => createFaceted3DStarGeometry(0.62, 0.245, 0.21), []);
  const filigreeGeo = useMemo(() => createStarFiligreeFrameGeometry(0.77, 0.305), []);
  const haloTexture = useMemo(createSoftStarHaloTexture, []);

  // 高定珠宝切面材质：高金属度 + 锐利平切面高光，发光强度克制，让 20 个钻石切面棱角分明！
  const starMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFE7A3',
        emissive: '#FFBE55',
        emissiveIntensity: 0.72,
        metalness: 0.88,
        roughness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        flatShading: true,
      }),
    [],
  );

  const filigreeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF0C0').multiplyScalar(1.35),
        transparent: true,
        opacity: 0.85,
        toneMapped: false,
      }),
    [],
  );

  const microDiamondGeo = useMemo(() => {
    const rand = createSeededRandom(551199);
    const count = 36;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const r = 0.78 + rand() * 0.42;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.sin(a) * r;
      pos[i * 3 + 2] = (rand() - 0.5) * 0.35;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return geo;
  }, []);

  const ring1Mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE496').multiplyScalar(1.65),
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
        color: new THREE.Color('#FF88C8').multiplyScalar(1.55),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const sparkGeo = useMemo(() => new THREE.OctahedronGeometry(0.052, 0), []);
  const sparkMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF2C0').multiplyScalar(1.9),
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
      const speed = 2.6 + rand() * 5.4;
      return {
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.cos(phi) * speed * 0.9 + 0.8,
        vz: Math.sin(phi) * Math.sin(theta) * speed,
        life: 0.95 + rand() * 0.95,
        size: 0.55 + rand() * 1.05,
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
      filigreeGeo.dispose();
      haloTexture.dispose();
      starMat.dispose();
      filigreeMat.dispose();
      microDiamondGeo.dispose();
      ring1Mat.dispose();
      ring2Mat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    };
  }, [
    starGeo,
    filigreeGeo,
    haloTexture,
    starMat,
    filigreeMat,
    microDiamondGeo,
    ring1Mat,
    ring2Mat,
    sparkGeo,
    sparkMat,
  ]);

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
    const grow = since < 0.78 ? easeOutBack(since / 0.78) : 1;
    const pulse = 1 + Math.sin(t * 2.2) * 0.04;

    if (starGroupRef.current) {
      starGroupRef.current.visible = true;
      starGroupRef.current.position.y = STAR_APEX_Y + scatter * 0.9;
      // 柔和朝向镜头 + 优雅立体倾角摆动，让 20 个钻石切面在灯光下不断闪耀流动高光！
      const camYaw = Math.atan2(state.camera.position.x, state.camera.position.z);
      starGroupRef.current.rotation.y = camYaw + Math.sin(t * 1.25) * 0.42;
      starGroupRef.current.rotation.x = Math.sin(t * 0.95) * 0.12;
      starGroupRef.current.rotation.z = Math.cos(t * 0.78) * 0.06;
      starGroupRef.current.scale.setScalar(Math.max(0.001, grow * pulse * (1 + scatter * 0.16)));
    }

    if (filigreeRef.current) {
      filigreeRef.current.rotation.z = Math.sin(t * 0.65) * 0.12;
    }
    if (microDiamondsRef.current) {
      microDiamondsRef.current.rotation.z = t * 0.42;
    }
    if (haloSpriteRef.current) {
      const haloScale = 2.35 + Math.sin(t * 2.8) * 0.18;
      haloSpriteRef.current.scale.set(haloScale, haloScale, 1);
    }

    if (ring1Ref.current) {
      const p1 = clamp01(since / 1.18);
      ring1Ref.current.visible = p1 < 1;
      ring1Ref.current.scale.setScalar(0.2 + easeOutCubic(p1) * 5.0);
      ring1Mat.opacity = (1 - easeOutCubic(p1)) * 0.9;
    }
    if (ring2Ref.current) {
      const p2 = clamp01((since - 0.14) / 1.28);
      ring2Ref.current.visible = p2 > 0 && p2 < 1;
      ring2Ref.current.scale.setScalar(0.2 + easeOutCubic(p2) * 5.8);
      ring2Mat.opacity = (1 - easeOutCubic(p2)) * 0.72;
    }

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
        {/* 主 20 切面 3D 钻石星核 */}
        <mesh ref={starInnerRef} geometry={starGeo} material={starMat} />
        {/* 细金丝镂空外星框 */}
        <mesh ref={filigreeRef} geometry={filigreeGeo} material={filigreeMat} />
        {/* 36 颗环绕碎钻微粒 */}
        <points ref={microDiamondsRef} geometry={microDiamondGeo}>
          <pointsMaterial
            color="#FFF5DC"
            size={0.075}
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
        {/* 柔和光学星辉柔光精灵 */}
        <sprite ref={haloSpriteRef}>
          <spriteMaterial
            map={haloTexture}
            transparent
            opacity={0.68}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        {/* 切面轮廓补光：双侧冷暖微光让 20 个切面呈现明暗珠宝立体感 */}
        <pointLight position={[0.7, 0.6, 0.9]} color="#FFF4D6" intensity={4.2} distance={12} decay={2} />
        <pointLight position={[-0.7, -0.3, 0.8]} color="#FF9CD0" intensity={2.4} distance={9} decay={2} />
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
/* 7 层自然垂坠悬链线 3D 珍珠挂链（420 颗珠光珍珠 InstancedMesh）         */
/* ------------------------------------------------------------------ */

function PearlGarlands({
  elapsedRef,
  themeId,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
  scatterRef: React.MutableRefObject<number>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.SphereGeometry(0.036, 9, 7), []);
  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFF6FA',
        emissive: '#FFE0C4',
        emissiveIntensity: 0.34,
        metalness: 0.32,
        roughness: 0.14,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        iridescence: 0.55,
      }),
    [],
  );

  const pearls = useMemo(() => {
    const rand = createSeededRandom(918273);
    const list: Array<{
      treePos: THREE.Vector3;
      nebulaPos: THREE.Vector3;
      birth: number;
      scale: number;
    }> = [];

    const tierHeights = [0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.83];
    for (let tIdx = 0; tIdx < tierHeights.length; tIdx += 1) {
      const hNorm = tierHeights[tIdx];
      const baseY = TREE_BASE_Y + hNorm * TREE_HEIGHT;
      const r = treeEnvelopeRadius(hNorm) * 1.01;
      const scallops = Math.max(5, 11 - tIdx);
      const pearlsPerScallop = 7;

      for (let s = 0; s < scallops; s += 1) {
        const a0 = (s / scallops) * Math.PI * 2 + tIdx * 0.42;
        const a1 = ((s + 1) / scallops) * Math.PI * 2 + tIdx * 0.42;
        for (let k = 0; k < pearlsPerScallop; k += 1) {
          const u = k / pearlsPerScallop;
          const angle = THREE.MathUtils.lerp(a0, a1, u);
          // 经典悬链线垂坠弧度：中间珍珠自然下垂
          const sag = Math.sin(u * Math.PI) * (0.26 * (1 - hNorm * 0.45));
          const radBoost = Math.sin(u * Math.PI) * 0.08;
          const pr = r + radBoost;

          const nebTheta = rand() * Math.PI * 2;
          const nebPhi = Math.acos(2 * rand() - 1);
          const nebR = 5.0 + rand() * 7.5;

          list.push({
            treePos: new THREE.Vector3(Math.cos(angle) * pr, baseY - sag, Math.sin(angle) * pr),
            nebulaPos: new THREE.Vector3(
              Math.sin(nebPhi) * Math.cos(nebTheta) * nebR,
              Math.cos(nebPhi) * nebR * 0.7 + 0.5,
              Math.sin(nebPhi) * Math.sin(nebTheta) * nebR,
            ),
            birth: clamp01((1 - hNorm) * 0.72 + 0.06 + u * 0.04),
            scale: 0.85 + Math.sin(u * Math.PI) * 0.42, // 弧底中央大珍珠，两侧渐小
          });
        }
      }
    }
    return list;
  }, []);

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    const theme = TREE_THEMES[themeId];
    material.emissive.set(theme.ribbonGold);
  }, [themeId, material]);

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
    const spin = t * 0.155;
    const cosS = Math.cos(spin);
    const sinS = Math.sin(spin);

    for (let i = 0; i < pearls.length; i += 1) {
      const it = pearls[i];
      const localGrow = clamp01((p3 - it.birth) / 0.2);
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
        THREE.MathUtils.lerp(it.treePos.y, it.nebulaPos.y, scatterSmooth),
        THREE.MathUtils.lerp(tz, it.nebulaPos.z, scatterSmooth),
      );
      scratchScale.setScalar(easeOutBack(localGrow) * it.scale);
      scratchMat.compose(scratchPos, scratchQuat, scratchScale);
      mesh.setMatrixAt(i, scratchMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, pearls.length]}
      frustumCulled={false}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 多造型高定挂件（切面水晶水滴 + 迷你 3D 小星挂坠 + 金属珠光球）          */
/* ------------------------------------------------------------------ */

function HauteOrnaments({
  elapsedRef,
  themeId,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
  scatterRef: React.MutableRefObject<number>;
}) {
  const dropRef = useRef<THREE.InstancedMesh>(null);
  const miniStarRef = useRef<THREE.InstancedMesh>(null);
  const baubleRef = useRef<THREE.InstancedMesh>(null);

  const dropGeo = useMemo(createTeardropGeometry, []);
  const miniStarGeo = useMemo(() => createFaceted3DStarGeometry(0.11, 0.045, 0.042), []);
  const baubleGeo = useMemo(() => new THREE.IcosahedronGeometry(0.068, 2), []);

  const dropMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        emissive: '#FF9AD0',
        emissiveIntensity: 0.34,
        metalness: 0.78,
        roughness: 0.1,
        clearcoat: 1,
        flatShading: true,
      }),
    [],
  );
  const miniStarMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFF0C2',
        emissive: '#FFD678',
        emissiveIntensity: 0.58,
        metalness: 0.86,
        roughness: 0.12,
        flatShading: true,
      }),
    [],
  );
  const baubleMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        emissive: '#FF8CC6',
        emissiveIntensity: 0.24,
        metalness: 0.85,
        roughness: 0.12,
        clearcoat: 1,
      }),
    [],
  );

  const makeItems = (count: number, seed: number, rBias: number) => {
    const rand = createSeededRandom(seed);
    return Array.from({ length: count }, (_, idx) => {
      const hNorm = 0.07 + (1 - Math.pow(rand(), 0.75)) * 0.86;
      const angle = idx * 2.39996 + (rand() - 0.5) * 0.4;
      const r = treeEnvelopeRadius(hNorm) * (rBias + rand() * 0.16);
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
        scale: 0.72 + rand() * 0.58,
        birth: clamp01((1 - hNorm) * 0.7 + 0.06 + rand() * 0.12),
        colorIdx: idx % 4,
        phase: rand() * Math.PI * 2,
      };
    });
  };

  const drops = useMemo(() => makeItems(TEARDROP_COUNT, 404101, 0.92), []);
  const miniStars = useMemo(() => makeItems(MINISTAR_COUNT, 404202, 0.96), []);
  const baubles = useMemo(() => makeItems(BAUBLE_COUNT, 404303, 0.85), []);

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchEuler = useMemo(() => new THREE.Euler(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);
  const scratchCol = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const theme = TREE_THEMES[themeId];
    dropMat.emissive.set(theme.foliageLight);
    miniStarMat.emissive.set(theme.ribbonGold);
    baubleMat.emissive.set(theme.foliageMid);

    const paint = (mesh: THREE.InstancedMesh | null, list: typeof drops) => {
      if (!mesh) return;
      for (let i = 0; i < list.length; i += 1) {
        scratchCol.set(theme.ornaments[list[i].colorIdx]);
        mesh.setColorAt(i, scratchCol);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    paint(dropRef.current, drops);
    paint(baubleRef.current, baubles);
  }, [themeId, drops, baubles, dropMat, miniStarMat, baubleMat, scratchCol]);

  useEffect(() => {
    return () => {
      dropGeo.dispose();
      miniStarGeo.dispose();
      baubleGeo.dispose();
      dropMat.dispose();
      miniStarMat.dispose();
      baubleMat.dispose();
    };
  }, [dropGeo, miniStarGeo, baubleGeo, dropMat, miniStarMat, baubleMat]);

  useFrame(() => {
    const t = elapsedRef.current;
    const p3 = clamp01((t - PHASE2_END) / (PHASE3_END - PHASE2_END));
    const scatter = scatterRef.current;
    const scatterSmooth = scatter * scatter * (3 - 2 * scatter);
    const spin = t * 0.155;
    const cosS = Math.cos(spin);
    const sinS = Math.sin(spin);

    const updateGroup = (
      mesh: THREE.InstancedMesh | null,
      list: typeof drops,
      spinSelf: boolean,
    ) => {
      if (!mesh) return;
      for (let i = 0; i < list.length; i += 1) {
        const it = list[i];
        const localGrow = clamp01((p3 - it.birth) / 0.22);
        if (localGrow <= 0.001) {
          scratchScale.set(0, 0, 0);
          scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat.identity(), scratchScale);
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
        if (spinSelf) {
          scratchEuler.set(0, t * 0.9 + it.phase, Math.sin(t * 1.4 + it.phase) * 0.15);
          scratchQuat.setFromEuler(scratchEuler);
        } else {
          scratchQuat.identity();
        }
        const pop = easeOutBack(localGrow) * it.scale * (1 + Math.sin(t * 2.1 + it.phase) * 0.05);
        scratchScale.setScalar(pop);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        mesh.setMatrixAt(i, scratchMat);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    updateGroup(dropRef.current, drops, false);
    updateGroup(miniStarRef.current, miniStars, true);
    updateGroup(baubleRef.current, baubles, false);
  });

  return (
    <group>
      <instancedMesh ref={dropRef} args={[dropGeo, dropMat, TEARDROP_COUNT]} frustumCulled={false} />
      <instancedMesh ref={miniStarRef} args={[miniStarGeo, miniStarMat, MINISTAR_COUNT]} frustumCulled={false} />
      <instancedMesh ref={baubleRef} args={[baubleGeo, baubleMat, BAUBLE_COUNT]} frustumCulled={false} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 树底晶莹礼盒剪影 + 稀疏雪晶落入银河涟漪 + 前景电影虚化星尘             */
/* ------------------------------------------------------------------ */

function BaseCrystalGifts({
  elapsedRef,
  themeId,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
  scatterRef: React.MutableRefObject<number>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const gifts = useMemo(
    () => [
      { pos: [1.55, TREE_BASE_Y + 0.08, 1.35] as [number, number, number], size: [0.52, 0.44, 0.52] as [number, number, number], yaw: 0.4 },
      { pos: [-1.72, TREE_BASE_Y + 0.04, 1.05] as [number, number, number], size: [0.42, 0.36, 0.42] as [number, number, number], yaw: -0.35 },
      { pos: [0.65, TREE_BASE_Y + 0.02, -1.85] as [number, number, number], size: [0.46, 0.38, 0.46] as [number, number, number], yaw: 0.9 },
      { pos: [-1.15, TREE_BASE_Y + 0.1, -1.45] as [number, number, number], size: [0.56, 0.48, 0.48] as [number, number, number], yaw: 0.22 },
      { pos: [2.05, TREE_BASE_Y - 0.02, -0.45] as [number, number, number], size: [0.36, 0.3, 0.36] as [number, number, number], yaw: -0.6 },
    ],
    [],
  );

  const theme = TREE_THEMES[themeId];

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    const t = elapsedRef.current;
    const p3 = clamp01((t - PHASE2_END - 0.8) / 1.4);
    const scatter = scatterRef.current;
    const s = easeOutBack(p3) * (1 - scatter * 0.88);
    group.visible = s > 0.02;
    group.scale.setScalar(Math.max(0.001, s));
    group.rotation.y = t * 0.155;
  });

  return (
    <group ref={groupRef}>
      {gifts.map((g, idx) => (
        <group key={`base-gift-${idx}`} position={g.pos} rotation={[0, g.yaw, 0]}>
          <mesh>
            <boxGeometry args={g.size} />
            <meshPhysicalMaterial
              color={idx % 2 === 0 ? theme.foliageLight : theme.foliageMid}
              emissive={theme.foliageMid}
              emissiveIntensity={0.28}
              transparent
              opacity={0.42}
              roughness={0.14}
              metalness={0.2}
              clearcoat={1}
              depthWrite={false}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[g.size[0] * 1.03, g.size[1] * 1.03, 0.055]} />
            <meshBasicMaterial color={theme.ribbonGold} transparent opacity={0.82} toneMapped={false} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.055, g.size[1] * 1.03, g.size[2] * 1.03]} />
            <meshBasicMaterial color={theme.ribbonGold} transparent opacity={0.82} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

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
    grad.addColorStop(0.28, 'rgba(255,232,248,0.42)');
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

function createBokehTexture(): THREE.CanvasTexture {
  const size = 96;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255, 224, 244, 0.35)');
    grad.addColorStop(0.62, 'rgba(255, 198, 232, 0.16)');
    grad.addColorStop(0.84, 'rgba(255, 236, 200, 0.22)');
    grad.addColorStop(1, 'rgba(255, 236, 200, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function TreeAtmosphereBackdrop({ themeId }: { themeId: keyof typeof TREE_THEMES }) {
  const snowRef = useRef<THREE.Points>(null);
  const bgStarsRef = useRef<THREE.Points>(null);
  const bokehRef = useRef<THREE.Points>(null);
  const ripplesRef = useRef<THREE.InstancedMesh>(null);

  const snowTexture = useMemo(createSnowCrystalTexture, []);
  const bokehTexture = useMemo(createBokehTexture, []);
  const rippleGeo = useMemo(() => {
    const g = new THREE.RingGeometry(0.14, 0.19, 24);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const rippleMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#FFB2DC',
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const ripples = useRef(
    Array.from({ length: SNOW_RIPPLE_POOL }, () => ({
      active: false,
      age: 0,
      x: 0,
      z: 0,
    })),
  );
  const rippleCursorRef = useRef(0);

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

  const bokehGeo = useMemo(() => {
    const rand = createSeededRandom(884422);
    const pos = new Float32Array(BOKEH_COUNT * 3);
    for (let i = 0; i < BOKEH_COUNT; i += 1) {
      const a = rand() * Math.PI * 2;
      const r = 5.5 + rand() * 5.2;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = -2.2 + rand() * 6.8;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const { snowGeo, snowSeeds } = useMemo(() => {
    const rand = createSeededRandom(271828);
    const pos = new Float32Array(SNOW_COUNT * 3);
    const seeds = Array.from({ length: SNOW_COUNT }, (_, i) => {
      const x = (rand() - 0.5) * 14;
      const y = TREE_BASE_Y + rand() * 12.5;
      const z = (rand() - 0.5) * 14;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      return {
        x,
        y,
        z,
        speed: 0.42 + rand() * 0.52,
        sway: 0.35 + rand() * 0.55,
        phase: rand() * Math.PI * 2,
      };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { snowGeo: g, snowSeeds: seeds };
  }, []);

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    rippleMat.color.set(TREE_THEMES[themeId].groundColor);
  }, [themeId, rippleMat]);

  useEffect(() => {
    return () => {
      snowTexture.dispose();
      bokehTexture.dispose();
      rippleGeo.dispose();
      rippleMat.dispose();
      bgGeo.dispose();
      bokehGeo.dispose();
      snowGeo.dispose();
    };
  }, [snowTexture, bokehTexture, rippleGeo, rippleMat, bgGeo, bokehGeo, snowGeo]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const safeDt = Math.min(delta, 0.05);
    if (bgStarsRef.current) {
      bgStarsRef.current.rotation.y = t * 0.015;
    }
    if (bokehRef.current) {
      bokehRef.current.rotation.y = -t * 0.03;
    }
    if (snowRef.current) {
      const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_COUNT; i += 1) {
        const s = snowSeeds[i];
        s.y -= s.speed * safeDt;
        const wx = s.x + Math.sin(t * s.sway + s.phase) * 0.4;
        const wz = s.z + Math.cos(t * s.sway * 0.8 + s.phase) * 0.4;
        if (s.y < TREE_BASE_Y - 0.14) {
          // 落在地面银河盘范围内的雪花化作一圈轻盈粉金涟漪
          if (wx * wx + wz * wz < 32) {
            const slot = ripples.current[rippleCursorRef.current];
            rippleCursorRef.current = (rippleCursorRef.current + 1) % SNOW_RIPPLE_POOL;
            slot.active = true;
            slot.age = 0;
            slot.x = wx;
            slot.z = wz;
          }
          s.y = 8.8;
        }
        attr.setXYZ(i, wx, s.y, wz);
      }
      attr.needsUpdate = true;
    }

    if (ripplesRef.current) {
      for (let i = 0; i < SNOW_RIPPLE_POOL; i += 1) {
        const r = ripples.current[i];
        if (!r.active) {
          scratchScale.set(0, 0, 0);
          scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat, scratchScale);
          ripplesRef.current.setMatrixAt(i, scratchMat);
          continue;
        }
        r.age += safeDt;
        if (r.age >= 1.1) {
          r.active = false;
          scratchScale.set(0, 0, 0);
          scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat, scratchScale);
          ripplesRef.current.setMatrixAt(i, scratchMat);
          continue;
        }
        const p = r.age / 1.1;
        const scale = 0.4 + easeOutCubic(p) * 2.4;
        const fade = 1 - p;
        scratchPos.set(r.x, TREE_BASE_Y - 0.14, r.z);
        scratchScale.set(scale * fade, 1, scale * fade);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        ripplesRef.current.setMatrixAt(i, scratchMat);
      }
      ripplesRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const theme = TREE_THEMES[themeId];

  return (
    <group>
      <points ref={bgStarsRef} geometry={bgGeo} frustumCulled={false}>
        <pointsMaterial
          color="#FFF2FB"
          size={0.13}
          transparent
          opacity={0.72}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points ref={bokehRef} geometry={bokehGeo} frustumCulled={false}>
        <pointsMaterial
          map={bokehTexture}
          color={theme.foliageLight}
          size={1.25}
          transparent
          opacity={0.28}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points ref={snowRef} geometry={snowGeo} frustumCulled={false}>
        <pointsMaterial
          map={snowTexture}
          color={theme.foliageTip}
          size={0.34}
          transparent
          opacity={0.62}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <instancedMesh
        ref={ripplesRef}
        args={[rippleGeo, rippleMat, SNOW_RIPPLE_POOL]}
        frustumCulled={false}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 电影导演级运镜引擎：                                                 */
/* - 开场 0–7.4s：四幕变速一镜到底（动态 FOV 62°↔36° + Dutch Roll + 微震）； */
/* - 成型后 7.4s+：高定广告 4 机位丝滑滑轨巡航（全景/仰望/微距珍珠/高空俯瞰）；*/
/* - 星海绽放：超光速俯冲穿入粉金星云正中央（FOV 拉宽 64°）！              */
/* ------------------------------------------------------------------ */

function evalLuxuryCruiseShot(
  shotIndex: number,
  localT: number,
  heroDist: number,
  baseFov: number,
  isPortrait: boolean,
  outPos: THREE.Vector3,
  outTarget: THREE.Vector3,
): { fov: number; roll: number } {
  const s = clamp01(localT);
  const eased = easeInOutCubic(s);

  if (shotIndex === 0) {
    // 机位 A · 黄金英雄全景：从容舒展弧线，完整呈现整树与银河底盘
    const angle = 4.65 + eased * 0.85;
    const r = heroDist + Math.sin(s * Math.PI) * 0.55;
    const y = THREE.MathUtils.lerp(1.15, 1.45, eased);
    outPos.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    outTarget.set(0, 0.48, 0);
    return { fov: baseFov, roll: 0 };
  }

  if (shotIndex === 1) {
    // 机位 B · 极低机位仰望圣殿：贴近地面晶莹礼盒与星轨，大广角仰拍直插星海
    const angle = 5.5 + eased * 0.78;
    const r = heroDist * 0.58;
    const y = THREE.MathUtils.lerp(-2.55, -2.05, eased);
    outPos.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    outTarget.set(0, THREE.MathUtils.lerp(1.55, 2.05, eased), 0);
    return { fov: baseFov + 10, roll: 0.035 * Math.sin(s * Math.PI) };
  }

  if (shotIndex === 2) {
    // 机位 C · 长焦微距横移扫掠珍珠挂链与水晶水滴：36° 长焦贴身掠影
    const angle = 6.28 + eased * 0.92;
    const r = isPortrait ? 5.9 : 4.65;
    const y = THREE.MathUtils.lerp(1.2, -0.55, eased);
    outPos.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    outTarget.set(
      Math.cos(angle + 1.2) * 0.35,
      THREE.MathUtils.lerp(0.95, -0.35, eased),
      Math.sin(angle + 1.2) * 0.35,
    );
    return { fov: 36, roll: -0.042 * Math.sin(s * Math.PI) };
  }

  // 机位 D · 45° 高空俯瞰星河漩涡：优雅升至树顶斜上方，俯视五角星与旋转银河
  const angle = 7.2 + eased * 0.95;
  const r = heroDist * 0.78;
  const y = THREE.MathUtils.lerp(5.85, 6.45, eased);
  outPos.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
  outTarget.set(0, THREE.MathUtils.lerp(0.6, -0.1, eased), 0);
  return { fov: baseFov + 4, roll: 0.025 * Math.sin(s * Math.PI) };
}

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
  const replayToken = useTreeTheaterStore((s) => s.replayToken);
  const setAutoCamera = useTreeTheaterStore((s) => s.setAutoCamera);
  const setPhaseReady = useTreeTheaterStore((s) => s.setPhaseReady);

  const isPortrait = size.width > 0 && size.height > size.width * 1.1;
  const baseFov = isPortrait ? 50 : 44;
  const heroDist = isPortrait ? 14.8 : 11.2;

  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const prevShotPos = useMemo(() => new THREE.Vector3(), []);
  const prevShotTarget = useMemo(() => new THREE.Vector3(), []);
  const nextShotPos = useMemo(() => new THREE.Vector3(), []);
  const nextShotTarget = useMemo(() => new THREE.Vector3(), []);
  const nebulaPos = useMemo(() => new THREE.Vector3(), []);
  const nebulaTarget = useMemo(() => new THREE.Vector3(), []);
  const initializedRef = useRef(false);
  const currentRollRef = useRef(0);
  const currentFovRef = useRef(baseFov);

  // 点击重播时直接切回第 1 幕贴地广角开场机位，像影院预告片重新开播
  useEffect(() => {
    initializedRef.current = false;
  }, [replayToken]);

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const controls = controlsRef.current;
    const scatter = scatterRef.current;

    if (!autoCamera) {
      // 用户手动 360° 操控时，柔和回正 FOV 与滚转角
      if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - baseFov) > 0.08) {
        camera.fov = THREE.MathUtils.damp(camera.fov, baseFov, 5.0, safeDt);
        camera.updateProjectionMatrix();
      }
      currentRollRef.current = THREE.MathUtils.damp(currentRollRef.current, 0, 7.0, safeDt);
      controls?.update();
      return;
    }

    let targetFov = baseFov;
    let targetRoll = 0;
    let followLambda = 6.2;

    if (t < PHASE1_END) {
      // 第 1 幕 (0–2.85s)：贴地 62° 大广角极端仰望 + 带 5° 倾斜角穿越机贴身加速追光
      const rawP = clamp01(t / PHASE1_END);
      // Speed Ramp：前段沉稳蓄势，中后段加速甩尾攀升
      const speedP = 0.28 * rawP + 0.72 * Math.pow(rawP, 1.55);
      const angle = -0.75 + speedP * 3.55;
      const radius = THREE.MathUtils.lerp(isPortrait ? 5.9 : 4.9, isPortrait ? 4.4 : 3.55, easeInOutCubic(rawP));
      const camY = THREE.MathUtils.lerp(-2.95, 3.65, easeInOutCubic(rawP));
      const lookY = THREE.MathUtils.lerp(-1.9, 4.3, Math.pow(rawP, 0.92));

      desiredPos.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius);
      desiredTarget.set(Math.cos(angle + 1.1) * 0.22 * (1 - rawP), lookY, Math.sin(angle + 1.1) * 0.22 * (1 - rawP));
      targetFov = THREE.MathUtils.lerp(62, 46, easeInOutCubic(rawP));
      targetRoll = Math.sin(rawP * Math.PI) * 0.092; // +5.3° FPV 爬升倾斜感
      followLambda = 7.4;
    } else if (t < PHASE2_END) {
      // 第 2 幕 (2.85–4.15s)：急停刹车切入 36° 长焦微距特写 + 0.18s 冲击微震 + 子弹时间掠过 20 切面星
      const p = clamp01((t - PHASE1_END) / (PHASE2_END - PHASE1_END));
      const slowPan = easeOutCubic(p);
      const angle = 2.8 + slowPan * 0.42;
      const radius = THREE.MathUtils.lerp(isPortrait ? 4.4 : 3.55, isPortrait ? 3.9 : 3.15, slowPan);
      const camY = THREE.MathUtils.lerp(3.65, 4.48, slowPan);

      // 撞击树顶刹那的 0.22s 电影冲击微震（高频衰减）
      const sinceImpact = t - PHASE1_END;
      const shakeAmp = sinceImpact < 0.26 ? Math.exp(-sinceImpact * 14.0) * 0.095 : 0;
      const shakeX = Math.sin(sinceImpact * 78.0) * shakeAmp;
      const shakeY = Math.cos(sinceImpact * 92.0) * shakeAmp * 0.7;

      desiredPos.set(
        Math.cos(angle) * radius + shakeX,
        camY + shakeY,
        Math.sin(angle) * radius,
      );
      // 三分法微偏轴构图，突出钻石星右侧高光切面与放射火花
      desiredTarget.set(0.14 * (1 - p * 0.5), 4.32, 0);
      targetFov = 36;
      targetRoll = 0.015 * (1 - slowPan);
      followLambda = 8.6;
    } else if (t < PHASE3_FLYBY_END) {
      // 第 3 幕前半 (4.15–5.55s)：顺着瀑布点亮的枝桠，贴身斜下俯冲掠过珍珠挂链与水晶水滴！
      const p = easeInOutCubic((t - PHASE2_END) / (PHASE3_FLYBY_END - PHASE2_END));
      const angle = 3.22 + p * 0.95;
      const radius = THREE.MathUtils.lerp(isPortrait ? 3.9 : 3.15, isPortrait ? 5.4 : 4.35, p);
      const camY = THREE.MathUtils.lerp(4.48, 0.22, p);
      const lookY = THREE.MathUtils.lerp(4.32, 0.05, p);

      desiredPos.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius);
      desiredTarget.set(
        Math.cos(angle + 1.3) * 0.42 * Math.sin(p * Math.PI),
        lookY,
        Math.sin(angle + 1.3) * 0.42 * Math.sin(p * Math.PI),
      );
      targetFov = THREE.MathUtils.lerp(36, 42, p);
      targetRoll = -0.078 * Math.sin(p * Math.PI); // -4.5° 贴枝俯冲滑翔倾角
      followLambda = 6.4;
    } else if (t < PHASE3_END) {
      // 第 3 幕后半 (5.55–7.4s)：希区柯克式摇臂大拉远 + 焦段舒展，宏大定格整棵 26,000 粒子高定圣诞树！
      const p = easeInOutCubic((t - PHASE3_FLYBY_END) / (PHASE3_END - PHASE3_FLYBY_END));
      const angle = 4.17 + p * 0.48;
      const radius = THREE.MathUtils.lerp(isPortrait ? 5.4 : 4.35, heroDist, p);
      const camY = THREE.MathUtils.lerp(0.22, 1.15, p);
      const lookY = THREE.MathUtils.lerp(0.05, 0.48, p);

      desiredPos.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius);
      desiredTarget.set(0, lookY, 0);
      targetFov = THREE.MathUtils.lerp(42, baseFov, p);
      targetRoll = 0;
      followLambda = 5.4;
    } else {
      // 成型后 7.4s+：高定珠宝广告 4 机位丝滑滑轨循环巡航（每 7 秒柔和过渡切换一幕）
      const cruiseT = t - PHASE3_END;
      const shotDuration = 7.0;
      const blendDuration = 1.65;
      const totalIdx = Math.floor(cruiseT / shotDuration);
      const shotIdx = totalIdx % 4;
      const shotElapsed = cruiseT - totalIdx * shotDuration;
      const shotNorm = shotElapsed / shotDuration;

      const cur = evalLuxuryCruiseShot(
        shotIdx,
        shotNorm,
        heroDist,
        baseFov,
        isPortrait,
        desiredPos,
        desiredTarget,
      );
      targetFov = cur.fov;
      targetRoll = cur.roll;

      // 机位切换前 1.65 秒无缝三次方交叉混合，彻底杜绝跳切
      if (totalIdx > 0 && shotElapsed < blendDuration) {
        const prevIdx = (shotIdx + 3) % 4;
        const prev = evalLuxuryCruiseShot(
          prevIdx,
          1,
          heroDist,
          baseFov,
          isPortrait,
          prevShotPos,
          prevShotTarget,
        );
        const w = easeInOutCubic(shotElapsed / blendDuration);
        desiredPos.lerpVectors(prevShotPos, desiredPos, w);
        desiredTarget.lerpVectors(prevShotTarget, desiredTarget, w);
        targetFov = THREE.MathUtils.lerp(prev.fov, cur.fov, w);
        targetRoll = THREE.MathUtils.lerp(prev.roll, cur.roll, w);
      }

      // 极轻微电影手持呼吸飘移（有机感、非机械死板）
      desiredPos.x += Math.sin(cruiseT * 0.65) * 0.14;
      desiredPos.y += Math.cos(cruiseT * 0.52) * 0.1;

      // 星海绽放专属超光速穿越俯冲运镜：主动冲入粉金银河星海正中央！
      if (scatter > 0.005) {
        const scatterEase = scatter * scatter * (3 - 2 * scatter);
        const nebAngle = 4.65 + cruiseT * 0.26;
        const nebR = heroDist * 0.34;
        nebulaPos.set(
          Math.cos(nebAngle) * nebR,
          0.65 + Math.sin(cruiseT * 0.45) * 1.1,
          Math.sin(nebAngle) * nebR,
        );
        nebulaTarget.set(
          Math.cos(nebAngle + 1.4) * 1.8,
          0.55 + Math.cos(cruiseT * 0.35) * 0.4,
          Math.sin(nebAngle + 1.4) * 1.8,
        );
        desiredPos.lerp(nebulaPos, scatterEase);
        desiredTarget.lerp(nebulaTarget, scatterEase);
        targetFov = THREE.MathUtils.lerp(targetFov, 64, scatterEase);
        targetRoll = THREE.MathUtils.lerp(targetRoll, Math.sin(cruiseT * 0.42) * 0.085, scatterEase);
      }

      followLambda = 4.2;
    }

    if (!initializedRef.current) {
      initializedRef.current = true;
      camera.position.copy(desiredPos);
      currentFovRef.current = targetFov;
      currentRollRef.current = targetRoll;
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
      if (controls) {
        controls.target.copy(desiredTarget);
        controls.update();
      } else {
        camera.lookAt(desiredTarget);
      }
      camera.rotateZ(currentRollRef.current);
      return;
    }

    const alpha = 1 - Math.exp(-followLambda * safeDt);
    camera.position.lerp(desiredPos, alpha);
    currentFovRef.current = THREE.MathUtils.damp(currentFovRef.current, targetFov, 4.6, safeDt);
    currentRollRef.current = THREE.MathUtils.damp(currentRollRef.current, targetRoll, 4.8, safeDt);

    if (camera instanceof THREE.PerspectiveCamera) {
      if (Math.abs(camera.fov - currentFovRef.current) > 0.04) {
        camera.fov = currentFovRef.current;
        camera.updateProjectionMatrix();
      }
    }

    if (controls) {
      controls.target.lerp(desiredTarget, alpha);
      controls.update();
    } else {
      camera.lookAt(desiredTarget);
    }

    // 在 lookAt 之后施加轻微电影倾斜角（Dutch Roll）
    if (Math.abs(currentRollRef.current) > 0.0005) {
      camera.rotateZ(currentRollRef.current);
    }

    // 保留 nextShot 暂存变量供编译器静态使用检查
    void nextShotPos;
    void nextShotTarget;
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.055}
      rotateSpeed={0.75}
      minDistance={3.4}
      maxDistance={22}
      minPolarAngle={0.18}
      maxPolarAngle={Math.PI * 0.72}
      onStart={() => {
        if (useTreeTheaterStore.getState().autoCamera) {
          setAutoCamera(false);
        }
        // 用户提前接管操控时，立刻解除开场遮幅黑边并展示底部胶囊
        if (!useTreeTheaterStore.getState().phaseReady) {
          setPhaseReady(true);
        }
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 主舞台组件（挂载于共享单 WebGL Canvas 内，不重复创建 EffectComposer）   */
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
    gl.toneMappingExposure = 1.04;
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
    <group>
      <ambientLight intensity={0.48} color="#FFD8EE" />
      <directionalLight position={[8, 12, 10]} intensity={1.35} color="#FFF4FA" />
      <directionalLight position={[-8, 6, -6]} intensity={0.65} color="#FFE4A8" />
      <pointLight position={[-6, 2, -6]} intensity={2.4} color={theme.foliageMid} distance={22} />

      <TreeAtmosphereBackdrop themeId={themeId} />
      <SpiralCometBeam elapsedRef={elapsedRef} themeId={themeId} />
      <points geometry={particleGeo} material={particleMat} frustumCulled={false} />
      <PearlGarlands elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <HauteOrnaments elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <BaseCrystalGifts elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <ApexStarBurst elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <CinematicTreeCamera elapsedRef={elapsedRef} scatterRef={scatterRef} />
    </group>
  );
}
