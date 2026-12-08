/**
 * 全屏沉浸式代码粒子圣诞树剧场（spec §1.2 / §4）。
 *
 * - 纯 HTML5 Canvas 2D / 3D 透视投影粒子舞台（移动端 60fps 丝滑无 WebGL 上下文争抢）；
 * - 无任何拍立得/照片/杂乱卡片，呈现 100% 纯净光影艺术：
 *   1. Phase 1 (0.00–1.85s)：底部光束螺旋冲顶，5 圈紧致螺旋留存星尘光带；
 *   2. Phase 2 (1.85–2.55s)：顶星五角星绽放 + 金色冲击光环 + 40+ 颗金色火花飞溅；
 *   3. Phase 3 (2.55–4.85s)：3,200 颗粒子从树顶层层绽放至底部（松针 / 双螺旋金丝带 / 宝石彩灯 / 雪地倒影 / 六角冰晶雪花）；
 *   4. Phase 4 (>= 4.85s)：单指/鼠标 360° 拖拽旋转 + 轻触树身触发上行金色涟漪、星铃和弦与极简单行圣诞祝福。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  playStarSparkleChime,
  playTreeGrowthSequenceSound,
  stopTreeChime,
  unlockTreeAudio,
} from '../audio/treeChime';
import { giftConfig } from '../config/giftConfig';
import { useIslandStore } from '../state/useIslandStore';

export type TreeThemeId = 'emerald' | 'sapphire' | 'sakura';

interface TreeThemePalette {
  id: TreeThemeId;
  label: string;
  swatch: [string, string];
  accentCss: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  nebulaCore: string;
  nebulaMid: string;
  beamCore: string;
  beamTrail: string;
  starOuter: string;
  starInner: string;
  starBevelDark: string;
  starGlow: string;
  foliage: [string, string, string, string];
  garland: [string, string];
  fairy: [string, string, string, string];
  groundGlow: string;
  rippleGold: string;
}

const TREE_THEMES: Record<TreeThemeId, TreeThemePalette> = {
  emerald: {
    id: 'emerald',
    label: '翡翠金',
    swatch: ['#34E89E', '#FFD875'],
    accentCss: '#4FFFB0',
    skyTop: '#030712',
    skyMid: '#061523',
    skyBottom: '#040A14',
    nebulaCore: 'rgba(38, 196, 148, 0.16)',
    nebulaMid: 'rgba(255, 214, 118, 0.07)',
    beamCore: '#FFF5C0',
    beamTrail: '#4FFFB0',
    starOuter: '#FFD466',
    starInner: '#FFF8DE',
    starBevelDark: '#D99326',
    starGlow: '#FFE18C',
    foliage: ['#0C4B38', '#178A62', '#33C98D', '#8EFFD4'],
    garland: ['#FFE28A', '#FFF4CE'],
    fairy: ['#FF6F91', '#67E8F9', '#FFD166', '#A7F3D0'],
    groundGlow: '#82F7C8',
    rippleGold: '#FFE394',
  },
  sapphire: {
    id: 'sapphire',
    label: '琉璃蓝',
    swatch: ['#5CC8FF', '#EEF7FF'],
    accentCss: '#7DE2FF',
    skyTop: '#020614',
    skyMid: '#091A3B',
    skyBottom: '#040A1A',
    nebulaCore: 'rgba(72, 168, 255, 0.18)',
    nebulaMid: 'rgba(186, 232, 255, 0.08)',
    beamCore: '#F4FBFF',
    beamTrail: '#6CD4FF',
    starOuter: '#E5F4FF',
    starInner: '#FFFFFF',
    starBevelDark: '#8ABCEB',
    starGlow: '#BFE7FF',
    foliage: ['#123E73', '#2374C4', '#56B9FF', '#C2F0FF'],
    garland: ['#D6EEFF', '#FFFFFF'],
    fairy: ['#72F5FF', '#B8A8FF', '#FFFFFF', '#FFE8A3'],
    groundGlow: '#84D8FF',
    rippleGold: '#D8F2FF',
  },
  sakura: {
    id: 'sakura',
    label: '樱花粉金',
    swatch: ['#FF88BE', '#FFE29E'],
    accentCss: '#FF9CD0',
    skyTop: '#0A0412',
    skyMid: '#1C0D2D',
    skyBottom: '#090410',
    nebulaCore: 'rgba(255, 130, 190, 0.17)',
    nebulaMid: 'rgba(255, 214, 152, 0.08)',
    beamCore: '#FFF1E3',
    beamTrail: '#FF8BC2',
    starOuter: '#FFE09B',
    starInner: '#FFF6EB',
    starBevelDark: '#D98E5C',
    starGlow: '#FFD6A8',
    foliage: ['#732856', '#BD4C88', '#F687BD', '#FFD1E6'],
    garland: ['#FFE0A8', '#FFF2DF'],
    fairy: ['#FFD296', '#FF84B7', '#C9A8FF', '#FFF6EE'],
    groundGlow: '#FFB8D9',
    rippleGold: '#FFE3B3',
  },
};

const THEME_ORDER: readonly TreeThemeId[] = ['emerald', 'sapphire', 'sakura'];

/* ------------------------------------------------------------------ */
/* 粒子规模与三阶段编排时间轴                                           */
/* ------------------------------------------------------------------ */

const FOLIAGE_COUNT = 2300;
const GARLAND_COUNT = 640;
const FAIRY_COUNT = 260;
const TOTAL_TREE_PARTICLES = FOLIAGE_COUNT + GARLAND_COUNT + FAIRY_COUNT; // 3200 (2800..3600)

const PHASE1_END = 1.85;
const PHASE2_END = 2.55;
const PHASE3_END = 4.85;

const TREE_BASE_Y = -0.96;
const TREE_APEX_Y = 1.02;
const TREE_HEIGHT = TREE_APEX_Y - TREE_BASE_Y;
const STAR_APEX_Y = 1.11;
const TREE_BASE_RADIUS = 0.92;
const TREE_TIERS = 8;
const CAMERA_PITCH = 0.145;
const CAMERA_DISTANCE = 4.65;

const BG_STAR_COUNT = 115;
const TRAIL_SPARK_COUNT = 175;
const APEX_BURST_COUNT = 44;
const GROUND_SPARK_COUNT = 135;
const SNOWFLAKE_COUNT = 36;

type ParticleKind = 0 | 1 | 2; // 0: foliage, 1: garland, 2: fairy light

interface TreeParticle {
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  hNorm: number;
  colorIndex: number;
  size: number;
  phase: number;
  twinkleSpeed: number;
  birth: number;
  swirlAngle: number;
}

interface BgStar {
  xFrac: number;
  yFrac: number;
  size: number;
  phase: number;
  speed: number;
  hasFlare: boolean;
}

