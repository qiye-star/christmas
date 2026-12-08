/**
 * 960 颗程序化六角冰晶雪花粒子（spec §2.4 粒子预算 <= 1,000）。
 *
 * - 离屏 Canvas 实时绘制 4 种高分辨率 6 重对称晶体雪花精灵并打包为 2×2 纹理图集
 *   （蕨枝晶、星芒冰盘、蕾丝六芒、钻石星花），留足安全边距杜绝 Mipmap 渗色；
 * - 支持每颗粒子随机图块索引（`aTile`）、柔和 3D 自转翻滚（`aSpin`）、
 *   景深散景层次（Bokeh）、晶面闪烁高光及跨年模式暖金星晶渐变。
 */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { hubRuntime } from '../hubRuntime';
import { createDampedPalette, dampPalette } from './palette';

const COOL_SNOW = new THREE.Color('#F4FAFF');
const SNOW_COUNT = 340;
const ATLAS_SIZE = 512;
const CELL_SIZE = ATLAS_SIZE / 2;

/* ------------------------------------------------------------------ */
/* 4 种 6 重对称晶体雪花离屏图集                                       */
/* ------------------------------------------------------------------ */

function drawSymmetryBranch(
  ctx: CanvasRenderingContext2D,
  dist: number,
  len: number,
  angleDeg = 56,
  width = 2.0,
): void {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(rad) * len;
  const dy = Math.cos(rad) * len;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(0, -dist);
  ctx.lineTo(dx, -dist - dy);
  ctx.moveTo(0, -dist);
  ctx.lineTo(-dx, -dist - dy);
  ctx.stroke();
}

