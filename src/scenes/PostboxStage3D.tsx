/**
 * 📮 3D 午夜极光信笺驿站 WebGL 舞台 v5（共享单 Canvas + EffectComposer，零卡顿）。
 *
 * 视觉与交互全面蜕变：
 * - 全新 AI 定制 360° 无缝「极光午夜雪松谷 × 远方暖灯星夜邮驿」全景天球（`/textures/postbox-aurora-sky.jpg`），
 *   搭配极轻柔的 Shader 极光丝绸微风律动、克制单晶飘雪与远空巡航折纸星鸽（彻底告别毛球圆点拱门）；
 * - 彻底移除生硬竖直光柱，升级为 3.85s「32 枚微光金羽折纸旋流破空启邮」开场：
 *   金羽星流盘旋绕过精雕红金邮筒点亮暖金信缝，激起细锐星盘光涟，优雅托起双封 3D 鎏金信封；
 * - 16 块真 3D 立体蜡封碎片实时响应指尖「拖动拉扯张力（waxPullProgress）」：
 *   拉得越远碎片龟裂浮离越剧烈、蛛网金纹越炽热，松手弹性吸回，拉满临界瞬间 16 块立体蜡屑 3D 爆裂炸散！
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import ModelSlot from '../scene/components/ModelSlot';
import { applyNearCameraFade } from '../scene/environment/nearCameraFade';
import { useIslandStore } from '../state/useIslandStore';
import {
  createCinemaBokehTexture,
  createCrystalGlitterMap,
  createLuxuryStarHaloTexture,
  createPinpointStarTexture,
} from './treeTextures';
import { usePostboxTheaterStore } from './postboxTheaterStore';
import type { PostboxStage } from './postboxTheaterStore';

const POSTBOX_SKY_URL = '/textures/postbox-aurora-sky.jpg';
const GROUND_Y = -2.45;
const POSTBOX_POS = new THREE.Vector3(0, GROUND_Y, -1.95);
const MAIL_SLOT_WORLD = new THREE.Vector3(0, GROUND_Y + 1.65, -1.55);
const INTRO_IMPACT_T = 1.42;
const INTRO_DURATION = 3.85;

// 拖动拉满触发瞬间的爆裂时间轴（已通过拖动完成蓄力，触发后 0.14s 轰然炸开 → 0.58s 掀盖 → 0.98s 跃纸！）
const WAX_FINAL_SNAP_DUR = 0.14;
const WAX_FLAP_OPEN_T = 0.58;
const WAX_LETTER_JUMP_T = 0.98;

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

/** 无界星镜冰面径向柔边贴图（中心幽蓝微反光，向外完全消融为透明，零圆盘硬边）。 */
function createMirrorHorizonTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 8, cx, cx, cx * 0.9);
    g.addColorStop(0, 'rgba(32, 46, 86, 0.65)');
    g.addColorStop(0.28, 'rgba(20, 30, 62, 0.44)');
    g.addColorStop(0.6, 'rgba(11, 18, 40, 0.18)');
    g.addColorStop(0.88, 'rgba(8, 13, 30, 0.03)');
    g.addColorStop(1, 'rgba(8, 13, 30, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const auroraRefl = ctx.createRadialGradient(cx, cx - 22, 4, cx, cx, cx * 0.4);
    auroraRefl.addColorStop(0, 'rgba(255, 214, 150, 0.2)');
    auroraRefl.addColorStop(0.55, 'rgba(128, 224, 214, 0.08)');
    auroraRefl.addColorStop(1, 'rgba(120, 180, 255, 0)');
    ctx.fillStyle = auroraRefl;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 电影级横向变形宽银幕镜头眩光（Anamorphic Lens Flare）贴图。 */
function createAnamorphicFlareTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const hGrad = ctx.createLinearGradient(0, 0, w, 0);
    hGrad.addColorStop(0, 'rgba(255, 210, 140, 0)');
    hGrad.addColorStop(0.25, 'rgba(255, 196, 128, 0.24)');
    hGrad.addColorStop(0.45, 'rgba(255, 240, 196, 0.82)');
    hGrad.addColorStop(0.5, 'rgba(255, 255, 250, 1)');
    hGrad.addColorStop(0.55, 'rgba(255, 240, 196, 0.82)');
    hGrad.addColorStop(0.75, 'rgba(255, 174, 210, 0.24)');
    hGrad.addColorStop(1, 'rgba(255, 174, 210, 0)');

    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'destination-in';
    const vGrad = ctx.createLinearGradient(0, 0, 0, h);
    vGrad.addColorStop(0, 'rgba(255,255,255,0)');
    vGrad.addColorStop(0.38, 'rgba(255,255,255,0.45)');
    vGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
    vGrad.addColorStop(0.62, 'rgba(255,255,255,0.45)');
    vGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 蜡封蓄力爆裂时的蛛网炽金裂纹星芒贴图。 */
function createSpiderwebCrackTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 118);
    glow.addColorStop(0, 'rgba(255, 252, 232, 1)');
    glow.addColorStop(0.32, 'rgba(255, 224, 146, 0.72)');
    glow.addColorStop(0.7, 'rgba(255, 162, 116, 0.18)');
    glow.addColorStop(1, 'rgba(255, 162, 116, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 250, 225, 0.96)';
    ctx.lineCap = 'round';
    const rand = createSeededRandom(987654);
    for (let i = 0; i < 12; i += 1) {
      const baseAngle = (i / 12) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      ctx.lineWidth = i % 2 === 0 ? 3.2 : 1.9;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      let r = 0;
      let a = baseAngle;
      for (let step = 0; step < 5; step += 1) {
        r += 20 + rand() * 8;
        a += (rand() - 0.5) * 0.28;
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 1. AI 定制 360° 极光午夜雪松谷与远方暖灯星夜邮驿全景天球                 */
/* ------------------------------------------------------------------ */

function createFallbackPostboxSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#050819');
    grad.addColorStop(0.35, '#12193E');
    grad.addColorStop(0.62, '#1A2752');
    grad.addColorStop(1, '#091024');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 柔纱极光带
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const au = ctx.createRadialGradient(w * 0.5, h * 0.34, 24, w * 0.5, h * 0.34, w * 0.38);
    au.addColorStop(0, 'rgba(134, 238, 210, 0.28)');
    au.addColorStop(0.5, 'rgba(218, 148, 224, 0.16)');
    au.addColorStop(1, 'rgba(24, 32, 68, 0)');
    ctx.fillStyle = au;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const POSTBOX_DOME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const POSTBOX_DOME_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uIsAiArt;
  varying vec2 vUv;

  void main() {
    vec3 col;
    if (uIsAiArt > 0.5) {
      // 主镜头望向 -Z（球面 vUv.x = 0.75），精确把定制极光雪谷居中展开，左右平滑镜像零接缝！
      float p = (vUv.x - 0.75) * 2.0 + 0.5;
      float wrapU = 1.0 - abs(mod(p, 2.0) - 1.0);
      // 将 -26°..+32°（vUv.y 0.355..0.68）精准铺满极光雪谷、远山暖灯与柔雾地面
      float rawV = (vUv.y - 0.355) / 0.325;
      float skyV = clamp(rawV, 0.002, 0.998);

      // 仅对上半部极光丝绸施加极轻柔的微风流光，底部雪松林与远村暖灯纹丝不动！
      float auroraMask = smoothstep(0.46, 0.68, skyV) * smoothstep(0.98, 0.76, skyV);
      vec2 artUv = vec2(
        clamp(wrapU + sin(skyV * 11.0 + uTime * 0.24 + vUv.x * 6.283) * 0.0045 * auroraMask, 0.002, 0.998),
        clamp(skyV + cos(vUv.x * 10.0 - uTime * 0.18) * 0.0028 * auroraMask, 0.002, 0.998)
      );

      vec3 texCol = texture2D(uMap, artUv).rgb;
      col = texCol * 0.96;

      // 极光柔纱微呼吸光韵
      float wave = 0.5 + 0.5 * sin(vUv.x * 16.0 + uTime * 0.3 + sin(skyV * 8.0 - uTime * 0.18));
      col += vec3(0.48, 0.88, 0.82) * pow(wave, 3.0) * auroraMask * 0.055;

      // 天顶与极底柔和融入午夜星海，零拉伸痕迹
      float topFade = 1.0 - smoothstep(0.94, 1.24, rawV);
      float botFade = smoothstep(-0.18, 0.04, rawV);
      vec3 deepNight = vec3(0.032, 0.046, 0.105);
      col = mix(deepNight, col, topFade * botFade);
    } else {
      col = texture2D(uMap, vUv).rgb;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function PostboxAuroraSkyDome() {
  const [aiTexture, setAiTexture] = useState<THREE.Texture | null>(null);
  const fallbackTexture = useMemo(createFallbackPostboxSkyTexture, []);

  useEffect(() => {
    let cancelled = false;
    let loadedTex: THREE.Texture | null = null;

    const loadSky = async () => {
      try {
        const res = await fetch(POSTBOX_SKY_URL, { method: 'HEAD' });
        const ct = res.headers.get('content-type') ?? '';
        if (!res.ok || !ct.startsWith('image/')) return;
        const loader = new THREE.TextureLoader();
        loader.load(POSTBOX_SKY_URL, (tex) => {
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
          loadedTex = tex;
          setAiTexture(tex);
        });
      } catch {
        // 静默使用备用天球
      }
    };

    void loadSky();
    return () => {
      cancelled = true;
      loadedTex?.dispose();
    };
  }, []);

  const uniforms = useMemo(
    () => ({
      uMap: { value: fallbackTexture as THREE.Texture },
      uTime: { value: 0 },
      uIsAiArt: { value: 0 },
    }),
    [fallbackTexture],
  );

  useEffect(() => {
    uniforms.uMap.value = aiTexture ?? fallbackTexture;
    uniforms.uIsAiArt.value = aiTexture ? 1 : 0;
  }, [aiTexture, fallbackTexture, uniforms]);

  const domeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: POSTBOX_DOME_VERTEX,
        fragmentShader: POSTBOX_DOME_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [uniforms],
  );

  useEffect(() => {
    return () => {
      fallbackTexture.dispose();
      domeMat.dispose();
    };
  }, [fallbackTexture, domeMat]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <mesh material={domeMat} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[60, 64, 40]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* 512×320 高精烫金信封表面 + 三角盖滚边 + 星图内衬 + 16 块真 3D 碎裂蜡封 */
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
      bg.addColorStop(0, '#7A2040');
      bg.addColorStop(0.5, '#591430');
      bg.addColorStop(1, '#3D0C23');
    } else {
      bg.addColorStop(0, '#1C2C62');
      bg.addColorStop(0.5, '#111B44');
      bg.addColorStop(1, '#090F2A');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const rand = createSeededRandom(variant === 'open' ? 202612 : 202701);
    for (let i = 0; i < 1800; i += 1) {
      ctx.fillStyle = `rgba(255,244,232,${0.014 + rand() * 0.026})`;
      ctx.fillRect(rand() * w, rand() * h, 1.8, 1.2);
    }

    const gold = variant === 'open' ? '#F5D38E' : '#C2DCFF';
    const goldSoft = variant === 'open' ? 'rgba(245,211,142,0.44)' : 'rgba(194,220,255,0.44)';

    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.strokeStyle = goldSoft;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(26, 26, w - 52, h - 52);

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

    const rand = createSeededRandom(variant === 'open' ? 771122 : 773344);
    for (let i = 0; i < 1200; i += 1) {
      ctx.fillStyle = `rgba(255,244,230,${0.015 + rand() * 0.03})`;
      ctx.fillRect(rand() * w, rand() * h, 2, 1);
    }

    const gold = variant === 'open' ? '#F5D38E' : '#C2DCFF';
    const goldSoft = variant === 'open' ? 'rgba(245,211,142,0.48)' : 'rgba(194,220,255,0.48)';

    const topShadow = ctx.createLinearGradient(0, 0, 0, 26);
    topShadow.addColorStop(0, 'rgba(0,0,0,0.38)');
    topShadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topShadow;
    ctx.fillRect(0, 0, w, 26);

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

interface FracturedWaxPiece {
  geo: THREE.BufferGeometry;
  dir: THREE.Vector3;
  rotVel: THREE.Vector3;
  floatDist: number;
  speed: number;
  phase: number;
}

function createFracturedWaxGeometries(): {
  pieces: FracturedWaxPiece[];
  fullGeo: THREE.BufferGeometry;
} {
  const outerR = (angle: number) =>
    0.21 +
    0.018 * Math.sin(5 * angle + 0.4) +
    0.013 * Math.cos(7 * angle - 0.8) +
    0.008 * Math.sin(11 * angle + 1.2);

  const innerR = (angle: number) => 0.102 + 0.012 * Math.sin(6 * angle + 0.7);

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

  const pieceExtrude: THREE.ExtrudeGeometryOptions = {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.004,
    bevelSegments: 2,
  };

  const rand = createSeededRandom(20271209);
  const pieces: FracturedWaxPiece[] = [];

  const innerCount = 6;
  for (let i = 0; i < innerCount; i += 1) {
    const a0 = (i / innerCount) * Math.PI * 2;
    const a1 = ((i + 1) / innerCount) * Math.PI * 2;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    const steps = 6;
    for (let s = 0; s <= steps; s += 1) {
      const a = THREE.MathUtils.lerp(a0, a1, s / steps);
      const r = innerR(a);
      shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, pieceExtrude);
    normalizeWaxUvs(geo);

    const midA = (a0 + a1) * 0.5;
    pieces.push({
      geo,
      dir: new THREE.Vector3(
        Math.cos(midA) * (0.7 + rand() * 0.45),
        Math.sin(midA) * (0.7 + rand() * 0.45) + 0.35,
        0.95 + rand() * 0.85,
      ).normalize(),
      rotVel: new THREE.Vector3((rand() - 0.5) * 14, (rand() - 0.5) * 14, (rand() - 0.5) * 12),
      floatDist: 0.032 + rand() * 0.02,
      speed: 2.3 + rand() * 1.4,
      phase: rand() * Math.PI * 2,
    });
  }

  const outerCount = 10;
  for (let i = 0; i < outerCount; i += 1) {
    const a0 = (i / outerCount) * Math.PI * 2;
    const a1 = ((i + 1) / outerCount) * Math.PI * 2;
    const shape = new THREE.Shape();
    const steps = 6;
    for (let s = 0; s <= steps; s += 1) {
      const a = THREE.MathUtils.lerp(a0, a1, s / steps);
      const r = innerR(a);
      if (s === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let s = steps; s >= 0; s -= 1) {
      const a = THREE.MathUtils.lerp(a0, a1, s / steps);
      const r = outerR(a);
      shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, pieceExtrude);
    normalizeWaxUvs(geo);

    const midA = (a0 + a1) * 0.5;
    pieces.push({
      geo,
      dir: new THREE.Vector3(
        Math.cos(midA) * (1.05 + rand() * 0.55),
        Math.sin(midA) * (1.05 + rand() * 0.55) + 0.25,
        0.55 + rand() * 0.75,
      ).normalize(),
      rotVel: new THREE.Vector3((rand() - 0.5) * 16, (rand() - 0.5) * 16, (rand() - 0.5) * 14),
      floatDist: 0.044 + rand() * 0.026,
      speed: 2.7 + rand() * 1.7,
      phase: rand() * Math.PI * 2,
    });
  }

  const fullShape = new THREE.Shape();
  for (let i = 0; i <= 64; i += 1) {
    const a = (i / 64) * Math.PI * 2;
    const r = outerR(a);
    if (i === 0) fullShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else fullShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  fullShape.closePath();
  const fullGeo = new THREE.ExtrudeGeometry(fullShape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.009,
    bevelSegments: 3,
  });
  normalizeWaxUvs(fullGeo);

  return { pieces, fullGeo };
}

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

    const bumpGrad = bCtx.createRadialGradient(cx, cy, 10, cx, cy, 240);
    bumpGrad.addColorStop(0, '#888888');
    bumpGrad.addColorStop(0.62, '#6A6A6A');
    bumpGrad.addColorStop(0.74, '#444444');
    bumpGrad.addColorStop(0.86, '#DCDCDC');
    bumpGrad.addColorStop(1, '#989898');
    bCtx.fillStyle = bumpGrad;
    bCtx.fillRect(0, 0, size, size);

    const reliefColor = variant === 'open' ? 'rgba(232, 188, 114, 0.74)' : 'rgba(198, 222, 255, 0.78)';
    const reliefSoft = variant === 'open' ? 'rgba(232, 188, 114, 0.36)' : 'rgba(198, 222, 255, 0.38)';

    const drawRelief = (ctx: CanvasRenderingContext2D, stroke: string, fill: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = stroke;
      ctx.fillStyle = fill;

      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 154, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 130, Math.sin(a) * 130, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.lineWidth = 7;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const len = i % 2 === 0 ? 96 : 62;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(Math.cos(a) * (len + 8), Math.sin(a) * (len + 8), i % 2 === 0 ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawRelief(cCtx, reliefColor, reliefColor);
    drawRelief(bCtx, '#FFFFFF', '#FFFFFF');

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
/* 2. 远空优雅巡航折纸星鸽群（克制精致，烘托极光雪谷深邃感）                 */
/* ------------------------------------------------------------------ */

const SKY_PLANE_COUNT = 16;

function AuroraMailStream3D() {
  const planesRef = useRef<THREE.InstancedMesh>(null);
  const planeGeo = useMemo(createOrigamiPlaneGeometry, []);
  const planeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF2CA').multiplyScalar(1.25),
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );

  const planeSeeds = useMemo(() => {
    const rand = createSeededRandom(303030);
    return Array.from({ length: SKY_PLANE_COUNT }, () => ({
      phase: rand(),
      speed: 0.018 + rand() * 0.02,
      yOffset: (rand() - 0.5) * 3.2,
      zBase: -10.5 - rand() * 9.0,
      scale: 0.16 + rand() * 0.16,
      bobFreq: 0.9 + rand() * 1.1,
      bobAmp: 0.14 + rand() * 0.22,
    }));
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pCur = useMemo(() => new THREE.Vector3(), []);
  const pNext = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    return () => {
      planeGeo.dispose();
      planeMat.dispose();
    };
  }, [planeGeo, planeMat]);

  const evalRiverPoint = (u: number, yOff: number, zBase: number, out: THREE.Vector3) => {
    const x = THREE.MathUtils.lerp(-14.5, 14.5, u);
    const arc = Math.sin(u * Math.PI) * 2.4;
    const y = 3.6 + arc + yOff + Math.sin(u * Math.PI * 2) * 0.35;
    const z = zBase - Math.sin(u * Math.PI) * 2.2;
    return out.set(x, y, z);
  };

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (!planesRef.current) return;
    for (let i = 0; i < SKY_PLANE_COUNT; i += 1) {
      const s = planeSeeds[i];
      const u = (t * s.speed + s.phase) % 1;
      evalRiverPoint(u, s.yOffset + Math.sin(t * s.bobFreq + s.phase * 10) * s.bobAmp, s.zBase, pCur);
      evalRiverPoint(Math.min(0.999, u + 0.012), s.yOffset, s.zBase, pNext);

      const edgeFade = Math.sin(u * Math.PI);
      dummy.position.copy(pCur);
      dummy.lookAt(pNext);
      dummy.rotateZ(Math.sin(t * 1.6 + i) * 0.22);
      dummy.scale.setScalar(Math.max(0.001, s.scale * Math.min(1, edgeFade * 2.5)));
      dummy.updateMatrix();
      planesRef.current.setMatrixAt(i, dummy.matrix);
    }
    planesRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={planesRef}
      args={[planeGeo, planeMat, SKY_PLANE_COUNT]}
      frustumCulled={false}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 3. 混元精雕高模邮筒 + 无界星镜冰面 + 双层反向旋转鎏金星盘环             */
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
  const astrolabeInnerRef = useRef<THREE.Group>(null);
  const astrolabeOuterRef = useRef<THREE.Group>(null);
  const impactRing1Ref = useRef<THREE.Mesh>(null);
  const impactRing2Ref = useRef<THREE.Mesh>(null);
  const impactRing1MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const impactRing2MatRef = useRef<THREE.MeshBasicMaterial>(null);
  const impactFlareRef = useRef<THREE.Sprite>(null);

  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const mirrorTex = useMemo(createMirrorHorizonTexture, []);
  const flareTex = useMemo(createAnamorphicFlareTexture, []);

  const deliverAgeRef = useRef(-1);
  const lastReplyRef = useRef(replyDeliverToken);
  const introShakeFiredRef = useRef(false);

  const groundPoolTex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
      g.addColorStop(0, 'rgba(255, 218, 148, 0.48)');
      g.addColorStop(0.42, 'rgba(130, 224, 212, 0.14)');
      g.addColorStop(1, 'rgba(130, 224, 212, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  const astrolabeTicks = useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2),
    [],
  );

  useEffect(() => {
    return () => {
      haloTex.dispose();
      mirrorTex.dispose();
      flareTex.dispose();
      groundPoolTex.dispose();
    };
  }, [haloTex, mirrorTex, flareTex, groundPoolTex]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const store = usePostboxTheaterStore.getState();

    if (t < 0.2) introShakeFiredRef.current = false;
    if (!introShakeFiredRef.current && t >= INTRO_IMPACT_T) {
      introShakeFiredRef.current = true;
      store.triggerCameraShake(0.06);
    }

    if (replyDeliverToken !== lastReplyRef.current) {
      lastReplyRef.current = replyDeliverToken;
      deliverAgeRef.current = 0;
    }
    if (deliverAgeRef.current >= 0) {
      deliverAgeRef.current += safeDt;
      if (deliverAgeRef.current > 3.4) deliverAgeRef.current = -1;
    }

    const introImpactAge = t - INTRO_IMPACT_T;
    const deliverImpactAge = deliverAgeRef.current - 2.02;
    const activeAge =
      deliverImpactAge >= 0 && deliverImpactAge < 1.5
        ? deliverImpactAge
        : introImpactAge >= 0 && introImpactAge < 1.6
          ? introImpactAge
          : -1;

    const flare = activeAge >= 0 ? Math.exp(-activeAge * 3.4) : 0;
    const warmMood = store.mood === 'warm_glow' ? 1 : 0;

    if (astrolabeInnerRef.current) {
      astrolabeInnerRef.current.rotation.y = ct * 0.2 + flare * 0.3;
    }
    if (astrolabeOuterRef.current) {
      astrolabeOuterRef.current.rotation.y = -ct * 0.12 - flare * 0.18;
    }

    if (groupRef.current) {
      const bounce = activeAge >= 0 && activeAge < 0.45 ? Math.sin(activeAge * 34) * 0.02 * flare : 0;
      groupRef.current.rotation.z = bounce;
    }
    if (slotLightRef.current) {
      slotLightRef.current.intensity = 3.4 + flare * 10.2 + warmMood * 2.6 + Math.sin(ct * 2.3) * 0.3;
    }
    if (haloRef.current) {
      const s = 1.25 + flare * 2.1 + warmMood * 0.45 + Math.sin(ct * 2.4) * 0.1;
      haloRef.current.scale.set(s, s, 1);
    }

    if (impactFlareRef.current) {
      const showFlare = activeAge >= 0 && activeAge < 0.72;
      impactFlareRef.current.visible = showFlare;
      if (showFlare) {
        const fp = activeAge / 0.72;
        const env = Math.sin(fp * Math.PI) * Math.exp(-fp * 1.4);
        impactFlareRef.current.scale.set(6.5 * (0.45 + fp * 0.85), 0.56 * (1 - fp * 0.35), 1);
        (impactFlareRef.current.material as THREE.SpriteMaterial).opacity = env * 0.88;
      }
    }

    if (impactRing1Ref.current && impactRing1MatRef.current) {
      const p = clamp01(activeAge / 1.3);
      const show = activeAge >= 0 && p < 1;
      impactRing1Ref.current.visible = show;
      if (show) {
        impactRing1Ref.current.scale.setScalar(0.6 + easeOutCubic(p) * 5.2);
        impactRing1MatRef.current.opacity = (1 - easeOutCubic(p)) * 0.72;
      }
    }
    if (impactRing2Ref.current && impactRing2MatRef.current) {
      const p = clamp01((activeAge - 0.16) / 1.3);
      const show = activeAge >= 0.16 && p < 1;
      impactRing2Ref.current.visible = show;
      if (show) {
        impactRing2Ref.current.scale.setScalar(0.6 + easeOutCubic(p) * 6.4);
        impactRing2MatRef.current.opacity = (1 - easeOutCubic(p)) * 0.48;
      }
    }
  });

  return (
    <group>
      <mesh position={[0, GROUND_Y - 0.03, -2.1]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[28, 28]} />
        <meshBasicMaterial map={mirrorTex} transparent opacity={0.86} depthWrite={false} />
      </mesh>

      <mesh position={[POSTBOX_POS.x, GROUND_Y + 0.015, POSTBOX_POS.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6.2, 6.2]} />
        <meshBasicMaterial
          map={groundPoolTex}
          transparent
          opacity={0.82}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 双层反向旋转鎏金星盘环 */}
      <group position={[POSTBOX_POS.x, GROUND_Y + 0.025, POSTBOX_POS.z]}>
        <group ref={astrolabeInnerRef}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.34, 1.38, 72]} />
            <meshBasicMaterial
              color={new THREE.Color('#FFE4A2').multiplyScalar(1.3)}
              transparent
              opacity={0.5}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          {astrolabeTicks.map((a, idx) => (
            <mesh
              key={`inner-tick-${idx}`}
              position={[Math.cos(a) * 1.46, 0.005, Math.sin(a) * 1.46]}
              rotation={[-Math.PI / 2, 0, -a]}
            >
              <planeGeometry args={[idx % 3 === 0 ? 0.14 : 0.07, 0.016]} />
              <meshBasicMaterial
                color={new THREE.Color('#FFE8AE').multiplyScalar(1.35)}
                transparent
                opacity={idx % 3 === 0 ? 0.65 : 0.36}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>

        <group ref={astrolabeOuterRef}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.28, 2.31, 96]} />
            <meshBasicMaterial
              color={new THREE.Color('#98E4DC').multiplyScalar(1.22)}
              transparent
              opacity={0.34}
              blending={THREE.AdditiveBlending}
              side={THREE.DoubleSide}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          {[0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].map((a, idx) => (
            <mesh
              key={`outer-cardinal-${idx}`}
              position={[Math.cos(a) * 2.3, 0.01, Math.sin(a) * 2.3]}
              rotation={[0, a, Math.PI / 4]}
            >
              <octahedronGeometry args={[0.036, 0]} />
              <meshBasicMaterial
                color={new THREE.Color('#FFF3C6').multiplyScalar(1.5)}
                transparent
                opacity={0.7}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      </group>

      <mesh
        ref={impactRing1Ref}
        position={[POSTBOX_POS.x, GROUND_Y + 0.04, POSTBOX_POS.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <ringGeometry args={[0.93, 1.0, 64]} />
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
        position={[POSTBOX_POS.x, GROUND_Y + 0.04, POSTBOX_POS.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <ringGeometry args={[0.95, 1.0, 64]} />
        <meshBasicMaterial
          ref={impactRing2MatRef}
          color={new THREE.Color('#8EEAD8').multiplyScalar(1.45)}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <group ref={groupRef} position={POSTBOX_POS} rotation={[0, 0.14, 0]}>
        <ModelSlot id="postbox" scale={1.82} fallback={<FallbackSculptedPostbox />} />

        <sprite ref={haloRef} position={[0, 1.55, 0.56]} scale={[1.25, 1.25, 1]}>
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
        <sprite ref={impactFlareRef} position={[0, 1.65, 0.65]} visible={false}>
          <spriteMaterial
            map={flareTex}
            color="#FFF5D6"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
        <pointLight
          ref={slotLightRef}
          position={[0, 1.55, 0.85]}
          color="#FFD98E"
          intensity={3.6}
          distance={12}
          decay={2}
        />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 4. 开场 3.85s 无生硬光柱「32 枚微光金羽折纸旋流破空启邮」               */
/* ------------------------------------------------------------------ */

const FEATHER_SWARM_COUNT = 32;

function IntroFeatherSwarm3D({ elapsedRef }: { elapsedRef: React.MutableRefObject<number> }) {
  const swarmRef = useRef<THREE.InstancedMesh>(null);
  const stardustRibbonRef = useRef<THREE.Points>(null);
  const stardustMatRef = useRef<THREE.PointsMaterial>(null);

  const planeGeo = useMemo(createOrigamiPlaneGeometry, []);
  const pinpointTex = useMemo(createPinpointStarTexture, []);

  const featherMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF2C8').multiplyScalar(1.55),
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );

  const featherSeeds = useMemo(() => {
    const rand = createSeededRandom(778899);
    return Array.from({ length: FEATHER_SWARM_COUNT }, (_, i) => ({
      delay: (i / FEATHER_SWARM_COUNT) * 0.56,
      radialSpread: (rand() - 0.5) * 0.55,
      heightSpread: (rand() - 0.5) * 0.42,
      rollSpeed: 2.2 + rand() * 3.0,
      scale: 0.2 + rand() * 0.24,
      phase: rand() * Math.PI * 2,
    }));
  }, []);

  // 优雅的螺旋金箔星尘流（取代生硬实体细管，更细腻灵动）
  const STARDUST_COUNT = 220;
  const stardustGeo = useMemo(() => {
    const rand = createSeededRandom(554433);
    const pos = new Float32Array(STARDUST_COUNT * 3);
    for (let i = 0; i < STARDUST_COUNT; i += 1) {
      const u = i / (STARDUST_COUNT - 1);
      const a = u * Math.PI * 4.2;
      const r = THREE.MathUtils.lerp(0.18, 1.52, Math.sin(u * Math.PI * 0.85)) + (rand() - 0.5) * 0.16;
      const y = MAIL_SLOT_WORLD.y + u * 2.75 + (rand() - 0.5) * 0.12;
      const z = THREE.MathUtils.lerp(MAIL_SLOT_WORLD.z, 1.35, easeInOutCubic(u)) + Math.sin(a) * r * 0.35;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pCur = useMemo(() => new THREE.Vector3(), []);
  const pNext = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    return () => {
      planeGeo.dispose();
      featherMat.dispose();
      pinpointTex.dispose();
      stardustGeo.dispose();
    };
  }, [planeGeo, featherMat, pinpointTex, stardustGeo]);

  // 优美的 3D 极光旋流曲线：从远方极光深处掠来 → 盘旋绕过精雕邮筒两圈 → 汇入暖金投信口！
  const evalSwarmPos = (u: number, radOff: number, hOff: number, out: THREE.Vector3) => {
    const eased = easeInOutCubic(u);
    const angle = THREE.MathUtils.lerp(-Math.PI * 0.8, Math.PI * 3.15, eased);
    const radius = THREE.MathUtils.lerp(7.8, 0.08, Math.pow(eased, 1.18)) + radOff * (1 - eased * 0.75);
    const x = MAIL_SLOT_WORLD.x + Math.cos(angle) * radius;
    const z = MAIL_SLOT_WORLD.z + Math.sin(angle) * radius * 0.72 - (1 - eased) * 5.2;
    const y =
      THREE.MathUtils.lerp(5.8, MAIL_SLOT_WORLD.y, Math.pow(eased, 1.05)) +
      Math.sin(u * Math.PI * 2) * 0.45 +
      hOff * (1 - eased * 0.8);
    return out.set(x, y, z);
  };

  useFrame((state) => {
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;

    if (swarmRef.current) {
      const active = t >= 0 && t <= INTRO_IMPACT_T + 0.85;
      swarmRef.current.visible = active;
      if (active) {
        const flightDur = INTRO_IMPACT_T - 0.06;
        for (let i = 0; i < FEATHER_SWARM_COUNT; i += 1) {
          const s = featherSeeds[i];
          const localT = t - s.delay;
          if (localT < 0 || localT > flightDur) {
            dummy.position.set(0, -999, 0);
            dummy.scale.setScalar(0.0001);
            dummy.updateMatrix();
            swarmRef.current.setMatrixAt(i, dummy.matrix);
            continue;
          }
          const u = clamp01(localT / flightDur);
          evalSwarmPos(u, s.radialSpread, s.heightSpread, pCur);
          evalSwarmPos(Math.min(1, u + 0.025), s.radialSpread, s.heightSpread, pNext);

          const fade = u < 0.14 ? u / 0.14 : u > 0.86 ? (1 - u) / 0.14 : 1;
          dummy.position.copy(pCur);
          dummy.lookAt(pNext);
          dummy.rotateZ(Math.sin(ct * s.rollSpeed + s.phase) * 0.45);
          dummy.scale.setScalar(Math.max(0.001, s.scale * fade));
          dummy.updateMatrix();
          swarmRef.current.setMatrixAt(i, dummy.matrix);
        }
        swarmRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    // 1.42–3.5s：细锐星尘螺旋光带轻托两封信封浮升并温柔淡去
    if (stardustRibbonRef.current && stardustMatRef.current) {
      const u = clamp01((t - INTRO_IMPACT_T) / 1.3);
      const fade =
        t < INTRO_IMPACT_T
          ? 0
          : t < 2.65
            ? 1
            : 1 - easeOutCubic(clamp01((t - 2.65) / 0.95));
      const show = u > 0.01 && fade > 0.01;
      stardustRibbonRef.current.visible = show;
      if (show) {
        stardustGeo.setDrawRange(0, Math.floor(easeInOutCubic(u) * STARDUST_COUNT));
        stardustMatRef.current.opacity = fade * 0.84;
        stardustRibbonRef.current.rotation.y = (t - INTRO_IMPACT_T) * 0.25;
      }
    }
  });

  return (
    <group>
      <instancedMesh
        ref={swarmRef}
        args={[planeGeo, featherMat, FEATHER_SWARM_COUNT]}
        frustumCulled={false}
        visible={false}
      />

      <points ref={stardustRibbonRef} geometry={stardustGeo} frustumCulled={false} visible={false}>
        <pointsMaterial
          ref={stardustMatRef}
          map={pinpointTex}
          color="#FFE8A8"
          size={0.18}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 5. 克制单晶飘雪 + 柔焦微光散景 + 情绪流星（去掉抢眼的背景灯串圆点）        */
/* ------------------------------------------------------------------ */

const SNOW_COUNT = 78;
const BOKEH_COUNT = 14;

function PolarPostAtmosphere3D() {
  const snowRef = useRef<THREE.Points>(null);
  const snowMatRef = useRef<THREE.PointsMaterial>(null);
  const bokehRef = useRef<THREE.Points>(null);
  const meteorRef = useRef<THREE.Mesh>(null);
  const meteorAgeRef = useRef(-1);
  const lastMoodRef = useRef('neutral');

  const snowTex = useMemo(createPinpointStarTexture, []);
  const bokehTex = useMemo(createCinemaBokehTexture, []);

  const bokehGeo = useMemo(() => {
    const rand = createSeededRandom(445566);
    const pos = new Float32Array(BOKEH_COUNT * 3);
    for (let i = 0; i < BOKEH_COUNT; i += 1) {
      pos[i * 3] = (rand() - 0.5) * 11.5;
      pos[i * 3 + 1] = -1.6 + rand() * 5.8;
      pos[i * 3 + 2] = -3.8 - rand() * 6.5;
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
        speed: 0.34 + rand() * 0.38,
        phase: rand() * Math.PI * 2,
      };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { snowGeo: g, seeds: list };
  }, []);

  useEffect(() => {
    if (snowMatRef.current) {
      applyNearCameraFade(snowMatRef.current, 1.8, 4.2);
    }
    return () => {
      snowTex.dispose();
      bokehTex.dispose();
      bokehGeo.dispose();
      snowGeo.dispose();
    };
  }, [snowTex, bokehTex, bokehGeo, snowGeo]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const mood = usePostboxTheaterStore.getState().mood;

    if (mood === 'meteor' && lastMoodRef.current !== 'meteor') {
      meteorAgeRef.current = 0;
    }
    lastMoodRef.current = mood;

    if (bokehRef.current) {
      bokehRef.current.position.y = Math.sin(t * 0.35) * 0.12;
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
      <points ref={bokehRef} geometry={bokehGeo} frustumCulled={false}>
        <pointsMaterial
          map={bokehTex}
          color="#FFE2C4"
          size={0.85}
          transparent
          opacity={0.14}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      <points ref={snowRef} geometry={snowGeo} frustumCulled={false}>
        <pointsMaterial
          ref={snowMatRef}
          map={snowTex}
          color="#F5FAFF"
          size={0.12}
          transparent
          opacity={0.58}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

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
/* 6. 双封 3D 实体鎏金信封（实时响应拖动张力 → 16 块真 3D 蜡封爆裂解体）    */
/* ------------------------------------------------------------------ */

const EXPLOSION_SPARK_COUNT = 120;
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
  const openWaxPiecesRef = useRef<Array<THREE.Mesh | null>>([]);
  const openCrackGlowRef = useRef<THREE.Sprite>(null);
  const openChargeRingRef = useRef<THREE.Mesh>(null);
  const openPocketGlowRef = useRef<THREE.Sprite>(null);
  const openUnsealedCrestRef = useRef<THREE.Group>(null);
  const openJumpSheetRef = useRef<THREE.Mesh>(null);

  const secretEnvRef = useRef<THREE.Group>(null);
  const secretFlapRef = useRef<THREE.Group>(null);
  const secretWaxPiecesRef = useRef<Array<THREE.Mesh | null>>([]);
  const secretCrackGlowRef = useRef<THREE.Sprite>(null);
  const secretChargeRingRef = useRef<THREE.Mesh>(null);
  const secretPocketGlowRef = useRef<THREE.Sprite>(null);
  const secretUnsealedCrestRef = useRef<THREE.Group>(null);
  const secretJumpSheetRef = useRef<THREE.Mesh>(null);

  const padlockRef = useRef<THREE.Group>(null);
  const waxExplosionFlareRef = useRef<THREE.Sprite>(null);
  const explosionSparksRef = useRef<THREE.InstancedMesh>(null);
  const chainShardsRef = useRef<THREE.InstancedMesh>(null);

  const openTex = useMemo(() => createEnvelopeTexture('open'), []);
  const secretTex = useMemo(() => createEnvelopeTexture('secret'), []);
  const openFlapTex = useMemo(() => createEnvelopeFlapTexture('open'), []);
  const secretFlapTex = useMemo(() => createEnvelopeFlapTexture('secret'), []);
  const openLiningTex = useMemo(() => createEnvelopeLiningTexture('open'), []);
  const secretLiningTex = useMemo(() => createEnvelopeLiningTexture('secret'), []);
  const openWaxTex = useMemo(() => createWaxSealTextures('open'), []);
  const secretWaxTex = useMemo(() => createWaxSealTextures('secret'), []);
  const fracturedWax = useMemo(createFracturedWaxGeometries, []);
  const glitterMap = useMemo(createCrystalGlitterMap, []);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const crackTex = useMemo(createSpiderwebCrackTexture, []);
  const flareTex = useMemo(createAnamorphicFlareTexture, []);

  const openWaxMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: openWaxTex.map,
        bumpMap: openWaxTex.bumpMap,
        bumpScale: 0.022,
        metalness: 0.16,
        roughness: 0.34,
        clearcoat: 0.62,
        clearcoatRoughness: 0.28,
        transparent: true,
        opacity: 1,
      }),
    [openWaxTex],
  );

  const secretWaxMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: secretWaxTex.map,
        bumpMap: secretWaxTex.bumpMap,
        bumpScale: 0.022,
        metalness: 0.2,
        roughness: 0.32,
        clearcoat: 0.65,
        clearcoatRoughness: 0.26,
        transparent: true,
        opacity: 1,
      }),
    [secretWaxTex],
  );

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

  const sparkGeo = useMemo(() => new THREE.OctahedronGeometry(0.026, 0), []);
  const sparkMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFE8A2').multiplyScalar(2.1),
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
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

  const explosionSparkSeeds = useMemo(() => {
    const rand = createSeededRandom(314159);
    return Array.from({ length: EXPLOSION_SPARK_COUNT }, () => {
      const a = rand() * Math.PI * 2;
      const elev = (rand() - 0.35) * Math.PI * 0.65;
      const spd = 2.0 + rand() * 4.8;
      return {
        vx: Math.cos(a) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 0.9,
        vz: (0.4 + rand() * 0.9) * spd * 0.65,
        size: 0.45 + rand() * 1.15,
        life: 0.72 + rand() * 0.62,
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
  const sealOriginRef = useRef(new THREE.Vector3(0, 0.5, 2.35));
  const smoothPullRef = useRef(0);

  const unsealSeqRef = useRef<{
    active: boolean;
    target: 'open' | 'secret';
    elapsed: number;
    detonated: boolean;
    jumpFired: boolean;
  }>({ active: false, target: 'open', elapsed: 0, detonated: false, jumpFired: false });

  const openWaxDetonatedRef = useRef(false);
  const secretWaxDetonatedRef = useRef(false);

  const lastJumpTokenRef = useRef(letterJumpToken);
  const jumpAgeRef = useRef(-1);
  const jumpTargetRef = useRef<'open' | 'secret'>('open');

  const lastChainTokenRef = useRef(chainShatterToken);
  const chainBurstAgeRef = useRef(-1);
  const chainOriginRef = useRef(new THREE.Vector3(0, 0.45, 2.35));

  const openFlapAngleRef = useRef(0);
  const secretFlapAngleRef = useRef(0);

  const targetPosA = useMemo(() => new THREE.Vector3(), []);
  const targetPosB = useMemo(() => new THREE.Vector3(), []);
  const scratchPos = useMemo(() => new THREE.Vector3(), []);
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
      openWaxMat.dispose();
      secretWaxMat.dispose();
      fracturedWax.pieces.forEach((p) => p.geo.dispose());
      fracturedWax.fullGeo.dispose();
      glitterMap.dispose();
      haloTex.dispose();
      crackTex.dispose();
      flareTex.dispose();
      flapGeo.dispose();
      flapLiningGeo.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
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
    openWaxMat,
    secretWaxMat,
    fracturedWax,
    glitterMap,
    haloTex,
    crackTex,
    flareTex,
    flapGeo,
    flapLiningGeo,
    sparkGeo,
    sparkMat,
    chainShardGeo,
    chainShardMat,
  ]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const store = usePostboxTheaterStore.getState();

    smoothPullRef.current = THREE.MathUtils.damp(smoothPullRef.current, store.waxPullProgress, 16, safeDt);

    if (store.stage === 'intro' && !store.openUnsealed) {
      openWaxDetonatedRef.current = false;
      openWaxMat.opacity = 1;
      openWaxMat.emissive.set('#000000');
      openWaxMat.emissiveIntensity = 0;
    }
    if (store.stage === 'intro' && !store.secretUnsealed) {
      secretWaxDetonatedRef.current = false;
      secretWaxMat.opacity = 1;
      secretWaxMat.emissive.set('#000000');
      secretWaxMat.emissiveIntensity = 0;
    }

    const aspect = state.size.width / Math.max(1, state.size.height);
    const useStacked = aspect < 1.15;

    if (sealShatterToken !== lastSealTokenRef.current) {
      lastSealTokenRef.current = sealShatterToken;
      sparkMat.color.copy(
        new THREE.Color(sealShatterTarget === 'open' ? '#FFE496' : '#B8E0FF').multiplyScalar(2.15),
      );
      const src = sealShatterTarget === 'open' ? openEnvRef.current : secretEnvRef.current;
      if (src) {
        sealOriginRef.current.copy(src.position);
        sealOriginRef.current.z += 0.14;
      }
      unsealSeqRef.current = {
        active: true,
        target: sealShatterTarget,
        elapsed: 0,
        detonated: false,
        jumpFired: false,
      };
    }

    const seq = unsealSeqRef.current;
    if (seq.active) {
      seq.elapsed += safeDt;
      const src = seq.target === 'open' ? openEnvRef.current : secretEnvRef.current;
      if (src && !seq.detonated) {
        sealOriginRef.current.copy(src.position);
        sealOriginRef.current.z += 0.14;
      }

      if (!seq.detonated && seq.elapsed >= WAX_FINAL_SNAP_DUR) {
        seq.detonated = true;
        if (seq.target === 'open') openWaxDetonatedRef.current = true;
        else secretWaxDetonatedRef.current = true;
        store.triggerCameraShake(0.115);
      }

      if (!seq.jumpFired && seq.elapsed >= WAX_LETTER_JUMP_T) {
        seq.jumpFired = true;
        jumpAgeRef.current = 0;
        jumpTargetRef.current = seq.target;
      }

      if (seq.elapsed > 2.0) {
        seq.active = false;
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
      const pA = easeInOutCubic(clamp01((t - (INTRO_IMPACT_T + 0.1)) / 1.95));
      const pB = easeInOutCubic(clamp01((t - (INTRO_IMPACT_T + 0.36)) / 1.95));

      const restA = useStacked
        ? new THREE.Vector3(-0.08, 1.18, 1.45)
        : new THREE.Vector3(-1.26, 0.62, 1.35);
      const restB = useStacked
        ? new THREE.Vector3(0.08, -0.14, 1.55)
        : new THREE.Vector3(1.26, 0.52, 1.35);

      const arcA = Math.sin(pA * Math.PI);
      const arcB = Math.sin(pB * Math.PI);

      targetPosA.lerpVectors(MAIL_SLOT_WORLD, restA, pA);
      targetPosA.y += arcA * 1.25;
      targetPosA.x -= arcA * 0.72;

      targetPosB.lerpVectors(MAIL_SLOT_WORLD, restB, pB);
      targetPosB.y += arcB * 1.08;
      targetPosB.x += arcB * 0.78;

      const visA = t >= INTRO_IMPACT_T + 0.06 ? easeOutCubic(clamp01((t - (INTRO_IMPACT_T + 0.06)) / 0.58)) : 0;
      const visB = t >= INTRO_IMPACT_T + 0.32 ? easeOutCubic(clamp01((t - (INTRO_IMPACT_T + 0.32)) / 0.58)) : 0;
      openScale *= Math.max(0.001, visA);
      secretScale *= Math.max(0.001, visB);
      openRotY = (1 - pA) * Math.PI * 1.85 + 0.1;
      secretRotY = -(1 - pB) * Math.PI * 1.85 - 0.1;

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
        targetPosA.set(0, 0.5 + hoverOpen * 0.35, 2.25);
        openScale = useStacked ? 0.96 : 1.1;
        openRotY = Math.sin(ct * 0.8) * 0.08;
        openRotZ = 0;

        targetPosB.set(3.4, -0.8, -1.2);
        secretScale = 0.42;
      } else if (store.stage === 'inspect_secret') {
        targetPosB.set(0, isSecretReady ? 0.5 + hoverSecret * 0.35 : 0.92 + hoverSecret * 0.35, 2.25);
        secretScale = useStacked ? (isSecretReady ? 0.96 : 0.82) : 1.08;
        secretRotY = Math.sin(ct * 0.8) * 0.08;
        secretRotZ = 0;

        targetPosA.set(-3.4, -0.8, -1.2);
        openScale = 0.42;
      } else if (store.stage === 'reading_open') {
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

    // 实时驱动 16 块 3D 蜡封碎片（拖动拉扯张力实时龟裂微震 → 拉满瞬间轰然 3D 爆裂！）
    const updateFracturedWax = (
      variant: 'open' | 'secret',
      pieceRefs: Array<THREE.Mesh | null>,
      mat: THREE.MeshPhysicalMaterial,
      crackGlow: THREE.Sprite | null,
      chargeRing: THREE.Mesh | null,
      pocketGlow: THREE.Sprite | null,
      unsealedCrest: THREE.Group | null,
      isUnsealed: boolean,
      visibleBase: boolean,
    ) => {
      const isSeqTarget = seq.active && seq.target === variant;
      const alreadyDone =
        (variant === 'open' ? openWaxDetonatedRef.current : secretWaxDetonatedRef.current) &&
        !isSeqTarget;

      if (unsealedCrest) {
        const showCrest =
          visibleBase &&
          isUnsealed &&
          (alreadyDone || (isSeqTarget && seq.elapsed > WAX_FINAL_SNAP_DUR + 0.55));
        unsealedCrest.visible = showCrest;
        if (showCrest) {
          unsealedCrest.rotation.z = ct * 0.45;
        }
      }

      if (alreadyDone || !visibleBase) {
        for (let i = 0; i < fracturedWax.pieces.length; i += 1) {
          const m = pieceRefs[i];
          if (m) m.visible = false;
        }
        if (crackGlow) crackGlow.visible = false;
        if (chargeRing) chargeRing.visible = false;
      } else if (!isSeqTarget && !isUnsealed) {
        const isInspecting =
          (variant === 'open' && store.stage === 'inspect_open') ||
          (variant === 'secret' && store.stage === 'inspect_secret' && isSecretReady);
        const pull = isInspecting ? smoothPullRef.current : 0;
        const pullSq = pull * pull;

        mat.opacity = 1;
        mat.emissive.set(variant === 'open' ? '#FF8F4C' : '#68B4FF');
        mat.emissiveIntensity = pullSq * 1.25;

        for (let i = 0; i < fracturedWax.pieces.length; i += 1) {
          const m = pieceRefs[i];
          const spec = fracturedWax.pieces[i];
          if (!m) continue;
          m.visible = true;
          if (pull > 0.005) {
            const jitter = Math.sin(ct * (42 + pull * 40) + spec.phase) * 0.01 * pullSq;
            const sep = pull * spec.floatDist * 1.35;
            m.position.set(
              spec.dir.x * sep + jitter,
              spec.dir.y * sep + Math.cos(ct * (38 + pull * 36) + spec.phase) * 0.01 * pullSq,
              spec.dir.z * sep * 1.05,
            );
            m.rotation.set(
              spec.rotVel.x * 0.014 * pullSq,
              spec.rotVel.y * 0.014 * pullSq,
              spec.rotVel.z * 0.014 * pullSq,
            );
          } else {
            m.position.set(0, 0, 0);
            m.rotation.set(0, 0, 0);
          }
          m.scale.setScalar(1);
        }

        if (crackGlow) {
          crackGlow.visible = pull > 0.03;
          if (pull > 0.03) {
            const s = 0.28 + pull * 0.68;
            crackGlow.scale.set(s, s, 1);
            (crackGlow.material as THREE.SpriteMaterial).opacity = pull * 0.95;
          }
        }
        if (chargeRing) {
          chargeRing.visible = isInspecting;
          if (isInspecting) {
            const ringScale =
              pull > 0.02
                ? THREE.MathUtils.lerp(1.38, 0.56, easeInOutCubic(pull))
                : 1.08 + Math.sin(ct * 3.0) * 0.08;
            chargeRing.scale.setScalar(ringScale);
            chargeRing.rotation.z = ct * (0.65 + pull * 7.5);
            (chargeRing.material as THREE.MeshBasicMaterial).opacity = 0.38 + pull * 0.62;
          }
        }
      } else if (isSeqTarget) {
        const e = seq.elapsed;
        if (e < WAX_FINAL_SNAP_DUR) {
          const p = clamp01(e / WAX_FINAL_SNAP_DUR);
          mat.opacity = 1;
          mat.emissive.set(variant === 'open' ? '#FFB05A' : '#8AD4FF');
          mat.emissiveIntensity = 1.2 + p * 0.6;
          for (let i = 0; i < fracturedWax.pieces.length; i += 1) {
            const m = pieceRefs[i];
            const spec = fracturedWax.pieces[i];
            if (!m) continue;
            m.visible = true;
            const sep = spec.floatDist * (1.25 + p * 0.45);
            m.position.set(spec.dir.x * sep, spec.dir.y * sep, spec.dir.z * sep);
            m.scale.setScalar(1);
          }
          if (crackGlow) {
            crackGlow.visible = true;
            crackGlow.scale.set(0.95 + p * 0.4, 0.95 + p * 0.4, 1);
            (crackGlow.material as THREE.SpriteMaterial).opacity = 1;
          }
          if (chargeRing) chargeRing.visible = false;
        } else {
          const bt = e - WAX_FINAL_SNAP_DUR;
          const life = 0.92;
          const u = clamp01(bt / life);
          const fade = 1 - u * u;
          mat.opacity = fade;
          mat.emissive.set(variant === 'open' ? '#FFB25C' : '#8AD0FF');
          mat.emissiveIntensity = (1 - u) * 1.45;

          for (let i = 0; i < fracturedWax.pieces.length; i += 1) {
            const m = pieceRefs[i];
            const spec = fracturedWax.pieces[i];
            if (!m) continue;
            const alive = bt < life;
            m.visible = alive;
            if (alive) {
              const dist = spec.floatDist * 1.6 + bt * spec.speed;
              m.position.set(
                spec.dir.x * dist,
                spec.dir.y * dist - 2.6 * bt * bt,
                spec.dir.z * dist,
              );
              m.rotation.set(spec.rotVel.x * bt, spec.rotVel.y * bt, spec.rotVel.z * bt);
              m.scale.setScalar(Math.max(0.01, 1 - u * 0.65));
            }
          }

          if (crackGlow) {
            const flash = bt < 0.34;
            crackGlow.visible = flash;
            if (flash) {
              const fp = bt / 0.34;
              const s = 1.0 + fp * 1.3;
              crackGlow.scale.set(s, s, 1);
              (crackGlow.material as THREE.SpriteMaterial).opacity = (1 - fp) * 0.95;
            }
          }
          if (chargeRing) chargeRing.visible = false;
        }
      }

      if (pocketGlow) {
        const isOpened =
          (variant === 'open' ? openFlapAngleRef.current : secretFlapAngleRef.current) < -0.65;
        pocketGlow.visible = isOpened;
        if (isOpened) {
          const s = 1.15 + Math.sin(ct * 2.6) * 0.1;
          pocketGlow.scale.set(s * 1.25, s * 0.72, 1);
        }
      }
    };

    updateFracturedWax(
      'open',
      openWaxPiecesRef.current,
      openWaxMat,
      openCrackGlowRef.current,
      openChargeRingRef.current,
      openPocketGlowRef.current,
      openUnsealedCrestRef.current,
      store.openUnsealed,
      true,
    );
    updateFracturedWax(
      'secret',
      secretWaxPiecesRef.current,
      secretWaxMat,
      secretCrackGlowRef.current,
      secretChargeRingRef.current,
      secretPocketGlowRef.current,
      secretUnsealedCrestRef.current,
      store.secretUnsealed,
      isSecretReady,
    );

    const openFlapReady =
      store.openUnsealed &&
      (!seq.active || seq.target !== 'open' || seq.elapsed >= WAX_FLAP_OPEN_T);
    const secretFlapReady =
      store.secretUnsealed &&
      (!seq.active || seq.target !== 'secret' || seq.elapsed >= WAX_FLAP_OPEN_T);

    const openFlapShouldOpen =
      openFlapReady && (store.stage === 'reading_open' || store.stage === 'inspect_open');
    const secretFlapShouldOpen =
      secretFlapReady && (store.stage === 'reading_secret' || store.stage === 'inspect_secret');

    openFlapAngleRef.current = THREE.MathUtils.damp(
      openFlapAngleRef.current,
      openFlapShouldOpen ? -2.56 : 0,
      3.8,
      safeDt,
    );
    secretFlapAngleRef.current = THREE.MathUtils.damp(
      secretFlapAngleRef.current,
      secretFlapShouldOpen ? -2.56 : 0,
      3.8,
      safeDt,
    );

    if (openFlapRef.current) openFlapRef.current.rotation.x = openFlapAngleRef.current;
    if (secretFlapRef.current) secretFlapRef.current.rotation.x = secretFlapAngleRef.current;

    if (waxExplosionFlareRef.current) {
      const bt = seq.active ? seq.elapsed - WAX_FINAL_SNAP_DUR : -1;
      const showFlare = bt >= 0 && bt < 0.55;
      waxExplosionFlareRef.current.visible = showFlare;
      if (showFlare) {
        const fp = bt / 0.55;
        const env = Math.sin(fp * Math.PI) * Math.exp(-fp * 1.2);
        waxExplosionFlareRef.current.position.copy(sealOriginRef.current);
        waxExplosionFlareRef.current.scale.set(4.8 * (0.35 + fp * 1.1), 0.45 * (1 - fp * 0.35), 1);
        (waxExplosionFlareRef.current.material as THREE.SpriteMaterial).opacity = env * 0.96;
      }
    }

    if (explosionSparksRef.current) {
      const bt = seq.active ? seq.elapsed - WAX_FINAL_SNAP_DUR : -1;
      const active = bt >= 0 && bt < 1.38;
      explosionSparksRef.current.visible = active;
      if (active) {
        for (let i = 0; i < EXPLOSION_SPARK_COUNT; i += 1) {
          const s = explosionSparkSeeds[i];
          if (bt >= s.life) {
            scratchScale.set(0, 0, 0);
            scratchMat.compose(scratchPos.set(0, -999, 0), scratchQuat.identity(), scratchScale);
            explosionSparksRef.current.setMatrixAt(i, scratchMat);
            continue;
          }
          const drag = (1 - Math.exp(-2.6 * bt)) / 2.6;
          const fade = 1 - bt / s.life;
          scratchPos.set(
            sealOriginRef.current.x + s.vx * drag,
            sealOriginRef.current.y + s.vy * drag - 1.65 * bt * bt,
            sealOriginRef.current.z + s.vz * drag,
          );
          scratchQuat.identity();
          scratchScale.setScalar(s.size * fade);
          scratchMat.compose(scratchPos, scratchQuat, scratchScale);
          explosionSparksRef.current.setMatrixAt(i, scratchMat);
        }
        explosionSparksRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    const updateJumpSheet = (mesh: THREE.Mesh | null, isTarget: boolean) => {
      if (!mesh) return;
      const age = jumpAgeRef.current;
      const active = isTarget && age >= 0 && age < 0.88;
      mesh.visible = active;
      if (active) {
        const u = clamp01(age / 0.88);
        const lift = easeOutCubic(u);
        mesh.position.set(0, 0.08 + lift * 1.18, 0.03 + lift * 0.58);
        mesh.rotation.x = -lift * 0.28;
        mesh.scale.setScalar(0.85 + lift * 0.36);
      }
    };
    updateJumpSheet(openJumpSheetRef.current, jumpTargetRef.current === 'open');
    updateJumpSheet(secretJumpSheetRef.current, jumpTargetRef.current === 'secret');

    if (padlockRef.current) {
      padlockRef.current.rotation.z = Math.sin(ct * 1.8) * 0.14;
    }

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
        triggerLetterJump(target);
        setStage(target === 'open' ? 'reading_open' : 'reading_secret');
      } else {
        setStage(target === 'open' ? 'inspect_open' : 'inspect_secret');
      }
    }
  };

  return (
    <group>
      {/* 1. 暖红烫金实体信封 */}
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

        <mesh geometry={flapLiningGeo} position={[0, 0.56, 0.0245]}>
          <meshStandardMaterial map={openLiningTex} roughness={0.45} metalness={0.28} />
        </mesh>

        <sprite ref={openPocketGlowRef} position={[0, 0.48, 0.045]} visible={false}>
          <spriteMaterial
            map={haloTex}
            color="#FFE6A4"
            transparent
            opacity={0.78}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>

        <mesh ref={openJumpSheetRef} visible={false}>
          <boxGeometry args={[1.46, 0.96, 0.014]} />
          <meshStandardMaterial
            color="#FFF8E6"
            emissive="#FFD584"
            emissiveIntensity={0.72}
            roughness={0.42}
            toneMapped={false}
          />
        </mesh>

        <group ref={openUnsealedCrestRef} position={[0, 0.02, 0.044]} visible={false}>
          <mesh>
            <ringGeometry args={[0.105, 0.12, 32]} />
            <meshBasicMaterial
              color={new THREE.Color('#FFE5A0').multiplyScalar(1.35)}
              transparent
              opacity={0.52}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 4]}>
            <octahedronGeometry args={[0.042, 0]} />
            <meshBasicMaterial
              color={new THREE.Color('#FFF4D0').multiplyScalar(1.6)}
              transparent
              opacity={0.78}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>

        <group position={[0, 0.02, 0.036]}>
          {fracturedWax.pieces.map((piece, idx) => (
            <mesh
              key={`open-wax-piece-${idx}`}
              ref={(el) => {
                openWaxPiecesRef.current[idx] = el;
              }}
              geometry={piece.geo}
              material={openWaxMat}
            />
          ))}
          <sprite ref={openCrackGlowRef} position={[0, 0, 0.042]} visible={false}>
            <spriteMaterial
              map={crackTex}
              color="#FFF0B8"
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
          <mesh ref={openChargeRingRef} position={[0, 0, 0.045]} visible={false}>
            <ringGeometry args={[0.245, 0.27, 48]} />
            <meshBasicMaterial
              color={new THREE.Color('#FFE8A6').multiplyScalar(1.85)}
              transparent
              opacity={0.5}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>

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
          <mesh geometry={flapLiningGeo} position={[0, 0, -0.014]} rotation={[0, Math.PI, 0]}>
            <meshStandardMaterial map={openLiningTex} roughness={0.42} metalness={0.3} />
          </mesh>
        </group>
      </group>

      {/* 2. 午夜蓝银实体星封 */}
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

        <sprite ref={secretPocketGlowRef} position={[0, 0.48, 0.045]} visible={false}>
          <spriteMaterial
            map={haloTex}
            color="#A8D4FF"
            transparent
            opacity={0.78}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>

        <mesh ref={secretJumpSheetRef} visible={false}>
          <boxGeometry args={[1.46, 0.96, 0.014]} />
          <meshStandardMaterial
            color="#DCEAFF"
            emissive="#7EA8FF"
            emissiveIntensity={0.74}
            roughness={0.4}
            toneMapped={false}
          />
        </mesh>

        <group ref={secretUnsealedCrestRef} position={[0, 0.02, 0.044]} visible={false}>
          <mesh>
            <ringGeometry args={[0.105, 0.12, 32]} />
            <meshBasicMaterial
              color={new THREE.Color('#B8DCFF').multiplyScalar(1.38)}
              transparent
              opacity={0.55}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 4]}>
            <octahedronGeometry args={[0.042, 0]} />
            <meshBasicMaterial
              color={new THREE.Color('#E2F2FF').multiplyScalar(1.65)}
              transparent
              opacity={0.82}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>

        <group position={[0, 0.02, 0.036]}>
          {fracturedWax.pieces.map((piece, idx) => (
            <mesh
              key={`secret-wax-piece-${idx}`}
              ref={(el) => {
                secretWaxPiecesRef.current[idx] = el;
              }}
              geometry={piece.geo}
              material={secretWaxMat}
            />
          ))}
          <sprite ref={secretCrackGlowRef} position={[0, 0, 0.042]} visible={false}>
            <spriteMaterial
              map={crackTex}
              color="#C4E6FF"
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
          <mesh ref={secretChargeRingRef} position={[0, 0, 0.045]} visible={false}>
            <ringGeometry args={[0.245, 0.27, 48]} />
            <meshBasicMaterial
              color={new THREE.Color('#B8E0FF').multiplyScalar(1.85)}
              transparent
              opacity={0.5}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>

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
        </group>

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

      <sprite ref={waxExplosionFlareRef} visible={false}>
        <spriteMaterial
          map={flareTex}
          color="#FFF3CC"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>

      <instancedMesh
        ref={explosionSparksRef}
        args={[sparkGeo, sparkMat, EXPLOSION_SPARK_COUNT]}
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
/* 7. 签收起飞折纸星鸽纸飞机 & 投递 2027 回信三段物理动画                  */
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
  const fracturedWax = useMemo(createFracturedWaxGeometries, []);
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
      fracturedWax.pieces.forEach((p) => p.geo.dispose());
      fracturedWax.fullGeo.dispose();
      haloTex.dispose();
      flapGeo.dispose();
    };
  }, [envTex, flapTex, liningTex, waxTex, fracturedWax, haloTex, flapGeo]);

  useFrame((_, delta) => {
    const safeDt = Math.min(delta, 0.05);
    if (replyDeliverToken !== lastTokenRef.current) {
      lastTokenRef.current = replyDeliverToken;
      ageRef.current = 0;
    }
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

    if (letterRef.current) {
      const showSheet = t < 0.78;
      letterRef.current.visible = showSheet;
      if (showSheet) {
        const slideP = easeInOutCubic(clamp01((t - 0.12) / 0.56));
        letterRef.current.position.set(0, THREE.MathUtils.lerp(1.22, 0.04, slideP), 0.025);
        letterRef.current.scale.set(0.88, THREE.MathUtils.lerp(1.0, 0.85, slideP), 1);
      }
    }

    if (flapRef.current) {
      const closeP = easeInOutCubic(clamp01((t - 0.68) / 0.36));
      flapRef.current.rotation.x = THREE.MathUtils.lerp(-2.4, 0, closeP);
    }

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
      <mesh ref={letterRef} position={[0, 1.2, 0.025]}>
        <boxGeometry args={[1.48, 0.96, 0.014]} />
        <meshStandardMaterial color="#FFF9EA" emissive="#FFE0A0" emissiveIntensity={0.42} roughness={0.5} />
      </mesh>
      <group ref={flapRef} position={[0, 0.56, 0.026]}>
        <mesh geometry={flapGeo}>
          <meshPhysicalMaterial map={flapTex} metalness={0.32} roughness={0.32} clearcoat={0.58} />
        </mesh>
      </group>
      <mesh ref={waxRef} geometry={fracturedWax.fullGeo} position={[0, 0.02, 0.038]} visible={false}>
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
/* 8. 3.85s 电影大片运镜 + 0.16s 爆裂触感微震 + 全宽高比防裁切自适应        */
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
  const cameraShakeToken = usePostboxTheaterStore((s) => s.cameraShakeToken);

  const lastShakeTokenRef = useRef(cameraShakeToken);
  const shakeAgeRef = useRef(-1);
  const shakeStrengthRef = useRef(0.09);

  useEffect(() => {
    initializedRef.current = false;
  }, [replayToken]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const store = usePostboxTheaterStore.getState();
    const stage: PostboxStage = store.stage;

    if (cameraShakeToken !== lastShakeTokenRef.current) {
      lastShakeTokenRef.current = cameraShakeToken;
      shakeAgeRef.current = 0;
      shakeStrengthRef.current = store.cameraShakeStrength;
    }
    let shakeX = 0;
    let shakeY = 0;
    if (shakeAgeRef.current >= 0) {
      shakeAgeRef.current += safeDt;
      if (shakeAgeRef.current < 0.22) {
        const decay = 1 - shakeAgeRef.current / 0.22;
        const amp = shakeStrengthRef.current * decay * decay;
        shakeX = Math.sin(shakeAgeRef.current * 92) * amp;
        shakeY = Math.cos(shakeAgeRef.current * 78) * amp * 0.8;
      } else {
        shakeAgeRef.current = -1;
      }
    }

    const aspect = Math.max(0.42, state.size.width / Math.max(1, state.size.height));
    const useStacked = aspect < 1.15;
    const targetFov = useStacked ? 45 : 42;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(targetFov * 0.5));
    const requiredHalfW = useStacked ? 1.38 : 2.38;
    const safeChooseZ = Math.max(
      useStacked ? 6.95 : 6.0,
      requiredHalfW / (tanHalfFov * aspect) + 1.55,
    );
    const safeInspectZ = Math.max(5.2, 1.18 / (tanHalfFov * aspect) + 2.25);

    const breatheX = Math.sin(ct * 0.42) * 0.11;
    const breatheY = Math.cos(ct * 0.36) * 0.055;

    if (stage === 'intro') {
      if (t < INTRO_IMPACT_T) {
        const p = easeInOutCubic(clamp01(t / INTRO_IMPACT_T));
        desiredPos.set(
          THREE.MathUtils.lerp(-1.15, -0.25, p),
          THREE.MathUtils.lerp(-0.95, -0.35, p),
          THREE.MathUtils.lerp(4.45, 4.95, p),
        );
        desiredTarget.set(
          THREE.MathUtils.lerp(0.3, 0, p),
          THREE.MathUtils.lerp(2.25, MAIL_SLOT_WORLD.y + 0.15, p),
          THREE.MathUtils.lerp(-4.2, MAIL_SLOT_WORLD.z, p),
        );
      } else {
        const p = easeInOutCubic(clamp01((t - INTRO_IMPACT_T) / (INTRO_DURATION - INTRO_IMPACT_T)));
        const orbitAngle = (1 - p) * -0.32 + Math.sin(p * Math.PI) * 0.18;
        const radius = THREE.MathUtils.lerp(5.1, safeChooseZ, p);
        desiredPos.set(
          Math.sin(orbitAngle) * radius,
          THREE.MathUtils.lerp(-0.35, 0.34, p),
          Math.cos(orbitAngle) * radius,
        );
        desiredTarget.set(
          0,
          THREE.MathUtils.lerp(MAIL_SLOT_WORLD.y + 0.15, 0.15, p),
          THREE.MathUtils.lerp(MAIL_SLOT_WORLD.z, 0.1, p),
        );
      }
    } else if (stage === 'choose') {
      desiredPos.set(breatheX, 0.34 + breatheY, safeChooseZ);
      desiredTarget.set(0, 0.15, 0.1);
    } else if (stage === 'inspect_open' || stage === 'inspect_secret') {
      desiredPos.set(breatheX * 0.5, 0.44 + breatheY * 0.4, safeInspectZ);
      desiredTarget.set(0, 0.48, 2.2);
    } else if (stage === 'reading_open' || stage === 'reading_secret') {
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

    const alpha = 1 - Math.exp(-4.8 * safeDt);
    camera.position.lerp(desiredPos, alpha);
    camera.position.x += shakeX;
    camera.position.y += shakeY;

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
      <ambientLight intensity={0.6} color="#C8D8FA" />
      <directionalLight position={[4, 7, 9]} intensity={1.5} color="#FFF3DF" />
      <directionalLight position={[-6, 5, -4]} intensity={0.72} color="#9CE0E8" />

      <PostboxAuroraSkyDome />
      <AuroraMailStream3D />
      <PolarPostAtmosphere3D />
      <SculptedPostboxHero3D elapsedRef={elapsedRef} replyDeliverToken={replyDeliverToken} />
      <IntroFeatherSwarm3D elapsedRef={elapsedRef} />
      <FloatingEnvelopes3D elapsedRef={elapsedRef} />
      <OrigamiStarPlane3D paperPlaneToken={paperPlaneToken} />
      <ReplyFlightEnvelope3D replyDeliverToken={replyDeliverToken} />
      <PostboxCameraRig elapsedRef={elapsedRef} />
    </group>
  );
}
