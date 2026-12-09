/**
 * 🎰 3D 圣诞星愿扭蛋工坊 WebGL 舞台（共享单 Canvas + EffectComposer，零卡顿）。
 *
 * - AI 定制 360° 暖金圣诞游园夜市柔焦全景天球（`/textures/gacha-fair-sky.jpg`）+ 克制微雪与暖灯散景；
 * - 高精 PBR 实体水晶玻璃穹顶扭蛋机：
 *   - 透光水晶球仓 + 22 颗真 3D 双色珠光扭蛋球（实时球形重力+碰撞+涡流翻滚+拍玻璃弹跳物理）；
 *   - 黄铜雕花发条旋钮（与指尖拖拽 1:1 同步旋转）+ 12 颗暖金跑马灯珠 + 发光投币槽 + 出球滑道；
 * - 2.65s 轻快电影开场：3D 发光「2027 星愿金币」抛物线翻转落入投币口，点亮跑马灯、震跳 22 颗彩蛋；
 * - 英雄扭蛋出球演出：滚出滑道飞至镜头正中 → SSR 触发「假动作彩虹金光变色反转」 → 实时响应指尖拉裂上下蛋壳 → 140 粒星尘彩带大爆发！
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  playGachaGlassKnockSfx,
  playGachaSsrUpgradeSfx,
} from '../audio/theaterSfx';
import {
  createCinemaBokehTexture,
  createLuxuryStarHaloTexture,
  createPinpointStarTexture,
} from './treeTextures';
import { useGachaTheaterStore } from './gachaTheaterStore';
import type { GachaStage } from './gachaTheaterStore';

const GACHA_SKY_URL = '/textures/gacha-fair-sky.jpg';
const MACHINE_BASE_Y = -1.92;
const MACHINE_Z = -0.65;
const DOME_CENTER_LOCAL = new THREE.Vector3(0, 2.52, 0);
const DOME_RADIUS = 1.06;
const INTRO_COIN_HIT_T = 1.08;
const INTRO_DURATION = 2.65;

const CAPSULE_COUNT = 22;
const CONFETTI_COUNT = 140;
const SNOW_COUNT = 64;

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

function createAnamorphicFlareTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const hGrad = ctx.createLinearGradient(0, 0, w, 0);
    hGrad.addColorStop(0, 'rgba(255, 200, 140, 0)');
    hGrad.addColorStop(0.24, 'rgba(255, 160, 220, 0.28)');
    hGrad.addColorStop(0.45, 'rgba(255, 240, 186, 0.88)');
    hGrad.addColorStop(0.5, 'rgba(255, 255, 252, 1)');
    hGrad.addColorStop(0.55, 'rgba(255, 240, 186, 0.88)');
    hGrad.addColorStop(0.76, 'rgba(130, 232, 224, 0.28)');
    hGrad.addColorStop(1, 'rgba(130, 232, 224, 0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'destination-in';
    const vGrad = ctx.createLinearGradient(0, 0, 0, h);
    vGrad.addColorStop(0, 'rgba(255,255,255,0)');
    vGrad.addColorStop(0.36, 'rgba(255,255,255,0.46)');
    vGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
    vGrad.addColorStop(0.64, 'rgba(255,255,255,0.46)');
    vGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createMirrorFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 8, cx, cx, cx * 0.9);
    g.addColorStop(0, 'rgba(66, 30, 68, 0.72)');
    g.addColorStop(0.3, 'rgba(38, 22, 54, 0.48)');
    g.addColorStop(0.62, 'rgba(18, 13, 36, 0.2)');
    g.addColorStop(1, 'rgba(10, 8, 24, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const warm = ctx.createRadialGradient(cx, cx, 6, cx, cx, cx * 0.42);
    warm.addColorStop(0, 'rgba(255, 212, 138, 0.32)');
    warm.addColorStop(0.55, 'rgba(255, 138, 198, 0.14)');
    warm.addColorStop(1, 'rgba(255, 138, 198, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 1. AI 定制 360° 童话圣诞游园夜市柔焦全景天球                           */
/* ------------------------------------------------------------------ */

function createFallbackFairSkyTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0D0820');
    grad.addColorStop(0.38, '#231338');
    grad.addColorStop(0.66, '#361B44');
    grad.addColorStop(1, '#100A1F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const rand = createSeededRandom(202708);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 60; i += 1) {
      const bx = rand() * w;
      const by = h * 0.25 + rand() * h * 0.42;
      const r = 10 + rand() * 34;
      const g = ctx.createRadialGradient(bx, by, 1, bx, by, r);
      const col = i % 3 === 0 ? '255, 214, 132' : i % 3 === 1 ? '255, 152, 206' : '150, 232, 224';
      g.addColorStop(0, `rgba(${col}, 0.28)`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g;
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

const FAIR_DOME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FAIR_DOME_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uIsAiArt;
  varying vec2 vUv;

  void main() {
    vec3 col;
    if (uIsAiArt > 0.5) {
      float p = (vUv.x - 0.75) * 2.0 + 0.5;
      float wrapU = 1.0 - abs(mod(p, 2.0) - 1.0);
      float rawV = (vUv.y - 0.345) / 0.34;
      float skyV = clamp(rawV, 0.002, 0.998);

      vec3 texCol = texture2D(uMap, vec2(wrapU, skyV)).rgb;
      col = texCol * 0.9;

      // 远景游园灯火柔和呼吸闪烁
      float fairyBand = smoothstep(0.24, 0.45, skyV) * smoothstep(0.84, 0.55, skyV);
      float twinkle = 0.5 + 0.5 * sin(vUv.x * 26.0 + uTime * 1.15 + skyV * 12.0);
      col += vec3(1.0, 0.82, 0.56) * pow(twinkle, 4.0) * fairyBand * 0.045;

      float topFade = 1.0 - smoothstep(0.94, 1.24, rawV);
      float botFade = smoothstep(-0.18, 0.05, rawV);
      vec3 deepPlum = vec3(0.055, 0.032, 0.105);
      col = mix(deepPlum, col, topFade * botFade);
    } else {
      col = texture2D(uMap, vUv).rgb;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function GachaFairSkyDome() {
  const [aiTex, setAiTex] = useState<THREE.Texture | null>(null);
  const fallbackTex = useMemo(createFallbackFairSkyTexture, []);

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
        vertexShader: FAIR_DOME_VERTEX,
        fragmentShader: FAIR_DOME_FRAGMENT,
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

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <mesh material={domeMat} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[56, 64, 40]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* 2. 22 颗真 3D 双色珠光扭蛋球（球形穹顶物理重力 + 碰撞 + 旋涡翻滚）       */
/* ------------------------------------------------------------------ */

interface SimCapsule {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  topColor: THREE.Color;
  botColor: THREE.Color;
  isGoldSsr: boolean;
}

const CAPSULE_PALETTE: ReadonlyArray<[string, string, boolean]> = [
  ['#FF8EC7', '#FFF6FA', false],
  ['#7CE7CF', '#F0FFFB', false],
  ['#B892FF', '#F8F2FF', false],
  ['#FFD97A', '#FFFBF0', true],
  ['#FF9EB5', '#FFF7F9', false],
  ['#80D8FF', '#F2FAFF', false],
  ['#FFB870', '#FFF8F0', false],
  ['#FFE082', '#FFFDF4', true],
];

function DomeCapsulesPhysics3D({
  elapsedRef,
  knockToken,
}: {
  elapsedRef: React.MutableRefObject<number>;
  knockToken: number;
}) {
  const topMeshRef = useRef<THREE.InstancedMesh>(null);
  const botMeshRef = useRef<THREE.InstancedMesh>(null);
  const seamMeshRef = useRef<THREE.InstancedMesh>(null);

  const topGeo = useMemo(
    () => new THREE.SphereGeometry(0.185, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    [],
  );
  const botGeo = useMemo(
    () => new THREE.SphereGeometry(0.185, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    [],
  );
  const seamGeo = useMemo(() => new THREE.TorusGeometry(0.184, 0.011, 8, 22), []);

  const topMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.16,
        metalness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      }),
    [],
  );
  const botMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.24,
        metalness: 0.08,
        clearcoat: 0.85,
        clearcoatRoughness: 0.18,
      }),
    [],
  );
  const seamMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFF6E0',
        metalness: 0.45,
        roughness: 0.28,
      }),
    [],
  );

  const sims = useMemo<SimCapsule[]>(() => {
    const rand = createSeededRandom(20270518);
    return Array.from({ length: CAPSULE_COUNT }, (_, i) => {
      const pal = CAPSULE_PALETTE[i % CAPSULE_PALETTE.length];
      const layer = Math.floor(i / 7);
      const a = (i % 7) * ((Math.PI * 2) / 7) + layer * 0.55;
      const r = 0.22 + (layer % 2 === 0 ? 0.42 : 0.18) + (rand() - 0.5) * 0.12;
      const y = -0.58 + layer * 0.28 + (rand() - 0.5) * 0.08;
      return {
        pos: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
        vel: new THREE.Vector3(0, 0, 0),
        rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
        rotVel: new THREE.Vector3(
          (rand() - 0.5) * 2.2,
          (rand() - 0.5) * 2.2,
          (rand() - 0.5) * 2.2,
        ),
        topColor: new THREE.Color(pal[0]),
        botColor: new THREE.Color(pal[1]),
        isGoldSsr: pal[2],
      };
    });
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const seamQuatOffset = useMemo(
    () => new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
    [],
  );
  const lastKnockRef = useRef(knockToken);
  const lastCrankRef = useRef(0);
  const coinHitBouncedRef = useRef(false);

  useEffect(() => {
    const top = topMeshRef.current;
    const bot = botMeshRef.current;
    if (!top || !bot) return;
    sims.forEach((s, i) => {
      top.setColorAt(i, s.topColor);
      bot.setColorAt(i, s.botColor);
    });
    if (top.instanceColor) top.instanceColor.needsUpdate = true;
    if (bot.instanceColor) bot.instanceColor.needsUpdate = true;
  }, [sims]);

  useEffect(() => {
    return () => {
      topGeo.dispose();
      botGeo.dispose();
      seamGeo.dispose();
      topMat.dispose();
      botMat.dispose();
      seamMat.dispose();
    };
  }, [topGeo, botGeo, seamGeo, topMat, botMat, seamMat]);

  const applyImpulse = (strength: number) => {
    for (let i = 0; i < sims.length; i += 1) {
      const s = sims[i];
      const angle = i * 2.39996;
      s.vel.x += Math.cos(angle) * strength * (0.55 + (i % 4) * 0.22);
      s.vel.y += strength * (0.95 + (i % 5) * 0.24);
      s.vel.z += Math.sin(angle) * strength * (0.55 + (i % 3) * 0.25);
      s.rotVel.set(
        ((i % 2 === 0 ? 1 : -1) * (4 + (i % 5))) * strength * 0.45,
        (3 + (i % 4)) * strength * 0.45,
        ((i % 3 === 0 ? 1 : -1) * 4) * strength * 0.45,
      );
    }
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.032);
    const t = elapsedRef.current;
    const store = useGachaTheaterStore.getState();

    // 开场金币入槽时欢快震跳一次！
    if (t < 0.2) coinHitBouncedRef.current = false;
    if (!coinHitBouncedRef.current && t >= INTRO_COIN_HIT_T) {
      coinHitBouncedRef.current = true;
      applyImpulse(2.6);
    }

    // 拍玻璃罩弹跳冲击
    if (knockToken !== lastKnockRef.current) {
      lastKnockRef.current = knockToken;
      applyImpulse(3.2);
    }

    // 拧动发条或出球时，在玻璃穹顶内施加真实旋涡离心翻滚力！
    const crankDelta = Math.abs(store.crankProgress - lastCrankRef.current);
    lastCrankRef.current = store.crankProgress;
    const isSwirling =
      crankDelta > 0.002 || store.stage === 'cranking' || store.stage === 'dispensing';
    const swirlPower =
      store.stage === 'dispensing' ? 10.5 : Math.min(14, crankDelta * 260 + (store.crankProgress > 0.02 ? 3.5 : 0));

    const maxR = DOME_RADIUS - 0.21;
    const minPairDist = 0.355;

    for (let i = 0; i < sims.length; i += 1) {
      const s = sims[i];
      // 重力
      s.vel.y -= 9.2 * dt;

      if (isSwirling && swirlPower > 0.1) {
        // 切向旋涡搅拌 + 中心托举
        const tx = -s.pos.z;
        const tz = s.pos.x;
        const tLen = Math.max(0.08, Math.hypot(tx, tz));
        s.vel.x += (tx / tLen) * swirlPower * dt * 2.1;
        s.vel.z += (tz / tLen) * swirlPower * dt * 2.1;
        s.vel.y += (0.55 + Math.sin(t * 9 + i) * 0.45) * swirlPower * dt * 1.45;
        s.rotVel.x += (i % 2 === 0 ? 1 : -1) * swirlPower * dt * 1.4;
        s.rotVel.y += swirlPower * dt * 1.8;
      }

      // 空气阻力与阻尼
      const damp = Math.exp(-1.75 * dt);
      s.vel.multiplyScalar(damp);
      s.rotVel.multiplyScalar(Math.exp(-2.2 * dt));

      s.pos.addScaledVector(s.vel, dt);
      s.rot.x += s.rotVel.x * dt;
      s.rot.y += s.rotVel.y * dt;
      s.rot.z += s.rotVel.z * dt;

      // 底部托盘约束（球仓底部略微收平）
      if (s.pos.y < -0.78) {
        s.pos.y = -0.78;
        if (s.vel.y < 0) s.vel.y *= -0.35;
        s.vel.x *= 0.88;
        s.vel.z *= 0.88;
      }

      // 球形玻璃壁弹性约束
      const dist = s.pos.length();
      if (dist > maxR) {
        const nx = s.pos.x / dist;
        const ny = s.pos.y / dist;
        const nz = s.pos.z / dist;
        s.pos.set(nx * maxR, ny * maxR, nz * maxR);
        const vn = s.vel.x * nx + s.vel.y * ny + s.vel.z * nz;
        if (vn > 0) {
          s.vel.x -= 1.45 * vn * nx;
          s.vel.y -= 1.45 * vn * ny;
          s.vel.z -= 1.45 * vn * nz;
        }
      }
    }

    // 球间软碰撞分离（2 轮迭代即可稳稳堆叠不穿模）
    for (let iter = 0; iter < 2; iter += 1) {
      for (let i = 0; i < sims.length; i += 1) {
        for (let j = i + 1; j < sims.length; j += 1) {
          const a = sims[i];
          const b = sims[j];
          const dx = b.pos.x - a.pos.x;
          const dy = b.pos.y - a.pos.y;
          const dz = b.pos.z - a.pos.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq > 0.00001 && dSq < minPairDist * minPairDist) {
            const d = Math.sqrt(dSq);
            const overlap = (minPairDist - d) * 0.5;
            const nx = dx / d;
            const ny = dy / d;
            const nz = dz / d;
            a.pos.x -= nx * overlap;
            a.pos.y -= ny * overlap;
            a.pos.z -= nz * overlap;
            b.pos.x += nx * overlap;
            b.pos.y += ny * overlap;
            b.pos.z += nz * overlap;
          }
        }
      }
    }

    const top = topMeshRef.current;
    const bot = botMeshRef.current;
    const seam = seamMeshRef.current;
    if (!top || !bot || !seam) return;

    for (let i = 0; i < sims.length; i += 1) {
      const s = sims[i];
      dummy.position.copy(s.pos);
      dummy.rotation.copy(s.rot);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      top.setMatrixAt(i, dummy.matrix);
      bot.setMatrixAt(i, dummy.matrix);

      dummy.quaternion.multiply(seamQuatOffset);
      dummy.updateMatrix();
      seam.setMatrixAt(i, dummy.matrix);
    }
    top.instanceMatrix.needsUpdate = true;
    bot.instanceMatrix.needsUpdate = true;
    seam.instanceMatrix.needsUpdate = true;
  });

  return (
    <group position={DOME_CENTER_LOCAL}>
      <instancedMesh ref={topMeshRef} args={[topGeo, topMat, CAPSULE_COUNT]} frustumCulled={false} />
      <instancedMesh ref={botMeshRef} args={[botGeo, botMat, CAPSULE_COUNT]} frustumCulled={false} />
      <instancedMesh ref={seamMeshRef} args={[seamGeo, seamMat, CAPSULE_COUNT]} frustumCulled={false} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 3. 高精 PBR 实体水晶玻璃扭蛋机主体 + 3D 星愿金币投币开场               */
/* ------------------------------------------------------------------ */

function GachaMachineHero3D({
  elapsedRef,
  knockToken,
}: {
  elapsedRef: React.MutableRefObject<number>;
  knockToken: number;
}) {
  const machineRef = useRef<THREE.Group>(null);
  const crankRef = useRef<THREE.Group>(null);
  const coinRef = useRef<THREE.Group>(null);
  const coinFlashRef = useRef<THREE.Sprite>(null);
  const ringInnerRef = useRef<THREE.Mesh>(null);
  const ringOuterRef = useRef<THREE.Mesh>(null);
  const bulbRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const knockShakeRef = useRef(0);
  const lastKnockRef = useRef(knockToken);
  const smoothCrankRef = useRef(0);

  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const floorTex = useMemo(createMirrorFloorTexture, []);

  // 优雅复古曲线机身（LatheGeometry 打造细腻漆面弧度，拒绝呆板圆柱）
  const bodyLatheGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.96, 0.0),
      new THREE.Vector2(0.98, 0.14),
      new THREE.Vector2(0.84, 0.24),
      new THREE.Vector2(0.74, 0.65),
      new THREE.Vector2(0.7, 1.12),
      new THREE.Vector2(0.78, 1.48),
      new THREE.Vector2(0.9, 1.62),
      new THREE.Vector2(0.84, 1.68),
      new THREE.Vector2(0.0, 1.68),
    ];
    const g = new THREE.LatheGeometry(pts, 48);
    g.computeVertexNormals();
    return g;
  }, []);

  const marqueeBulbs = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return { x: Math.cos(a) * 0.89, z: Math.sin(a) * 0.89, idx: i };
      }),
    [],
  );

  useEffect(() => {
    return () => {
      haloTex.dispose();
      floorTex.dispose();
      bodyLatheGeo.dispose();
    };
  }, [haloTex, floorTex, bodyLatheGeo]);

  useFrame((state, delta) => {
    const safeDt = Math.min(delta, 0.05);
    const t = elapsedRef.current;
    const ct = state.clock.elapsedTime;
    const store = useGachaTheaterStore.getState();

    if (knockToken !== lastKnockRef.current) {
      lastKnockRef.current = knockToken;
      knockShakeRef.current = 0.35;
    }
    if (knockShakeRef.current > 0) {
      knockShakeRef.current = Math.max(0, knockShakeRef.current - safeDt);
    }

    // 拍打玻璃或出球时的俏皮弹性微晃
    if (machineRef.current) {
      const knockWobble =
        knockShakeRef.current > 0
          ? Math.sin(knockShakeRef.current * 46) * 0.045 * (knockShakeRef.current / 0.35)
          : 0;
      const spinWobble =
        store.stage === 'cranking' || store.stage === 'dispensing'
          ? Math.sin(ct * 28) * 0.015
          : 0;
      machineRef.current.rotation.z = knockWobble + spinWobble;
    }

    // 3D 黄铜发条旋钮与指尖拖拽 1:1 实时同步！
    const targetAngle = -store.crankProgress * Math.PI * 2;
    smoothCrankRef.current = THREE.MathUtils.damp(smoothCrankRef.current, targetAngle, 14, safeDt);
    if (crankRef.current) {
      crankRef.current.rotation.z = smoothCrankRef.current;
    }

    // 底座星光转盘双环缓缓反向旋转
    if (ringInnerRef.current) ringInnerRef.current.rotation.z = ct * 0.25;
    if (ringOuterRef.current) ringOuterRef.current.rotation.z = -ct * 0.16;

    // 12 颗圣诞跑马灯珠随开场金币入槽逐颗点亮并温暖闪烁
    const lightsLit = t >= INTRO_COIN_HIT_T - 0.05;
    bulbRefs.current.forEach((mat, idx) => {
      if (!mat) return;
      if (!lightsLit) {
        mat.opacity = 0.22;
      } else {
        const wave = 0.62 + 0.38 * Math.sin(ct * 4.2 - idx * 0.55);
        mat.opacity = wave;
      }
    });

    // 开场 0.18–1.12s：3D 发光「2027 星愿金币」翻转抛物线精准落入右侧投币槽！
    if (coinRef.current) {
      const coinVisible = t >= 0.15 && t <= INTRO_COIN_HIT_T + 0.06;
      coinRef.current.visible = coinVisible;
      if (coinVisible) {
        const u = clamp01((t - 0.15) / (INTRO_COIN_HIT_T - 0.15));
        const eased = easeInOutCubic(u);
        const startX = 1.95;
        const startY = 3.65;
        const startZ = 2.05;
        const slotX = 0.42;
        const slotY = 1.24;
        const slotZ = 0.72;
        coinRef.current.position.set(
          THREE.MathUtils.lerp(startX, slotX, eased),
          THREE.MathUtils.lerp(startY, slotY, eased) + Math.sin(u * Math.PI) * 0.85,
          THREE.MathUtils.lerp(startZ, slotZ, eased),
        );
        coinRef.current.rotation.set(
          u * Math.PI * 3.5,
          u * Math.PI * 2.0 + 0.4,
          Math.PI * 0.5,
        );
        coinRef.current.scale.setScalar(THREE.MathUtils.lerp(1.05, 0.52, eased));
      }
    }

    // 金币落槽瞬间的璀璨暖金星芒
    if (coinFlashRef.current) {
      const age = t - INTRO_COIN_HIT_T;
      const show = age >= 0 && age < 0.55;
      coinFlashRef.current.visible = show;
      if (show) {
        const fp = age / 0.55;
        coinFlashRef.current.scale.setScalar(0.55 + easeOutCubic(fp) * 1.9);
        (coinFlashRef.current.material as THREE.SpriteMaterial).opacity = (1 - fp) * 0.92;
      }
    }
  });

  const handleKnockDome = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const stage = useGachaTheaterStore.getState().stage;
    if (stage === 'idle' || stage === 'revealed') {
      playGachaGlassKnockSfx();
      useGachaTheaterStore.getState().triggerDomeKnock();
    }
  };

  return (
    <group position={[0, MACHINE_BASE_Y, MACHINE_Z]}>
      {/* 无界柔边镜面反光底座与双层星愿光环 */}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[22, 22]} />
        <meshBasicMaterial map={floorTex} transparent opacity={0.92} depthWrite={false} />
      </mesh>
      <mesh ref={ringInnerRef} position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.28, 1.32, 72]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFE49E').multiplyScalar(1.38)}
          transparent
          opacity={0.56}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={ringOuterRef} position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.92, 1.95, 84]} />
        <meshBasicMaterial
          color={new THREE.Color('#FF9CD2').multiplyScalar(1.3)}
          transparent
          opacity={0.34}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* 扭蛋机本体群组 */}
      <group ref={machineRef}>
        {/* 复古樱桃酒红亮漆机身 */}
        <mesh geometry={bodyLatheGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#8F1D4C"
            roughness={0.22}
            metalness={0.24}
            clearcoat={0.95}
            clearcoatRoughness={0.14}
          />
        </mesh>

        {/* 底部与上领口拉丝黄铜装饰环 */}
        <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.96, 0.036, 12, 48]} />
          <meshStandardMaterial color="#F2C97D" metalness={0.9} roughness={0.18} />
        </mesh>
        <mesh position={[0, 1.63, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.88, 0.042, 12, 48]} />
          <meshStandardMaterial color="#F5D38E" metalness={0.92} roughness={0.16} />
        </mesh>

        {/* 12 颗圣诞暖金跑马灯珠 */}
        {marqueeBulbs.map((b) => (
          <mesh key={`marquee-bulb-${b.idx}`} position={[b.x, 1.56, b.z]}>
            <sphereGeometry args={[0.044, 10, 8]} />
            <meshBasicMaterial
              ref={(el) => {
                bulbRefs.current[b.idx] = el;
              }}
              color={new THREE.Color(b.idx % 2 === 0 ? '#FFE8A2' : '#FFB4DE').multiplyScalar(1.8)}
              transparent
              opacity={0.85}
              toneMapped={false}
            />
          </mesh>
        ))}

        {/* 前方黄铜复古铭牌面板 */}
        <mesh position={[0, 1.05, 0.69]}>
          <boxGeometry args={[0.86, 0.72, 0.08]} />
          <meshStandardMaterial color="#E6BA6A" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[0, 1.05, 0.735]}>
          <boxGeometry args={[0.76, 0.62, 0.025]} />
          <meshPhysicalMaterial color="#4A0F28" metalness={0.35} roughness={0.35} clearcoat={0.6} />
        </mesh>

        {/* 右上侧复古发光投币口 */}
        <group position={[0.27, 1.24, 0.755]}>
          <mesh>
            <boxGeometry args={[0.12, 0.19, 0.035]} />
            <meshStandardMaterial color="#FFE29E" metalness={0.92} roughness={0.16} />
          </mesh>
          <mesh position={[0, 0, 0.02]}>
            <boxGeometry args={[0.03, 0.11, 0.01]} />
            <meshBasicMaterial color={new THREE.Color('#FFF3C6').multiplyScalar(1.7)} toneMapped={false} />
          </mesh>
        </group>

        {/* 3D 黄铜雕花发条旋钮（与手势拖动 1:1 同步旋转！） */}
        <group position={[0, 1.02, 0.77]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.22, 0.24, 0.06, 28]} />
            <meshStandardMaterial color="#F2C97D" metalness={0.92} roughness={0.16} />
          </mesh>
          <group ref={crankRef} position={[0, 0, 0.06]}>
            {/* 蝴蝶型拉丝黄铜旋柄 */}
            <mesh>
              <boxGeometry args={[0.42, 0.105, 0.065]} />
              <meshStandardMaterial color="#FFE5A4" metalness={0.94} roughness={0.14} />
            </mesh>
            <mesh position={[0, 0, 0.042]} rotation={[0, 0, Math.PI / 4]}>
              <octahedronGeometry args={[0.055, 0]} />
              <meshBasicMaterial color={new THREE.Color('#FFF6D6').multiplyScalar(1.75)} toneMapped={false} />
            </mesh>
          </group>
        </group>

        {/* 底部出球滑道与透光亚克力挡板 */}
        <group position={[0, 0.44, 0.72]}>
          <mesh>
            <boxGeometry args={[0.56, 0.42, 0.16]} />
            <meshStandardMaterial color="#D8A756" metalness={0.86} roughness={0.22} />
          </mesh>
          <mesh position={[0, -0.02, 0.03]}>
            <boxGeometry args={[0.44, 0.3, 0.14]} />
            <meshStandardMaterial color="#160814" roughness={0.8} />
          </mesh>
          <pointLight position={[0, 0.04, 0.18]} color="#FFD68A" intensity={2.2} distance={3.5} decay={2} />
        </group>

        {/* 22 颗物理翻滚 3D 扭蛋球 */}
        <DomeCapsulesPhysics3D elapsedRef={elapsedRef} knockToken={knockToken} />

        {/* 水晶玻璃穹顶球仓（支持直接轻拍玻璃震跳彩蛋！） */}
        <mesh
          position={DOME_CENTER_LOCAL}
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
          <sphereGeometry args={[DOME_RADIUS, 40, 32]} />
          <meshPhysicalMaterial
            color="#FFF6FF"
            transparent
            opacity={0.26}
            roughness={0.05}
            metalness={0.05}
            clearcoat={1}
            clearcoatRoughness={0.04}
            iridescence={0.65}
            iridescenceIOR={1.32}
            depthWrite={false}
          />
        </mesh>

        {/* 穹顶复古皇冠顶盖 + 发光八芒星顶饰 */}
        <group position={[0, 3.55, 0]}>
          <mesh>
            <cylinderGeometry args={[0.38, 0.56, 0.2, 32]} />
            <meshStandardMaterial color="#F2C87A" metalness={0.92} roughness={0.16} />
          </mesh>
          <mesh position={[0, 0.16, 0]}>
            <sphereGeometry args={[0.24, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <meshPhysicalMaterial color="#A82052" metalness={0.35} roughness={0.22} clearcoat={0.9} />
          </mesh>
          <mesh position={[0, 0.44, 0]} rotation={[0, Math.PI / 4, Math.PI / 4]}>
            <octahedronGeometry args={[0.13, 0]} />
            <meshBasicMaterial color={new THREE.Color('#FFF0BC').multiplyScalar(1.85)} toneMapped={false} />
          </mesh>
          <sprite position={[0, 0.44, 0]} scale={[0.95, 0.95, 1]}>
            <spriteMaterial
              map={haloTex}
              color="#FFE59E"
              transparent
              opacity={0.68}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        </group>

        {/* 穹顶内部柔和补光，让 22 颗珠光扭蛋球晶莹透亮 */}
        <pointLight position={[0, 2.75, 0.4]} color="#FFE8C2" intensity={3.2} distance={5.5} decay={2} />

        {/* 开场抛入投币口的 3D 发光「2027 星愿金币」 */}
        <group ref={coinRef} visible={false}>
          <mesh>
            <cylinderGeometry args={[0.21, 0.21, 0.042, 28]} />
            <meshStandardMaterial
              color="#FFE494"
              emissive="#FFB642"
              emissiveIntensity={0.85}
              metalness={0.95}
              roughness={0.14}
            />
          </mesh>
          <pointLight color="#FFE49E" intensity={3.4} distance={4.5} decay={2} />
        </group>

        <sprite ref={coinFlashRef} position={[0.27, 1.24, 0.85]} visible={false}>
          <spriteMaterial
            map={haloTex}
            color="#FFF0BC"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </sprite>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 4. 出球飞跃英雄 3D 扭蛋 + SSR 金光反转波纹 + 拉裂弹壳 + 140 星尘彩带   */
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
  const coreHaloRef = useRef<THREE.Sprite>(null);
  const upgradeRingRef = useRef<THREE.Mesh>(null);
  const upgradeFlareRef = useRef<THREE.Sprite>(null);
  const confettiRef = useRef<THREE.InstancedMesh>(null);

  const topMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const botMatRef = useRef<THREE.MeshPhysicalMaterial>(null);

  const haloTex = useMemo(createLuxuryStarHaloTexture, []);
  const flareTex = useMemo(createAnamorphicFlareTexture, []);

  const topGeo = useMemo(
    () => new THREE.SphereGeometry(0.54, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.5),
    [],
  );
  const botGeo = useMemo(
    () => new THREE.SphereGeometry(0.54, 36, 22, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    [],
  );
  const confettiGeo = useMemo(() => new THREE.OctahedronGeometry(0.036, 0), []);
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
    const cols = ['#FFE596', '#FF8EC7', '#7CE7CF', '#C6A0FF', '#FFF6DA'];
    return Array.from({ length: CONFETTI_COUNT }, (_, i) => {
      const a = rand() * Math.PI * 2;
      const elev = (rand() - 0.35) * Math.PI * 0.72;
      const spd = 2.4 + rand() * 5.2;
      return {
        vx: Math.cos(a) * Math.cos(elev) * spd,
        vy: Math.sin(elev) * spd + 1.35,
        vz: (0.25 + rand() * 0.95) * spd * 0.6,
        rx: (rand() - 0.5) * 14,
        ry: (rand() - 0.5) * 14,
        size: 0.5 + rand() * 1.15,
        life: 0.95 + rand() * 0.75,
        color: new THREE.Color(cols[i % cols.length]).multiplyScalar(1.85),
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

  const chuteStart = useMemo(() => new THREE.Vector3(0, MACHINE_BASE_Y + 0.45, MACHINE_Z + 0.85), []);
  const heroCenter = useMemo(() => new THREE.Vector3(0, 0.34, 2.35), []);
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

    if (dispenseToken !== lastDispenseRef.current) {
      lastDispenseRef.current = dispenseToken;
      dispenseAgeRef.current = 0;
      upgradeAgeRef.current = -1;
      upgradeFiredRef.current = false;
      popAgeRef.current = -1;
    }

    if (popToken !== lastPopRef.current) {
      lastPopRef.current = popToken;
      popAgeRef.current = 0;
      store.triggerCameraShake(0.11);
    }

    if (dispenseAgeRef.current >= 0) {
      dispenseAgeRef.current += safeDt;
      // 0.92s 滚落飞到镜头正中后进入 `capsule_ready`
      if (store.stage === 'dispensing' && dispenseAgeRef.current >= 0.92) {
        store.setStage('capsule_ready');
      }
      // SSR 彩蛋演出：到正中停留 0.45s 后突然爆发彩虹极光反转升级成纯金蛋！
      if (
        store.isSsrFakeout &&
        !upgradeFiredRef.current &&
        dispenseAgeRef.current >= 1.38
      ) {
        upgradeFiredRef.current = true;
        upgradeAgeRef.current = 0;
        store.markSsrUpgraded();
        store.triggerCameraShake(0.1);
        playGachaSsrUpgradeSfx();
      }
    }

    if (upgradeAgeRef.current >= 0) {
      upgradeAgeRef.current += safeDt;
      if (upgradeAgeRef.current > 1.2) upgradeAgeRef.current = -1;
    }

    if (popAgeRef.current >= 0) {
      popAgeRef.current += safeDt;
      if (popAgeRef.current > 1.8) popAgeRef.current = -1;
    }

    const showCapsule =
      store.stage === 'dispensing' ||
      store.stage === 'capsule_ready' ||
      (store.stage === 'popping' && popAgeRef.current >= 0 && popAgeRef.current < 0.85);

    if (rootRef.current) {
      rootRef.current.visible = showCapsule;
      if (showCapsule) {
        const fortune = store.activeFortune;
        const isGoldNow = fortune?.rarity === 'SSR' && (!store.isSsrFakeout || store.ssrUpgraded);
        const topHex = isGoldNow
          ? '#FFD76A'
          : store.isSsrFakeout && !store.ssrUpgraded
            ? '#7CE7CF'
            : fortune?.accentColor ?? '#FF8EC7';
        const botHex = isGoldNow ? '#FFF3C4' : '#FFF6FA';

        if (topMatRef.current && botMatRef.current) {
          topMatRef.current.color.set(topHex);
          topMatRef.current.emissive.set(isGoldNow ? '#FFAE2B' : topHex);
          topMatRef.current.emissiveIntensity = isGoldNow ? 0.55 + smoothPullRef.current * 0.7 : 0.16 + smoothPullRef.current * 0.6;
          topMatRef.current.metalness = isGoldNow ? 0.82 : 0.24;
          botMatRef.current.color.set(botHex);
        }

        if (store.stage === 'dispensing') {
          const u = clamp01(dispenseAgeRef.current / 0.92);
          const eased = easeOutCubic(u);
          rootRef.current.position.lerpVectors(chuteStart, heroCenter, eased);
          rootRef.current.position.y += Math.sin(u * Math.PI) * 0.88;
          rootRef.current.rotation.set(u * Math.PI * 2.2, u * Math.PI * 2.5, 0.22 * (1 - u));
          rootRef.current.scale.setScalar(THREE.MathUtils.lerp(0.32, 1.0, eased));
        } else {
          // 悬停近景呼吸 + SSR 反转前蓄力微颤
          const preUpgradeJitter =
            store.isSsrFakeout && !store.ssrUpgraded && dispenseAgeRef.current > 1.05
              ? Math.sin(ct * 62) * 0.032
              : 0;
          const pullJitter =
            smoothPullRef.current > 0.05 ? Math.sin(ct * 55) * 0.025 * smoothPullRef.current : 0;

          rootRef.current.position.set(
            heroCenter.x + preUpgradeJitter + pullJitter,
            heroCenter.y + Math.sin(ct * 2.1) * 0.06,
            heroCenter.z,
          );
          rootRef.current.rotation.set(
            0.14 + Math.sin(ct * 1.2) * 0.06,
            Math.sin(ct * 0.9) * 0.22,
            Math.cos(ct * 1.1) * 0.05,
          );
          rootRef.current.scale.setScalar(1.0 + smoothPullRef.current * 0.08);
        }

        // 上下半壳拉裂与弹飞动画
        const popping = store.stage === 'popping' && popAgeRef.current >= 0;
        const popU = popping ? easeOutCubic(clamp01(popAgeRef.current / 0.72)) : 0;
        const sep = popping ? 0.22 + popU * 1.95 : smoothPullRef.current * 0.28;

        if (topHalfRef.current && botHalfRef.current && seamRef.current) {
          topHalfRef.current.position.set(popU * 0.35, sep, popU * 0.25);
          topHalfRef.current.rotation.set(-popU * 1.6 - smoothPullRef.current * 0.25, 0, popU * 0.9);
          botHalfRef.current.position.set(-popU * 0.3, -sep, popU * 0.15);
          botHalfRef.current.rotation.set(popU * 1.5 + smoothPullRef.current * 0.22, 0, -popU * 0.8);
          seamRef.current.visible = !popping && smoothPullRef.current < 0.25;
        }

        if (coreHaloRef.current) {
          const glowStrength = popping
            ? Math.max(0, 1 - popAgeRef.current / 0.65)
            : smoothPullRef.current * 0.95 + (isGoldNow ? 0.32 : 0);
          coreHaloRef.current.visible = glowStrength > 0.03;
          const s = 0.75 + glowStrength * 2.35;
          coreHaloRef.current.scale.set(s, s, 1);
          (coreHaloRef.current.material as THREE.SpriteMaterial).opacity = Math.min(1, glowStrength);
        }
      }
    }

    // SSR 彩虹变金反转冲击环 + 横向电影眩光
    const flareAge =
      popAgeRef.current >= 0 && popAgeRef.current < 0.6
        ? popAgeRef.current
        : upgradeAgeRef.current >= 0 && upgradeAgeRef.current < 0.72
          ? upgradeAgeRef.current
          : -1;

    if (upgradeFlareRef.current) {
      const show = flareAge >= 0;
      upgradeFlareRef.current.visible = show;
      if (show) {
        const fp = flareAge / 0.68;
        const env = Math.sin(clamp01(fp) * Math.PI);
        upgradeFlareRef.current.position.copy(heroCenter);
        upgradeFlareRef.current.scale.set(5.4 * (0.4 + fp * 1.05), 0.52 * (1 - fp * 0.3), 1);
        (upgradeFlareRef.current.material as THREE.SpriteMaterial).opacity = env * 0.96;
      }
    }

    if (upgradeRingRef.current) {
      const show = upgradeAgeRef.current >= 0 && upgradeAgeRef.current < 0.9;
      upgradeRingRef.current.visible = show;
      if (show) {
        const u = easeOutCubic(upgradeAgeRef.current / 0.9);
        upgradeRingRef.current.position.copy(heroCenter);
        upgradeRingRef.current.scale.setScalar(0.55 + u * 2.8);
        (upgradeRingRef.current.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.9;
      }
    }

    // 140 粒开壳星尘礼花彩带爆发
    if (confettiRef.current) {
      const age = popAgeRef.current;
      const active = age >= 0 && age < 1.75;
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
          const drag = (1 - Math.exp(-2.1 * age)) / 2.1;
          const fade = 1 - age / s.life;
          scratchPos.set(
            heroCenter.x + s.vx * drag,
            heroCenter.y + s.vy * drag - 2.35 * age * age,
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
        <mesh ref={topHalfRef} geometry={topGeo}>
          <meshPhysicalMaterial
            ref={topMatRef}
            color="#FF8EC7"
            emissive="#FF8EC7"
            emissiveIntensity={0.18}
            roughness={0.14}
            metalness={0.28}
            clearcoat={1}
            clearcoatRoughness={0.08}
          />
        </mesh>
        <mesh ref={botHalfRef} geometry={botGeo}>
          <meshPhysicalMaterial
            ref={botMatRef}
            color="#FFF6FA"
            roughness={0.2}
            metalness={0.12}
            clearcoat={0.9}
            clearcoatRoughness={0.12}
          />
        </mesh>
        <mesh ref={seamRef} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.542, 0.024, 10, 42]} />
          <meshBasicMaterial color={new THREE.Color('#FFF4D0').multiplyScalar(1.65)} toneMapped={false} />
        </mesh>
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
        <pointLight color="#FFE39C" intensity={3.2} distance={5} decay={2} />
      </group>

      <mesh ref={upgradeRingRef} visible={false}>
        <ringGeometry args={[0.78, 0.92, 64]} />
        <meshBasicMaterial
          color={new THREE.Color('#FFE8A2').multiplyScalar(2.0)}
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
          color="#FFF3CC"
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
/* 5. 克制暖冬飘雪 + 圣诞集市前景柔焦光斑                                */
/* ------------------------------------------------------------------ */

function GachaAtmosphere3D() {
  const snowRef = useRef<THREE.Points>(null);
  const bokehRef = useRef<THREE.Points>(null);

  const snowTex = useMemo(createPinpointStarTexture, []);
  const bokehTex = useMemo(createCinemaBokehTexture, []);

  const { snowGeo, seeds } = useMemo(() => {
    const rand = createSeededRandom(667788);
    const pos = new Float32Array(SNOW_COUNT * 3);
    const list = Array.from({ length: SNOW_COUNT }, (_, i) => {
      const x = (rand() - 0.5) * 14;
      const y = -2.2 + rand() * 9.5;
      const z = -6.0 + rand() * 9.0;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      return { x, y, z, speed: 0.32 + rand() * 0.35, phase: rand() * Math.PI * 2 };
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { snowGeo: g, seeds: list };
  }, []);

  const bokehGeo = useMemo(() => {
    const rand = createSeededRandom(992211);
    const count = 16;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = (rand() - 0.5) * 11;
      pos[i * 3 + 1] = -1.2 + rand() * 5.8;
      pos[i * 3 + 2] = -3.8 - rand() * 5.5;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => {
    return () => {
      snowTex.dispose();
      bokehTex.dispose();
      snowGeo.dispose();
      bokehGeo.dispose();
    };
  }, [snowTex, bokehTex, snowGeo, bokehGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    if (bokehRef.current) {
      bokehRef.current.position.y = Math.sin(t * 0.4) * 0.14;
    }
    if (snowRef.current) {
      const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_COUNT; i += 1) {
        const s = seeds[i];
        s.y -= s.speed * dt;
        if (s.y < -2.4) s.y = 7.3;
        attr.setXYZ(
          i,
          s.x + Math.sin(t * 0.6 + s.phase) * 0.28,
          s.y,
          s.z + Math.cos(t * 0.5 + s.phase) * 0.28,
        );
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <group>
      <points ref={bokehRef} geometry={bokehGeo} frustumCulled={false}>
        <pointsMaterial
          map={bokehTex}
          color="#FFDCA8"
          size={0.95}
          transparent
          opacity={0.18}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>
      <points ref={snowRef} geometry={snowGeo} frustumCulled={false}>
        <pointsMaterial
          map={snowTex}
          color="#FFF8F0"
          size={0.12}
          transparent
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 6. 全宽高比自适应电影运镜 + 反转/开壳微震                              */
/* ------------------------------------------------------------------ */

function GachaCameraRig({ elapsedRef }: { elapsedRef: React.MutableRefObject<number> }) {
  const { camera } = useThree();
  const desiredPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const initializedRef = useRef(false);
  const replayToken = useGachaTheaterStore((s) => s.replayToken);
  const cameraShakeToken = useGachaTheaterStore((s) => s.cameraShakeToken);

  const lastShakeRef = useRef(cameraShakeToken);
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

    if (cameraShakeToken !== lastShakeRef.current) {
      lastShakeRef.current = cameraShakeToken;
      shakeAgeRef.current = 0;
      shakeAmpRef.current = store.cameraShakeStrength;
    }
    let sx = 0;
    let sy = 0;
    if (shakeAgeRef.current >= 0) {
      shakeAgeRef.current += dt;
      if (shakeAgeRef.current < 0.22) {
        const d = 1 - shakeAgeRef.current / 0.22;
        const amp = shakeAmpRef.current * d * d;
        sx = Math.sin(shakeAgeRef.current * 90) * amp;
        sy = Math.cos(shakeAgeRef.current * 76) * amp * 0.8;
      } else {
        shakeAgeRef.current = -1;
      }
    }

    const aspect = Math.max(0.42, state.size.width / Math.max(1, state.size.height));
    const isPortrait = aspect < 0.95;
    const targetFov = isPortrait ? 44 : 40;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(targetFov * 0.5));
    const safeHeroZ = Math.max(isPortrait ? 6.65 : 5.75, 1.35 / (tanHalfFov * aspect) + 0.55);

    const bx = Math.sin(ct * 0.48) * 0.14;
    const by = Math.cos(ct * 0.38) * 0.06;

    if (stage === 'intro') {
      const p = easeInOutCubic(clamp01(t / INTRO_DURATION));
      desiredPos.set(
        THREE.MathUtils.lerp(1.45, 0, p),
        THREE.MathUtils.lerp(1.85, 0.28, p),
        THREE.MathUtils.lerp(safeHeroZ + 2.1, safeHeroZ, p),
      );
      desiredTarget.set(0, THREE.MathUtils.lerp(0.55, 0.18, p), MACHINE_Z);
    } else if (stage === 'capsule_ready' || stage === 'popping') {
      desiredPos.set(bx * 0.45, 0.34 + by * 0.4, Math.max(5.05, safeHeroZ * 0.82));
      desiredTarget.set(0, 0.32, 2.1);
    } else if (stage === 'revealed') {
      desiredPos.set(bx * 0.7, 0.4 + by * 0.5, safeHeroZ + 0.65);
      desiredTarget.set(0, 0.25, MACHINE_Z);
    } else {
      desiredPos.set(bx, 0.28 + by, safeHeroZ);
      desiredTarget.set(0, 0.18, MACHINE_Z);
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

    const alpha = 1 - Math.exp(-4.8 * dt);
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
  const dispenseToken = useGachaTheaterStore((s) => s.dispenseToken);
  const popToken = useGachaTheaterStore((s) => s.popToken);
  const setStage = useGachaTheaterStore((s) => s.setStage);

  const elapsedRef = useRef(0);
  const lastReplayRef = useRef(replayToken);
  const introDoneRef = useRef(false);

  useEffect(() => {
    const prevExp = gl.toneMappingExposure;
    gl.toneMappingExposure = 1.05;
    return () => {
      gl.toneMappingExposure = prevExp;
    };
  }, [gl]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (replayToken !== lastReplayRef.current) {
      lastReplayRef.current = replayToken;
      elapsedRef.current = 0;
      introDoneRef.current = false;
    }
    elapsedRef.current += dt;

    if (!introDoneRef.current && elapsedRef.current >= INTRO_DURATION) {
      introDoneRef.current = true;
      if (useGachaTheaterStore.getState().stage === 'intro') {
        setStage('idle');
      }
    }
  });

  return (
    <group>
      <ambientLight intensity={0.62} color="#E6D2F8" />
      <directionalLight position={[4.5, 8, 9]} intensity={1.65} color="#FFF3DF" />
      <directionalLight position={[-6, 5, -3]} intensity={0.78} color="#FFB4E2" />
      <directionalLight position={[0, -2, 6]} intensity={0.45} color="#FFE4A6" />

      <GachaFairSkyDome />
      <GachaAtmosphere3D />
      <GachaMachineHero3D elapsedRef={elapsedRef} knockToken={knockToken} />
      <HeroDispensedCapsule3D dispenseToken={dispenseToken} popToken={popToken} />
      <GachaCameraRig elapsedRef={elapsedRef} />
    </group>
  );
}