interface TrailSpark {
  u: number;
  theta: number;
  baseRadius: number;
  baseY: number;
  driftX: number;
  driftY: number;
  driftZ: number;
  size: number;
  phase: number;
  useTrailColor: boolean;
}

interface ApexBurstSpark {
  vx: number;
  vy: number;
  vz: number;
  size: number;
  phase: number;
  life: number;
}

interface GroundSpark {
  x: number;
  z: number;
  radiusFrac: number;
  size: number;
  phase: number;
}

interface ForegroundSnowflake {
  xFrac: number;
  yFrac: number;
  zDepth: number;
  fallSpeed: number;
  swayAmp: number;
  swayFreq: number;
  rotSpeed: number;
  size: number;
  phase: number;
  variant: number;
}

interface ThemeSpriteCache {
  foliage: HTMLCanvasElement[];
  garland: HTMLCanvasElement[];
  fairy: HTMLCanvasElement[];
  beamCore: HTMLCanvasElement;
  beamTrail: HTMLCanvasElement;
  rippleGold: HTMLCanvasElement;
  groundGlow: HTMLCanvasElement;
  starFlare: HTMLCanvasElement;
  snowflakes: HTMLCanvasElement[];
}

/* ------------------------------------------------------------------ */
/* 确定性随机与缓动函数                                                 */
/* ------------------------------------------------------------------ */

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

