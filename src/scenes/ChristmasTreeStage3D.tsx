/**
 * 高清 WebGL 3D 震撼大片级 26,000 粒子圣诞树剧场舞台（共享单 Canvas + EffectComposer）。
 *
 * - 开场震撼一镜到底（0.0–8.2s）：
 *   1. 0.0–0.6s：极低贴冰湖机位，粉金光滴破冰落湖荡开三道金色波环；
 *   2. 0.6–3.6s：唯一一根王者级「星尘光刃」沿 12 圈圆锥螺旋呼啸冲顶（拖拽 1,000 颗碎钻尾迹），
 *      镜头同步大弧线仰升并持续宏大拉远（3.2m → 12.8m），天地骤开呈现极光、雪山、弯月与镜面冰湖；
 *   3. 3.6–4.8s：直刺顶星引爆 20 切面钻石五角星 + 变形宽银幕水平耀斑（Anamorphic Lens Flare）+ 180 颗火花；
 *   4. 4.8–8.2s：26,000 粒子、7 层微风轻摆珍珠挂链、水滴/小星挂坠、水晶礼盒与树底星光小火车瀑布般点亮并倒映冰湖！
 * - 丰富可触互动：戳树顶大星触发宽银幕耀斑并切换 3 套灯光秀（温柔呼吸/螺旋流光波/极光幻彩浪）、
 *   长按蓄力松手触发顶星 220 颗许愿烟花 + 6 颗流星雨、点击放飞孔明灯、双击超光速穿越星海！
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { Billboard, OrbitControls, Text } from '@react-three/drei';
import type { ElementRef } from 'react';
import * as THREE from 'three';
import { playStarSparkleChime } from '../audio/treeChime';
import { applyNearCameraFade } from '../scene/environment/nearCameraFade';
import { useProfileNamesStore } from '../state/useProfileNamesStore';
import PolarSkyDome from './PolarSkyDome';
import TreeBackdropWorld from './TreeBackdropWorld';
import {
  createCinemaAnamorphicTexture,
  createCinemaBokehTexture,
  createCrystalGlitterMap,
  createHdSnowAtlasTexture,
  createLuxuryStarHaloTexture,
  createPinpointStarTexture,
} from './treeTextures';
import { LIGHT_MODE_ORDER, TREE_THEMES, useTreeTheaterStore } from './treeTheaterStore';

/* ------------------------------------------------------------------ */
/* 树后「Merry Christmas」星尘挥毫书写（PHASE3 粒子瀑布成型压轴，§10）    */
/* ------------------------------------------------------------------ */

const SCRIPT_FONT_URL = '/globe/DancingScript-VariableFont_wght.ttf';
const WRITE_START = 5.6;
const WRITE_END = 7.4;
const SWEEP_END = 8.2;

function MerryChristmasBackdrop({
  elapsedRef,
  themeId,
  scatterRef,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
  scatterRef: React.MutableRefObject<number>;
}) {
  const { size } = useThree();
  const recipientName = useProfileNamesStore((s) => s.recipientName);
  const mainTextRef = useRef<THREE.Object3D & { fillOpacity?: number; clipRect?: [number, number, number, number]; sync?: (cb?: () => void) => void }>(null);
  const subTextRef = useRef<THREE.Object3D & { fillOpacity?: number; sync?: (cb?: () => void) => void }>(null);
  const penRef = useRef<THREE.Sprite>(null);
  const sweepRef = useRef<THREE.Sprite>(null);
  const grpRef = useRef<THREE.Group>(null);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const colorRef = useRef(new THREE.Color(TREE_THEMES[themeId].ribbonGold));
  const syncedRef = useRef(false);

  const isPortrait = size.width > 0 && size.height > size.width * 1.1;
  const fontSize = isPortrait ? 1.05 : 1.3;
  const maxWidth = isPortrait ? 8.2 : 11;
  // 估算字幅（DancingScript 连笔花体平均字宽 ≈ 0.44em）
  const textHalfW = Math.min(maxWidth, 'Merry Christmas'.length * fontSize * 0.44) * 0.5;

  useEffect(() => () => haloTex.dispose(), [haloTex]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const scatter = scatterRef.current;
    const theme = TREE_THEMES[themeId];
    colorRef.current.lerp(SCRATCH_COLOR.set(theme.ribbonGold), 1 - Math.exp(-4.2 * dt));

    const writeP = clamp01((t - WRITE_START) / (WRITE_END - WRITE_START));
    const sweepP = clamp01((t - WRITE_END) / (SWEEP_END - WRITE_END));
    const show = t >= WRITE_START - 0.05;
    const scatterDim = 1 - scatter * 0.85;

    if (grpRef.current) grpRef.current.visible = show;
    if (!show) return;

    const main = mainTextRef.current;
    if (main) {
      // clipRect 从左至右揭示：模拟星尘挥毫书写
      const revealW = textHalfW * 2 * writeP + 0.02;
      main.clipRect = [-textHalfW - 0.1, -fontSize, -textHalfW - 0.1 + revealW, fontSize];
      main.fillOpacity = (0.92 + sweepP * 0.08) * scatterDim;
      const mat = (main as unknown as { material?: THREE.Material & { color?: THREE.Color } }).material;
      if (mat?.color) mat.color.copy(colorRef.current);
      if (!syncedRef.current && writeP > 0) {
        main.sync?.();
        syncedRef.current = true;
      }
    }

    const sub = subTextRef.current;
    if (sub) {
      sub.fillOpacity = easeOutCubic(sweepP) * 0.82 * scatterDim;
    }

    // 金色笔锋光斑：书写期间沿字幅前缘移动，微微上下颤动
    if (penRef.current) {
      const writing = writeP > 0.001 && writeP < 0.999;
      penRef.current.visible = writing && scatter < 0.5;
      if (writing) {
        penRef.current.position.set(
          -textHalfW + textHalfW * 2 * writeP,
          Math.sin(t * 9.5) * 0.06,
          0.12,
        );
        const ps = 0.5 + Math.sin(t * 14) * 0.1;
        penRef.current.scale.set(ps, ps, 1);
        (penRef.current.material as THREE.SpriteMaterial).color.copy(colorRef.current);
      }
    }

    // 香槟金扫光：书写完成后一道柔光横扫全字
    if (sweepRef.current) {
      const sweeping = sweepP > 0.001 && sweepP < 0.999;
      sweepRef.current.visible = sweeping && scatter < 0.5;
      if (sweeping) {
        sweepRef.current.position.set(
          THREE.MathUtils.lerp(-textHalfW - 0.6, textHalfW + 0.6, sweepP),
          0,
          0.1,
        );
        const env = Math.sin(sweepP * Math.PI);
        sweepRef.current.scale.set(1.1, fontSize * 2.1, 1);
        (sweepRef.current.material as THREE.SpriteMaterial).opacity = env * 0.5;
      }
    }
  });

  return (
    <group ref={grpRef} position={[0, 2.6, -6.5]} visible={false}>
      <Billboard>
        <Text
          ref={mainTextRef as never}
          font={SCRIPT_FONT_URL}
          fontSize={fontSize}
          maxWidth={maxWidth}
          textAlign="center"
          anchorX="center"
          anchorY="middle"
          color={TREE_THEMES[themeId].ribbonGold}
          fillOpacity={0}
          outlineWidth={0.012}
          outlineColor="#FFF6DC"
          outlineOpacity={0.35}
        >
          Merry Christmas
        </Text>
        <Text
          ref={subTextRef as never}
          fontSize={isPortrait ? 0.24 : 0.3}
          maxWidth={maxWidth}
          textAlign="center"
          anchorX="center"
          anchorY="middle"
          position={[0, -fontSize * 0.92, 0]}
          color="#FFF2D8"
          fillOpacity={0}
          letterSpacing={0.12}
        >
          {`✦ 2026 → 2027 · To ${recipientName} ✦`}
        </Text>
        <sprite ref={penRef} visible={false}>
          <spriteMaterial
            map={haloTex}
            color="#FFE49E"
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        <sprite ref={sweepRef} visible={false}>
          <spriteMaterial
            map={haloTex}
            color="#FFF3CC"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
      </Billboard>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 时间轴与 30 米通天巨树比例常量（高 9.6 / 哥特修长 2.3:1 圣殿比例）      */
/* ------------------------------------------------------------------ */

const PHASE0_IGNITE_END = 0.6; // 0.0–0.6s：极低蚂蚁仰角掠过微型旅人与铁轨破空点火
const PHASE1_END = 3.6; // 0.6–3.6s：单根星尘光刃 15.5 圈冲破画框直刺苍穹 + 航拍指数大拉远
const PHASE2_END = 4.8; // 3.6–4.8s：精致高定珠宝级 20 切面钻石星 + 宽银幕水平耀斑引爆
const PHASE3_END = 8.2; // 4.8–8.2s：28,000 粒子（含垂坠灯瀑）+ 10 层微珠链 + 微缩挂件与礼盒成型

const TREE_BASE_Y = -4.25;
const TREE_TOP_Y = 5.35;
const TREE_HEIGHT = TREE_TOP_Y - TREE_BASE_Y; // 9.60 通天巍峨高度
const STAR_APEX_Y = 5.74;
const TREE_BASE_RADIUS = 3.12;

const FOLIAGE_COUNT = 16500;
const RIBBON_COUNT = 5400;
const CURTAIN_COUNT = 1800; // 垂直垂坠灯帘（如巴黎老佛爷/洛克菲勒巨树灯瀑，瞬间拉高纵向建筑体量感）
const DIAMOND_COUNT = 2300;
const GROUND_COUNT = 2000;
const TOTAL_PARTICLES =
  FOLIAGE_COUNT + RIBBON_COUNT + CURTAIN_COUNT + DIAMOND_COUNT + GROUND_COUNT; // 28,000

const TEARDROP_COUNT = 180;
const MINISTAR_COUNT = 120;
const BAUBLE_COUNT = 150;
const COMET_SPARK_COUNT = 1300;
const APEX_BURST_COUNT = 220;
const BG_STAR_COUNT = 850;
const SNOW_COUNT = 110;
const SNOW_RIPPLE_POOL = 18;
const BOKEH_COUNT = 22;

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

/** 20 层哥特式修长通天巨树松枝包络半径（收束尖塔廓形，消除矮胖桌面摆件感）。 */
function treeEnvelopeRadius(hNorm: number): number {
  const cone = Math.pow(Math.max(0.001, 1 - hNorm), 0.94) * TREE_BASE_RADIUS;
  const tiers = 20;
  const tierPos = (hNorm * tiers) % 1;
  const tierFlare = 0.8 + 0.34 * Math.pow(1 - tierPos, 1.48);
  const topTaper = 1 - 0.16 * Math.pow(hNorm, 2.6);
  return cone * tierFlare * topTaper;
}

/* ------------------------------------------------------------------ */
/* 手工雕塑 20 切面 3D 菱形钻石五角星 + 宽银幕耀斑贴图                   */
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

  const frontApex: [number, number, number] = [0, 0, depth];
  const backApex: [number, number, number] = [0, 0, -depth];

  for (let i = 0; i < 10; i += 1) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % 10];
    const v1: [number, number, number] = [p1[0], p1[1], 0];
    const v2: [number, number, number] = [p2[0], p2[1], 0];
    vertices.push(frontApex, v1, v2);
    vertices.push(backApex, v2, v1);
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