function drawTileCoreGlow(ctx: CanvasRenderingContext2D, radius: number, strength = 0.72): void {
  const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, radius);
  grad.addColorStop(0, `rgba(255,255,255,${strength})`);
  grad.addColorStop(0.45, `rgba(235,248,255,${strength * 0.34})`);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawPolygon(ctx: CanvasRenderingContext2D, sides: number, radius: number, rot = 0): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i += 1) {
    const a = rot + (i / sides) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawSnowflakeTile(ctx: CanvasRenderingContext2D, variant: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  drawTileCoreGlow(ctx, 44, 0.62);

  if (variant === 0) {
    // 款式 0：经典蕨叶枝晶（三层对称侧枝 + 冰晶核心）
    ctx.lineWidth = 2.4;
    drawPolygon(ctx, 6, 15, Math.PI / 6);
    ctx.stroke();

    for (let arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((arm * Math.PI) / 3);
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, -90);
      ctx.stroke();

      drawSymmetryBranch(ctx, 32, 26, 56, 2.5);
      drawSymmetryBranch(ctx, 52, 21, 55, 2.2);
      drawSymmetryBranch(ctx, 71, 13, 52, 1.8);

      ctx.beginPath();
      ctx.arc(0, -91, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (variant === 1) {
    // 款式 1：星芒冰盘（实心六角冰核 + 双层倒钩晶矛）
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    drawPolygon(ctx, 6, 24, Math.PI / 6);
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    drawPolygon(ctx, 6, 11, 0);
    ctx.fill();

    for (let arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((arm * Math.PI) / 3);
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, -88);
      ctx.stroke();

      drawSymmetryBranch(ctx, 42, 22, 50, 2.6);
      drawSymmetryBranch(ctx, 64, 15, 48, 2.1);

      // 矛尖棱形晶冠
      ctx.beginPath();
      ctx.moveTo(0, -95);
      ctx.lineTo(5.5, -83);
      ctx.lineTo(0, -73);
      ctx.lineTo(-5.5, -83);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else if (variant === 2) {
    // 款式 2：蕾丝六芒窗花（双环六边形镂空 + 冰珠分叉）
    ctx.lineWidth = 2.2;
    drawPolygon(ctx, 6, 20, 0);
    ctx.stroke();
    ctx.lineWidth = 2.0;
    drawPolygon(ctx, 6, 36, Math.PI / 6);
    ctx.stroke();

    for (let arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((arm * Math.PI) / 3);
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(0, -88);
      ctx.stroke();

      drawSymmetryBranch(ctx, 48, 20, 60, 2.2);
      drawSymmetryBranch(ctx, 68, 12, 54, 1.9);

      for (const [bx, by, r] of [
        [0, -90, 3.0],
        [17, -58, 2.1],
        [-17, -58, 2.1],
      ] as const) {
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  } else {
    // 款式 3：钻石星爆冰晶（长短交错 12 射线 + 晶菱切面）
    drawTileCoreGlow(ctx, 56, 0.78);

    for (let arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((arm * Math.PI) / 3);

      // 主星芒长射线
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, -94);
      ctx.stroke();

      // 中段棱形冰晶切面
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.beginPath();
      ctx.moveTo(0, -56);
      ctx.lineTo(9, -40);
      ctx.lineTo(0, -25);
      ctx.lineTo(-9, -40);
      ctx.closePath();
      ctx.fill();

      drawSymmetryBranch(ctx, 62, 16, 48, 2.1);

      // 30 度交错短晶针
      ctx.rotate(Math.PI / 6);
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(0, -48);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -50, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  ctx.restore();
}

function createSnowflakeAtlasTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  for (let tile = 0; tile < 4; tile += 1) {
    const col = tile % 2;
    const row = Math.floor(tile / 2);
    // CanvasTexture 默认 flipY = true：将 row=0 放在图集底半或顶半时，
    // 为匹配 gl_PointCoord / Shader 的 row 索引，统一从底行到顶行绘制或对称映射
    const cx = col * CELL_SIZE + CELL_SIZE * 0.5;
    const cy = (1 - row) * CELL_SIZE + CELL_SIZE * 0.5;

    ctx.save();
    ctx.translate(cx, cy);
    drawSnowflakeTile(ctx, tile);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/* ------------------------------------------------------------------ */
/* Shader                                                              */
/* ------------------------------------------------------------------ */

const SNOW_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aSize;
  attribute float aSpeed;
  attribute float aGold;
  attribute float aTile;
  attribute float aSpin;

  varying float vGlow;
  varying float vGold;
  varying float vTile;
  varying float vSpin;
  varying float vTilt;
  varying float vGlint;
  varying float vBokeh;

  void main() {
    vec3 p = position;
    p.y = mod(position.y - uTime * aSpeed, 26.0) - 0.35;
    p.x += sin(uTime * 0.28 + aPhase) * 0.92;
    p.z += cos(uTime * 0.23 + aPhase * 1.37) * 0.82;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    float viewDepth = max(0.5, -mvPosition.z);
    float nearBokeh = smoothstep(12.5, 4.5, viewDepth);

    gl_PointSize = clamp(
      aSize * (205.0 / viewDepth) * (1.0 + nearBokeh * 0.45),
      2.2,
      32.0
    );
    gl_Position = projectionMatrix * mvPosition;

    vGlow = 0.58 + 0.42 * sin(uTime * 1.2 + aPhase * 2.7);
    vGold = aGold;
    vTile = aTile;
    vSpin = aPhase + uTime * aSpin;
    vTilt = cos(uTime * (0.42 + abs(aSpin) * 0.32) + aPhase * 1.9);
    vGlint = pow(0.5 + 0.5 * sin(uTime * 2.5 + aPhase * 6.3), 12.0);
    vBokeh = nearBokeh;
  }
`;

const SNOW_FRAGMENT = /* glsl */ `
  uniform float uMix;
  uniform float uHasAtlas;
  uniform sampler2D uAtlas;
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;

  varying float vGlow;
  varying float vGold;
  varying float vTile;
  varying float vSpin;
  varying float vTilt;
  varying float vGlint;
  varying float vBokeh;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float radial = length(centered) * 2.0;
    if (radial > 1.0) discard;

    float c = cos(vSpin);
    float s = sin(vSpin);
    vec2 rot = vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c);
    float tiltScale = mix(0.68, 1.0, abs(vTilt));
    rot.x /= tiltScale;
    vec2 localUv = rot + 0.5;

    if (localUv.x < 0.02 || localUv.x > 0.98 || localUv.y < 0.02 || localUv.y > 0.98) {
      discard;
    }

    float crystalAlpha = smoothstep(1.0, 0.0, radial);
    float crystalCore = crystalAlpha * crystalAlpha;

    if (uHasAtlas > 0.5) {
      float tileIdx = floor(vTile + 0.5);
      float col = mod(tileIdx, 2.0);
      float row = floor(tileIdx * 0.5);
      vec2 atlasUv = (vec2(col, row) + localUv) * 0.5;
      vec4 tex = texture2D(uAtlas, atlasUv);
      crystalAlpha = tex.a;
      crystalCore = tex.r;
    }

    float bokehHalo = smoothstep(1.0, 0.18, radial) * 0.24;
    float shapeAlpha = mix(crystalAlpha, max(crystalAlpha * 0.74, bokehHalo), vBokeh * 0.42);
    if (shapeAlpha < 0.01) discard;

    float goldMix = clamp(uMix * (0.28 + 0.72 * vGold), 0.0, 1.0);
    vec3 baseColor = mix(uCoolColor, uWarmColor, goldMix);
    vec3 glintTint = mix(vec3(0.95, 0.99, 1.0), vec3(1.0, 0.91, 0.62), goldMix);
    vec3 color = mix(baseColor, glintTint, clamp(vGlint * 0.78 + crystalCore * 0.14, 0.0, 1.0));

    float alpha = shapeAlpha * (0.36 + 0.28 * vGlow + 0.34 * vGlint);
    gl_FragColor = vec4(color * (1.0 + vGlint * 0.35), clamp(alpha, 0.0, 0.86));
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 组件                                                                */
/* ------------------------------------------------------------------ */

export default function SnowParticles() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const palette = useMemo(createDampedPalette, []);
  const atlasTexture = useMemo(createSnowflakeAtlasTexture, []);

  const geometry = useMemo(() => {
    let seed = 20261224;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };

    const positions = new Float32Array(SNOW_COUNT * 3);
    const phases = new Float32Array(SNOW_COUNT);
    const sizes = new Float32Array(SNOW_COUNT);
    const speeds = new Float32Array(SNOW_COUNT);
    const gold = new Float32Array(SNOW_COUNT);
    const tiles = new Float32Array(SNOW_COUNT);
    const spins = new Float32Array(SNOW_COUNT);

    for (let index = 0; index < SNOW_COUNT; index += 1) {
      positions[index * 3] = (random() - 0.5) * 44;
      positions[index * 3 + 1] = random() * 26;
      positions[index * 3 + 2] = (random() - 0.5) * 44;
      phases[index] = random() * Math.PI * 2;
      // 稀疏精致景深层次：大部分细小轻雪，仅少数清透六角冰晶掠过前景
      const bigBokeh = random() > 0.88 ? 1.32 : 0.86;
      sizes[index] = (2.0 + random() * 3.2) * bigBokeh;
      speeds[index] = 0.42 + random() * 0.72;
      gold[index] = random() > 0.72 ? 1 : 0;
      tiles[index] = Math.floor(random() * 4);
      const dir = random() > 0.5 ? 1 : -1;
      spins[index] = dir * (0.28 + random() * 0.72);
    }

    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    buffer.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    buffer.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    buffer.setAttribute('aGold', new THREE.BufferAttribute(gold, 1));
    buffer.setAttribute('aTile', new THREE.BufferAttribute(tiles, 1));
    buffer.setAttribute('aSpin', new THREE.BufferAttribute(spins, 1));
    return buffer;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uMix: { value: 0 },
      uHasAtlas: { value: atlasTexture ? 1 : 0 },
      uAtlas: { value: atlasTexture },
      uCoolColor: { value: new THREE.Color('#DCEBFF') },
      uWarmColor: { value: new THREE.Color('#FFD875') },
    }),
    [atlasTexture],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: SNOW_VERTEX,
        fragmentShader: SNOW_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        toneMapped: false,
        fog: false,
      }),
    [uniforms],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      atlasTexture?.dispose();
    };
  }, [geometry, material, atlasTexture]);

  useFrame((state, delta) => {
    if (hubRuntime.paused) {
      return;
    }
    const safeDelta = Math.min(delta, 0.08);
    // 随着雪花飘落，全岛积雪缓缓累积（约 36 秒从薄雪渐厚并长出木屋旁小雪人）
    if (hubRuntime.snowDepth < 1) {
      hubRuntime.snowDepth = Math.min(1, hubRuntime.snowDepth + safeDelta * 0.024);
    }
    const mix = dampPalette(palette, atmosphereMode, safeDelta, 1.5);
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uMix.value = mix;
    (uniforms.uCoolColor.value as THREE.Color).copy(palette.skyTop).lerp(COOL_SNOW, 0.74);
    (uniforms.uWarmColor.value as THREE.Color).copy(palette.warmAccent);
  });

  return (
    <points
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={8}
    />
  );
}
