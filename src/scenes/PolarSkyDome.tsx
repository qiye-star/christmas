/**
 * 电影级「北极星 · 柔纱极光 · 隐约雪山」360° 全景绘景天球与大气层。
 *
 * - 优先加载 AI 生成的高精绘景贴图 `/textures/polar-night-sky.png`（HEAD 校验 image/* 避免 SPA 回退）；
 * - 若离线或贴图缺失，自动在 2048×1024 离屏高精画布上烘焙「三层侵蚀阿尔卑斯雪山 + 柔纱磁力线极光 + 银河微尘」绘景图；
 * - Shader 对极光区域施加极轻柔的实时微风流动扭曲，使静态绘景鲜活呼吸；
 * - 叠加高空常亮锐利北极星（Polaris）+ 极淡小熊座导星 + 树冠后方高空流云薄纱 + 树底低空微光星雾，
 *   用真实空气透视撑起 30 米通天巨树的宏大空间感。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createLuxuryStarHaloTexture, createPinpointStarTexture } from './treeTextures';
import { TREE_THEMES } from './treeTheaterStore';
import type { TreeThemeId } from './treeTheaterStore';

const SKY_TEXTURE_URL = '/textures/polar-night-sky.jpg';
const TREE_BASE_Y = -4.25;
const SCRATCH_COL = new THREE.Color();

/* ------------------------------------------------------------------ */
/* 2048×1024 电影绘景级备用全景天球烘焙（三层侵蚀雪山 + 柔纱极光）         */
/* ------------------------------------------------------------------ */

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise1D(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash1(i) * (1 - u) + hash1(i + 1) * u;
}

/** 周期性侵蚀山脊分形噪声（确保全景左右边缘 0..2π 无缝首尾相连）。 */
function ridgedMountainHeight(angle: number, freq: number, seed: number): number {
  let sum = 0;
  let amp = 0.55;
  let f = freq;
  for (let oct = 0; oct < 5; oct += 1) {
    const nx = Math.cos(angle) * f + seed + oct * 11.3;
    const nz = Math.sin(angle) * f + seed * 1.7 + oct * 7.1;
    const n = noise1D(nx * 2.1 + nz * 1.9) * 0.6 + noise1D(nz * 2.7 - nx * 1.4) * 0.4;
    const ridge = 1 - Math.abs(n * 2 - 1);
    sum += ridge * ridge * amp;
    amp *= 0.52;
    f *= 2.02;
  }
  return sum;
}

function createProceduralPolarMatteTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 1. 深邃午夜天穹渐变（克制压暗，凸显前景粉金巨树）
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0.0, '#04020B');
    sky.addColorStop(0.28, '#080618');
    sky.addColorStop(0.52, '#0D0C24');
    sky.addColorStop(0.68, '#131630');
    sky.addColorStop(0.84, '#090918');
    sky.addColorStop(1.0, '#04030B');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 2. 极淡倾斜银河微尘带
    ctx.save();
    ctx.translate(w * 0.52, h * 0.3);
    ctx.rotate(-0.24);
    const mw = ctx.createRadialGradient(0, 0, 12, 0, 0, w * 0.42);
    mw.addColorStop(0, 'rgba(218, 198, 255, 0.085)');
    mw.addColorStop(0.45, 'rgba(176, 152, 232, 0.04)');
    mw.addColorStop(1, 'rgba(120, 110, 180, 0)');
    ctx.scale(1.6, 0.28);
    ctx.fillStyle = mw;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. 柔纱级冰岛极光光幕（细密垂直磁力线帘幕，低饱和雅致粉紫 × 极淡冰青）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let layer = 0; layer < 2; layer += 1) {
      const ribbons = 280;
      for (let i = 0; i < ribbons; i += 1) {
        const u = i / ribbons;
        const a = u * Math.PI * 2;
        const x = u * w;
        const waveY =
          h * (layer === 0 ? 0.32 : 0.25) +
          Math.sin(a * 2 + layer * 1.9) * 58 +
          Math.sin(a * 5 - layer * 0.8) * 26;
        const strength =
          Math.pow(0.5 + 0.5 * Math.sin(a * 3 + layer * 2.2), 1.6) *
          (0.45 + 0.55 * Math.sin(a * 7 + layer));
        if (strength < 0.14) continue;

        const rayH = 120 + strength * 175;
        const rayW = 14 + strength * 22;
        const grad = ctx.createLinearGradient(x, waveY - rayH * 0.82, x, waveY + rayH * 0.28);
        if (layer === 0) {
          grad.addColorStop(0, 'rgba(130, 108, 235, 0)');
          grad.addColorStop(0.42, `rgba(172, 116, 238, ${0.062 * strength})`);
          grad.addColorStop(0.76, `rgba(255, 132, 206, ${0.092 * strength})`);
          grad.addColorStop(1, 'rgba(110, 235, 220, 0)');
        } else {
          grad.addColorStop(0, 'rgba(90, 220, 210, 0)');
          grad.addColorStop(0.45, `rgba(116, 235, 224, ${0.055 * strength})`);
          grad.addColorStop(0.82, `rgba(220, 146, 240, ${0.048 * strength})`);
          grad.addColorStop(1, 'rgba(220, 146, 240, 0)');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x - rayW * 0.5, waveY - rayH * 0.82, rayW, rayH * 1.1);
      }
    }
    ctx.restore();

    // 4. 针尖级真实星空背景
    let seed = 20261209;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    for (let i = 0; i < 1100; i += 1) {
      const sx = rand() * w;
      const sy = rand() * h * 0.62;
      const sr = 0.55 + Math.pow(rand(), 3.2) * 1.85;
      const alpha = 0.22 + rand() * 0.68;
      ctx.fillStyle = rand() > 0.72 ? `rgba(255,236,246,${alpha})` : `rgba(224,238,255,${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. 三层远近大气透视「隐约阿尔卑斯雪山」（仅占地平线下方极克制剪影 + 15% 微光雪脊）
    const horizonY = h * 0.66;
    const mountainLayers = [
      {
        freq: 2.2,
        seed: 1.4,
        heightScale: 108,
        baseOffset: 0,
        bodyTop: '#161A34',
        bodyBot: '#090B19',
        ridgeAlpha: 0.26,
      },
      {
        freq: 3.1,
        seed: 5.7,
        heightScale: 84,
        baseOffset: 24,
        bodyTop: '#111328',
        bodyBot: '#070814',
        ridgeAlpha: 0.2,
      },
      {
        freq: 4.5,
        seed: 9.2,
        heightScale: 58,
        baseOffset: 44,
        bodyTop: '#0B0B1B',
        bodyBot: '#05040D',
        ridgeAlpha: 0.14,
      },
    ];

    for (const m of mountainLayers) {
      const ridgePts: Array<[number, number]> = [];
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) {
        const angle = (x / w) * Math.PI * 2;
        const elev = ridgedMountainHeight(angle, m.freq, m.seed) * m.heightScale;
        const y = horizonY + m.baseOffset - elev;
        ridgePts.push([x, y]);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();

      const bodyGrad = ctx.createLinearGradient(0, horizonY - m.heightScale, 0, h * 0.86);
      bodyGrad.addColorStop(0, m.bodyTop);
      bodyGrad.addColorStop(1, m.bodyBot);
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      // 极隐约的月光银雪山脊微光
      ctx.save();
      ctx.beginPath();
      ridgePts.forEach(([rx, ry], idx) => {
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.strokeStyle = `rgba(218, 228, 255, ${m.ridgeAlpha})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      // 山脚轻薄大气雾隔层，拉出远近层次
      const mistGrad = ctx.createLinearGradient(0, horizonY + m.baseOffset - 22, 0, horizonY + m.baseOffset + 42);
      mistGrad.addColorStop(0, 'rgba(20, 22, 48, 0)');
      mistGrad.addColorStop(0.5, 'rgba(28, 30, 62, 0.22)');
      mistGrad.addColorStop(1, 'rgba(8, 7, 18, 0)');
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, horizonY + m.baseOffset - 22, w, 64);
    }

    // 底部地平线平滑融入深黑星夜
    const groundFade = ctx.createLinearGradient(0, h * 0.72, 0, h);
    groundFade.addColorStop(0, 'rgba(6, 4, 14, 0)');
    groundFade.addColorStop(0.55, 'rgba(6, 4, 14, 0.78)');
    groundFade.addColorStop(1, 'rgba(5, 3, 12, 1)');
    ctx.fillStyle = groundFade;
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 全景天球动态呼吸 Shader（绘景底座 + 实时极光微风流动扭曲）              */
/* ------------------------------------------------------------------ */