function createStarFiligreeFrameGeometry(outerR = 0.44, innerR = 0.175): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const idx = i % 10;
    const r = idx % 2 === 0 ? outerR : innerR;
    const angle = (idx / 10) * Math.PI * 2 + Math.PI / 2;
    pts.push(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.05);
  return new THREE.TubeGeometry(curve, 120, 0.0075, 6, true);
}

function createTeardropGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.078),
    new THREE.Vector2(0.029, -0.052),
    new THREE.Vector2(0.041, -0.016),
    new THREE.Vector2(0.031, 0.025),
    new THREE.Vector2(0.013, 0.064),
    new THREE.Vector2(0.0, 0.082),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/* 26,000 颗自定义 GLSL 碎钻星芒粒子 Shader（支持 3 套灯光秀 + 长按蓄力）  */
/* ------------------------------------------------------------------ */

const TREE_PARTICLE_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uDpr;
  uniform float uCascade;
  uniform float uGroundFade;
  uniform float uScatter;
  uniform float uRippleHead;
  uniform float uCharge;       // 长按蓄力 0..1（向树顶聚能收束发光）
  uniform float uLightMode;    // 0=温柔呼吸, 1=螺旋流光波, 2=极光幻彩浪

  uniform vec3 uColDeep;
  uniform vec3 uColMid;
  uniform vec3 uColLight;
  uniform vec3 uColTip;
  uniform vec3 uColRibbonGold;
  uniform vec3 uColRibbonAccent;
  uniform vec3 uColGround;

  attribute vec3 aNebulaPos;
  attribute float aKind;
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

  vec3 prismPalette(float t) {
    return 0.62 + 0.38 * cos(6.28318 * (t + vec3(0.0, 0.22, 0.56)));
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

    // 长按蓄力：星尘微微向顶星方向收束聚能
    if (uCharge > 0.005 && aKind < 3.5) {
      vec3 apexTarget = vec3(0.0, 5.55, 0.0);
      localPos = mix(localPos, apexTarget, uCharge * 0.16 * (0.4 + 0.6 * aHNorm));
      localPos = rotateY(localPos, uCharge * 0.35);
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

    // 灯光秀模式调制（戳树顶大星实时切换！）
    float showBoost = 0.0;
    if (uLightMode > 0.5 && uLightMode < 1.5 && aKind < 3.5) {
      // 模式 1：螺旋流光波（金色光浪沿螺旋线高速扫过整树）
      float theta = atan(position.z, position.x);
      float spiralPulse = pow(0.5 + 0.5 * sin(aHNorm * 16.0 + theta * 2.0 - uTime * 4.8), 4.0);
      col = mix(col, uColRibbonGold, spiralPulse * 0.72);
      showBoost = spiralPulse * 0.75;
    } else if (uLightMode > 1.5 && aKind < 3.5) {
      // 模式 2：极光幻彩浪（柔和香槟粉 × 丁香紫 × 薄荷青流光）
      vec3 prism = prismPalette(aHNorm * 0.85 - uTime * 0.22 + aPhase * 0.15);
      col = mix(col, prism, 0.52);
      showBoost = 0.28;
    }

    float highlight = max(max(birthFlash * 0.85, rippleEnergy * 1.15), uCharge * 0.75);
    col = mix(col, mix(uColRibbonGold, vec3(1.0), 0.55), clamp(highlight, 0.0, 1.0));

    float twinkle = 0.6 + 0.4 * sin(uTime * (2.2 + mod(aPhase * 3.9, 3.0)) + aPhase * 6.283);
    float brightness = (aKind > 0.5 && aKind < 3.5) ? (1.16 + ribbonWave * 0.45) : 0.94;
    vColor = col * (brightness + highlight * 0.9 + showBoost) * (0.74 + 0.36 * twinkle);
    vAlpha = visible * (0.56 + 0.44 * twinkle) * (aKind > 3.5 ? 0.72 : 1.0);
    vFlare = flare + highlight * 0.55 + showBoost * 0.4;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(1.6, -mvPosition.z);
    float sizeScale = 1.0 + highlight * 0.58 + scatterSmooth * 0.22 + ribbonWave * 0.16 + showBoost * 0.2;
    gl_PointSize = clamp(aSize * sizeScale * (212.0 / dist) * uDpr, 1.5 * uDpr, 32.0 * uDpr);
    // 闪屏治理：星海穿越时粒子可能贴近镜头，2.6m 内平滑淡出防整屏白闪
    vAlpha *= smoothstep(0.6, 2.6, -mvPosition.z);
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
    sizes[cursor] = 0.064 + rand() * 0.082 + (shellBias > 0.87 ? 0.034 : 0);
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.72 + rand() * 0.16);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  const turns = 10.5;
  for (let i = 0; i < RIBBON_COUNT; i += 1) {
    const strand = i % 2;
    const t = i / RIBBON_COUNT;
    const hNorm = clamp01(t + (rand() - 0.5) * 0.008);
    const angle = hNorm * turns * Math.PI * 2 + strand * Math.PI + (rand() - 0.5) * 0.1;
    const r = treeEnvelopeRadius(hNorm) * (1.03 + strand * 0.022) + (rand() - 0.5) * 0.07;
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT + (rand() - 0.5) * 0.075;

    positions[cursor * 3] = Math.cos(angle) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(angle) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = strand === 0 ? 1 : 2;
    colorSlots[cursor] = strand;
    sizes[cursor] = 0.095 + rand() * 0.08;
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.68 + 0.04 + rand() * 0.1);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  // 24 条高耸垂坠灯瀑（如巴黎老佛爷 / 洛克菲勒巨树纵向灯帘，瞬间拉长 30 米建筑挺拔感）
  const curtainStrands = 24;
  for (let i = 0; i < CURTAIN_COUNT; i += 1) {
    const strandIdx = i % curtainStrands;
    const baseAngle = (strandIdx / curtainStrands) * Math.PI * 2 + (strandIdx % 2) * 0.08;
    const hNorm = 0.02 + rand() * 0.94;
    const angle = baseAngle + Math.sin(hNorm * 7.5 + strandIdx) * 0.045;
    const r = treeEnvelopeRadius(hNorm) * 1.045 + (rand() - 0.5) * 0.03;
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT;

    positions[cursor * 3] = Math.cos(angle) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(angle) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = 1;
    colorSlots[cursor] = 0;
    sizes[cursor] = 0.072 + rand() * 0.055;
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.72 + 0.02 + rand() * 0.08);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

  for (let i = 0; i < DIAMOND_COUNT; i += 1) {
    const hNorm = 1 - Math.pow(rand(), 0.72);
    const theta = rand() * Math.PI * 2;
    const r = treeEnvelopeRadius(hNorm) * (0.95 + rand() * 0.14);
    const y = TREE_BASE_Y + hNorm * TREE_HEIGHT + (rand() - 0.5) * 0.12;

    positions[cursor * 3] = Math.cos(theta) * r;
    positions[cursor * 3 + 1] = y;
    positions[cursor * 3 + 2] = Math.sin(theta) * r;
    writeNebulaPoint(cursor, false);

    kinds[cursor] = 3;
    colorSlots[cursor] = i % 4;
    sizes[cursor] = 0.108 + rand() * 0.115;
    phases[cursor] = rand();
    births[cursor] = clamp01((1 - hNorm) * 0.74 + 0.06 + rand() * 0.12);
    hNorms[cursor] = hNorm;
    cursor += 1;
  }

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
/* Phase 0–1：湖心破冰光滴 + 单根王者级「星尘光刃」12 圈螺旋冲顶          */
/* ------------------------------------------------------------------ */

function SingleSpiralRibbon({
  elapsedRef,
  themeId,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
}) {
  const dropRef = useRef<THREE.Mesh>(null);
  const headRef = useRef<THREE.Group>(null);
  const coreMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const sheathMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const sparksRef = useRef<THREE.Points>(null);

  const {
    coreTubeGeo,
    sheathTubeGeo,
    curve,
    totalCoreIndices,
    totalSheathIndices,
    sparkGeo,
    sparkData,
  } = useMemo(() => {
    // 15.5 圈宏大舒展圆锥螺旋光刃：从树底广场直冲 10 单位苍穹，开场瞬间冲破镜头画框！
    const turns = 15.5;
    const steps = 540;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const angle = Math.pow(u, 0.94) * turns * Math.PI * 2;
      const r = THREE.MathUtils.lerp(TREE_BASE_RADIUS * 1.15, 0.018, Math.pow(u, 0.88));
      const y = TREE_BASE_Y + u * (STAR_APEX_Y - TREE_BASE_Y);
      pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }

    const spline = new THREE.CatmullRomCurve3(pts);
    const cTube = new THREE.TubeGeometry(spline, 560, 0.028, 7, false);
    const sTube = new THREE.TubeGeometry(spline, 480, 0.074, 7, false);

    const rand = createSeededRandom(778899);
    const sparkPos = new Float32Array(COMET_SPARK_COUNT * 3);
    const sparkMeta: Array<{ u: number; base: THREE.Vector3; drift: THREE.Vector3 }> = [];
    for (let i = 0; i < COMET_SPARK_COUNT; i += 1) {
      const u = rand();
      const p = spline.getPoint(u);
      p.x += (rand() - 0.5) * 0.36;
      p.y += (rand() - 0.5) * 0.28;
      p.z += (rand() - 0.5) * 0.36;
      sparkPos[i * 3] = p.x;
      sparkPos[i * 3 + 1] = p.y;
      sparkPos[i * 3 + 2] = p.z;
      sparkMeta.push({
        u,
        base: p,
        drift: new THREE.Vector3(
          (rand() - 0.5) * 0.78,
          0.24 + rand() * 0.65,
          (rand() - 0.5) * 0.78,
        ),
      });
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));

    return {
      coreTubeGeo: cTube,
      sheathTubeGeo: sTube,
      curve: spline,
      totalCoreIndices: cTube.index ? cTube.index.count : 0,
      totalSheathIndices: sTube.index ? sTube.index.count : 0,
      sparkGeo: sGeo,
      sparkData: sparkMeta,
    };
  }, []);

  const pinpointTex = useMemo(createPinpointStarTexture, []);
  const sparkMat = useMemo(
    () =>
      new THREE.PointsMaterial({
        map: pinpointTex,
        color: '#FFE6B0',
        size: 0.24,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [pinpointTex],
  );

  // 闪屏治理：碎钻尾迹贴近镜头时平滑隐退，杜绝巨型高亮片经 Bloom 扩散成整屏白闪
  useEffect(() => {
    applyNearCameraFade(sparkMat, 1.4, 3.4);
  }, [sparkMat]);

  useEffect(() => {
    return () => {
      coreTubeGeo.dispose();
      sheathTubeGeo.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      pinpointTex.dispose();
    };
  }, [coreTubeGeo, sheathTubeGeo, sparkGeo, sparkMat, pinpointTex]);

  const headPoint = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const t = elapsedRef.current;
    const theme = TREE_THEMES[themeId];

    // 0.0–0.6s 湖心点火光滴从低空坠落湖面
    if (dropRef.current) {
      const showDrop = t < PHASE0_IGNITE_END + 0.08;
      dropRef.current.visible = showDrop;
      if (showDrop) {
        const dp = clamp01(t / PHASE0_IGNITE_END);
        const startPt = curve.getPoint(0);
        const yDrop = THREE.MathUtils.lerp(TREE_BASE_Y + 2.4, TREE_BASE_Y - 0.1, dp * dp);
        dropRef.current.position.set(
          THREE.MathUtils.lerp(0, startPt.x, Math.pow(dp, 3)),
          yDrop,
          THREE.MathUtils.lerp(0, startPt.z, Math.pow(dp, 3)),
        );
        const s = dp < 0.8 ? 1.0 : 1 + (dp - 0.8) * 3.0;
        dropRef.current.scale.setScalar(s);
      }
    }

    const rawProgress = clamp01((t - PHASE0_IGNITE_END) / (PHASE1_END - PHASE0_IGNITE_END));
    const progress = easeInOutCubic(rawProgress);
    const fadeOut =
      t <= PHASE1_END ? 1 : t < PHASE3_END - 0.6 ? 1 - easeOutCubic((t - PHASE1_END) / 2.4) : 0;

    coreTubeGeo.setDrawRange(0, fadeOut > 0.01 && rawProgress > 0 ? Math.floor(progress * totalCoreIndices) : 0);
    sheathTubeGeo.setDrawRange(0, fadeOut > 0.01 && rawProgress > 0 ? Math.floor(progress * totalSheathIndices) : 0);

    if (coreMatRef.current) {
      coreMatRef.current.color.set('#FFF9E8').multiplyScalar(2.0);
      coreMatRef.current.opacity = fadeOut * 0.96;
      coreMatRef.current.visible = fadeOut > 0.01 && rawProgress > 0;
    }
    if (sheathMatRef.current) {
      sheathMatRef.current.color.set(theme.ribbonAccent).lerp(SCRATCH_COLOR.set(theme.ribbonGold), 0.35).multiplyScalar(1.45);
      sheathMatRef.current.opacity = fadeOut * 0.36;
      sheathMatRef.current.visible = fadeOut > 0.01 && rawProgress > 0;
    }

    if (headRef.current) {
      const showHead = rawProgress > 0 && t <= PHASE1_END + 0.14;
      headRef.current.visible = showHead;
      if (showHead) {
        curve.getPoint(progress, headPoint);
        headRef.current.position.copy(headPoint);
        headRef.current.scale.setScalar(0.92 + Math.sin(t * 22) * 0.16);
      }
    }

    if (sparksRef.current) {
      const active = fadeOut > 0.01 && rawProgress > 0;
      sparksRef.current.visible = active;
      if (active) {
        sparkMat.color.set(theme.ribbonAccent).lerp(WARM_WHITE, 0.52).multiplyScalar(1.48);
        sparkMat.opacity = fadeOut * 0.92;
        const attr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < COMET_SPARK_COUNT; i += 1) {
          const s = sparkData[i];
          if (s.u > progress) {
            attr.setXYZ(i, 0, -999, 0);
            continue;
          }
          const birthTime = PHASE0_IGNITE_END + s.u * (PHASE1_END - PHASE0_IGNITE_END);
          const age = Math.max(0, t - birthTime);
          const driftScale = Math.min(1.5, age * 0.52);
          attr.setXYZ(
            i,
            s.base.x + s.drift.x * driftScale,
            s.base.y + s.drift.y * driftScale,
            s.base.z + s.drift.z * driftScale,
          );
        }
        attr.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      {/* 0.0–0.6s 落湖点火光滴 */}
      <mesh ref={dropRef}>
        <sphereGeometry args={[0.14, 14, 10]} />
        <meshBasicMaterial color={new THREE.Color('#FFF6D6').multiplyScalar(2.4)} toneMapped={false} />
      </mesh>

      {/* 单根星尘光刃：细锐炽热金白核 + 柔雾粉金光鞘 */}
      <mesh geometry={coreTubeGeo}>
        <meshBasicMaterial
          ref={coreMatRef}
          color="#FFF9E8"
          transparent
          opacity={0.96}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={sheathTubeGeo}>
        <meshBasicMaterial
          ref={sheathMatRef}
          color="#FF90CC"
          transparent
          opacity={0.36}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 1,000 颗随风飘散的碎钻尾迹 */}
      <points ref={sparksRef} geometry={sparkGeo} material={sparkMat} frustumCulled={false} />

      {/* 彗星亮头 */}
      <group ref={headRef}>
        <mesh>
          <sphereGeometry args={[0.16, 14, 10]} />
          <meshBasicMaterial color={new THREE.Color('#FFFBF0').multiplyScalar(2.6)} toneMapped={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.38, 14, 10]} />
          <meshBasicMaterial
            color={new THREE.Color('#FF92CA').multiplyScalar(1.55)}
            transparent
            opacity={0.48}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <pointLight color="#FFE5A4" intensity={8.5} distance={13} decay={2} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Phase 2：可点击 20 切面钻石星 + 宽银幕水平耀斑 + 长按许愿烟花爆发       */
/* ------------------------------------------------------------------ */

function ApexStarBurst({
  elapsedRef,
  themeId,
  scatterRef,
  fireworkToken,
  starFlareToken,
  onStarClick,
}: {
  elapsedRef: React.MutableRefObject<number>;
  themeId: keyof typeof TREE_THEMES;
  scatterRef: React.MutableRefObject<number>;
  fireworkToken: number;
  starFlareToken: number;
  onStarClick: () => void;
}) {
  const starGroupRef = useRef<THREE.Group>(null);
  const filigreeRef = useRef<THREE.Mesh>(null);
  const haloSpriteRef = useRef<THREE.Sprite>(null);
  const anamorphicRef = useRef<THREE.Sprite>(null);
  const microDiamondsRef = useRef<THREE.Points>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const sparksRef = useRef<THREE.InstancedMesh>(null);

  const lastFireworkRef = useRef(fireworkToken);
  const lastStarFlareRef = useRef(starFlareToken);
  const extraBurstAgeRef = useRef(-1);
  const flareAgeRef = useRef(-1);
  const spinBoostRef = useRef(0);

  // 顶星精准缩小至 ~50%（外径 0.35 ≈ 树高 1/16）：像精致高定珠宝皇冠点睛巨树尖端！
  const starGeo = useMemo(() => createFaceted3DStarGeometry(0.35, 0.14, 0.125), []);
  const filigreeGeo = useMemo(() => createStarFiligreeFrameGeometry(0.44, 0.175), []);
  const haloTexture = useMemo(createLuxuryStarHaloTexture, []);
  const anamorphicTexture = useMemo(createCinemaAnamorphicTexture, []);
  const glitterMap = useMemo(createCrystalGlitterMap, []);
  const pinpointTex = useMemo(createPinpointStarTexture, []);

  const starMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFE7A3',
        emissive: '#FFBE55',
        emissiveIntensity: 0.76,
        metalness: 0.9,
        roughness: 0.16,
        roughnessMap: glitterMap,
        bumpMap: glitterMap,
        bumpScale: 0.014,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        flatShading: true,
      }),
    [glitterMap],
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

  const anamorphicMat = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: anamorphicTexture,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [anamorphicTexture],
  );

  const microDiamondGeo = useMemo(() => {
    const rand = createSeededRandom(551199);
    const count = 32;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const r = 0.42 + rand() * 0.26;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.sin(a) * r;
      pos[i * 3 + 2] = (rand() - 0.5) * 0.22;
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

  const sparkGeo = useMemo(() => new THREE.OctahedronGeometry(0.042, 0), []);
  const sparkMat = useMemo(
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

  const bursts = useMemo(() => {
    const rand = createSeededRandom(20270505);
    return Array.from({ length: APEX_BURST_COUNT }, (_, idx) => {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const speed = 2.8 + rand() * 6.2;
      return {
        vx: Math.sin(phi) * Math.cos(theta) * speed,
        vy: Math.cos(phi) * speed * 0.92 + 1.0,
        vz: Math.sin(phi) * Math.sin(theta) * speed,
        life: 1.05 + rand() * 1.15,
        size: 0.55 + rand() * 1.1,
        colorIdx: idx % 4,
      };
    });
  }, []);

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    const mesh = sparksRef.current;
    if (!mesh) return;
    const theme = TREE_THEMES[themeId];
    for (let i = 0; i < APEX_BURST_COUNT; i += 1) {
      SCRATCH_COLOR.set(theme.ornaments[bursts[i].colorIdx]).multiplyScalar(1.8);
      mesh.setColorAt(i, SCRATCH_COLOR);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [themeId, bursts]);

  useEffect(() => {
    return () => {
      starGeo.dispose();
      filigreeGeo.dispose();
      haloTexture.dispose();
      anamorphicTexture.dispose();
      glitterMap.dispose();
      pinpointTex.dispose();
      starMat.dispose();
      filigreeMat.dispose();
      anamorphicMat.dispose();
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
    anamorphicTexture,
    glitterMap,
    pinpointTex,
    starMat,
    filigreeMat,
    anamorphicMat,
    microDiamondGeo,
    ring1Mat,
    ring2Mat,
    sparkGeo,
    sparkMat,
  ]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const theme = TREE_THEMES[themeId];
    const scatter = scatterRef.current;

    if (fireworkToken !== lastFireworkRef.current) {
      lastFireworkRef.current = fireworkToken;
      extraBurstAgeRef.current = 0;
      flareAgeRef.current = 0;
      spinBoostRef.current = Math.PI * 2;
    }
    if (starFlareToken !== lastStarFlareRef.current) {
      lastStarFlareRef.current = starFlareToken;
      flareAgeRef.current = 0;
      spinBoostRef.current = Math.PI * 2;
    }

    if (extraBurstAgeRef.current >= 0) {
      extraBurstAgeRef.current += safeDt;
      if (extraBurstAgeRef.current > 2.4) extraBurstAgeRef.current = -1;
    }
    if (flareAgeRef.current >= 0) {
      flareAgeRef.current += safeDt;
      if (flareAgeRef.current > 1.6) flareAgeRef.current = -1;
    }
    spinBoostRef.current = THREE.MathUtils.damp(spinBoostRef.current, 0, 3.6, safeDt);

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

    const sinceIntro = t - PHASE1_END;
    // 烟花/冲击波以开场引爆或长按许愿爆发中的较新一次为准
    const activeBurstAge =
      extraBurstAgeRef.current >= 0 ? extraBurstAgeRef.current : sinceIntro;

    const grow = sinceIntro < 0.78 ? easeOutBack(sinceIntro / 0.78) : 1;
    const pulse = 1 + Math.sin(t * 2.2) * 0.04;

    if (starGroupRef.current) {
      starGroupRef.current.visible = true;
      starGroupRef.current.position.y = STAR_APEX_Y + scatter * 0.9;
      const camYaw = Math.atan2(state.camera.position.x, state.camera.position.z);
      starGroupRef.current.rotation.y = camYaw + Math.sin(t * 1.25) * 0.4 + spinBoostRef.current;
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
      const haloScale = 1.38 + Math.sin(t * 2.8) * 0.1;
      haloSpriteRef.current.scale.set(haloScale, haloScale, 1);
    }

    // 电影级变形宽银幕水平耀斑（开场顶星引爆 & 戳顶星 / 长按烟花时横贯绽放！）
    const activeFlareAge = flareAgeRef.current >= 0 ? flareAgeRef.current : sinceIntro;
    if (anamorphicRef.current) {
      const flareVisible = activeFlareAge >= 0 && activeFlareAge < 1.55;
      anamorphicRef.current.visible = flareVisible;
      if (flareVisible) {
        const fp = activeFlareAge / 1.55;
        const flareWidth = 1.8 + easeOutCubic(Math.min(1, fp * 2.2)) * 10.5;
        const flareHeight = 0.48 * (1 - fp * 0.65);
        anamorphicRef.current.scale.set(flareWidth, flareHeight, 1);
        anamorphicMat.opacity = Math.pow(1 - fp, 1.5) * 0.92;
      }
    }

    if (ring1Ref.current) {
      const p1 = clamp01(activeBurstAge / 1.2);
      ring1Ref.current.visible = p1 < 1;
      ring1Ref.current.scale.setScalar(0.2 + easeOutCubic(p1) * 5.4);
      ring1Mat.opacity = (1 - easeOutCubic(p1)) * 0.92;
    }
    if (ring2Ref.current) {
      const p2 = clamp01((activeBurstAge - 0.14) / 1.32);
      ring2Ref.current.visible = p2 > 0 && p2 < 1;
      ring2Ref.current.scale.setScalar(0.2 + easeOutCubic(p2) * 6.4);
      ring2Mat.opacity = (1 - easeOutCubic(p2)) * 0.74;
    }

    if (sparksRef.current) {
      const showSparks = activeBurstAge >= 0 && activeBurstAge < 2.25;
      sparksRef.current.visible = showSparks;
      if (showSparks) {
        for (let i = 0; i < APEX_BURST_COUNT; i += 1) {
          const b = bursts[i];
          if (activeBurstAge >= b.life) {
            scratchScale.set(0, 0, 0);
            scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat, scratchScale);
            sparksRef.current.setMatrixAt(i, scratchMat);
            continue;
          }
          const drag = (1 - Math.exp(-2.2 * activeBurstAge)) / 2.2;
          const x = b.vx * drag;
          const y = STAR_APEX_Y + b.vy * drag - 1.38 * activeBurstAge * activeBurstAge;
          const z = b.vz * drag;
          const fade = Math.max(0, 1 - activeBurstAge / b.life);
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

  const handleStarPointerClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onStarClick();
  };

  return (
    <group>
      <group
        ref={starGroupRef}
        position={[0, STAR_APEX_Y, 0]}
        onClick={handleStarPointerClick}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <mesh geometry={starGeo} material={starMat} />
        <mesh ref={filigreeRef} geometry={filigreeGeo} material={filigreeMat} />
        <points ref={microDiamondsRef} geometry={microDiamondGeo}>
          <pointsMaterial
            map={pinpointTex}
            color="#FFF5DC"
            size={0.12}
            transparent
            opacity={0.92}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
        <sprite ref={haloSpriteRef}>
          <spriteMaterial
            map={haloTexture}
            transparent
            opacity={0.62}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        {/* 变形宽银幕水平镜头耀斑 */}
        <sprite ref={anamorphicRef} material={anamorphicMat} />

        {/* 宽松隐形点击热区：轻松戳中树顶大星切换灯光秀 */}
        <mesh>
          <sphereGeometry args={[0.72, 10, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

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
/* 7 层微风轻摆悬链线 3D 珍珠挂链                                        */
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
  const geometry = useMemo(() => new THREE.SphereGeometry(0.021, 9, 7), []);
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
      swayAmp: number;
      phase: number;
    }> = [];

    const tierHeights = [0.09, 0.18, 0.27, 0.36, 0.45, 0.54, 0.63, 0.72, 0.8, 0.88];
    for (let tIdx = 0; tIdx < tierHeights.length; tIdx += 1) {
      const hNorm = tierHeights[tIdx];
      const baseY = TREE_BASE_Y + hNorm * TREE_HEIGHT;
      const r = treeEnvelopeRadius(hNorm) * 1.01;
      const scallops = Math.max(6, 13 - Math.floor(tIdx * 0.7));
      const pearlsPerScallop = 9;

      for (let s = 0; s < scallops; s += 1) {
        const a0 = (s / scallops) * Math.PI * 2 + tIdx * 0.42;
        const a1 = ((s + 1) / scallops) * Math.PI * 2 + tIdx * 0.42;
        for (let k = 0; k < pearlsPerScallop; k += 1) {
          const u = k / pearlsPerScallop;
          const angle = THREE.MathUtils.lerp(a0, a1, u);
          const sag = Math.sin(u * Math.PI) * (0.22 * (1 - hNorm * 0.45));
          const radBoost = Math.sin(u * Math.PI) * 0.06;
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
            scale: 0.85 + Math.sin(u * Math.PI) * 0.42,
            swayAmp: Math.sin(u * Math.PI) * 0.032,
            phase: s * 0.9 + tIdx * 1.3,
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
    material.emissive.set(TREE_THEMES[themeId].ribbonGold);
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
      const breeze = Math.sin(t * 1.7 + it.phase) * it.swayAmp;
      const tx = it.treePos.x * cosS - it.treePos.z * sinS;
      const tz = it.treePos.x * sinS + it.treePos.z * cosS;
      scratchPos.set(
        THREE.MathUtils.lerp(tx + breeze, it.nebulaPos.x, scatterSmooth),
        THREE.MathUtils.lerp(it.treePos.y + Math.abs(breeze) * 0.35, it.nebulaPos.y, scatterSmooth),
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
/* 多造型微风轻摆高定挂件（切面水晶水滴 + 迷你 3D 小星 + 珍珠挂球）        */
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
  const miniStarGeo = useMemo(() => createFaceted3DStarGeometry(0.066, 0.026, 0.024), []);
  const baubleGeo = useMemo(() => new THREE.IcosahedronGeometry(0.042, 2), []);
  const glitterMap = useMemo(createCrystalGlitterMap, []);

  const dropMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        emissive: '#FF9AD0',
        emissiveIntensity: 0.34,
        metalness: 0.82,
        roughness: 0.14,
        roughnessMap: glitterMap,
        bumpMap: glitterMap,
        bumpScale: 0.012,
        clearcoat: 1,
        flatShading: true,
      }),
    [glitterMap],
  );
  const miniStarMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFF0C2',
        emissive: '#FFD678',
        emissiveIntensity: 0.62,
        metalness: 0.88,
        roughness: 0.14,
        roughnessMap: glitterMap,
        flatShading: true,
      }),
    [glitterMap],
  );
  const baubleMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        emissive: '#FF8CC6',
        emissiveIntensity: 0.26,
        metalness: 0.88,
        roughness: 0.16,
        roughnessMap: glitterMap,
        bumpMap: glitterMap,
        bumpScale: 0.01,
        clearcoat: 1,
      }),
    [glitterMap],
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
      glitterMap.dispose();
      dropMat.dispose();
      miniStarMat.dispose();
      baubleMat.dispose();
    };
  }, [dropGeo, miniStarGeo, baubleGeo, glitterMap, dropMat, miniStarMat, baubleMat]);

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
      mode: 'drop' | 'star' | 'bauble',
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
        if (mode === 'star') {
          scratchEuler.set(0, t * 0.9 + it.phase, Math.sin(t * 1.4 + it.phase) * 0.16);
          scratchQuat.setFromEuler(scratchEuler);
        } else if (mode === 'drop') {
          // 水晶水滴微风自然钟摆轻晃
          scratchEuler.set(
            Math.sin(t * 1.6 + it.phase) * 0.12,
            0,
            Math.cos(t * 1.35 + it.phase) * 0.12,
          );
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

    updateGroup(dropRef.current, drops, 'drop');
    updateGroup(miniStarRef.current, miniStars, 'star');
    updateGroup(baubleRef.current, baubles, 'bauble');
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
/* 树底晶莹礼盒剪影 + 稀疏雪晶落入银河涟漪 + 前景柔焦星尘                 */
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
      { pos: [1.45, TREE_BASE_Y - 0.02, 1.32] as [number, number, number], size: [0.3, 0.25, 0.3] as [number, number, number], yaw: 0.4 },
      { pos: [-1.62, TREE_BASE_Y - 0.04, 1.08] as [number, number, number], size: [0.24, 0.21, 0.24] as [number, number, number], yaw: -0.35 },
      { pos: [0.62, TREE_BASE_Y - 0.05, -1.78] as [number, number, number], size: [0.27, 0.22, 0.27] as [number, number, number], yaw: 0.9 },
      { pos: [-1.12, TREE_BASE_Y - 0.01, -1.38] as [number, number, number], size: [0.32, 0.27, 0.28] as [number, number, number], yaw: 0.22 },
      { pos: [1.96, TREE_BASE_Y - 0.06, -0.48] as [number, number, number], size: [0.21, 0.18, 0.21] as [number, number, number], yaw: -0.6 },
      { pos: [-0.45, TREE_BASE_Y - 0.05, 1.88] as [number, number, number], size: [0.26, 0.22, 0.26] as [number, number, number], yaw: 0.55 },
      { pos: [1.85, TREE_BASE_Y - 0.05, 0.65] as [number, number, number], size: [0.22, 0.19, 0.25] as [number, number, number], yaw: -0.2 },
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
          {/* 精致磨砂琉璃礼盒盒身 + 盒盖 */}
          <mesh>
            <boxGeometry args={g.size} />
            <meshPhysicalMaterial
              color={idx % 2 === 0 ? theme.foliageLight : theme.foliageMid}
              emissive={theme.foliageMid}
              emissiveIntensity={0.28}
              transparent
              opacity={0.48}
              roughness={0.14}
              metalness={0.28}
              clearcoat={1}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, g.size[1] * 0.44, 0]}>
            <boxGeometry args={[g.size[0] * 1.06, g.size[1] * 0.18, g.size[2] * 1.06]} />
            <meshPhysicalMaterial
              color={theme.foliageTip}
              emissive={theme.foliageLight}
              emissiveIntensity={0.24}
              transparent
              opacity={0.55}
              roughness={0.16}
              clearcoat={1}
              depthWrite={false}
            />
          </mesh>
          {/* 十字香槟金缎带 */}
          <mesh>
            <boxGeometry args={[g.size[0] * 1.05, g.size[1] * 1.06, 0.032]} />
            <meshStandardMaterial
              color={theme.ribbonGold}
              emissive={theme.ribbonGold}
              emissiveIntensity={0.55}
              metalness={0.8}
              roughness={0.2}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[0.032, g.size[1] * 1.06, g.size[2] * 1.05]} />
            <meshStandardMaterial
              color={theme.ribbonGold}
              emissive={theme.ribbonGold}
              emissiveIntensity={0.55}
              metalness={0.8}
              roughness={0.2}
            />
          </mesh>
          {/* 顶部 3D 立体双环丝带蝴蝶结 */}
          <group position={[0, g.size[1] * 0.56, 0]}>
            <mesh position={[-0.045, 0.018, 0]} rotation={[0.2, 0.3, 0.55]}>
              <torusGeometry args={[0.044, 0.012, 8, 18]} />
              <meshStandardMaterial
                color={theme.ribbonGold}
                emissive={theme.ribbonGold}
                emissiveIntensity={0.65}
                metalness={0.85}
                roughness={0.18}
              />
            </mesh>
            <mesh position={[0.045, 0.018, 0]} rotation={[0.2, -0.3, -0.55]}>
              <torusGeometry args={[0.044, 0.012, 8, 18]} />
              <meshStandardMaterial
                color={theme.ribbonGold}
                emissive={theme.ribbonGold}
                emissiveIntensity={0.65}
                metalness={0.85}
                roughness={0.18}
              />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.02, 8, 6]} />
              <meshBasicMaterial color={theme.starCore} toneMapped={false} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

