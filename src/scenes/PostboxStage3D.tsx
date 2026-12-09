/**
 * 📮 3D 午夜极光信笺驿站 WebGL 舞台 v2（共享单 Canvas + EffectComposer，零卡顿）。
 *
 * - 彻底移除粗糙几何路灯与扁平圆地板，接入混元 3D Pro 精雕高模邮筒（`ModelSlot id="postbox"`）与起伏微光雪丘；
 * - 360° 北极星 + 柔纱极光 + 隐约雪山天球 + 悬挂萤火星灯串 + 前景电影大光圈散景光斑（Bokeh）+ 远空慢掠折纸信使；
 * - 3.0s 震撼开场一镜到底：
 *   0.0–0.95s：发光折纸流星信使拖着长金尾自北极星极光俯冲扎进雪地邮筒，激起暖金涟漪与星尘爆散；
 *   0.95–3.0s：螺旋金丝光带托举两封 3D 实体鎏金信封腾空舒展悬停；
 * - 全宽高比精确自适应（手机竖屏 / 平板 / 正方形分屏 / 桌面宽屏均 100% 居中不裁边）；
 * - 拆信 / 重读时：敞开的 3D 信封稳稳停驻于信纸正后下方作为实体底托，内部信笺物理跃出化为高定祝福信纸！
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import ModelSlot from '../scene/components/ModelSlot';
import { useIslandStore } from '../state/useIslandStore';
import PolarSkyDome from './PolarSkyDome';
import {
  createCinemaBokehTexture,
  createCrystalGlitterMap,
  createLuxuryStarHaloTexture,
  createPinpointStarTexture,
} from './treeTextures';
import { usePostboxTheaterStore } from './postboxTheaterStore';
import type { PostboxStage } from './postboxTheaterStore';

const GROUND_Y = -2.45;
const POSTBOX_POS = new THREE.Vector3(0, GROUND_Y, -1.95);
const MAIL_SLOT_WORLD = new THREE.Vector3(0, GROUND_Y + 1.65, -1.55);
const INTRO_IMPACT_T = 0.92;
const INTRO_DURATION = 2.95;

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

/** 构造精致 4 面折纸星鸽纸飞机几何体（机头朝 +Z）。 */
function createOrigamiPlaneGeometry(): THREE.BufferGeometry {
  const verts = new Float32Array([
    0, 0, 0.55, -0.42, 0.08, -0.35, 0, 0.02, -0.22,
    0, 0, 0.55, 0, 0.02, -0.22, 0.42, 0.08, -0.35,
    0, 0, 0.55, 0, -0.14, -0.28, -0.12, 0.02, -0.26,
    0, 0, 0.55, 0.12, 0.02, -0.26, 0, -0.14, -0.28,
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ */
/* 512×320 高精烫金信封表面 + 三角盖滚边 + 星图内衬 + 有机熔蜡贴图        */
/* ------------------------------------------------------------------ */

function createEnvelopeTexture(variant: 'open' | 'secret'): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (variant === 'open') {
      bg.addColorStop(0, '#782040');
      bg.addColorStop(0.5, '#591430');
      bg.addColorStop(1, '#3D0C23');
    } else {
      bg.addColorStop(0, '#1B2A5E');
      bg.addColorStop(0.5, '#111A42');
      bg.addColorStop(1, '#090F2A');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 细腻棉麻特种纸纤维暗纹
    const rand = createSeededRandom(variant === 'open' ? 202612 : 202701);
    for (let i = 0; i < 1800; i += 1) {
      ctx.fillStyle = `rgba(255,244,232,${0.014 + rand() * 0.026})`;
      ctx.fillRect(rand() * w, rand() * h, 1.8, 1.2);
    }

    const gold = variant === 'open' ? '#F5D38E' : '#C2DCFF';
    const goldSoft = variant === 'open' ? 'rgba(245,211,142,0.44)' : 'rgba(194,220,255,0.44)';

    // 双层高定烫金边框
    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(26, 26, w - 52, h - 52);

    // 下折袋口立体斜缝暗影与细金丝线
    ctx.strokeStyle = 'rgba(0,0,0,0.34)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(26, h - 26);
    ctx.lineTo(w * 0.5, h * 0.45);
    ctx.lineTo(w - 26, h - 26);
    ctx.stroke();

    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(26, h - 26);
    ctx.lineTo(w * 0.5, h * 0.45);
    ctx.lineTo(w - 26, h - 26);
    ctx.stroke();

    // 右下侧复古邮票与完整圆形极光邮戳（避开上方三角信封盖，100% 清晰无遮挡！）
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(w - 86, h - 102, 46, 56);
    ctx.fillStyle = variant === 'open' ? 'rgba(255,214,132,0.14)' : 'rgba(140,204,255,0.14)';
    ctx.fillRect(w - 83, h - 99, 40, 50);
    ctx.fillStyle = gold;
    ctx.font = 'bold 17px serif';
    ctx.textAlign = 'center';
    ctx.fillText(variant === 'open' ? '✦' : '☽', w - 63, h - 70);
    ctx.font = '9px sans-serif';
    ctx.fillText('2027', w - 63, h - 56);

    ctx.save();
    ctx.translate(w - 110, h - 68);
    ctx.rotate(-0.2);
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 16.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = goldSoft;
    ctx.font = 'bold 7px sans-serif';
    ctx.fillText('AURORA', 0, -2);
    ctx.fillText('2026.12', 0, 8);
    ctx.restore();

    // 底部居中烫金标题
    ctx.fillStyle = gold;
    ctx.textAlign = 'center';
    ctx.font = '600 21px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(variant === 'open' ? '写在登岛之前' : '零点之后的密信', w * 0.5, h - 66);

    ctx.fillStyle = goldSoft;
    ctx.font = '11px sans-serif';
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

/** 三角形信封盖专属烫金双边滚线 + 纸纹贴图（UV: x[-0.85..0.85] -> u[0..1], y[-0.58..0] -> v[0..1]）。 */
function createEnvelopeFlapTexture(variant: 'open' | 'secret'): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (variant === 'open') {
      grad.addColorStop(0, '#8A2448');
      grad.addColorStop(0.55, '#6C1938');
      grad.addColorStop(1, '#50102A');
    } else {
      grad.addColorStop(0, '#223572');
      grad.addColorStop(0.55, '#172556');
      grad.addColorStop(1, '#0F183D');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 细腻斜纹特种纸颗粒
    const rand = createSeededRandom(variant === 'open' ? 771122 : 773344);
    for (let i = 0; i < 1200; i += 1) {
      ctx.fillStyle = `rgba(255,244,230,${0.015 + rand() * 0.03})`;
      ctx.fillRect(rand() * w, rand() * h, 2, 1);
    }

    const gold = variant === 'open' ? '#F5D38E' : '#C2DCFF';
    const goldSoft = variant === 'open' ? 'rgba(245,211,142,0.48)' : 'rgba(194,220,255,0.48)';

    // Canvas y=0 对应 v=1（信封盖顶边），y=h 对应 v=0（信封盖尖角）
    // 顶部铰链微暗折痕
    const topShadow = ctx.createLinearGradient(0, 0, 0, 26);
    topShadow.addColorStop(0, 'rgba(0,0,0,0.38)');
    topShadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topShadow;
    ctx.fillRect(0, 0, w, 26);

    // 沿三角形斜边描双层香槟金箔滚边
    ctx.strokeStyle = gold;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(14, 12);
    ctx.lineTo(w * 0.5, h - 14);
    ctx.lineTo(w - 14, 12);
    ctx.stroke();

    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(32, 16);
    ctx.lineTo(w * 0.5, h - 28);
    ctx.lineTo(w - 32, 16);
    ctx.stroke();

    // 顶边细金横线 + 居中极淡星芒暗纹
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(18, 12);
    ctx.lineTo(w - 18, 12);
    ctx.stroke();

    ctx.fillStyle = goldSoft;
    ctx.font = '22px serif';
    ctx.textAlign = 'center';
    ctx.fillText(variant === 'open' ? '✧ ✦ ✧' : '✧ ☽ ✧', w * 0.5, 92);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 华丽鎏金星图内衬贴图（掀开信封盖时展露奢华星轨内衬）。 */
function createEnvelopeLiningTexture(variant: 'open' | 'secret'): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.4, 20, w * 0.5, h * 0.5, w * 0.65);
    if (variant === 'open') {
      bg.addColorStop(0, '#FFF5DC');
      bg.addColorStop(0.55, '#E9C884');
      bg.addColorStop(1, '#B37E3A');
    } else {
      bg.addColorStop(0, '#2B4284');
      bg.addColorStop(0.55, '#182756');
      bg.addColorStop(1, '#0C1330');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const lineCol = variant === 'open' ? 'rgba(122,42,58,0.28)' : 'rgba(210,232,255,0.34)';
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1.1;
    for (let r = 34; r <= 180; r += 36) {
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    const rand = createSeededRandom(variant === 'open' ? 9123 : 9456);
    ctx.fillStyle = variant === 'open' ? 'rgba(138,44,64,0.42)' : 'rgba(255,238,186,0.68)';
    for (let i = 0; i < 48; i += 1) {
      const sx = 24 + rand() * (w - 48);
      const sy = 20 + rand() * (h - 40);
      const sr = 1 + rand() * 2.2;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 构造真实不规则熔蜡轮廓 + 锯齿裂口上下两半 3D 蜡封几何体（撕开时沿锯齿裂口分离！）。 */
function createSplitWaxSealGeometries(): {
  upperGeo: THREE.BufferGeometry;
  lowerGeo: THREE.BufferGeometry;
  fullGeo: THREE.BufferGeometry;
} {
  const outerR = (angle: number) =>
    0.205 +
    0.018 * Math.sin(5 * angle + 0.4) +
    0.013 * Math.cos(7 * angle - 0.8) +
    0.008 * Math.sin(11 * angle + 1.2);

  const seamY = (x: number) => 0.013 * Math.sin(x * 26) + 0.007 * Math.cos(x * 44);

  const normalizeWaxUvs = (geo: THREE.BufferGeometry) => {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i += 1) {
      uvs[i * 2] = pos.getX(i) / 0.46 + 0.5;
      uvs[i * 2 + 1] = pos.getY(i) / 0.46 + 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
  };

  const extrudeOpts: THREE.ExtrudeGeometryOptions = {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
  };

  // 上半片（从左沿锯齿裂口走到右，再沿上半有机波浪弧回到左）
  const upperShape = new THREE.Shape();
  const xLeft = -outerR(Math.PI);
  const xRight = outerR(0);
  const seamSteps = 18;
  upperShape.moveTo(xLeft, seamY(xLeft));
  for (let i = 1; i <= seamSteps; i += 1) {
    const x = THREE.MathUtils.lerp(xLeft, xRight, i / seamSteps);
    upperShape.lineTo(x, seamY(x));
  }
  const arcSteps = 32;
  for (let i = 1; i <= arcSteps; i += 1) {
    const a = (i / arcSteps) * Math.PI;
    const r = outerR(a);
    upperShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  upperShape.closePath();
  const upperGeo = new THREE.ExtrudeGeometry(upperShape, extrudeOpts);
  normalizeWaxUvs(upperGeo);

  // 下半片（从右沿锯齿裂口走到左，再沿下半有机波浪弧回到右）
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(xRight, seamY(xRight));
  for (let i = 1; i <= seamSteps; i += 1) {
    const x = THREE.MathUtils.lerp(xRight, xLeft, i / seamSteps);
    lowerShape.lineTo(x, seamY(x));
  }
  for (let i = 1; i <= arcSteps; i += 1) {
    const a = Math.PI + (i / arcSteps) * Math.PI;
    const r = outerR(a);
    lowerShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  lowerShape.closePath();
  const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, extrudeOpts);
  normalizeWaxUvs(lowerGeo);

  // 完整单片（用于 3D 回信封盖章）
  const fullShape = new THREE.Shape();
  for (let i = 0; i <= 64; i += 1) {
    const a = (i / 64) * Math.PI * 2;
    const r = outerR(a);
    if (i === 0) fullShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else fullShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  fullShape.closePath();
  const fullGeo = new THREE.ExtrudeGeometry(fullShape, extrudeOpts);
  normalizeWaxUvs(fullGeo);

  return { upperGeo, lowerGeo, fullGeo };
}

/** 512×512 手工浮雕火漆蜡封颜色贴图 + 凹凸浮雕 BumpMap（无刺眼过曝，半哑光温润熔蜡质感）。 */
function createWaxSealTextures(variant: 'open' | 'secret'): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const cx = size / 2;
  const cy = size / 2;

  if (cCtx && bCtx) {
    // 1. 熔蜡基底与微翘溢边深浅渐变
    const waxGrad = cCtx.createRadialGradient(cx - 24, cy - 28, 22, cx, cy, 240);
    if (variant === 'open') {
      waxGrad.addColorStop(0, '#B0233F');
      waxGrad.addColorStop(0.56, '#961A34');
      waxGrad.addColorStop(0.76, '#761128');
      waxGrad.addColorStop(0.92, '#A5203C');
      waxGrad.addColorStop(1, '#580B1C');
    } else {
      waxGrad.addColorStop(0, '#27538C');
      waxGrad.addColorStop(0.56, '#1B3B6B');
      waxGrad.addColorStop(0.76, '#12274B');
      waxGrad.addColorStop(0.92, '#28528A');
      waxGrad.addColorStop(1, '#0C1A36');
    }
    cCtx.fillStyle = waxGrad;
    cCtx.fillRect(0, 0, size, size);

    // 凹凸高度图基底：外圈溢蜡高、内圈印章凹槽低
    const bumpGrad = bCtx.createRadialGradient(cx, cy, 10, cx, cy, 240);
    bumpGrad.addColorStop(0, '#888888');
    bumpGrad.addColorStop(0.62, '#6A6A6A');
    bumpGrad.addColorStop(0.74, '#444444');
    bumpGrad.addColorStop(0.86, '#DCDCDC');
    bumpGrad.addColorStop(1, '#989898');
    bCtx.fillStyle = bumpGrad;
    bCtx.fillRect(0, 0, size, size);

    // 2. 内圈浮雕压印环 + 珠边点纹（古铜金描金做旧感）
    const reliefColor = variant === 'open' ? 'rgba(232, 188, 114, 0.72)' : 'rgba(198, 222, 255, 0.76)';
    const reliefSoft = variant === 'open' ? 'rgba(232, 188, 114, 0.36)' : 'rgba(198, 222, 255, 0.38)';

    const drawRelief = (ctx: CanvasRenderingContext2D, stroke: string, fill: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = stroke;
      ctx.fillStyle = fill;

      // 浮雕外环
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 154, 0, Math.PI * 2);
      ctx.stroke();

      // 24 颗古典细珠环
      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 130, Math.sin(a) * 130, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 中心精致浮雕八芒冬日星花纹
      ctx.lineWidth = 7;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const len = i % 2 === 0 ? 96 : 62;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.stroke();

        // 末端花瓣小菱形
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (len + 8), Math.sin(a) * (len + 8), i % 2 === 0 ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // 中心实心小花蕊
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawRelief(cCtx, reliefColor, reliefColor);
    drawRelief(bCtx, '#FFFFFF', '#FFFFFF');

    // 轻微手工蜡面颗粒质感
    const rand = createSeededRandom(variant === 'open' ? 51201 : 51202);
    for (let i = 0; i < 900; i += 1) {
      cCtx.fillStyle = reliefSoft;
      cCtx.globalAlpha = 0.04 + rand() * 0.05;
      cCtx.fillRect(rand() * size, rand() * size, 2, 2);
    }
    cCtx.globalAlpha = 1;
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

/* ------------------------------------------------------------------ */
/* 1. 混元精雕高模邮筒 + 发光星环冲击波 + 柔软起伏星光雪丘                 */
/* ------------------------------------------------------------------ */

function FallbackSculptedPostbox() {
  return (
    <group>
      <mesh position={[0, 0.14, 0]}>
        <cylinderGeometry args={[0.5, 0.58, 0.28, 24]} />
        <meshPhysicalMaterial color="#3C1120" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, 1.15, 0]}>
        <cylinderGeometry args={[0.42, 0.45, 1.75, 24]} />
        <meshPhysicalMaterial color="#A32046" metalness={0.42} roughness={0.26} clearcoat={0.9} />
      </mesh>
      <mesh position={[0, 2.08, 0]}>
        <sphereGeometry args={[0.46, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        <meshPhysicalMaterial color="#A32046" metalness={0.42} roughness={0.26} clearcoat={0.9} />
      </mesh>
    </group>
  );
}

function SculptedPostboxHero3D({
  elapsedRef,
  replyDeliverToken,
}: {
  elapsedRef: React.MutableRefObject<number>;
  replyDeliverToken: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const slotLightRef = useRef<THREE.PointLight>(null);
  const haloRef = useRef<THREE.Sprite>(null);
  const impactRing1Ref = useRef<THREE.Mesh>(null);
  const impactRing2Ref = useRef<THREE.Mesh>(null);
  const impactRing1MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const impactRing2MatRef = useRef<THREE.MeshBasicMaterial>(null);

  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const deliverAgeRef = useRef(-1);
  const lastReplyRef = useRef(replyDeliverToken);

  // 柔和起伏的微光雪丘地面（替代硬平圆盘！）
  const snowHillGeo = useMemo(() => {
    const g = new THREE.CircleGeometry(7.2, 48, 0, Math.PI * 2);
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const mound = Math.exp(-r * r * 0.14) * 0.24;
      const undulate = (Math.sin(x * 0.75) * Math.cos(z * 0.65)) * 0.08 * clamp01(r / 2.2);
      const edgeDrop = -Math.pow(clamp01(r / 7.2), 2.4) * 0.65;
      pos.setY(i, mound + undulate + edgeDrop);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  const groundPoolTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
      g.addColorStop(0, 'rgba(255, 214, 146, 0.45)');
      g.addColorStop(0.45, 'rgba(255, 148, 206, 0.16)');
      g.addColorStop(1, 'rgba(255, 148, 206, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => {
    return () => {
      haloTex.dispose();
      snowHillGeo.dispose();
      groundPoolTex.dispose();
    };
  }, [haloTex, snowHillGeo, groundPoolTex]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const mood = usePostboxTheaterStore.getState().mood;

    if (replyDeliverToken !== lastReplyRef.current) {
      lastReplyRef.current = replyDeliverToken;
      deliverAgeRef.current = 0;
    }
    if (deliverAgeRef.current >= 0) {
      deliverAgeRef.current += safeDt;
      if (deliverAgeRef.current > 3.4) deliverAgeRef.current = -1;
    }

    // 流星信使撞击邮筒（0.92s）或回信三段动画入箱（2.02s）时的震撼闪光与雪地金环涟漪
    const introImpactAge = t - INTRO_IMPACT_T;
    const deliverImpactAge = deliverAgeRef.current - 2.02;
    const activeAge =
      deliverImpactAge >= 0 && deliverImpactAge < 1.3
        ? deliverImpactAge
        : introImpactAge >= 0 && introImpactAge < 1.4
          ? introImpactAge
          : -1;

    const flare = activeAge >= 0 ? Math.exp(-activeAge * 3.8) : 0;
    const warmMood = mood === 'warm_glow' ? 1 : 0;

    if (groupRef.current) {
      const bounce = activeAge >= 0 && activeAge < 0.45 ? Math.sin(activeAge * 36) * 0.025 * flare : 0;
      groupRef.current.rotation.z = bounce;
    }
    if (slotLightRef.current) {
      slotLightRef.current.intensity = 3.2 + flare * 9.5 + warmMood * 2.8 + Math.sin(ct * 2.3) * 0.3;
    }
    if (haloRef.current) {
      const s = 1.25 + flare * 2.2 + warmMood * 0.45 + Math.sin(ct * 2.4) * 0.1;
      haloRef.current.scale.set(s, s, 1);
    }

    // 双圈雪地暖金冲击光环
    if (impactRing1Ref.current && impactRing1MatRef.current) {
      const p = clamp01(activeAge / 1.15);
      const show = activeAge >= 0 && p < 1;
      impactRing1Ref.current.visible = show;
      if (show) {
        impactRing1Ref.current.scale.setScalar(0.55 + easeOutCubic(p) * 4.2);
        impactRing1MatRef.current.opacity = (1 - easeOutCubic(p)) * 0.78;
      }
    }
    if (impactRing2Ref.current && impactRing2MatRef.current) {
      const p = clamp01((activeAge - 0.14) / 1.15);
      const show = activeAge >= 0.14 && p < 1;
      impactRing2Ref.current.visible = show;
      if (show) {
        impactRing2Ref.current.scale.setScalar(0.55 + easeOutCubic(p) * 5.2);
        impactRing2MatRef.current.opacity = (1 - easeOutCubic(p)) * 0.56;
      }
    }
  });

  return (
    <group>
      {/* 起伏雪丘地面 + 柔和径向暖金反光晕 */}
      <mesh position={[0, GROUND_Y - 0.16, -1.8]} geometry={snowHillGeo}>
        <meshStandardMaterial
          color="#1E2846"
          emissive="#101834"
          emissiveIntensity={0.42}
          roughness={0.82}
          metalness={0.08}
        />
      </mesh>
      <mesh position={[POSTBOX_POS.x, GROUND_Y + 0.06, POSTBOX_POS.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[5.4, 5.4]} />
        <meshBasicMaterial
          map={groundPoolTex}
          transparent
          opacity={0.82}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 撞击扩散双金环 */}
      <mesh
        ref={impactRing1Ref}
        position={[POSTBOX_POS.x, GROUND_Y + 0.08, POSTBOX_POS.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <ringGeometry args={[0.92, 1.0, 64]} />
        <meshBasicMaterial
          ref={impactRing1MatRef}
          color={new THREE.Color('#FFE49C').multiplyScalar(1.6)}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh
        ref={impactRing2Ref}
        position={[POSTBOX_POS.x, GROUND_Y + 0.08, POSTBOX_POS.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <ringGeometry args={[0.94, 1.0, 64]} />
        <meshBasicMaterial
          ref={impactRing2MatRef}
          color={new THREE.Color('#FF98D2').multiplyScalar(1.5)}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 混元 3D Pro 精雕高模邮筒（正面朝向镜头 + 暖金信缝微光） */}
      <group ref={groupRef} position={POSTBOX_POS} rotation={[0, 0.14, 0]}>
        <ModelSlot id="postbox" scale={1.82} fallback={<FallbackSculptedPostbox />} />

        <sprite ref={haloRef} position={[0, 1.55, 0.56]} scale={[1.3, 1.3, 1]}>
          <spriteMaterial
            map={haloTex}
            color="#FFE29E"
            transparent
            opacity={0.72}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        <pointLight
          ref={slotLightRef}
          position={[0, 1.55, 0.85]}
          color="#FFD98E"
          intensity={3.5}
          distance={12}
          decay={2}
        />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 2. 开场 0.0–0.95s 极光流星折纸信使俯冲 + 0.95–2.6s 螺旋金带托信升空   */
/* ------------------------------------------------------------------ */

function IntroStarMessenger3D({ elapsedRef }: { elapsedRef: React.MutableRefObject<number> }) {
  const dartRef = useRef<THREE.Group>(null);
  const trailRef = useRef<THREE.Points>(null);
  const spiralRibbonRef = useRef<THREE.Mesh>(null);
  const spiralMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const planeGeo = useMemo(createOrigamiPlaneGeometry, []);
  const pinpointTex = useMemo(createPinpointStarTexture, []);

  const TRAIL_LEN = 55;
  const trailGeo = useMemo(() => {
    const pos = new Float32Array(TRAIL_LEN * 3);
    pos.fill(-999);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  const trailPts = useRef<Array<[number, number, number]>>([]);

  // 从邮筒口向上舒展的细锐螺旋金丝托信光带
  const { spiralGeo, totalSpiralIndices } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const steps = 160;
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const a = u * Math.PI * 3.8;
      const r = THREE.MathUtils.lerp(0.12, 1.35, Math.sin(u * Math.PI * 0.85));
      const y = MAIL_SLOT_WORLD.y + u * 2.55;
      const z = THREE.MathUtils.lerp(MAIL_SLOT_WORLD.z, 1.25, easeInOutCubic(u));
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, z + Math.sin(a) * r * 0.35));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 180, 0.018, 6, false);
    return { spiralGeo: tube, totalSpiralIndices: tube.index ? tube.index.count : 0 };
  }, []);

  const pNow = useMemo(() => new THREE.Vector3(), []);
  const pNext = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    return () => {
      planeGeo.dispose();
      pinpointTex.dispose();
      trailGeo.dispose();
      spiralGeo.dispose();
    };
  }, [planeGeo, pinpointTex, trailGeo, spiralGeo]);

  const evalDivePos = (u: number, out: THREE.Vector3) => {
    const s = easeInOutCubic(u);
    const x = THREE.MathUtils.lerp(5.8, MAIL_SLOT_WORLD.x, s) + Math.sin(u * Math.PI) * 1.1;
    const y = THREE.MathUtils.lerp(6.8, MAIL_SLOT_WORLD.y, Math.pow(s, 1.1)) + Math.sin(u * Math.PI) * 0.45;
    const z = THREE.MathUtils.lerp(-9.5, MAIL_SLOT_WORLD.z, s);
    return out.set(x, y, z);
  };

  useFrame(() => {
    const t = elapsedRef.current;

    // 0.0–0.92s：发光流星折纸信使自苍穹俯冲扎入邮筒
    if (t < 0.04) {
      trailPts.current = [];
    }
    const diving = t >= 0 && t <= INTRO_IMPACT_T + 0.08;
    if (dartRef.current) {
      dartRef.current.visible = diving;
      if (diving) {
        const u = clamp01(t / INTRO_IMPACT_T);
        evalDivePos(u, pNow);
        evalDivePos(Math.min(1, u + 0.03), pNext);
        dartRef.current.position.copy(pNow);
        dartRef.current.lookAt(pNext);
        dartRef.current.scale.setScalar(THREE.MathUtils.lerp(1.1, 0.38, u));
        trailPts.current.unshift([pNow.x, pNow.y, pNow.z]);
        if (trailPts.current.length > TRAIL_LEN) trailPts.current.pop();
      }
    }

    if (trailRef.current) {
      const showTrail = t <= INTRO_IMPACT_T + 0.75 && trailPts.current.length > 0;
      trailRef.current.visible = showTrail;
      if (showTrail) {
        const attr = trailGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < TRAIL_LEN; i += 1) {
          const pt = trailPts.current[i];
          if (pt) attr.setXYZ(i, pt[0], pt[1], pt[2]);
          else attr.setXYZ(i, 0, -999, 0);
        }
        attr.needsUpdate = true;
      }
    }

    // 0.92–2.95s：螺旋金丝光带托举两封信封腾空，随后轻柔隐去
    const ribbonU = clamp01((t - INTRO_IMPACT_T) / 1.25);
    const ribbonFade =
      t < INTRO_IMPACT_T
        ? 0
        : t < 2.2
          ? 1
          : 1 - easeOutCubic(clamp01((t - 2.2) / 0.85));

    if (spiralRibbonRef.current && spiralMatRef.current) {
      const show = ribbonU > 0.01 && ribbonFade > 0.01;
      spiralRibbonRef.current.visible = show;
      if (show) {
        spiralGeo.setDrawRange(0, Math.floor(easeInOutCubic(ribbonU) * totalSpiralIndices));
        spiralMatRef.current.opacity = ribbonFade * 0.78;
      }
    }
  });

  return (
    <group>
      <group ref={dartRef} visible={false}>
        <mesh geometry={planeGeo}>
          <meshStandardMaterial
            color="#FFF9E6"
            emissive="#FFD982"
            emissiveIntensity={1.6}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
        <pointLight color="#FFE49E" intensity={4.8} distance={7} decay={2} />
      </group>

      <points ref={trailRef} geometry={trailGeo} frustumCulled={false} visible={false}>
        <pointsMaterial
          map={pinpointTex}
          color="#FFE39B"
          size={0.28}
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      <mesh ref={spiralRibbonRef} geometry={spiralGeo} visible={false}>
        <meshBasicMaterial
          ref={spiralMatRef}
          color={new THREE.Color('#FFE8A6').multiplyScalar(1.75)}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 3. 悬挂微光萤火星灯串 + 电影散景光斑 + 远空漂流折纸信使 + 单晶飘雪       */
/* ------------------------------------------------------------------ */

const SNOW_COUNT = 92;
const BOKEH_COUNT = 22;

function PolarPostAtmosphere3D() {
  const snowRef = useRef<THREE.Points>(null);
  const bokehRef = useRef<THREE.Points>(null);
  const skyPlanesRef = useRef<Array<THREE.Mesh | null>>([]);
  const meteorRef = useRef<THREE.Mesh>(null);
  const meteorAgeRef = useRef(-1);
  const lastMoodRef = useRef('neutral');

  const snowTex = useMemo(createPinpointStarTexture, []);
  const bokehTex = useMemo(createCinemaBokehTexture, []);
  const miniPlaneGeo = useMemo(createOrigamiPlaneGeometry, []);

  // 两条悬于背景极光夜空的微光萤火星灯串（替代粗糙路灯！）
  const garlandPoints = useMemo(() => {
    const pts: Array<{ x: number; y: number; z: number; warm: boolean }> = [];
    for (let strand = 0; strand < 2; strand += 1) {
      const count = 18;
      for (let i = 0; i < count; i += 1) {
        const u = i / (count - 1);
        const x = THREE.MathUtils.lerp(-5.4, 5.4, u);
        const sag = Math.sin(u * Math.PI) * (strand === 0 ? 1.15 : 0.85);
        const y = (strand === 0 ? 3.55 : 2.65) - sag;
        const z = strand === 0 ? -4.2 : -5.6;
        pts.push({ x, y, z, warm: i % 3 !== 0 });
      }
    }
    return pts;
  }, []);

  const garlandGeo = useMemo(() => {
    const pos = new Float32Array(garlandPoints.length * 3);
    const col = new Float32Array(garlandPoints.length * 3);
    const cWarm = new THREE.Color('#FFE49C').multiplyScalar(1.4);
    const cPink = new THREE.Color('#FFB0DC').multiplyScalar(1.3);
    garlandPoints.forEach((p, idx) => {
      pos[idx * 3] = p.x;
      pos[idx * 3 + 1] = p.y;
      pos[idx * 3 + 2] = p.z;
      const c = p.warm ? cWarm : cPink;
      col[idx * 3] = c.r;
      col[idx * 3 + 1] = c.g;
      col[idx * 3 + 2] = c.b;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, [garlandPoints]);

  const bokehGeo = useMemo(() => {
    const rand = createSeededRandom(445566);
    const pos = new Float32Array(BOKEH_COUNT * 3);
    for (let i = 0; i < BOKEH_COUNT; i += 1) {
      pos[i * 3] = (rand() - 0.5) * 11.5;
      pos[i * 3 + 1] = -1.6 + rand() * 6.5;
      pos[i * 3 + 2] = -3.0 - rand() * 6.5;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const { snowGeo, seeds } = useMemo(() => {
    const rand = createSeededRandom(889977);
    const pos = new Float32Array(SNOW_COUNT * 3);
    const list = Array.from({ length: SNOW_COUNT }, (_, i) => {
      const x = (rand() - 0.5) * 15;
      const y = GROUND_Y + rand() * 10;
      const z = -6.5 + rand() * 9.5;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      return {
        x,
        y,
        z,
        speed: 0.38 + rand() * 0.45,
        phase: rand() * Math.PI * 2,
      };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { snowGeo: g, seeds: list };
  }, []);

  // 4 架极远处悠然掠过极光苍穹的微光折纸信使
  const skyMessengerSeeds = useMemo(
    () => [
      { y: 3.8, z: -11.5, speed: 0.95, phase: 0.1 },
      { y: 4.9, z: -14.2, speed: 0.72, phase: 3.4 },
      { y: 2.9, z: -12.8, speed: 0.85, phase: 6.2 },
    ],
    [],
  );

  useEffect(() => {
    return () => {
      snowTex.dispose();
      bokehTex.dispose();
      miniPlaneGeo.dispose();
      garlandGeo.dispose();
      bokehGeo.dispose();
      snowGeo.dispose();
    };
  }, [snowTex, bokehTex, miniPlaneGeo, garlandGeo, bokehGeo, snowGeo]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const mood = usePostboxTheaterStore.getState().mood;

    if (mood === 'meteor' && lastMoodRef.current !== 'meteor') {
      meteorAgeRef.current = 0;
    }
    lastMoodRef.current = mood;

    if (bokehRef.current) {
      bokehRef.current.position.y = Math.sin(t * 0.35) * 0.14;
    }

    const speedFactor = mood === 'snow_slow' ? 0.35 : 1.0;
    if (snowRef.current) {
      const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_COUNT; i += 1) {
        const s = seeds[i];
        s.y -= s.speed * speedFactor * safeDt;
        if (s.y < GROUND_Y) s.y = GROUND_Y + 9.8;
        attr.setXYZ(
          i,
          s.x + Math.sin(t * 0.65 + s.phase) * 0.32,
          s.y,
          s.z + Math.cos(t * 0.55 + s.phase) * 0.32,
        );
      }
      attr.needsUpdate = true;
    }

    // 远空折纸信使缓缓滑翔
    skyMessengerSeeds.forEach((m, idx) => {
      const node = skyPlanesRef.current[idx];
      if (!node) return;
      const span = 22;
      const x = (((t * m.speed + m.phase * 3) % span) - span * 0.5);
      node.position.set(x, m.y + Math.sin(t * 0.9 + m.phase) * 0.35, m.z);
      node.rotation.set(0.08, Math.PI * 0.5, Math.sin(t * 1.4 + m.phase) * 0.14);
    });

    // 情绪触发流星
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
  });

  return (
    <group>
      {/* 背景悬挂萤火星灯串 */}
      <points geometry={garlandGeo} frustumCulled={false}>
        <pointsMaterial
          map={snowTex}
          vertexColors
          size={0.34}
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      {/* 柔和电影景深散景光斑（Bokeh） */}
      <points ref={bokehRef} geometry={bokehGeo} frustumCulled={false}>
        <pointsMaterial
          map={bokehTex}
          color="#FFD8EE"
          size={1.05}
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      {/* 单晶雪花 */}
      <points ref={snowRef} geometry={snowGeo} frustumCulled={false}>
        <pointsMaterial
          map={snowTex}
          color="#FFF5FB"
          size={0.14}
          transparent
          opacity={0.68}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      {/* 远空悠然掠过的微光折纸信使 */}
      {skyMessengerSeeds.map((_, idx) => (
        <mesh
          key={`distant-plane-${idx}`}
          ref={(el) => {
            skyPlanesRef.current[idx] = el;
          }}
          geometry={miniPlaneGeo}
          scale={0.36}
        >
          <meshBasicMaterial
            color={new THREE.Color('#FFF0C4').multiplyScalar(1.35)}
            transparent
            opacity={0.55}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ))}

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
/* 4. 双封 3D 实体鎏金信封（全宽高比防裁切 + 跃出信纸物理衔接）             */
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
  const letterJumpToken = usePostboxTheaterStore((s) => s.letterJumpToken);
  const letterJumpTarget = usePostboxTheaterStore((s) => s.letterJumpTarget);
  const chainShatterToken = usePostboxTheaterStore((s) => s.chainShatterToken);
  const setStage = usePostboxTheaterStore((s) => s.setStage);
  const triggerLetterJump = usePostboxTheaterStore((s) => s.triggerLetterJump);

  const isSecretReady = secretUnlocked || demoMidnightMode || isSecretLetterUnlocked();

  const openEnvRef = useRef<THREE.Group>(null);
  const openFlapRef = useRef<THREE.Group>(null);
  const openWaxUpperRef = useRef<THREE.Group>(null);
  const openWaxLowerRef = useRef<THREE.Group>(null);
  const openTearGlowRef = useRef<THREE.Mesh>(null);
  const openJumpSheetRef = useRef<THREE.Mesh>(null);

  const secretEnvRef = useRef<THREE.Group>(null);
  const secretFlapRef = useRef<THREE.Group>(null);
  const secretWaxUpperRef = useRef<THREE.Group>(null);
  const secretWaxLowerRef = useRef<THREE.Group>(null);
  const secretTearGlowRef = useRef<THREE.Mesh>(null);
  const secretJumpSheetRef = useRef<THREE.Mesh>(null);

  const padlockRef = useRef<THREE.Group>(null);
  const sliceSparkRef = useRef<THREE.Group>(null);

  const waxShardsRef = useRef<THREE.InstancedMesh>(null);
  const chainShardsRef = useRef<THREE.InstancedMesh>(null);

  const openTex = useMemo(() => createEnvelopeTexture('open'), []);
  const secretTex = useMemo(() => createEnvelopeTexture('secret'), []);
  const openFlapTex = useMemo(() => createEnvelopeFlapTexture('open'), []);
  const secretFlapTex = useMemo(() => createEnvelopeFlapTexture('secret'), []);
  const openLiningTex = useMemo(() => createEnvelopeLiningTexture('open'), []);
  const secretLiningTex = useMemo(() => createEnvelopeLiningTexture('secret'), []);
  const openWaxTex = useMemo(() => createWaxSealTextures('open'), []);
  const secretWaxTex = useMemo(() => createWaxSealTextures('secret'), []);
  const splitWaxGeos = useMemo(createSplitWaxSealGeometries, []);
  const glitterMap = useMemo(createCrystalGlitterMap, []);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);

  // 三角形信封盖（归一化 UV 精准贴合双线金箔滚边 + 纸纹贴图）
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
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i += 1) {
      uvs[i * 2] = (pos.getX(i) + 0.85) / 1.7;
      uvs[i * 2 + 1] = (pos.getY(i) + 0.58) / 0.58;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    return g;
  }, []);

  // 翻开盖子时内部露出的三角形星图内衬面
  const flapLiningGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.8, -0.02);
    shape.lineTo(0.8, -0.02);
    shape.lineTo(0, -0.53);
    shape.closePath();
    const g = new THREE.ShapeGeometry(shape);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i += 1) {
      uvs[i * 2] = (pos.getX(i) + 0.8) / 1.6;
      uvs[i * 2 + 1] = (pos.getY(i) + 0.53) / 0.51;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return g;
  }, []);

  const waxShardGeo = useMemo(() => new THREE.TetrahedronGeometry(0.036, 0), []);
  const waxShardMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#A51E3A',
        emissive: '#5C0B1C',
        emissiveIntensity: 0.35,
        metalness: 0.16,
        roughness: 0.35,
        clearcoat: 0.5,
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

  // 两段式物理拆封时间轴：0.0–0.78s 蜡封沿锯齿逐渐撕开 → 0.78–1.42s 信封盖缓缓掀开 → 1.36–1.95s 信纸跃出
  const unsealSeqRef = useRef<{
    active: boolean;
    target: 'open' | 'secret';
    elapsed: number;
    startTear: number;
    jumpFired: boolean;
  }>({ active: false, target: 'open', elapsed: 0, startTear: 0, jumpFired: false });

  const openTearRef = useRef(0);
  const secretTearRef = useRef(0);

  const lastJumpTokenRef = useRef(letterJumpToken);
  const jumpAgeRef = useRef(-1);
  const jumpTargetRef = useRef<'open' | 'secret'>('open');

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
      openFlapTex.dispose();
      secretFlapTex.dispose();
      openLiningTex.dispose();
      secretLiningTex.dispose();
      openWaxTex.map.dispose();
      openWaxTex.bumpMap.dispose();
      secretWaxTex.map.dispose();
      secretWaxTex.bumpMap.dispose();
      splitWaxGeos.upperGeo.dispose();
      splitWaxGeos.lowerGeo.dispose();
      splitWaxGeos.fullGeo.dispose();
      glitterMap.dispose();
      haloTex.dispose();
      flapGeo.dispose();
      flapLiningGeo.dispose();
      waxShardGeo.dispose();
      waxShardMat.dispose();
      chainShardGeo.dispose();
      chainShardMat.dispose();
    };
  }, [
    openTex,
    secretTex,
    openFlapTex,
    secretFlapTex,
    openLiningTex,
    secretLiningTex,
    openWaxTex,
    secretWaxTex,
    splitWaxGeos,
    glitterMap,
    haloTex,
    flapGeo,
    flapLiningGeo,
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

    // 重播时复原蜡封撕裂进度
    if (store.stage === 'intro' && !store.openUnsealed) openTearRef.current = 0;
    if (store.stage === 'intro' && !store.secretUnsealed) secretTearRef.current = 0;

    // 关键修复：aspect < 1.15（含手机竖屏、平板、正方形分屏）全部采用优雅上下错落排布，100% 零左右裁切！
    const aspect = state.size.width / Math.max(1, state.size.height);
    const useStacked = aspect < 1.15;

    if (sealShatterToken !== lastSealTokenRef.current) {
      lastSealTokenRef.current = sealShatterToken;
      sealBurstAgeRef.current = 0;
      waxShardMat.color.set(sealShatterTarget === 'open' ? '#A61E3B' : '#244F8A');
      waxShardMat.emissive.set(sealShatterTarget === 'open' ? '#580A1C' : '#122A54');
      const src = sealShatterTarget === 'open' ? openEnvRef.current : secretEnvRef.current;
      if (src) {
        sealOriginRef.current.copy(src.position);
        sealOriginRef.current.z += 0.12;
      }
      unsealSeqRef.current = {
        active: true,
        target: sealShatterTarget,
        elapsed: 0,
        startTear: store.sealInitialSlice,
        jumpFired: false,
      };
    }
    if (sealBurstAgeRef.current >= 0) {
      sealBurstAgeRef.current += safeDt;
      if (sealBurstAgeRef.current > 1.75) sealBurstAgeRef.current = -1;
    }

    // 推进两段式「蜡封逐渐撕开 → 信封盖逐渐掀开 → 信纸跃出」物理时间轴
    const seq = unsealSeqRef.current;
    if (seq.active) {
      seq.elapsed += safeDt;
      // 根据是否已经手动划过，动态缩短剩余撕蜡时长（手划满只需 0.28s，直接点启封完整演绎 0.78s 撕蜡！）
      const tearDur = THREE.MathUtils.lerp(0.78, 0.28, seq.startTear);
      const tearU = clamp01(seq.elapsed / Math.max(0.18, tearDur));
      const tearVal = THREE.MathUtils.lerp(seq.startTear, 1, easeInOutCubic(tearU));
      if (seq.target === 'open') openTearRef.current = tearVal;
      else secretTearRef.current = tearVal;

      // 蜡封撕开后，0.70s 后触发信纸跃出
      if (!seq.jumpFired && seq.elapsed >= tearDur + 0.56) {
        seq.jumpFired = true;
        jumpAgeRef.current = 0;
        jumpTargetRef.current = seq.target;
      }
      if (seq.elapsed > tearDur + 1.45) {
        seq.active = false;
      }
    } else {
      // 未触发自动拆封前，手指在滑轨上慢划即可实时看到蜡封逐渐撕开！
      if (store.stage === 'inspect_open' && !store.openUnsealed) {
        openTearRef.current = THREE.MathUtils.damp(openTearRef.current, store.sliceProgress * 0.9, 10, safeDt);
      } else if (store.openUnsealed) {
        openTearRef.current = 1;
      }
      if (store.stage === 'inspect_secret' && isSecretReady && !store.secretUnsealed) {
        secretTearRef.current = THREE.MathUtils.damp(secretTearRef.current, store.sliceProgress * 0.9, 10, safeDt);
      } else if (store.secretUnsealed) {
        secretTearRef.current = 1;
      }
    }

    if (letterJumpToken !== lastJumpTokenRef.current) {
      lastJumpTokenRef.current = letterJumpToken;
      jumpAgeRef.current = 0;
      jumpTargetRef.current = letterJumpTarget;
    }
    if (jumpAgeRef.current >= 0) {
      jumpAgeRef.current += safeDt;
      if (jumpAgeRef.current > 1.1) jumpAgeRef.current = -1;
    }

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

    const hoverOpen = Math.sin(ct * 1.4) * 0.065;
    const hoverSecret = Math.cos(ct * 1.3 + 1.1) * 0.065;

    let openScale = useStacked ? 0.84 : 0.92;
    let secretScale = useStacked ? 0.84 : 0.92;
    let openRotX = 0.03;
    let secretRotX = 0.03;
    let openRotY = 0.1 + Math.sin(ct * 0.72) * 0.07;
    let secretRotY = -0.1 + Math.cos(ct * 0.68) * 0.07;
    let openRotZ = 0.03;
    let secretRotZ = -0.03;

    if (store.stage === 'intro') {
      // 0.92s 流星扎进邮筒后，两封信沿螺旋金带优雅升起定格
      const pA = easeInOutCubic(clamp01((t - (INTRO_IMPACT_T + 0.08)) / 1.65));
      const pB = easeInOutCubic(clamp01((t - (INTRO_IMPACT_T + 0.34)) / 1.65));

      const restA = useStacked
        ? new THREE.Vector3(-0.08, 1.18, 1.45)
        : new THREE.Vector3(-1.26, 0.62, 1.35);
      const restB = useStacked
        ? new THREE.Vector3(0.08, -0.14, 1.55)
        : new THREE.Vector3(1.26, 0.52, 1.35);

      const arcA = Math.sin(pA * Math.PI);
      const arcB = Math.sin(pB * Math.PI);

      targetPosA.lerpVectors(MAIL_SLOT_WORLD, restA, pA);
      targetPosA.y += arcA * 1.2;
      targetPosA.x -= arcA * 0.65;

      targetPosB.lerpVectors(MAIL_SLOT_WORLD, restB, pB);
      targetPosB.y += arcB * 1.05;
      targetPosB.x += arcB * 0.75;

      const visA = t >= INTRO_IMPACT_T ? easeOutCubic(clamp01((t - INTRO_IMPACT_T) / 0.55)) : 0;
      const visB = t >= INTRO_IMPACT_T + 0.25 ? easeOutCubic(clamp01((t - (INTRO_IMPACT_T + 0.25)) / 0.55)) : 0;
      openScale *= Math.max(0.001, visA);
      secretScale *= Math.max(0.001, visB);
      openRotY = (1 - pA) * Math.PI * 1.6 + 0.1;
      secretRotY = -(1 - pB) * Math.PI * 1.6 - 0.1;

      if (openEnvRef.current) {
        openEnvRef.current.visible = visA > 0.01;
        openEnvRef.current.position.copy(targetPosA);
        openEnvRef.current.scale.setScalar(openScale);
        openEnvRef.current.rotation.set(0.04, openRotY, openRotZ);
      }
      if (secretEnvRef.current) {
        secretEnvRef.current.visible = visB > 0.01;
        secretEnvRef.current.position.copy(targetPosB);
        secretEnvRef.current.scale.setScalar(secretScale);
        secretEnvRef.current.rotation.set(0.04, secretRotY, secretRotZ);
      }
    } else {
      if (openEnvRef.current) openEnvRef.current.visible = true;
      if (secretEnvRef.current) secretEnvRef.current.visible = true;

      if (store.stage === 'choose') {
        if (useStacked) {
          targetPosA.set(-0.08, 1.18 + hoverOpen, 1.45);
          targetPosB.set(0.08, -0.14 + hoverSecret, 1.55);
        } else {
          targetPosA.set(-1.26, 0.62 + hoverOpen, 1.35);
          targetPosB.set(1.26, 0.52 + hoverSecret, 1.35);
        }
      } else if (store.stage === 'inspect_open') {
        targetPosA.set(0, 0.52 + hoverOpen * 0.4, 2.25);
        openScale = useStacked ? 0.94 : 1.08;
        openRotY = Math.sin(ct * 0.8) * 0.12;
        openRotZ = 0;

        targetPosB.set(3.4, -0.8, -1.2);
        secretScale = 0.42;
      } else if (store.stage === 'inspect_secret') {
        targetPosB.set(0, isSecretReady ? 0.52 + hoverSecret * 0.4 : 0.92 + hoverSecret * 0.35, 2.25);
        secretScale = useStacked ? (isSecretReady ? 0.94 : 0.82) : 1.06;
        secretRotY = Math.sin(ct * 0.8) * 0.12;
        secretRotZ = 0;

        targetPosA.set(-3.4, -0.8, -1.2);
        openScale = 0.42;
      } else if (store.stage === 'reading_open') {
        // 关键设计：读信时敞开的 3D 红金信封稳稳托在祝福信纸正后下方，强化“信纸就是从信封里跳出来的”空间感！
        targetPosA.set(0, -1.48 + hoverOpen * 0.25, 1.85);
        openScale = useStacked ? 1.02 : 1.12;
        openRotX = -0.22;
        openRotY = Math.sin(ct * 0.55) * 0.08;
        openRotZ = 0;

        targetPosB.set(3.8, -1.4, -2.0);
        secretScale = 0.32;
      } else if (store.stage === 'reading_secret') {
        targetPosB.set(0, -1.48 + hoverSecret * 0.25, 1.85);
        secretScale = useStacked ? 1.02 : 1.12;
        secretRotX = -0.22;
        secretRotY = Math.sin(ct * 0.55) * 0.08;
        secretRotZ = 0;

        targetPosA.set(-3.8, -1.4, -2.0);
        openScale = 0.32;
      } else if (store.stage === 'reply') {
        targetPosA.set(-3.2, 1.95 + hoverOpen, -1.0);
        targetPosB.set(3.2, 1.85 + hoverSecret, -1.0);
        openScale = 0.4;
        secretScale = 0.4;
      }

      const lambda = 1 - Math.exp(-5.4 * safeDt);
      if (openEnvRef.current) {
        openEnvRef.current.position.lerp(targetPosA, lambda);
        const curS = THREE.MathUtils.lerp(openEnvRef.current.scale.x, openScale, lambda);
        openEnvRef.current.scale.setScalar(curS);
        openEnvRef.current.rotation.x = THREE.MathUtils.lerp(openEnvRef.current.rotation.x, openRotX, lambda);
        openEnvRef.current.rotation.y = THREE.MathUtils.lerp(openEnvRef.current.rotation.y, openRotY, lambda);
        openEnvRef.current.rotation.z = THREE.MathUtils.lerp(openEnvRef.current.rotation.z, openRotZ, lambda);
      }
      if (secretEnvRef.current) {
        secretEnvRef.current.position.lerp(targetPosB, lambda);
        const curS = THREE.MathUtils.lerp(secretEnvRef.current.scale.x, secretScale, lambda);
        secretEnvRef.current.scale.setScalar(curS);
        secretEnvRef.current.rotation.x = THREE.MathUtils.lerp(secretEnvRef.current.rotation.x, secretRotX, lambda);
        secretEnvRef.current.rotation.y = THREE.MathUtils.lerp(secretEnvRef.current.rotation.y, secretRotY, lambda);
        secretEnvRef.current.rotation.z = THREE.MathUtils.lerp(secretEnvRef.current.rotation.z, secretRotZ, lambda);
      }
    }

    // 严格遵守两段顺序：只有等蜡封撕开进度 >= 0.92 后，三角形信封盖才缓缓掀开！
    const openFlapShouldOpen =
      openTearRef.current >= 0.92 &&
      store.openUnsealed &&
      (store.stage === 'reading_open' || store.stage === 'inspect_open');
    const secretFlapShouldOpen =
      secretTearRef.current >= 0.92 &&
      store.secretUnsealed &&
      (store.stage === 'reading_secret' || store.stage === 'inspect_secret');

    openFlapAngleRef.current = THREE.MathUtils.damp(
      openFlapAngleRef.current,
      openFlapShouldOpen ? -2.48 : 0,
      3.6,
      safeDt,
    );
    secretFlapAngleRef.current = THREE.MathUtils.damp(
      secretFlapAngleRef.current,
      secretFlapShouldOpen ? -2.48 : 0,
      3.6,
      safeDt,
    );

    if (openFlapRef.current) openFlapRef.current.rotation.x = openFlapAngleRef.current;
    if (secretFlapRef.current) secretFlapRef.current.rotation.x = secretFlapAngleRef.current;

    // 实时驱动上下两半熔蜡的「逐渐撬起撕开」物理姿态与暖金裂纹光带
    const applyWaxTearPose = (
      tear: number,
      upper: THREE.Group | null,
      lower: THREE.Group | null,
      glow: THREE.Mesh | null,
      visibleBase: boolean,
    ) => {
      if (upper) {
        const peel = clamp01((tear - 0.15) / 0.85);
        const fadeOut = 1 - clamp01((tear - 0.84) / 0.16);
        upper.visible = visibleBase && fadeOut > 0.02;
        if (upper.visible) {
          upper.position.set(0, -0.54 + peel * 0.15, 0.012 + peel * 0.11);
          upper.rotation.set(-peel * 0.95, 0, peel * 0.12);
          upper.scale.setScalar(Math.max(0.01, fadeOut));
        }
      }
      if (lower) {
        // 下半片蜡封撕裂后仍作为真实残蜡粘在信封袋身上！
        lower.visible = visibleBase;
      }
      if (glow) {
        const showCrack = visibleBase && tear > 0.04 && tear < 0.92;
        glow.visible = showCrack;
        if (showCrack) {
          const width = Math.max(0.05, Math.min(1, tear * 1.15));
          glow.scale.set(width, 0.7 + Math.sin(ct * 32) * 0.25, 1);
        }
      }
    };
    applyWaxTearPose(
      openTearRef.current,
      openWaxUpperRef.current,
      openWaxLowerRef.current,
      openTearGlowRef.current,
      true,
    );
    applyWaxTearPose(
      secretTearRef.current,
      secretWaxUpperRef.current,
      secretWaxLowerRef.current,
      secretTearGlowRef.current,
      isSecretReady,
    );

    // 3D 信纸物理“跃出信封口”动画（0.0–0.85s 从敞开信封口嗖地抽出并前跃展开）
    const updateJumpSheet = (mesh: THREE.Mesh | null, isTarget: boolean) => {
      if (!mesh) return;
      const age = jumpAgeRef.current;
      const active = isTarget && age >= 0 && age < 0.88;
      mesh.visible = active;
      if (active) {
        const u = clamp01(age / 0.88);
        const lift = easeOutCubic(u);
        mesh.position.set(0, 0.08 + lift * 1.15, 0.03 + lift * 0.55);
        mesh.rotation.x = -lift * 0.28;
        mesh.scale.setScalar(0.85 + lift * 0.35);
      }
    };
    updateJumpSheet(openJumpSheetRef.current, jumpTargetRef.current === 'open');
    updateJumpSheet(secretJumpSheetRef.current, jumpTargetRef.current === 'secret');

    if (padlockRef.current) {
      padlockRef.current.rotation.z = Math.sin(ct * 1.8) * 0.14;
    }

    // 实时 3D 划封口金火花裁纸光点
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

    // 火漆碎裂 3D 晶屑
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

    // 星链崩断星海碎钻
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
        // 已拆封信封再次点击：触发 3D 信纸从信封口跃出动画再展平在信封前方！
        triggerLetterJump(target);
        setStage(target === 'open' ? 'reading_open' : 'reading_secret');
      } else {
        setStage(target === 'open' ? 'inspect_open' : 'inspect_secret');
      }
    }
  };

  return (
    <group>
      {/* 1. 暖红烫金实体信封（公开信：金箔滚边三角盖 + 星图内衬 + 有机可撕裂酒红蜡封） */}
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
        <mesh>
          <boxGeometry args={[1.72, 1.12, 0.046]} />
          <meshPhysicalMaterial
            map={openTex}
            bumpMap={glitterMap}
            bumpScale={0.004}
            metalness={0.3}
            roughness={0.34}
            clearcoat={0.55}
            clearcoatRoughness={0.26}
          />
        </mesh>

        {/* 信封三角开口内部鎏金星图内衬（闭合时 100% 藏于三角盖下，掀盖瞬间华丽展露！） */}
        <mesh geometry={flapLiningGeo} position={[0, 0.56, 0.0245]}>
          <meshStandardMaterial map={openLiningTex} roughness={0.45} metalness={0.28} />
        </mesh>

        {/* 仅在抽信跃出瞬间滑出的 3D 暖金信笺 */}
        <mesh ref={openJumpSheetRef} visible={false}>
          <boxGeometry args={[1.46, 0.96, 0.014]} />
          <meshStandardMaterial
            color="#FFF8E6"
            emissive="#FFD584"
            emissiveIntensity={0.7}
            roughness={0.42}
            toneMapped={false}
          />
        </mesh>

        {/* 粘在信封身上的有机酒红蜡封下半片（撕裂后作为真实残蜡保留） */}
        <group ref={openWaxLowerRef} position={[0, 0.02, 0.036]}>
          <mesh geometry={splitWaxGeos.lowerGeo}>
            <meshPhysicalMaterial
              map={openWaxTex.map}
              bumpMap={openWaxTex.bumpMap}
              bumpScale={0.022}
              metalness={0.14}
              roughness={0.34}
              clearcoat={0.58}
              clearcoatRoughness={0.3}
            />
          </mesh>
        </group>

        {/* 蜡封撕裂时的炽金微光裂纹线 */}
        <mesh ref={openTearGlowRef} position={[0, 0.02, 0.068]} visible={false}>
          <planeGeometry args={[0.42, 0.024]} />
          <meshBasicMaterial
            color={new THREE.Color('#FFE8A6').multiplyScalar(2.1)}
            transparent
            opacity={0.92}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        {/* 可翻开 3D 铰链信封盖（金箔双滚边 + 纸纹 + 星图内衬背面 + 可撕离蜡封上半片） */}
        <group ref={openFlapRef} position={[0, 0.56, 0.026]}>
          <mesh geometry={flapGeo}>
            <meshPhysicalMaterial
              map={openFlapTex}
              bumpMap={glitterMap}
              bumpScale={0.004}
              metalness={0.32}
              roughness={0.32}
              clearcoat={0.58}
              clearcoatRoughness={0.24}
            />
          </mesh>
          {/* 三角盖内面鎏金星图内衬 */}
          <mesh geometry={flapLiningGeo} position={[0, 0, -0.014]} rotation={[0, Math.PI, 0]}>
            <meshStandardMaterial map={openLiningTex} roughness={0.42} metalness={0.3} />
          </mesh>
          {/* 有机酒红蜡封上半片（随撕开进度翘起分离！） */}
          <group ref={openWaxUpperRef} position={[0, -0.54, 0.01]}>
            <mesh geometry={splitWaxGeos.upperGeo}>
              <meshPhysicalMaterial
                map={openWaxTex.map}
                bumpMap={openWaxTex.bumpMap}
                bumpScale={0.022}
                metalness={0.14}
                roughness={0.34}
                clearcoat={0.58}
                clearcoatRoughness={0.3}
              />
            </mesh>
          </group>
        </group>
      </group>

      {/* 2. 午夜蓝银实体星封（零点密信：银金滚边三角盖 + 星空内衬 + 深海蓝金有机蜡封） */}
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
            bumpMap={glitterMap}
            bumpScale={0.004}
            metalness={0.36}
            roughness={0.3}
            clearcoat={0.62}
            clearcoatRoughness={0.22}
          />
        </mesh>

        <mesh geometry={flapLiningGeo} position={[0, 0.56, 0.0245]}>
          <meshStandardMaterial map={secretLiningTex} roughness={0.42} metalness={0.32} />
        </mesh>

        <mesh ref={secretJumpSheetRef} visible={false}>
          <boxGeometry args={[1.46, 0.96, 0.014]} />
          <meshStandardMaterial
            color="#DCEAFF"
            emissive="#7EA8FF"
            emissiveIntensity={0.72}
            roughness={0.4}
            toneMapped={false}
          />
        </mesh>

        <group ref={secretWaxLowerRef} position={[0, 0.02, 0.036]}>
          <mesh geometry={splitWaxGeos.lowerGeo}>
            <meshPhysicalMaterial
              map={secretWaxTex.map}
              bumpMap={secretWaxTex.bumpMap}
              bumpScale={0.022}
              metalness={0.18}
              roughness={0.32}
              clearcoat={0.6}
              clearcoatRoughness={0.28}
            />
          </mesh>
        </group>

        <mesh ref={secretTearGlowRef} position={[0, 0.02, 0.068]} visible={false}>
          <planeGeometry args={[0.42, 0.024]} />
          <meshBasicMaterial
            color={new THREE.Color('#C8E4FF').multiplyScalar(2.1)}
            transparent
            opacity={0.92}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        <group ref={secretFlapRef} position={[0, 0.56, 0.026]}>
          <mesh geometry={flapGeo}>
            <meshPhysicalMaterial
              map={secretFlapTex}
              bumpMap={glitterMap}
              bumpScale={0.004}
              metalness={0.38}
              roughness={0.28}
              clearcoat={0.64}
              clearcoatRoughness={0.22}
            />
          </mesh>
          <mesh geometry={flapLiningGeo} position={[0, 0, -0.014]} rotation={[0, Math.PI, 0]}>
            <meshStandardMaterial map={secretLiningTex} roughness={0.4} metalness={0.32} />
          </mesh>
          <group ref={secretWaxUpperRef} position={[0, -0.54, 0.01]}>
            <mesh geometry={splitWaxGeos.upperGeo}>
              <meshPhysicalMaterial
                map={secretWaxTex.map}
                bumpMap={secretWaxTex.bumpMap}
                bumpScale={0.022}
                metalness={0.18}
                roughness={0.32}
                clearcoat={0.6}
                clearcoatRoughness={0.28}
              />
            </mesh>
          </group>
        </group>

        {/* 未解锁时精准贴合对角线的金色星尘细链 + 八角星辰徽章锁 */}
        {!isSecretReady ? (
          <group position={[0, 0, 0.032]}>
            <mesh rotation={[0, 0, 0.994]}>
              <cylinderGeometry args={[0.011, 0.011, 1.94, 8]} />
              <meshBasicMaterial color={new THREE.Color('#FFE49C').multiplyScalar(1.45)} toneMapped={false} />
            </mesh>
            <mesh rotation={[0, 0, -0.994]}>
              <cylinderGeometry args={[0.011, 0.011, 1.94, 8]} />
              <meshBasicMaterial color={new THREE.Color('#C4DCFF').multiplyScalar(1.4)} toneMapped={false} />
            </mesh>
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
/* 5. 签收起飞折纸星鸽纸飞机 & 投递 2027 回信弧线入箱                     */
/* ------------------------------------------------------------------ */

function OrigamiStarPlane3D({ paperPlaneToken }: { paperPlaneToken: number }) {
  const planeRef = useRef<THREE.Group>(null);
  const trailRef = useRef<THREE.Points>(null);
  const ageRef = useRef(-1);
  const lastTokenRef = useRef(paperPlaneToken);

  const planeGeo = useMemo(createOrigamiPlaneGeometry, []);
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
    const y = THREE.MathUtils.lerp(0.25, 7.8, Math.pow(u, 1.15)) + Math.sin(u * Math.PI * 3) * 0.25;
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

function ReplyFlightEnvelope3D({ replyDeliverToken }: { replyDeliverToken: number }) {
  const rootRef = useRef<THREE.Group>(null);
  const flapRef = useRef<THREE.Group>(null);
  const letterRef = useRef<THREE.Mesh>(null);
  const waxRef = useRef<THREE.Mesh>(null);
  const sealFlashRef = useRef<THREE.Sprite>(null);

  const ageRef = useRef(-1);
  const lastTokenRef = useRef(replyDeliverToken);
  const hoverCenter = useMemo(() => new THREE.Vector3(0, 0.58, 2.15), []);
  const pos = useMemo(() => new THREE.Vector3(), []);

  const envTex = useMemo(() => createEnvelopeTexture('open'), []);
  const flapTex = useMemo(() => createEnvelopeFlapTexture('open'), []);
  const liningTex = useMemo(() => createEnvelopeLiningTexture('open'), []);
  const waxTex = useMemo(() => createWaxSealTextures('open'), []);
  const splitWax = useMemo(createSplitWaxSealGeometries, []);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);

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
    const posAttr = g.getAttribute('position') as THREE.BufferAttribute;
    const uvs = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i += 1) {
      uvs[i * 2] = (posAttr.getX(i) + 0.85) / 1.7;
      uvs[i * 2 + 1] = (posAttr.getY(i) + 0.58) / 0.58;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    return g;
  }, []);

  useEffect(() => {
    return () => {
      envTex.dispose();
      flapTex.dispose();
      liningTex.dispose();
      waxTex.map.dispose();
      waxTex.bumpMap.dispose();
      splitWax.upperGeo.dispose();
      splitWax.lowerGeo.dispose();
      splitWax.fullGeo.dispose();
      haloTex.dispose();
      flapGeo.dispose();
    };
  }, [envTex, flapTex, liningTex, waxTex, splitWax, haloTex, flapGeo]);

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);
    if (replyDeliverToken !== lastTokenRef.current) {
      lastTokenRef.current = replyDeliverToken;
      ageRef.current = 0;
    }
    // 三段完整物理投递（总长 2.15s）：
    // 0.00–0.68s：象牙回信纸竖直滑入敞开的 3D 信封；
    // 0.68–1.28s：信封盖缓缓合拢 + 有机酒红蜡封「咚」地盖章落印；
    // 1.28–2.15s：封好口的 3D 回信信封翻转半圈，划着弧线精准飞入精雕邮筒投信口！
    if (ageRef.current < 0 || ageRef.current > 2.18) {
      if (rootRef.current) rootRef.current.visible = false;
      return;
    }

    ageRef.current += safeDt;
    const t = ageRef.current;

    if (rootRef.current) {
      rootRef.current.visible = true;
      if (t < 1.28) {
        const popIn = easeOutCubic(clamp01(t / 0.28));
        rootRef.current.position.copy(hoverCenter);
        rootRef.current.position.y -= (1 - popIn) * 0.35;
        rootRef.current.rotation.set(0.06, Math.sin(t * 2.2) * 0.08, 0);
        rootRef.current.scale.setScalar(0.76 * popIn);
      } else {
        const u = clamp01((t - 1.28) / 0.85);
        const eased = easeInOutCubic(u);
        pos.lerpVectors(hoverCenter, MAIL_SLOT_WORLD, eased);
        pos.y += Math.sin(u * Math.PI) * 1.1;
        rootRef.current.position.copy(pos);
        rootRef.current.rotation.set(
          u * Math.PI * 1.35,
          u * Math.PI * 2.0,
          Math.sin(u * Math.PI) * 0.32,
        );
        rootRef.current.scale.setScalar(THREE.MathUtils.lerp(0.76, 0.14, eased));
      }
    }

    // Beat 1：象牙回信纸滑入敞开信封口袋
    if (letterRef.current) {
      const showSheet = t < 0.78;
      letterRef.current.visible = showSheet;
      if (showSheet) {
        const slideP = easeInOutCubic(clamp01((t - 0.12) / 0.56));
        letterRef.current.position.set(0, THREE.MathUtils.lerp(1.22, 0.04, slideP), 0.025);
        letterRef.current.scale.set(0.88, THREE.MathUtils.lerp(1.0, 0.85, slideP), 1);
      }
    }

    // Beat 2：信封盖缓缓合上（-2.4 -> 0）
    if (flapRef.current) {
      const closeP = easeInOutCubic(clamp01((t - 0.68) / 0.36));
      flapRef.current.rotation.x = THREE.MathUtils.lerp(-2.4, 0, closeP);
    }

    // Beat 2 后半：有机红金蜡封「咚」地压印封口
    if (waxRef.current) {
      const showWax = t >= 0.96;
      waxRef.current.visible = showWax;
      if (showWax) {
        const stampP = easeOutCubic(clamp01((t - 0.96) / 0.2));
        waxRef.current.scale.setScalar(THREE.MathUtils.lerp(2.15, 1.0, stampP));
      }
    }

    if (sealFlashRef.current) {
      const flashAge = t - 0.98;
      const showFlash = flashAge >= 0 && flashAge < 0.42;
      sealFlashRef.current.visible = showFlash;
      if (showFlash) {
        const fp = flashAge / 0.42;
        sealFlashRef.current.scale.setScalar(0.5 + fp * 1.8);
        (sealFlashRef.current.material as THREE.SpriteMaterial).opacity = (1 - fp) * 0.85;
      }
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      <mesh>
        <boxGeometry args={[1.72, 1.12, 0.046]} />
        <meshPhysicalMaterial map={envTex} metalness={0.32} roughness={0.34} clearcoat={0.58} />
      </mesh>
      <mesh position={[0, 0.24, 0.024]}>
        <planeGeometry args={[1.56, 0.54]} />
        <meshStandardMaterial map={liningTex} roughness={0.42} metalness={0.28} />
      </mesh>
      {/* 滑入信封的暖象牙回信纸 */}
      <mesh ref={letterRef} position={[0, 1.2, 0.025]}>
        <boxGeometry args={[1.48, 0.96, 0.014]} />
        <meshStandardMaterial color="#FFF9EA" emissive="#FFE0A0" emissiveIntensity={0.42} roughness={0.5} />
      </mesh>
      {/* 可合拢三角盖 */}
      <group ref={flapRef} position={[0, 0.56, 0.026]}>
        <mesh geometry={flapGeo}>
          <meshPhysicalMaterial map={flapTex} metalness={0.32} roughness={0.32} clearcoat={0.58} />
        </mesh>
      </group>
      {/* 压印封口的有机蜡封 */}
      <mesh ref={waxRef} geometry={splitWax.fullGeo} position={[0, 0.02, 0.038]} visible={false}>
        <meshPhysicalMaterial
          map={waxTex.map}
          bumpMap={waxTex.bumpMap}
          bumpScale={0.022}
          metalness={0.14}
          roughness={0.34}
          clearcoat={0.58}
        />
      </mesh>
      <sprite ref={sealFlashRef} position={[0, 0.02, 0.08]} visible={false}>
        <spriteMaterial
          map={haloTex}
          color="#FFE6A2"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      <pointLight color="#FFE49C" intensity={3.5} distance={6} decay={2} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 6. 全宽高比自适应电影运镜（流星下摇追踪 → 螺旋出信拉远 → 托信阅读）     */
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

    // 数学精确反推安全观测距离：无论竖屏 / 正方形分屏 / 宽屏，100% 完整框住信封与精雕邮筒！
    const aspect = Math.max(0.42, state.size.width / Math.max(1, state.size.height));
    const useStacked = aspect < 1.15;
    const targetFov = useStacked ? 45 : 42;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(targetFov * 0.5));
    const requiredHalfW = useStacked ? 1.38 : 2.38;
    const safeChooseZ = Math.max(
      useStacked ? 6.9 : 5.9,
      requiredHalfW / (tanHalfFov * aspect) + 1.55,
    );
    const safeInspectZ = Math.max(5.2, 1.18 / (tanHalfFov * aspect) + 2.25);

    const breatheX = Math.sin(ct * 0.42) * 0.11;
    const breatheY = Math.cos(ct * 0.36) * 0.055;

    if (stage === 'intro') {
      if (t < INTRO_IMPACT_T) {
        // 0.0–0.92s：仰望北极星与极光，追拍发光流星折纸信使俯冲砸进邮筒！
        const p = easeInOutCubic(clamp01(t / INTRO_IMPACT_T));
        desiredPos.set(
          THREE.MathUtils.lerp(0.85, 0.15, p),
          THREE.MathUtils.lerp(1.4, -0.35, p),
          THREE.MathUtils.lerp(5.2, 4.6, p),
        );
        desiredTarget.set(
          THREE.MathUtils.lerp(1.4, 0, p),
          THREE.MathUtils.lerp(3.2, MAIL_SLOT_WORLD.y, p),
          THREE.MathUtils.lerp(-4.8, MAIL_SLOT_WORLD.z, p),
        );
      } else {
        // 0.92–2.95s：随螺旋金带托起两封信封平滑拉远至完美英雄全景
        const p = easeInOutCubic(clamp01((t - INTRO_IMPACT_T) / (INTRO_DURATION - INTRO_IMPACT_T)));
        desiredPos.set(
          THREE.MathUtils.lerp(0.15, 0, p),
          THREE.MathUtils.lerp(-0.35, 0.32, p),
          THREE.MathUtils.lerp(4.6, safeChooseZ, p),
        );
        desiredTarget.set(
          0,
          THREE.MathUtils.lerp(MAIL_SLOT_WORLD.y, 0.15, p),
          THREE.MathUtils.lerp(MAIL_SLOT_WORLD.z, 0.1, p),
        );
      }
    } else if (stage === 'choose') {
      desiredPos.set(breatheX, 0.32 + breatheY, safeChooseZ);
      desiredTarget.set(0, 0.15, 0.1);
    } else if (stage === 'inspect_open' || stage === 'inspect_secret') {
      desiredPos.set(breatheX * 0.5, 0.44 + breatheY * 0.4, safeInspectZ);
      desiredTarget.set(0, 0.48, 2.2);
    } else if (stage === 'reading_open' || stage === 'reading_secret') {
      // 读信机位：正中温柔托住下方的敞开 3D 信封，让高定信纸浮于其正前方
      desiredPos.set(breatheX * 0.6, 0.28 + breatheY * 0.5, Math.max(6.4, safeChooseZ * 0.88));
      desiredTarget.set(0, -0.15, 0.8);
    } else if (stage === 'reply') {
      desiredPos.set(breatheX * 0.5, 0.1 + breatheY * 0.4, Math.max(5.4, safeChooseZ * 0.72));
      desiredTarget.set(0, GROUND_Y + 1.35, POSTBOX_POS.z);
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

    const alpha = 1 - Math.exp(-4.6 * safeDt);
    camera.position.lerp(desiredPos, alpha);
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 4.5, safeDt);
      camera.updateProjectionMatrix();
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
    gl.toneMappingExposure = 1.04;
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
      <ambientLight intensity={0.58} color="#C8D8FA" />
      <directionalLight position={[4, 7, 9]} intensity={1.5} color="#FFF3DF" />
      <directionalLight position={[-6, 5, -4]} intensity={0.68} color="#A6CAFF" />

      <PolarSkyDome themeId="sakura" scatterRef={zeroScatterRef} />
      <PolarPostAtmosphere3D />
      <SculptedPostboxHero3D elapsedRef={elapsedRef} replyDeliverToken={replyDeliverToken} />
      <IntroStarMessenger3D elapsedRef={elapsedRef} />
      <FloatingEnvelopes3D elapsedRef={elapsedRef} />
      <OrigamiStarPlane3D paperPlaneToken={paperPlaneToken} />
      <ReplyFlightEnvelope3D replyDeliverToken={replyDeliverToken} />
      <PostboxCameraRig elapsedRef={elapsedRef} />
    </group>
  );
}