const POLAR_DOME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vDir;
  void main() {
    vUv = uv;
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const POLAR_DOME_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uIsAiArt;
  uniform vec3 uTint;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;

  varying vec2 vUv;
  varying vec3 vDir;

  void main() {
    vec2 uv = vUv;
    float auroraMask = smoothstep(0.42, 0.72, vUv.y) * smoothstep(0.96, 0.74, vUv.y);
    vec3 col;

    if (uIsAiArt > 0.5) {
      // 将 16:9 电影绘景精准微偏右对齐主镜头（vUv.x = 0.72），让北极星恰好闪耀在树顶右上方苍穹而不被树尖遮挡，左右 360° 镜像零接缝
      float p = (vUv.x - 0.72) * 2.0 + 0.5;
      float wrapU = 1.0 - abs(mod(p, 2.0) - 1.0);
      // 纵向将 -23.4°..+27.0°（vUv.y 0.37..0.65）精准映射到画幅 0..1：
      // 隐约雪山山脊从树身两侧清晰探出、柔纱极光环抱树冠中上部、北极星闪耀在树顶右上方！
      float rawSkyV = (vUv.y - 0.37) / 0.28;
      float skyV = clamp(rawSkyV, 0.002, 0.998);

      // 仅对中上部极光区域叠加极轻柔的实时微风飘动扭曲，保持底部雪山山脊与北极星纹丝不动
      float artAuroraMask = smoothstep(0.28, 0.52, skyV) * smoothstep(0.82, 0.62, skyV);
      vec2 artUv = vec2(
        clamp(wrapU + sin(skyV * 14.0 + uTime * 0.28 + vUv.x * 6.283) * 0.0055 * artAuroraMask, 0.002, 0.998),
        clamp(skyV + cos(vUv.x * 12.566 - uTime * 0.22) * 0.0035 * artAuroraMask, 0.002, 0.998)
      );

      vec3 texCol = texture2D(uMap, artUv).rgb;
      // 保留暗夜原片质感，仅微调融入当前圣诞树配色，让雪山微光与极光清晰克制地烘托前景巨树
      col = texCol * 0.98;
      col = mix(col, col * (uTint * 0.45 + 0.68), 0.18);

      // 顶部天顶（rawSkyV > 1）与底部地面（rawSkyV < 0）平滑淡入纯深午夜星空，绝无像素拉伸
      float topFade = 1.0 - smoothstep(0.94, 1.22, rawSkyV);
      float botFade = smoothstep(-0.16, 0.05, rawSkyV);
      vec3 zenithNight = vec3(0.015, 0.01, 0.038);
      col = mix(zenithNight, col, topFade * botFade);

      // 叠加极轻柔的极光呼吸流光脉动
      float aWave = 0.5 + 0.5 * sin(vUv.x * 18.849 + uTime * 0.32 + sin(skyV * 10.0 - uTime * 0.2));
      float aShimmer = pow(aWave, 2.5) * artAuroraMask * topFade * 0.06;
      col += mix(uAuroraA, uAuroraB, clamp(skyV * 1.2 - 0.25, 0.0, 1.0)) * aShimmer;
    } else {
      // 2048×1024 烘焙备用全景天球
      uv.x += sin(vUv.y * 16.0 + uTime * 0.28 + vUv.x * 6.283) * 0.0055 * auroraMask;
      uv.y += cos(vUv.x * 12.566 - uTime * 0.22) * 0.003 * auroraMask;
      vec3 texCol = texture2D(uMap, uv).rgb;
      col = texCol * 0.92;
      col = mix(col, col * (uTint * 0.75 + 0.5), 0.25);

      float aWave = 0.5 + 0.5 * sin(vUv.x * 18.849 + uTime * 0.32 + sin(vUv.y * 12.0 - uTime * 0.2));
      float aShimmer = pow(aWave, 2.4) * auroraMask * 0.075;
      col += mix(uAuroraA, uAuroraB, clamp(vUv.y * 1.15 - 0.35, 0.0, 1.0)) * aShimmer;

      float belowFade = smoothstep(0.18, 0.36, vUv.y);
      col *= mix(0.22, 1.0, belowFade);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 高空流云薄纱 & 树底低空微光星雾贴图                                    */
/* ------------------------------------------------------------------ */

function createMistWispTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 严格保证所有光斑半径远小于画布边距，100% 杜绝流云平面裁切硬边！
    const spots = [
      [0.34, 0.5, 92],
      [0.5, 0.49, 106],
      [0.66, 0.52, 90],
      [0.22, 0.52, 68],
      [0.78, 0.51, 70],
    ];
    for (const [fx, fy, r] of spots) {
      const g = ctx.createRadialGradient(w * fx, h * fy, 4, w * fx, h * fy, r);
      g.addColorStop(0, 'rgba(224, 218, 255, 0.19)');
      g.addColorStop(0.5, 'rgba(192, 178, 240, 0.07)');
      g.addColorStop(1, 'rgba(180, 170, 230, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(w * fx, h * fy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 组件：北极星极光雪山天球 + 真实北极星 + 穿云薄纱 + 地面星雾            */
/* ------------------------------------------------------------------ */

export default function PolarSkyDome({
  themeId,
  scatterRef,
}: {
  themeId: TreeThemeId;
  scatterRef: React.MutableRefObject<number>;
}) {
  const [aiTexture, setAiTexture] = useState<THREE.Texture | null>(null);
  const polarisRef = useRef<THREE.Sprite>(null);
  const cloud1Ref = useRef<THREE.Mesh>(null);
  const cloud2Ref = useRef<THREE.Mesh>(null);
  const groundMistRef = useRef<THREE.Mesh>(null);
  const groundMistMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const fallbackTexture = useMemo(createProceduralPolarMatteTexture, []);
  const starHaloTex = useMemo(createLuxuryStarHaloTexture, []);
  const pinpointTex = useMemo(createPinpointStarTexture, []);
  const mistTex = useMemo(createMistWispTexture, []);

  // 优先探测并加载 AI 生成的高精极光雪山绘景图，不存在或加载失败时无闪烁使用 2048×1024 烘焙天球
  useEffect(() => {
    let cancelled = false;
    let loadedTex: THREE.Texture | null = null;

    const tryLoadAiSky = async () => {
      try {
        const res = await fetch(SKY_TEXTURE_URL, { method: 'HEAD' });
        const contentType = res.headers.get('content-type') ?? '';
        if (!res.ok || !contentType.startsWith('image/')) {
          return;
        }
        const loader = new THREE.TextureLoader();
        loader.load(
          SKY_TEXTURE_URL,
          (tex) => {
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
          },
          undefined,
          () => {
            // 静默使用高精程序绘景兜底
          },
        );
      } catch {
        // 静默使用高精程序绘景兜底
      }
    };

    void tryLoadAiSky();
    return () => {
      cancelled = true;
      loadedTex?.dispose();
    };
  }, []);

  const domeUniforms = useMemo(() => {
    const t = TREE_THEMES.sakura;
    return {
      uMap: { value: fallbackTexture as THREE.Texture },
      uTime: { value: 0 },
      uIsAiArt: { value: 0 },
      uTint: { value: new THREE.Color(t.foliageLight) },
      uAuroraA: { value: new THREE.Color(t.auroraA) },
      uAuroraB: { value: new THREE.Color(t.auroraB) },
    };
  }, [fallbackTexture]);

  useEffect(() => {
    domeUniforms.uMap.value = aiTexture ?? fallbackTexture;
    domeUniforms.uIsAiArt.value = aiTexture ? 1 : 0;
  }, [aiTexture, fallbackTexture, domeUniforms]);

  const domeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: domeUniforms,
        vertexShader: POLAR_DOME_VERTEX,
        fragmentShader: POLAR_DOME_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [domeUniforms],
  );

  // 小熊座 / 北极星导星微光星图（精准落位竖屏全景右上苍穹，烘托北极星的天文真实感）
  const constellationGeo = useMemo(() => {
    const pts = [
      // 北极星主星位于 [-4.2, 13.8, -34.0]（适配 hero 机位 20° 偏角，在竖屏右上星穹清晰闪耀）
      [-4.2, 13.8, -34.0],
      [-5.6, 13.1, -34.3],
      [-7.0, 12.7, -34.6],
      [-8.3, 12.9, -34.8],
      [-9.5, 12.0, -35.0],
      [-10.2, 13.3, -34.9],
      [-8.8, 13.9, -34.7],
    ];
    const flat = new Float32Array(pts.length * 3);
    pts.forEach((p, i) => {
      flat[i * 3] = p[0];
      flat[i * 3 + 1] = p[1];
      flat[i * 3 + 2] = p[2];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(flat, 3));
    return g;
  }, []);

  useEffect(() => {
    return () => {
      fallbackTexture.dispose();
      starHaloTex.dispose();
      pinpointTex.dispose();
      mistTex.dispose();
      domeMat.dispose();
      constellationGeo.dispose();
    };
  }, [fallbackTexture, starHaloTex, pinpointTex, mistTex, domeMat, constellationGeo]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const theme = TREE_THEMES[themeId];
    const scatter = scatterRef.current;

    domeUniforms.uTime.value = t;
    (domeUniforms.uTint.value as THREE.Color).lerp(SCRATCH_COL.set(theme.foliageLight), 0.1);
    (domeUniforms.uAuroraA.value as THREE.Color).lerp(SCRATCH_COL.set(theme.auroraA), 0.1);
    (domeUniforms.uAuroraB.value as THREE.Color).lerp(SCRATCH_COL.set(theme.auroraB), 0.1);

    // 北极星细微呼吸闪烁（恒定高悬竖屏右上苍穹，与树顶钻石星遥相呼应）
    if (polarisRef.current) {
      const pulse = 2.55 + Math.sin(t * 2.1) * 0.24 + Math.sin(t * 5.3) * 0.1;
      polarisRef.current.scale.set(pulse, pulse, 1);
    }

    // 树冠后方高空流云薄纱缓缓飘过（制造“高耸入云”的真实 30 米空气感！）
    if (cloud1Ref.current) {
      cloud1Ref.current.position.x = -4.5 + Math.sin(t * 0.08) * 6.5;
    }
    if (cloud2Ref.current) {
      cloud2Ref.current.position.x = 5.5 + Math.cos(t * 0.065) * 7.2;
    }

    // 树底低空星雾缓慢旋转
    if (groundMistRef.current) {
      groundMistRef.current.rotation.z = t * 0.04;
    }
    if (groundMistMatRef.current) {
      groundMistMatRef.current.color.lerp(SCRATCH_COL.set(theme.foliageLight), 0.1);
      groundMistMatRef.current.opacity = 0.2 * (1 - scatter * 0.8);
    }
  });

  return (
    <group>
      {/* 360° 北极星极光隐约雪山绘景天球 */}
      <mesh material={domeMat} frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[62, 64, 40]} />
      </mesh>

      {/* 锐利闪耀北极星（Polaris）实时呼吸星芒 + 极淡小熊座导星 */}
      <sprite ref={polarisRef} position={[-4.2, 13.8, -34.0]} scale={[2.6, 2.6, 1]}>
        <spriteMaterial
          map={starHaloTex}
          color="#FFF8EC"
          transparent
          opacity={0.96}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      <points geometry={constellationGeo} frustumCulled={false}>
        <pointsMaterial
          map={pinpointTex}
          color="#DCEBFF"
          size={0.75}
          transparent
          opacity={0.72}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      {/* 树冠后方高空极淡穿云薄纱（令 30 米巨树仿佛直插云端） */}
      <mesh ref={cloud1Ref} position={[-4.5, 5.2, -13.5]}>
        <planeGeometry args={[22, 6.2]} />
        <meshBasicMaterial
          map={mistTex}
          color="#E5D4FF"
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={cloud2Ref} position={[5.5, 7.6, -17.5]}>
        <planeGeometry args={[26, 7.4]} />
        <meshBasicMaterial
          map={mistTex}
          color="#CFE8FF"
          transparent
          opacity={0.18}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 树底广场低空微光星雾 */}
      <mesh
        ref={groundMistRef}
        position={[0, TREE_BASE_Y - 0.14, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[18, 18]} />
        <meshBasicMaterial
          ref={groundMistMatRef}
          map={mistTex}
          color="#FFA8D8"
          transparent
          opacity={0.2}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