const HD_SNOW_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uDpr;
  attribute float aTile;
  attribute float aSpin;
  attribute float aPhase;
  attribute float aSize;

  varying float vTile;
  varying float vSpin;
  varying float vAlpha;

  void main() {
    vTile = aTile;
    vSpin = aPhase + uTime * aSpin;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(0.5, -mvPosition.z);
    // 贴近镜头 2.2m 内平滑淡出，杜绝巨型雪花挡镜头！
    float nearFade = smoothstep(2.2, 5.2, dist);
    float farFade = 1.0 - smoothstep(18.0, 28.0, dist);
    vAlpha = nearFade * farFade * (0.48 + 0.34 * sin(uTime * 1.8 + aPhase * 6.283));
    gl_PointSize = clamp(aSize * (165.0 / dist) * uDpr, 3.0 * uDpr, 24.0 * uDpr);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const HD_SNOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uColor;
  varying float vTile;
  varying float vSpin;
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 centered = gl_PointCoord - 0.5;
    if (length(centered) > 0.5) discard;
    float c = cos(vSpin);
    float s = sin(vSpin);
    vec2 rot = vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c) + 0.5;
    if (rot.x < 0.02 || rot.x > 0.98 || rot.y < 0.02 || rot.y > 0.98) discard;
    float tileIdx = floor(vTile + 0.5);
    vec2 atlasUv = (vec2(mod(tileIdx, 2.0), floor(tileIdx * 0.5)) + rot) * 0.5;
    vec4 tex = texture2D(uAtlas, atlasUv);
    if (tex.a < 0.02) discard;
    gl_FragColor = vec4(uColor * 1.12, tex.a * vAlpha);
  }