function easeInOutQuad(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* ------------------------------------------------------------------ */
/* 离线光斑与六角雪花精灵纹理（零 shadowBlur 高帧率保障）               */
/* ------------------------------------------------------------------ */

function createGlowSprite(
  hexColor: string,
  coreBrightness: number,
  haloSpread: number,
  includeCrossFlare = false,
): HTMLCanvasElement {
  const size = 64;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return canvas;
  }

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(255, 255, 255, ${coreBrightness})`);
  grad.addColorStop(0.18, hexToRgba(hexColor, 0.92));
  grad.addColorStop(haloSpread, hexToRgba(hexColor, 0.36));
  grad.addColorStop(1, hexToRgba(hexColor, 0));

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (includeCrossFlare) {
    ctx.save();
    ctx.translate(half, half);
    for (let axis = 0; axis < 2; axis += 1) {
      const flare = ctx.createLinearGradient(-half, 0, half, 0);
      flare.addColorStop(0, hexToRgba(hexColor, 0));
      flare.addColorStop(0.5, 'rgba(255, 255, 255, 0.85)');
      flare.addColorStop(1, hexToRgba(hexColor, 0));
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.ellipse(0, 0, half * 0.92, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  }

  return canvas;
}

function createSnowflakeSprite(variant: number): HTMLCanvasElement {
  const size = 64;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return canvas;
  }

  const halo = ctx.createRadialGradient(half, half, 1, half, half, half * 0.72);
  halo.addColorStop(0, 'rgba(226, 245, 255, 0.42)');
  halo.addColorStop(1, 'rgba(226, 245, 255, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(half, half);
  ctx.strokeStyle = 'rgba(244, 250, 255, 0.95)';
  ctx.lineCap = 'round';
  ctx.lineWidth = variant === 1 ? 1.8 : 1.5;

  const armLen = 22;
  for (let arm = 0; arm < 6; arm += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -armLen);

    // 外分支
    ctx.moveTo(0, -armLen * 0.62);
    ctx.lineTo(armLen * 0.28, -armLen * 0.86);
    ctx.moveTo(0, -armLen * 0.62);
    ctx.lineTo(-armLen * 0.28, -armLen * 0.86);

    // 内分支
    if (variant !== 2) {
      ctx.moveTo(0, -armLen * 0.34);
      ctx.lineTo(armLen * 0.2, -armLen * 0.5);
      ctx.moveTo(0, -armLen * 0.34);
      ctx.lineTo(-armLen * 0.2, -armLen * 0.5);
    }
    ctx.stroke();
  }

  if (variant === 0) {
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const hx = Math.cos(a) * 5.2;
      const hy = Math.sin(a) * 5.2;
      if (i === 0) {
        ctx.moveTo(hx, hy);
      } else {
        ctx.lineTo(hx, hy);
      }
    }
    ctx.closePath();
    ctx.stroke();
  }

  ctx.restore();
  return canvas;
}

function buildThemeSprites(theme: TreeThemePalette): ThemeSpriteCache {
  return {
    foliage: theme.foliage.map((c, idx) =>
      createGlowSprite(c, idx >= 2 ? 0.85 : 0.62, 0.44 + idx * 0.04, false),
    ),
    garland: theme.garland.map((c) => createGlowSprite(c, 0.96, 0.52, false)),
    fairy: theme.fairy.map((c) => createGlowSprite(c, 0.98, 0.56, true)),
    beamCore: createGlowSprite(theme.beamCore, 1.0, 0.55, true),
    beamTrail: createGlowSprite(theme.beamTrail, 0.9, 0.58, false),
    rippleGold: createGlowSprite(theme.rippleGold, 0.95, 0.55, true),
    groundGlow: createGlowSprite(theme.groundGlow, 0.65, 0.48, false),
    starFlare: createGlowSprite(theme.starInner, 1.0, 0.52, true),
    snowflakes: [0, 1, 2].map((v) => createSnowflakeSprite(v)),
  };
}

/* ------------------------------------------------------------------ */
/* 树形粒子、光束轨迹与雪花数据构造                                      */
/* ------------------------------------------------------------------ */

function treeEnvelopeRadius(hNorm: number): number {
  return 0.04 + TREE_BASE_RADIUS * Math.pow(1 - hNorm, 0.86);
}

function treeBoughRadius(hNorm: number, angle: number): number {
  const env = treeEnvelopeRadius(hNorm);
  const tierPos = (1 - hNorm) * TREE_TIERS;
  const tierIdx = Math.floor(tierPos);
  const tierFrac = tierPos - tierIdx;
  const tierFlare = 0.7 + 0.34 * Math.pow(tierFrac, 0.72);
  const boughLobe = 0.86 + 0.16 * Math.cos(angle * 7 + tierIdx * 1.37);
  return Math.min(TREE_BASE_RADIUS * 1.04, env * tierFlare * boughLobe);
}

function createSceneData() {
  const rand = createSeededRandom(20261225);
  const particles: TreeParticle[] = [];

  // 1. 2,300 颗分层松针树叶粒子
  for (let i = 0; i < FOLIAGE_COUNT; i += 1) {
    // 底部宽大处稍密，保持整棵树体量均匀丰满
    const hNorm = clamp01(1 - Math.pow(rand(), 0.74));
    const angle = rand() * Math.PI * 2;
    const contourR = treeBoughRadius(hNorm, angle);
    const radialFill = 0.28 + 0.72 * Math.pow(rand(), 0.52);
    const radius = contourR * radialFill;
    const droop = radialFill * 0.055 * (1 - hNorm * 0.45);
    const yJitter = (rand() - 0.5) * 0.055;
    const y = Math.max(TREE_BASE_Y, TREE_BASE_Y + hNorm * TREE_HEIGHT - droop + yJitter);

    const colorIndex =
      radialFill < 0.52 ? 0 : radialFill < 0.76 ? 1 : radialFill < 0.92 ? 2 : 3;
    const dropNorm = 1 - hNorm;
    const lobeBias = (0.5 + 0.5 * Math.sin(angle * 3)) * 0.07;

    particles.push({
      kind: 0,
      x: Math.cos(angle) * radius,
      y,
      z: Math.sin(angle) * radius,
      hNorm,
      colorIndex,
      size: 0.025 + rand() * 0.022 + (colorIndex === 3 ? 0.005 : 0),
      phase: rand() * Math.PI * 2,
      twinkleSpeed: 1.5 + rand() * 1.6,
      birth: clamp01(dropNorm * 0.7 + lobeBias),
      swirlAngle: angle + (rand() - 0.5) * 0.8,
    });
  }

  // 2. 640 颗双螺旋暖金星光丝带粒子
  const perStrand = GARLAND_COUNT / 2;
  for (let i = 0; i < GARLAND_COUNT; i += 1) {
    const strand = i < perStrand ? 0 : 1;
    const idxInStrand = strand === 0 ? i : i - perStrand;
    const u = idxInStrand / Math.max(1, perStrand - 1);
    const hNorm = 0.02 + u * 0.95;
    const turns = 5.4;
    const angle = u * turns * Math.PI * 2 + strand * Math.PI + (rand() - 0.5) * 0.09;
    const env = treeEnvelopeRadius(hNorm) * 1.035 + 0.022;
    const sag = -0.018 * Math.abs(Math.sin(angle * 3.5));
    const radialJitter = (rand() - 0.5) * 0.026;
    const r = Math.max(0.02, env + radialJitter);
    const y = Math.max(TREE_BASE_Y, TREE_BASE_Y + hNorm * TREE_HEIGHT + sag + (rand() - 0.5) * 0.02);

    particles.push({
      kind: 1,
      x: Math.cos(angle) * r,
      y,
      z: Math.sin(angle) * r,
      hNorm,
      colorIndex: i % 3 === 0 ? 1 : 0,
      size: 0.028 + rand() * 0.02,
      phase: rand() * Math.PI * 2,
      twinkleSpeed: 2.2 + rand() * 1.8,
      birth: clamp01((1 - hNorm) * 0.72),
      swirlAngle: angle,
    });
  }

  // 3. 260 颗宝石色闪烁彩灯粒子
  for (let i = 0; i < FAIRY_COUNT; i += 1) {
    const hNorm = 0.04 + (i / FAIRY_COUNT) * 0.91 + (rand() - 0.5) * 0.025;
    const clampedH = clamp01(hNorm);
    const angle = rand() * Math.PI * 2;
    const r = treeBoughRadius(clampedH, angle) * (0.86 + rand() * 0.18);
    const y = Math.max(TREE_BASE_Y, TREE_BASE_Y + clampedH * TREE_HEIGHT + (rand() - 0.5) * 0.04);

    particles.push({
      kind: 2,
      x: Math.cos(angle) * r,
      y,
      z: Math.sin(angle) * r,
      hNorm: clampedH,
      colorIndex: i % 4,
      size: 0.036 + rand() * 0.022,
      phase: rand() * Math.PI * 2,
      twinkleSpeed: 2.6 + rand() * 2.4,
      birth: clamp01((1 - clampedH) * 0.7 + 0.04),
      swirlAngle: angle,
    });
  }

  // 背景繁星
  const bgStars: BgStar[] = Array.from({ length: BG_STAR_COUNT }, (_, idx) => ({
    xFrac: rand(),
    yFrac: rand() * 0.88,
    size: 0.7 + rand() * 1.9,
    phase: rand() * Math.PI * 2,
    speed: 0.9 + rand() * 2.2,
    hasFlare: idx % 7 === 0,
  }));

  // Phase 1 螺旋光束星尘拖尾
  const trailSparks: TrailSpark[] = Array.from({ length: TRAIL_SPARK_COUNT }, (_, idx) => {
    const u = idx / Math.max(1, TRAIL_SPARK_COUNT - 1);
    const theta = u * 5 * Math.PI * 2 + (rand() - 0.5) * 0.24;
    const baseRadius = treeEnvelopeRadius(u) * 1.03 + (rand() - 0.5) * 0.05;
    const baseY = TREE_BASE_Y + u * (STAR_APEX_Y - TREE_BASE_Y);
    const radialOut = 0.04 + rand() * 0.14;
    return {
      u,
      theta,
      baseRadius,
      baseY,
      driftX: Math.cos(theta) * radialOut + (rand() - 0.5) * 0.06,
      driftY: 0.04 + rand() * 0.14,
      driftZ: Math.sin(theta) * radialOut + (rand() - 0.5) * 0.06,
      size: 0.022 + rand() * 0.024,
      phase: rand() * Math.PI * 2,
      useTrailColor: idx % 3 !== 0,
    };
  });

  // Phase 2 顶星绽放 44 颗金色飞溅火花
  const apexBursts: ApexBurstSpark[] = Array.from({ length: APEX_BURST_COUNT }, (_, idx) => {
    const phi = Math.acos(1 - (2 * (idx + 0.5)) / APEX_BURST_COUNT);
    const theta = Math.PI * (1 + Math.sqrt(5)) * idx + (rand() - 0.5) * 0.2;
    const speed = 0.65 + rand() * 0.95;
    return {
      vx: Math.sin(phi) * Math.cos(theta) * speed,
      vy: Math.cos(phi) * speed * 0.8 + 0.16,
      vz: Math.sin(phi) * Math.sin(theta) * speed,
      size: 0.026 + rand() * 0.024,
      phase: rand() * Math.PI * 2,
      life: 0.85 + rand() * 0.45,
    };
  });

  // 树底雪面星砂倒影
  const groundSparks: GroundSpark[] = Array.from({ length: GROUND_SPARK_COUNT }, () => {
    const angle = rand() * Math.PI * 2;
    const radiusFrac = Math.pow(rand(), 0.65);
    const r = radiusFrac * (TREE_BASE_RADIUS * 1.24);
    return {
      x: Math.cos(angle) * r,
      z: Math.sin(angle) * r,
      radiusFrac,
      size: 0.016 + rand() * 0.022,
      phase: rand() * Math.PI * 2,
    };
  });

  // 前景六角冰晶雪花
  const snowflakes: ForegroundSnowflake[] = Array.from({ length: SNOWFLAKE_COUNT }, (_, idx) => ({
    xFrac: rand(),
    yFrac: rand(),
    zDepth: 0.45 + rand() * 0.75,
    fallSpeed: 0.028 + rand() * 0.042,
    swayAmp: 8 + rand() * 18,
    swayFreq: 0.5 + rand() * 0.9,
    rotSpeed: (rand() - 0.5) * 0.7,
    size: 7 + rand() * 11,
    phase: rand() * Math.PI * 2,
    variant: idx % 3,
  }));

  return {
    particles,
    bgStars,
    trailSparks,
    apexBursts,
    groundSparks,
    snowflakes,
  };
}

/* ------------------------------------------------------------------ */
/* 五角星顶星几何绘制                                                   */
/* ------------------------------------------------------------------ */

function drawFacetedFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  rotation: number,
  alpha: number,
  theme: TreeThemePalette,
  flareSprite: HTMLCanvasElement,
): void {
  if (alpha <= 0.01 || outerR <= 0.5) {
    return;
  }

  ctx.save();
  ctx.translate(cx, cy);

  // 柔和发光光晕 + 四芒星芒
  const prevComp = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, alpha * 0.92);
  const haloSize = outerR * 5.2;
  ctx.drawImage(flareSprite, -haloSize * 0.5, -haloSize * 0.5, haloSize, haloSize);

  // 8 条纤细放射星芒
  ctx.rotate(rotation * 0.35);
  for (let ray = 0; ray < 4; ray += 1) {
    const rayLen = ray % 2 === 0 ? outerR * 2.45 : outerR * 1.55;
    const grad = ctx.createLinearGradient(-rayLen, 0, rayLen, 0);
    grad.addColorStop(0, hexToRgba(theme.starGlow, 0));
    grad.addColorStop(0.5, `rgba(255, 252, 236, ${alpha * 0.9})`);
    grad.addColorStop(1, hexToRgba(theme.starGlow, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rayLen, Math.max(0.8, outerR * 0.065), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(Math.PI / 4);
  }
  ctx.restore();

  // 立体十瓣折面五角星实体
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.globalCompositeOperation = prevComp;
  ctx.globalAlpha = alpha;

  const innerR = outerR * 0.43;
  const vertices: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    vertices.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }

  for (let i = 0; i < 10; i += 1) {
    const curr = vertices[i];
    const next = vertices[(i + 1) % 10];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(curr.x, curr.y);
    ctx.lineTo(next.x, next.y);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? theme.starOuter : theme.starBevelDark;
    ctx.fill();
  }

  // 内层高亮五角星芯
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = (i % 2 === 0 ? outerR : innerR) * 0.56;
    const vx = Math.cos(a) * r;
    const vy = Math.sin(a) * r;
    if (i === 0) {
      ctx.moveTo(vx, vy);
    } else {
      ctx.lineTo(vx, vy);
    }
  }
  ctx.closePath();
  ctx.fillStyle = theme.starInner;
  ctx.fill();

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 主组件                                                              */
/* ------------------------------------------------------------------ */

export default function ChristmasTreeScene() {
  const exitScene = useIslandStore((state) => state.exitScene);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [themeId, setThemeId] = useState<TreeThemeId>('emerald');
  const [muted, setMuted] = useState(false);
  const [activeWish, setActiveWish] = useState<(typeof giftConfig.treeQuotes)[number] | null>(null);
  const [phaseReady, setPhaseReady] = useState(false);

  const themeRef = useRef<TreeThemePalette>(TREE_THEMES.emerald);
  const mutedRef = useRef(muted);
  const phaseReadyRef = useRef(false);

  // 动画时钟与交互可变量全部存于 ref，维持零重渲染 60fps
  const elapsedRef = useRef(0);
  const yawRef = useRef(0.35);
  const yawVelocityRef = useRef(0);
  const draggingRef = useRef(false);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragStartXRef = useRef(0);
  const dragLastXRef = useRef(0);
  const dragDistanceRef = useRef(0);

  // 轻触树身上行金色涟漪状态
  const rippleProgressRef = useRef(-1);
  const wishTimerRef = useRef<number | null>(null);

  const sceneData = useMemo(createSceneData, []);

  // 离屏精灵图缓存（主题切换时惰性生成一次）
  const spriteMapRef = useRef<Partial<Record<TreeThemeId, ThemeSpriteCache>>>({});

  const getThemeSprites = useCallback((palette: TreeThemePalette): ThemeSpriteCache => {
    const cached = spriteMapRef.current[palette.id];
    if (cached) {
      return cached;
    }
    const created = buildThemeSprites(palette);
    spriteMapRef.current[palette.id] = created;
    return created;
  }, []);

  useEffect(() => {
    themeRef.current = TREE_THEMES[themeId];
  }, [themeId]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // 首次入场即启动 Phase 1 -> 2 -> 3 生长动画与三阶段同步音效
  useEffect(() => {
    elapsedRef.current = 0;
    phaseReadyRef.current = false;
    setPhaseReady(false);
    playTreeGrowthSequenceSound(mutedRef.current);

    return () => {
      stopTreeChime();
      if (wishTimerRef.current !== null) {
        window.clearTimeout(wishTimerRef.current);
        wishTimerRef.current = null;
      }
    };
  }, []);

  const handleReplay = useCallback(() => {
    unlockTreeAudio();
    elapsedRef.current = 0;
    rippleProgressRef.current = -1;
    phaseReadyRef.current = false;
    setPhaseReady(false);
    setActiveWish(null);
    playTreeGrowthSequenceSound(mutedRef.current);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next) {
        stopTreeChime();
      } else {
        unlockTreeAudio();
        if (elapsedRef.current < PHASE3_END - 0.35) {
          playTreeGrowthSequenceSound(false);
        } else {
          playStarSparkleChime(false);
        }
      }
      return next;
    });
  }, []);

  const triggerTreeTapWish = useCallback(() => {
    unlockTreeAudio();
    playStarSparkleChime(mutedRef.current);
    rippleProgressRef.current = 0;

    const quotes = giftConfig.treeQuotes;
    if (quotes.length === 0) {
      return;
    }
    setActiveWish((prev) => {
      const candidates =
        quotes.length > 1 && prev ? quotes.filter((q) => q.id !== prev.id) : quotes;
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      return picked;
    });

    if (wishTimerRef.current !== null) {
      window.clearTimeout(wishTimerRef.current);
    }
    wishTimerRef.current = window.setTimeout(() => {
      setActiveWish(null);
      wishTimerRef.current = null;
    }, 5200);
  }, []);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    unlockTreeAudio();
    draggingRef.current = true;
    dragPointerIdRef.current = event.pointerId;
    dragStartXRef.current = event.clientX;
    dragLastXRef.current = event.clientX;
    dragDistanceRef.current = 0;
    yawVelocityRef.current = 0;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }, []);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current || dragPointerIdRef.current !== event.pointerId) {
      return;
    }
    const dx = event.clientX - dragLastXRef.current;
    dragLastXRef.current = event.clientX;
    dragDistanceRef.current += Math.abs(dx);
    const deltaYaw = dx * 0.0085;
    yawRef.current += deltaYaw;
    yawVelocityRef.current = deltaYaw * 42;
  }, []);

  const finishPointerDrag = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>, cancelled = false) => {
      if (!draggingRef.current || dragPointerIdRef.current !== event.pointerId) {
        return;
      }
      draggingRef.current = false;
      dragPointerIdRef.current = null;
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      if (!cancelled && dragDistanceRef.current < 9) {
        triggerTreeTapWish();
      }
    },
    [triggerTreeTapWish],
  );

  /* ---------------------------------------------------------------- */
  /* 60fps HTML5 Canvas 主渲染循环                                     */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    // 预分配每帧投影排序缓冲，零 GC 压力
    const projX = new Float32Array(TOTAL_TREE_PARTICLES);
    const projY = new Float32Array(TOTAL_TREE_PARTICLES);
    const projDepth = new Float32Array(TOTAL_TREE_PARTICLES);
    const projPersp = new Float32Array(TOTAL_TREE_PARTICLES);
    const projAlpha = new Float32Array(TOTAL_TREE_PARTICLES);
    const projBirthFlash = new Float32Array(TOTAL_TREE_PARTICLES);
    const order = Array.from({ length: TOTAL_TREE_PARTICLES }, (_, idx) => idx);

    const cosPitch = Math.cos(CAMERA_PITCH);
    const sinPitch = Math.sin(CAMERA_PITCH);

    let lastNow = performance.now();
    let rafId = 0;

    const renderFrame = (now: number) => {
      const rawDt = (now - lastNow) * 0.001;
      lastNow = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      elapsedRef.current += dt;
      const t = elapsedRef.current;

      if (!phaseReadyRef.current && t >= PHASE3_END) {
        phaseReadyRef.current = true;
        setPhaseReady(true);
      }

      // 水平拖拽惯性与空闲微自转
      if (!draggingRef.current) {
        if (Math.abs(yawVelocityRef.current) > 0.002) {
          yawRef.current += yawVelocityRef.current * dt;
          yawVelocityRef.current *= Math.exp(-4.4 * dt);
        } else {
          yawVelocityRef.current = 0;
          const autoSpeed = t >= PHASE3_END ? 0.24 : 0.14;
          yawRef.current += autoSpeed * dt;
        }
      }

      // 轻触树身上行涟漪推进
      if (rippleProgressRef.current >= 0) {
        rippleProgressRef.current += dt / 1.15;
        if (rippleProgressRef.current > 1.25) {
          rippleProgressRef.current = -1;
        }
      }

      const palette = themeRef.current;
      const sprites = getThemeSprites(palette);
      const yaw = yawRef.current;
      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);

      const scale = Math.min(height * 0.305, width * 0.39);
      const centerX = width * 0.5;
      const centerY = height * 0.47;

      const projectPoint = (wx: number, wy: number, wz: number) => {
        const rx = wx * cosYaw - wz * sinYaw;
        const rz = wx * sinYaw + wz * cosYaw;
        const ry = wy * cosPitch - rz * sinPitch;
        const depth = wy * sinPitch + rz * cosPitch;
        const persp = CAMERA_DISTANCE / Math.max(0.85, CAMERA_DISTANCE - depth);
        return {
          sx: centerX + rx * persp * scale,
          sy: centerY - ry * persp * scale,
          depth,
          persp,
        };
      };

      /* ------------------------------------------------------------ */
      /* 1. 绒感午夜星空背景与柔和星云辉光                             */
      /* ------------------------------------------------------------ */
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
      skyGrad.addColorStop(0, palette.skyTop);
      skyGrad.addColorStop(0.55, palette.skyMid);
      skyGrad.addColorStop(1, palette.skyBottom);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      const treeAwake =
        t < PHASE1_END ? 0.32 : t < PHASE3_END ? 0.32 + 0.68 * clamp01((t - PHASE1_END) / 2.2) : 1;
      const nebulaRadius = Math.max(scale * 2.15, Math.min(width, height) * 0.48);
      const nebulaGrad = ctx.createRadialGradient(
        centerX,
        centerY + scale * 0.06,
        scale * 0.12,
        centerX,
        centerY + scale * 0.06,
        nebulaRadius,
      );
      nebulaGrad.addColorStop(0, palette.nebulaCore);
      nebulaGrad.addColorStop(0.45, palette.nebulaMid);
      nebulaGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = treeAwake;
      ctx.fillStyle = nebulaGrad;
      ctx.fillRect(0, 0, width, height);

      // 背景群星
      ctx.globalCompositeOperation = 'lighter';
      for (const star of sceneData.bgStars) {
        const tw = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * star.speed + star.phase), 2);
        const sx = star.xFrac * width;
        const sy = star.yFrac * height;
        ctx.globalAlpha = tw * 0.85;
        ctx.fillStyle = '#EBF6FF';
        ctx.beginPath();
        ctx.arc(sx, sy, star.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
        if (star.hasFlare && tw > 0.68) {
          const flareR = star.size * 5.2;
          ctx.globalAlpha = (tw - 0.68) * 1.4;
          ctx.drawImage(sprites.starFlare, sx - flareR, sy - flareR, flareR * 2, flareR * 2);
        }
      }

      /* ------------------------------------------------------------ */
      /* 2. 树底柔和雪地倒影光晕与星砂微光                             */
      /* ------------------------------------------------------------ */
      const groundPhaseAlpha =
        t < PHASE1_END
          ? easeOutCubic(t / 0.5) * 0.28
          : t < PHASE2_END
            ? 0.28
            : 0.28 + 0.72 * easeOutCubic((t - PHASE2_END) / 1.8);

      const groundOrigin = projectPoint(0, TREE_BASE_Y - 0.05, 0);
      const poolRx = scale * 1.15 * groundOrigin.persp;
      const poolRy = poolRx * 0.26;
      const ripplePulse =
        rippleProgressRef.current >= 0 && rippleProgressRef.current < 0.5
          ? Math.sin((rippleProgressRef.current / 0.5) * Math.PI) * 0.35
          : 0;

      ctx.save();
      ctx.translate(groundOrigin.sx, groundOrigin.sy);
      ctx.scale(1, poolRy / Math.max(1, poolRx));
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp01(groundPhaseAlpha * (0.55 + ripplePulse));
      ctx.drawImage(sprites.groundGlow, -poolRx, -poolRx, poolRx * 2, poolRx * 2);
      ctx.restore();

      if (t >= PHASE2_END) {
        const sparkFade = easeOutCubic((t - PHASE2_END) / 1.9);
        ctx.globalCompositeOperation = 'lighter';
        for (const gs of sceneData.groundSparks) {
          const gp = projectPoint(gs.x, TREE_BASE_Y - 0.04, gs.z);
          const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.1 + gs.phase));
          const r = gs.size * scale * gp.persp * (0.85 + ripplePulse);
          ctx.globalAlpha = sparkFade * (1 - gs.radiusFrac * 0.55) * tw * 0.55;
          ctx.drawImage(sprites.rippleGold, gp.sx - r, gp.sy - r, r * 2, r * 2);
        }
      }

      /* ------------------------------------------------------------ */
      /* 3. Phase 1 (0–1.85s)：底部点火 + 5 圈螺旋光束冲顶 & 星尘光带    */
      /* ------------------------------------------------------------ */
      const p1 = clamp01(t / PHASE1_END);
      const beamProgress = easeInOutQuad(p1);
      const trailFade =
        t <= PHASE1_END
          ? 1
          : t < PHASE3_END
            ? 1 - easeOutCubic((t - PHASE1_END) / 1.45)
            : 0;

      if (t < 0.55) {
        const igniteT = clamp01(t / 0.55);
        const igniteBase = projectPoint(0, TREE_BASE_Y, 0);
        const pulseR = scale * (0.12 + igniteT * 0.42) * igniteBase.persp;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - igniteT) * 0.85;
        ctx.strokeStyle = palette.beamCore;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(igniteBase.sx, igniteBase.sy, pulseR, pulseR * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (trailFade > 0.01 && beamProgress > 0.002) {
        const segments = Math.max(12, Math.floor(beamProgress * 165));
        ctx.globalCompositeOperation = 'lighter';

        // 双层发光星尘丝带路径
        const pts: Array<{ sx: number; sy: number }> = [];
        for (let i = 0; i <= segments; i += 1) {
          const u = (i / segments) * beamProgress;
          const theta = u * 5 * Math.PI * 2;
          const r = treeEnvelopeRadius(u) * 1.03;
          const wy = TREE_BASE_Y + u * (STAR_APEX_Y - TREE_BASE_Y);
          const p = projectPoint(Math.cos(theta) * r, wy, Math.sin(theta) * r);
          pts.push({ sx: p.sx, sy: p.sy });
        }

        // 外层翡翠/主题霓虹光晕轨迹
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = palette.beamTrail;
        ctx.lineWidth = Math.max(4, scale * 0.032);
        ctx.globalAlpha = trailFade * 0.34;
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          if (idx === 0) {
            ctx.moveTo(pt.sx, pt.sy);
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        });
        ctx.stroke();

        // 内层金白炽热光丝
        ctx.strokeStyle = palette.beamCore;
        ctx.lineWidth = Math.max(1.6, scale * 0.012);
        ctx.globalAlpha = trailFade * 0.78;
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          if (idx === 0) {
            ctx.moveTo(pt.sx, pt.sy);
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        });
        ctx.stroke();

        // 沿螺旋线散落的星尘粒子（随彗星经过点燃并漂浮消散）
        for (const spark of sceneData.trailSparks) {
          if (spark.u > beamProgress) {
            continue;
          }
          const age = Math.max(0, t - spark.u * PHASE1_END);
          const driftFactor = Math.min(1, age * 0.55);
          const wx = Math.cos(spark.theta) * spark.baseRadius + spark.driftX * driftFactor;
          const wy = spark.baseY + spark.driftY * driftFactor;
          const wz = Math.sin(spark.theta) * spark.baseRadius + spark.driftZ * driftFactor;
          const sp = projectPoint(wx, wy, wz);
          const twinkle = 0.55 + 0.45 * Math.sin(t * 5.2 + spark.phase);
          const r = spark.size * scale * sp.persp * (0.7 + 0.5 * twinkle);
          ctx.globalAlpha = trailFade * twinkle * 0.85;
          ctx.drawImage(
            spark.useTrailColor ? sprites.beamTrail : sprites.beamCore,
            sp.sx - r,
            sp.sy - r,
            r * 2,
            r * 2,
          );
        }

        // Phase 1 行进中的彗星亮头
        if (t <= PHASE1_END + 0.06) {
          const headU = beamProgress;
          const headTheta = headU * 5 * Math.PI * 2;
          const headR = treeEnvelopeRadius(headU) * 1.03;
          const headY = TREE_BASE_Y + headU * (STAR_APEX_Y - TREE_BASE_Y);
          const headProj = projectPoint(
            Math.cos(headTheta) * headR,
            headY,
            Math.sin(headTheta) * headR,
          );
          const headGlow = scale * 0.14 * headProj.persp;
          const headCore = scale * 0.08 * headProj.persp;
          ctx.globalAlpha = 0.9;
          ctx.drawImage(
            sprites.beamTrail,
            headProj.sx - headGlow,
            headProj.sy - headGlow,
            headGlow * 2,
            headGlow * 2,
          );
          ctx.globalAlpha = 1;
          ctx.drawImage(
            sprites.beamCore,
            headProj.sx - headCore,
            headProj.sy - headCore,
            headCore * 2,
            headCore * 2,
          );
        }
      }

      /* ------------------------------------------------------------ */
      /* 4. Phase 3 & 4：3,200 颗 3D 圣诞树粒子投影与深度分层绘制       */
      /* ------------------------------------------------------------ */
      if (t >= PHASE2_END) {
        const p3 = clamp01((t - PHASE2_END) / (PHASE3_END - PHASE2_END));
        const rippleHead = rippleProgressRef.current;

        for (let i = 0; i < TOTAL_TREE_PARTICLES; i += 1) {
          const pt = sceneData.particles[i];
          const local = p3 >= 1 ? 1 : clamp01((p3 - pt.birth) / 0.27);
          if (local <= 0.001) {
            projAlpha[i] = 0;
            projDepth[i] = -999;
            continue;
          }

          const bloom = local >= 1 ? 1 : easeOutBack(local);
          const swirlOffset = local >= 1 ? 0 : (1 - easeOutCubic(local)) * 0.42;
          const radialScale = local >= 1 ? 1 : 0.22 + 0.78 * bloom;
          const breath = 1 + Math.sin(t * 1.45 + pt.phase + pt.hNorm * 3.0) * 0.012;

          // 轻触上行涟漪能量
          let rippleEnergy = 0;
          if (rippleHead >= 0) {
            const dist = Math.abs(pt.hNorm - rippleHead);
            if (dist < 0.22) {
              rippleEnergy = Math.pow(1 - dist / 0.22, 1.7);
            }
          }

          const wx =
            (pt.x * radialScale + Math.cos(pt.swirlAngle) * swirlOffset * 0.16) *
            (breath + rippleEnergy * 0.055);
          const wy = pt.y + (local < 1 ? (1 - local) * 0.05 : 0) + rippleEnergy * 0.025;
          const wz =
            (pt.z * radialScale + Math.sin(pt.swirlAngle) * swirlOffset * 0.16) *
            (breath + rippleEnergy * 0.055);

          const rx = wx * cosYaw - wz * sinYaw;
          const rz = wx * sinYaw + wz * cosYaw;
          const ry = wy * cosPitch - rz * sinPitch;
          const depth = wy * sinPitch + rz * cosPitch;
          const persp = CAMERA_DISTANCE / Math.max(0.85, CAMERA_DISTANCE - depth);

          projX[i] = centerX + rx * persp * scale;
          projY[i] = centerY - ry * persp * scale;
          projDepth[i] = depth;
          projPersp[i] = persp;

          const birthFlash = local < 1 ? Math.sin(local * Math.PI) * 0.85 : 0;
          projBirthFlash[i] = Math.max(birthFlash, rippleEnergy);

          const tw = 0.56 + 0.44 * Math.sin(t * pt.twinkleSpeed + pt.phase);
          const baseVis = clamp01(local * 1.35);
          projAlpha[i] = baseVis * (pt.kind === 0 ? 0.65 + 0.35 * tw : 0.6 + 0.4 * tw);
        }

        order.sort((a, b) => projDepth[a] - projDepth[b]);

        // Pass 1: 真实深度遮挡层（背面全粒子 + 正面浓郁松针）
        ctx.globalCompositeOperation = 'source-over';
        for (let k = 0; k < TOTAL_TREE_PARTICLES; k += 1) {
          const i = order[k];
          const alpha = projAlpha[i];
          if (alpha <= 0.01) {
            continue;
          }
          const pt = sceneData.particles[i];
          const depth = projDepth[i];
          const isFront = depth >= -0.04;

          if (isFront && pt.kind !== 0) {
            continue;
          }

          const depthFactor = clamp01((depth + 0.95) / 1.9);
          const drawR = pt.size * scale * projPersp[i] * (isFront ? 1.05 : 0.88);
          const sx = projX[i];
          const sy = projY[i];

          if (pt.kind === 0) {
            ctx.globalAlpha = alpha * (0.42 + 0.54 * depthFactor);
            ctx.drawImage(
              sprites.foliage[pt.colorIndex],
              sx - drawR,
              sy - drawR,
              drawR * 2,
              drawR * 2,
            );
          } else if (pt.kind === 1) {
            ctx.globalAlpha = alpha * (0.2 + 0.28 * depthFactor);
            ctx.drawImage(
              sprites.garland[pt.colorIndex],
              sx - drawR * 0.85,
              sy - drawR * 0.85,
              drawR * 1.7,
              drawR * 1.7,
            );
          } else {
            ctx.globalAlpha = alpha * (0.24 + 0.3 * depthFactor);
            ctx.drawImage(
              sprites.fairy[pt.colorIndex],
              sx - drawR * 0.9,
              sy - drawR * 0.9,
              drawR * 1.8,
              drawR * 1.8,
            );
          }
        }

        // Pass 2: 正面星光丝带、宝石彩灯与涟漪/出生金光爆发
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < TOTAL_TREE_PARTICLES; k += 1) {
          const i = order[k];
          const alpha = projAlpha[i];
          if (alpha <= 0.01) {
            continue;
          }
          const pt = sceneData.particles[i];
          const depth = projDepth[i];
          const isFront = depth >= -0.04;
          const flash = projBirthFlash[i];

          if (pt.kind === 0) {
            if (isFront && flash > 0.12) {
              const r = pt.size * scale * projPersp[i] * (1.25 + flash * 0.85);
              ctx.globalAlpha = clamp01(flash * 0.72);
              ctx.drawImage(
                sprites.rippleGold,
                projX[i] - r,
                projY[i] - r,
                r * 2,
                r * 2,
              );
            }
            continue;
          }

          if (!isFront) {
            continue;
          }

          const sx = projX[i];
          const sy = projY[i];
          const boost = 1 + flash * 0.55;
          const apexTaper = 1 - clamp01((pt.hNorm - 0.68) / 0.32) * 0.24;

          if (pt.kind === 1) {
            const r = pt.size * scale * projPersp[i] * 1.12 * boost * apexTaper;
            ctx.globalAlpha = clamp01(alpha * (0.72 + flash * 0.32) * apexTaper);
            ctx.drawImage(sprites.garland[pt.colorIndex], sx - r, sy - r, r * 2, r * 2);
          } else {
            const r = pt.size * scale * projPersp[i] * 1.26 * boost * apexTaper;
            ctx.globalAlpha = clamp01(alpha * (0.8 + flash * 0.32) * apexTaper);
            ctx.drawImage(sprites.fairy[pt.colorIndex], sx - r, sy - r, r * 2, r * 2);
          }
        }
      }

      /* ------------------------------------------------------------ */
      /* 5. Phase 2 (>= 1.85s)：顶星五角星绽放 + 冲击光环 + 44 颗火花   */
      /* ------------------------------------------------------------ */
      if (t >= PHASE1_END) {
        const tSinceApex = t - PHASE1_END;
        const p2 = clamp01(tSinceApex / (PHASE2_END - PHASE1_END));
        const apexProj = projectPoint(0, STAR_APEX_Y, 0);

        // 金色扩张冲击光环
        if (tSinceApex < 0.85) {
          const ringP = clamp01(tSinceApex / 0.85);
          const ringEased = easeOutCubic(ringP);
          const ringR = scale * (0.04 + ringEased * 0.62) * apexProj.persp;
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = (1 - ringEased) * 0.85;
          ctx.strokeStyle = palette.starOuter;
          ctx.lineWidth = Math.max(1.2, (1 - ringEased) * 4.5);
          ctx.beginPath();
          ctx.arc(apexProj.sx, apexProj.sy, ringR, 0, Math.PI * 2);
          ctx.stroke();

          const innerRingR = ringR * 0.62;
          ctx.globalAlpha = (1 - ringEased) * 0.55;
          ctx.strokeStyle = palette.starInner;
          ctx.lineWidth = Math.max(1, (1 - ringEased) * 2.5);
          ctx.beginPath();
          ctx.arc(apexProj.sx, apexProj.sy, innerRingR, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 44 颗金色绽放火花
        if (tSinceApex < 1.35) {
          ctx.globalCompositeOperation = 'lighter';
          for (const spark of sceneData.apexBursts) {
            if (tSinceApex > spark.life) {
              continue;
            }
            const spP = tSinceApex / spark.life;
            const drag = (1 - Math.exp(-3.1 * tSinceApex)) / 3.1;
            const wx = spark.vx * drag;
            const wy = STAR_APEX_Y + spark.vy * drag - 0.34 * tSinceApex * tSinceApex;
            const wz = spark.vz * drag;
            const proj = projectPoint(wx, wy, wz);
            const fade = (1 - spP) * (0.65 + 0.35 * Math.sin(t * 14 + spark.phase));
            const r = spark.size * scale * proj.persp * (1.25 - spP * 0.45);

            ctx.globalAlpha = clamp01(fade * 0.95);
            ctx.drawImage(sprites.rippleGold, proj.sx - r, proj.sy - r, r * 2, r * 2);
          }
        }

        // 五角星（带果冻弹性绽放与常驻呼吸闪烁）
        const starGrow = p2 < 0.72 ? easeOutBack(p2 / 0.72) : 1;
        const rippleStarBoost =
          rippleProgressRef.current >= 0.85
            ? Math.sin(clamp01((rippleProgressRef.current - 0.85) / 0.35) * Math.PI) * 0.28
            : 0;
        const starPulse = 1 + Math.sin(t * 2.1) * 0.04 + rippleStarBoost;
        const starRadius = scale * 0.132 * apexProj.persp * starGrow * starPulse;
        const starRotation = Math.sin(t * 0.9) * 0.065;

        drawFacetedFivePointStar(
          ctx,
          apexProj.sx,
          apexProj.sy,
          starRadius,
          starRotation,
          clamp01(p2 * 2.4),
          palette,
          sprites.starFlare,
        );
      }

      /* ------------------------------------------------------------ */
      /* 6. 飘落六角冰晶雪花前景                                      */
      /* ------------------------------------------------------------ */
      const snowDensity =
        t < PHASE1_END ? 0.35 : t < PHASE3_END ? 0.35 + 0.65 * clamp01((t - PHASE1_END) / 2.2) : 1;
      const visibleSnowCount = Math.floor(sceneData.snowflakes.length * snowDensity);
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < visibleSnowCount; i += 1) {
        const flake = sceneData.snowflakes[i];
        const yNorm = (flake.yFrac + t * flake.fallSpeed) % 1.08 - 0.04;
        const sx =
          flake.xFrac * width + Math.sin(t * flake.swayFreq + flake.phase) * flake.swayAmp;
        const sy = yNorm * height;
        const drawSize = flake.size * flake.zDepth * (width < 480 ? 0.85 : 1);
        const fadeEdge =
          yNorm < 0.08 ? clamp01(yNorm / 0.08) : yNorm > 0.88 ? clamp01((1.04 - yNorm) / 0.16) : 1;

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(t * flake.rotSpeed + flake.phase);
        ctx.globalAlpha = fadeEdge * (0.38 + 0.42 * flake.zDepth);
        ctx.drawImage(
          sprites.snowflakes[flake.variant],
          -drawSize,
          -drawSize,
          drawSize * 2,
          drawSize * 2,
        );
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [getThemeSprites, sceneData]);

  const activeTheme = TREE_THEMES[themeId];

  return (
    <div
      className="fixed inset-0 z-40 overflow-hidden select-none bg-[#030712] text-slate-100"
      role="dialog"
      aria-label="圣诞树全屏星光剧场"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointerDrag(e, false)}
        onPointerCancel={(e) => finishPointerDrag(e, true)}
        className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
      />

      {/* 极简顶部控制：左上返回星岛 + 右上静音 */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-10 flex items-center justify-between px-4"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.85rem)' }}
      >
        <button
          type="button"
          onClick={exitScene}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-white/15 bg-[#091225]/62 px-3.5 py-2 text-xs font-medium tracking-wide text-slate-100 shadow-[0_10px_28px_rgba(0,0,0,0.42)] backdrop-blur-xl transition hover:border-white/30 hover:bg-[#0E1A36]/78 active:scale-95"
        >
          ← 返回果冻星岛
        </button>

        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={muted ? '开启剧场星铃音效' : '静音剧场星铃音效'}
          aria-pressed={muted}
          className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#091225]/62 text-sm text-slate-100 shadow-[0_10px_28px_rgba(0,0,0,0.42)] backdrop-blur-xl transition hover:border-white/30 hover:bg-[#0E1A36]/78 active:scale-95"
        >
          <span aria-hidden="true">{muted ? '🔇' : '🎵'}</span>
        </button>
      </div>

      {/* 树下极简诗意单行圣诞寄语 / 轻量互动提示 */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex flex-col items-center gap-3 px-4"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.95rem)' }}
      >
        <div className="flex min-h-[2.25rem] items-center justify-center">
          <AnimatePresence mode="wait">
            {activeWish ? (
              <motion.p
                key={activeWish.id}
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="max-w-[92vw] truncate rounded-full border px-4 py-1.5 text-center text-[0.76rem] font-normal tracking-wide text-white/95 backdrop-blur-md"
                style={{
                  borderColor: `${activeWish.color}52`,
                  backgroundColor: 'rgba(6, 12, 28, 0.56)',
                  boxShadow: `0 6px 26px rgba(0,0,0,0.35), 0 0 24px ${activeWish.color}28`,
                }}
              >
                <span className="mr-1.5" style={{ color: activeWish.color }}>
                  ✦ {activeWish.tag}
                </span>
                {activeWish.text}
              </motion.p>
            ) : phaseReady ? (
              <motion.p
                key="tree-idle-hint"
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.6 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.6 }}
                className="text-center text-[0.68rem] tracking-[0.14em] text-slate-200/70"
              >
                左右拖动 360° 旋转 · 轻触树身唤醒星光寄语
              </motion.p>
            ) : null}
          </AnimatePresence>
        </div>

        {/* 极简底部磨砂胶囊栏：重播生长 + 3 组主题色 */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/14 bg-[#081022]/68 p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.48)] backdrop-blur-2xl">
          <button
            type="button"
            onClick={handleReplay}
            className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 py-1.5 text-[0.7rem] font-medium text-slate-100 transition hover:bg-white/[0.14] active:scale-95"
          >
            ↻ 重播生长
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-white/12" aria-hidden="true" />

          <div className="flex items-center gap-1" role="radiogroup" aria-label="圣诞树主题配色">
            {THEME_ORDER.map((id) => {
              const theme = TREE_THEMES[id];
              const active = themeId === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setThemeId(id)}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[0.68rem] transition active:scale-95 ${
                    active
                      ? 'border-white/35 bg-white/[0.14] text-white'
                      : 'border-transparent bg-transparent text-slate-300/80 hover:bg-white/[0.06] hover:text-white'
                  }`}
                  style={
                    active
                      ? { boxShadow: `0 0 16px ${activeTheme.accentCss}35` }
                      : undefined
                  }
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/40"
                    style={{
                      background: `linear-gradient(135deg, ${theme.swatch[0]}, ${theme.swatch[1]})`,
                    }}
                    aria-hidden="true"
                  />
                  {theme.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