`;

function TreeAtmosphereBackdrop({ themeId }: { themeId: keyof typeof TREE_THEMES }) {
  const { gl } = useThree();
  const snowRef = useRef<THREE.Points>(null);
  const bgStarsRef = useRef<THREE.Points>(null);
  const bokehRef = useRef<THREE.Points>(null);
  const ripplesRef = useRef<THREE.InstancedMesh>(null);

  const snowAtlas = useMemo(createHdSnowAtlasTexture, []);
  const bokehTexture = useMemo(createCinemaBokehTexture, []);
  const pinpointTex = useMemo(createPinpointStarTexture, []);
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
      const r = 26 + rand() * 32;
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
      const r = 6.2 + rand() * 5.6;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = -2.2 + rand() * 7.2;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const { snowGeo, snowSeeds } = useMemo(() => {
    const rand = createSeededRandom(271828);
    const pos = new Float32Array(SNOW_COUNT * 3);
    const tiles = new Float32Array(SNOW_COUNT);
    const spins = new Float32Array(SNOW_COUNT);
    const phases = new Float32Array(SNOW_COUNT);
    const sizes = new Float32Array(SNOW_COUNT);
    const seeds = Array.from({ length: SNOW_COUNT }, (_, i) => {
      const x = (rand() - 0.5) * 16;
      const y = TREE_BASE_Y + rand() * 13.5;
      const z = (rand() - 0.5) * 16;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      tiles[i] = i % 4;
      spins[i] = (rand() > 0.5 ? 1 : -1) * (0.35 + rand() * 0.65);
      phases[i] = rand();
      sizes[i] = 0.42 + rand() * 0.48;
      return {
        x,
        y,
        z,
        speed: 0.42 + rand() * 0.5,
        sway: 0.35 + rand() * 0.55,
        phase: phases[i] * Math.PI * 2,
      };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aTile', new THREE.BufferAttribute(tiles, 1));
    g.setAttribute('aSpin', new THREE.BufferAttribute(spins, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    return { snowGeo: g, snowSeeds: seeds };
  }, []);

  const snowUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDpr: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uAtlas: { value: snowAtlas },
      uColor: { value: new THREE.Color('#FFF2F9') },
    }),
    [snowAtlas],
  );

  const snowMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: snowUniforms,
        vertexShader: HD_SNOW_VERTEX,
        fragmentShader: HD_SNOW_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [snowUniforms],
  );

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMat = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    rippleMat.color.set(TREE_THEMES[themeId].groundColor);
    (snowUniforms.uColor.value as THREE.Color).set(TREE_THEMES[themeId].foliageTip);
  }, [themeId, rippleMat, snowUniforms]);

  useEffect(() => {
    return () => {
      snowAtlas.dispose();
      snowMat.dispose();
      bokehTexture.dispose();
      pinpointTex.dispose();
      rippleGeo.dispose();
      rippleMat.dispose();
      bgGeo.dispose();
      bokehGeo.dispose();
      snowGeo.dispose();
    };
  }, [
    snowAtlas,
    snowMat,
    bokehTexture,
    pinpointTex,
    rippleGeo,
    rippleMat,
    bgGeo,
    bokehGeo,
    snowGeo,
  ]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const safeDt = Math.min(delta, 0.05);
    snowUniforms.uTime.value = t;
    snowUniforms.uDpr.value = gl.getPixelRatio();
    if (bgStarsRef.current) bgStarsRef.current.rotation.y = t * 0.014;
    if (bokehRef.current) bokehRef.current.rotation.y = -t * 0.028;

    if (snowRef.current) {
      const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_COUNT; i += 1) {
        const s = snowSeeds[i];
        s.y -= s.speed * safeDt;
        const wx = s.x + Math.sin(t * s.sway + s.phase) * 0.4;
        const wz = s.z + Math.cos(t * s.sway * 0.8 + s.phase) * 0.4;
        if (s.y < TREE_BASE_Y - 0.14) {
          if (wx * wx + wz * wz < 36) {
            const slot = ripples.current[rippleCursorRef.current];
            rippleCursorRef.current = (rippleCursorRef.current + 1) % SNOW_RIPPLE_POOL;
            slot.active = true;
            slot.age = 0;
            slot.x = wx;
            slot.z = wz;
          }
          s.y = 9.5;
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
          map={pinpointTex}
          color="#FFF2FB"
          size={0.34}
          transparent
          opacity={0.78}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points ref={bokehRef} geometry={bokehGeo} frustumCulled={false}>
        <pointsMaterial
          map={bokehTexture}
          color={theme.foliageLight}
          size={1.35}
          transparent
          opacity={0.26}
          sizeAttenuation
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <points ref={snowRef} geometry={snowGeo} material={snowMat} frustumCulled={false} />
      <instancedMesh
        ref={ripplesRef}
        args={[rippleGeo, rippleMat, SNOW_RIPPLE_POOL]}
        frustumCulled={false}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 震撼宏观拉远开场运镜（0–8.2s）+ 高定 4 机位大片滑轨巡航（8.2s+）       */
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
    // 机位 A · 30 米通天巨树英雄全景（将北极星、极光、隐约雪山、通天巨树与树底旅人一镜收尽）
    const angle = 0.22 + eased * 0.7;
    const r = heroDist + Math.sin(s * Math.PI) * 0.65;
    const y = THREE.MathUtils.lerp(1.25, 1.65, eased);
    outPos.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
    outTarget.set(0, 0.72, 0);
    return { fov: baseFov, roll: 0 };
  }

  if (shotIndex === 1) {
    // 机位 B · 广场旅人仰望圣殿视角（掠过微型提灯旅人与星光小火车，仰望 30 米巨树直刺北极星与极光）
    const angle = 0.92 + eased * 0.76;
    const r = heroDist * 0.48;
    const y = THREE.MathUtils.lerp(-3.25, -2.55, eased);
    outPos.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
    outTarget.set(0, THREE.MathUtils.lerp(1.85, 2.55, eased), 0);
    return { fov: baseFov + 11, roll: 0.034 * Math.sin(s * Math.PI) };
  }

  if (shotIndex === 2) {
    // 机位 C · 长焦微距扫掠 10 层微珠挂链、垂直灯瀑与切面水滴挂坠
    const angle = 1.68 + eased * 0.88;
    const r = isPortrait ? 6.4 : 5.1;
    const y = THREE.MathUtils.lerp(1.5, -0.75, eased);
    outPos.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
    outTarget.set(
      Math.cos(angle) * 0.35,
      THREE.MathUtils.lerp(1.25, -0.45, eased),
      -Math.sin(angle) * 0.35,
    );
    return { fov: 36, roll: -0.04 * Math.sin(s * Math.PI) };
  }

  // 机位 D · 45° 高空俯瞰通天巨树与广场微缩林带星环
  const angle = 2.56 + eased * 0.92;
  const r = heroDist * 0.76;
  const y = THREE.MathUtils.lerp(6.8, 7.5, eased);
  outPos.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
  outTarget.set(0, THREE.MathUtils.lerp(0.65, -0.2, eased), 0);
  return { fov: baseFov + 4, roll: 0.022 * Math.sin(s * Math.PI) };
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
  const heroDist = isPortrait ? 19.6 : 15.0;

  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const prevShotPos = useMemo(() => new THREE.Vector3(), []);
  const prevShotTarget = useMemo(() => new THREE.Vector3(), []);
  const nebulaPos = useMemo(() => new THREE.Vector3(), []);
  const nebulaTarget = useMemo(() => new THREE.Vector3(), []);
  const initializedRef = useRef(false);
  const currentRollRef = useRef(0);
  const currentFovRef = useRef(baseFov);

  useEffect(() => {
    initializedRef.current = false;
  }, [replayToken]);

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const controls = controlsRef.current;
    const scatter = scatterRef.current;

    if (!autoCamera) {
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

    if (t < PHASE0_IGNITE_END) {
      // 0.0–0.6s：极低蚂蚁仰角贴地机位（72° 超广角），从微型提灯旅人与金丝轨道旁仰望点火
      const p = easeOutCubic(t / PHASE0_IGNITE_END);
      const angle = 0.28 - p * 0.08;
      const radius = THREE.MathUtils.lerp(4.35, 4.7, p);
      const camY = THREE.MathUtils.lerp(-3.72, -3.78, p);
      desiredPos.set(Math.sin(angle) * radius, camY, Math.cos(angle) * radius);
      desiredTarget.set(0, THREE.MathUtils.lerp(-3.0, -3.65, p), 0);
      targetFov = 72;
      targetRoll = 0;
      followLambda = 8.0;
    } else if (t < PHASE1_END) {
      // 0.6–3.6s：「突破画框」30 米通天巨树史诗运镜！
      // 前半段（0.6–2.05s）：镜头死守低空不退、72° 大仰角抬头追光，故意让 15.5 圈光塔冲出屏幕上沿与左右画框；
      // 后半段（2.05–3.60s）：指数级直升机大拉远，一口气将通天巨树、北极星、极光、雪山与脚下微型旅人完整揭幕！
      const p = clamp01((t - PHASE0_IGNITE_END) / (PHASE1_END - PHASE0_IGNITE_END));
      const holdLowP = clamp01(p / 0.48);
      const pullBackP = clamp01((p - 0.42) / 0.58);
      const expPull = pullBackP * pullBackP * (3 - 2 * pullBackP);

      const angle = 0.2 + easeInOutCubic(p) * 0.68;
      const radius = THREE.MathUtils.lerp(4.7, 5.65, holdLowP) + expPull * (heroDist * 0.94 - 5.65);
      const camY = THREE.MathUtils.lerp(-3.78, -2.2, holdLowP) + expPull * 4.85;
      const lookY = THREE.MathUtils.lerp(-3.65, 5.6, Math.pow(p, 0.85));

      desiredPos.set(Math.sin(angle) * radius, camY, Math.cos(angle) * radius);
      desiredTarget.set(0, lookY, 0);
      targetFov = THREE.MathUtils.lerp(72, baseFov + 3, expPull);
      targetRoll = Math.sin(p * Math.PI) * 0.075;
      followLambda = 5.8;
    } else if (t < PHASE2_END) {
      // 3.6–4.8s：精致珠宝级 20 切面钻石星 + 宽银幕耀斑引爆 + 0.24s 冲击微震 + 推进特写
      const p = clamp01((t - PHASE1_END) / (PHASE2_END - PHASE1_END));
      const slowP = easeOutCubic(p);
      const angle = 0.88 - slowP * 0.35;
      const radius = THREE.MathUtils.lerp(heroDist * 0.94, isPortrait ? 7.6 : 5.6, slowP);
      const camY = THREE.MathUtils.lerp(2.65, 5.2, slowP);

      const sinceImpact = t - PHASE1_END;
      const shakeAmp = sinceImpact < 0.24 ? Math.exp(-sinceImpact * 14.0) * 0.11 : 0;
      const shakeX = Math.sin(sinceImpact * 76.0) * shakeAmp;
      const shakeY = Math.cos(sinceImpact * 90.0) * shakeAmp * 0.7;

      desiredPos.set(
        Math.sin(angle) * radius + shakeX,
        camY + shakeY,
        Math.cos(angle) * radius,
      );
      desiredTarget.set(0, THREE.MathUtils.lerp(5.6, 5.68, slowP), 0);
      targetFov = THREE.MathUtils.lerp(baseFov + 3, 38, slowP);
      targetRoll = 0;
      followLambda = 6.8;
    } else if (t < PHASE3_END) {
      // 4.8–8.2s：28,000 粒子 + 垂坠灯瀑 + 微缩礼盒与小火车点亮，镜头宏大落位 30 米巨树英雄全景
      const p = easeInOutCubic((t - PHASE2_END) / (PHASE3_END - PHASE2_END));
      const angle = 0.53 - p * 0.31;
      const radius = THREE.MathUtils.lerp(isPortrait ? 7.6 : 5.6, heroDist, p);
      const camY = THREE.MathUtils.lerp(5.2, 1.4, p);
      const lookY = THREE.MathUtils.lerp(5.68, 0.72, p);

      desiredPos.set(Math.sin(angle) * radius, camY, Math.cos(angle) * radius);
      desiredTarget.set(0, lookY, 0);
      targetFov = THREE.MathUtils.lerp(38, baseFov, p);
      targetRoll = 0;
      followLambda = 4.8;
    } else {
      // 8.2s+：高定广告 4 机位滑轨循环巡航 + 星海穿越俯冲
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

      desiredPos.x += Math.sin(cruiseT * 0.65) * 0.14;
      desiredPos.y += Math.cos(cruiseT * 0.52) * 0.1;

      if (scatter > 0.005) {
        const scatterEase = scatter * scatter * (3 - 2 * scatter);
        const nebAngle = 0.25 + cruiseT * 0.26;
        const nebR = heroDist * 0.34;
        nebulaPos.set(
          Math.sin(nebAngle) * nebR,
          0.65 + Math.sin(cruiseT * 0.45) * 1.1,
          Math.cos(nebAngle) * nebR,
        );
        nebulaTarget.set(
          Math.sin(nebAngle + 1.4) * 1.8,
          0.55 + Math.cos(cruiseT * 0.35) * 0.4,
          Math.cos(nebAngle + 1.4) * 1.8,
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

    if (Math.abs(currentRollRef.current) > 0.0005) {
      camera.rotateZ(currentRollRef.current);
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
      minDistance={3.4}
      maxDistance={28}
      minPolarAngle={0.18}
      maxPolarAngle={Math.PI * 0.62}
      onStart={() => {
        if (useTreeTheaterStore.getState().autoCamera) {
          setAutoCamera(false);
        }
        if (!useTreeTheaterStore.getState().phaseReady) {
          setPhaseReady(true);
        }
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 主舞台组件（挂载于共享单 WebGL Canvas 内）                            */
/* ------------------------------------------------------------------ */

export default function ChristmasTreeStage3D() {
  const { gl } = useThree();
  const themeId = useTreeTheaterStore((s) => s.themeId);
  const lightMode = useTreeTheaterStore((s) => s.lightMode);
  const scattered = useTreeTheaterStore((s) => s.scattered);
  const charging = useTreeTheaterStore((s) => s.charging);
  const replayToken = useTreeTheaterStore((s) => s.replayToken);
  const rippleToken = useTreeTheaterStore((s) => s.rippleToken);
  const lanternToken = useTreeTheaterStore((s) => s.lanternToken);
  const fireworkToken = useTreeTheaterStore((s) => s.fireworkToken);
  const starFlareToken = useTreeTheaterStore((s) => s.starFlareToken);
  const setPhaseReady = useTreeTheaterStore((s) => s.setPhaseReady);
  const triggerStarClick = useTreeTheaterStore((s) => s.triggerStarClick);

  const elapsedRef = useRef(0);
  const scatterRef = useRef(0);
  const chargeRef = useRef(0);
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
      uCharge: { value: 0 },
      uLightMode: { value: 0 },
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

    const targetCharge = charging ? 1 : 0;
    chargeRef.current = THREE.MathUtils.damp(chargeRef.current, targetCharge, 5.2, safeDt);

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
        ? easeOutCubic(t / 1.2) * 0.45
        : 0.45 + 0.55 * easeOutCubic((t - PHASE2_END) / 1.8);
    uniforms.uScatter.value = scatterRef.current;
    uniforms.uRippleHead.value = rippleHeadRef.current;
    uniforms.uCharge.value = chargeRef.current;
    uniforms.uLightMode.value = LIGHT_MODE_ORDER.indexOf(lightMode);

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

      {/* 电影级北极星 + 柔纱极光 + 隐约雪山 360° 全景绘景天球 + 高空穿云薄纱 */}
      <PolarSkyDome themeId={themeId} scatterRef={scatterRef} />

      {/* 巨树广场微型提灯旅人 + 迷你雪松林 + 星光小火车 + 许愿孔明灯 + 流星雨 */}
      <TreeBackdropWorld
        elapsedRef={elapsedRef}
        themeId={themeId}
        scatterRef={scatterRef}
        rippleToken={rippleToken}
        lanternToken={lanternToken}
        fireworkToken={fireworkToken}
      />

      <TreeAtmosphereBackdrop themeId={themeId} />
      <MerryChristmasBackdrop elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <SingleSpiralRibbon elapsedRef={elapsedRef} themeId={themeId} />
      <points geometry={particleGeo} material={particleMat} frustumCulled={false} />
      <PearlGarlands elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <HauteOrnaments elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <BaseCrystalGifts elapsedRef={elapsedRef} themeId={themeId} scatterRef={scatterRef} />
      <ApexStarBurst
        elapsedRef={elapsedRef}
        themeId={themeId}
        scatterRef={scatterRef}
        fireworkToken={fireworkToken}
        starFlareToken={starFlareToken}
        onStarClick={() => {
          triggerStarClick();
          playStarSparkleChime(false);
        }}
      />
      <CinematicTreeCamera elapsedRef={elapsedRef} scatterRef={scatterRef} />
    </group>
  );
}
