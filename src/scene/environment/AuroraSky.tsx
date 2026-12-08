/**
 * 天空穹顶 + 多层 Domain-Warped FBM 极光光幕 + 弯月 + 银河繁星 + 气象模式特效
 * （spec §2.1 / §2.2 / §4.1）。
 *
 * - 天空穹顶：平滑夜空渐变 + 无接缝 3D FBM 银河光带与暗尘缝；
 * - 极光光幕：3 层缠绕高空光幕，采用双级域扭曲 FBM（Domain-Warped FBM）生成
 *   丝绸般的纵向发光褶皱、柔和水波下缘与无接缝羽化过渡；
 * - 柔和弯月：独立月盘 Shader，带月海纹理、微弱地球照与双模式月晕；
 * - 气象模式：在 `useFrame` 安全读取 `weatherMode`，支持 `aurora_burst` 极光爆发
 *   与 `meteor_shower` 流星雨划过夜空。
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { createDampedPalette, dampPalette } from './palette';

/* ------------------------------------------------------------------ */
/* 天空穹顶 + 银河带 Shader                                            */
/* ------------------------------------------------------------------ */

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uMix;
  uniform float uBurst;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uAuroraPrimary;
  uniform vec3 uAuroraSecondary;
  varying vec3 vDirection;

  float hash31(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i);
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);

    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.04 + vec3(13.7, 7.3, 19.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float up = clamp(dir.y, 0.0, 1.0);
    float gradient = pow(up, 0.54);
    vec3 color = mix(uSkyHorizon, uSkyTop, gradient);

    // 倾斜银河星带（无 UV 接缝的 3D FBM 星云与暗尘裂隙）
    vec3 galaxyNormal = normalize(vec3(0.42, 0.71, -0.56));
    float galDist = abs(dot(dir, galaxyNormal));
    float bandMask = exp(-galDist * galDist * 13.5) * smoothstep(0.0, 0.24, dir.y);

    float cloudA = fbm3(dir * 3.8 + vec3(1.4, -0.8, 2.2));
    float cloudB = fbm3(dir * 7.6 + vec3(cloudA * 1.4) + uTime * 0.004);
    float dustRift = smoothstep(0.40, 0.68, fbm3(dir * 5.2 + vec3(9.1, 2.7, 4.3)));
    float dustMask = 1.0 - dustRift * exp(-galDist * galDist * 42.0) * 0.72;

    vec3 milkyCool = mix(vec3(0.14, 0.22, 0.44), vec3(0.32, 0.26, 0.56), cloudB);
    vec3 milkyWarm = mix(vec3(0.22, 0.16, 0.42), vec3(0.48, 0.28, 0.44), cloudB);
    vec3 milkyCol = mix(milkyCool, milkyWarm, uMix);
    float milkyIntensity = bandMask * (0.35 + 0.65 * cloudA) * dustMask;
    color += milkyCol * milkyIntensity * 0.24;

    // 银河细密微星尘簇
    float microCluster = pow(noise3(dir * 46.0), 7.5) * bandMask * dustMask;
    color += mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.88, 0.72), uMix) * microCluster * 0.36;

    // 地平线极光漫反射辉光（极光爆发时增强）
    float horizonGlow = pow(1.0 - abs(dir.y), 7.5);
    color += mix(uAuroraPrimary, uAuroraSecondary, 0.22) * horizonGlow * (0.20 + 0.24 * uBurst);

    float belowHorizon = smoothstep(0.0, -0.32, dir.y);
    color = mix(color, uSkyTop * 0.52, belowHorizon * 0.88);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 多层 Domain-Warped FBM 极光光幕 Shader                              */
/* ------------------------------------------------------------------ */

const AURORA_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uBurst;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float swayFade = smoothstep(0.0, 0.25, uv.x) * smoothstep(1.0, 0.75, uv.x);
    float billow =
      sin(uv.x * 9.0 + uTime * 0.38 + uSeed) * 1.15 +
      cos(uv.x * 15.0 - uTime * 0.26 + uv.y * 2.2 + uSeed * 1.7) * 0.65;
    pos.xz += normal.xz * billow * (0.55 + 0.45 * uBurst) * swayFade;
    pos.y += sin(uv.x * 7.0 + uTime * 0.31 + uSeed * 0.8) * 0.45 * swayFade;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const AURORA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uMix;
  uniform float uBurst;
  uniform float uSeed;
  uniform float uOpacity;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.45);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    mat2 octaveRot = mat2(0.80, 0.60, -0.60, 0.80);
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amp * noise2(p);
      p = octaveRot * p * 2.05 + vec2(11.3, 7.9);
      amp *= 0.5;
    }
    return value;
  }

  void main() {
    float u = vUv.x;
    float v = vUv.y;

    // 柔和两端羽化，彻底消除直边接缝
    float lengthFade = smoothstep(0.0, 0.22, u) * smoothstep(1.0, 0.78, u);

    // 双级域扭曲 FBM（Domain Warping）
    vec2 p = vec2(u * 6.8 + uSeed, v * 0.42);
    vec2 q = vec2(
      fbm(p + vec2(uTime * 0.055, -uTime * 0.030)),
      fbm(p + vec2(5.2, 1.3) + vec2(-uTime * 0.040, uTime * 0.025))
    );
    vec2 r = vec2(
      fbm(p + 2.35 * q + vec2(1.7, 9.2) + vec2(uTime * 0.042, -uTime * 0.020)),
      fbm(p + 2.35 * q + vec2(8.3, 2.8) + vec2(-uTime * 0.032, uTime * 0.028))
    );
    float warpField = fbm(p + 2.15 * r);

    // 起伏波动的柔美下缘，避免平直底边
    float bottomWave = 0.06 + (0.55 * q.x + 0.45 * r.y) * 0.20;
    float bottomEdge = smoothstep(bottomWave, bottomWave + 0.16, v);
    float topFade = pow(1.0 - smoothstep(bottomWave + 0.14, 0.98, v), 1.65);
    float verticalEnvelope = bottomEdge * topFade;

    // 丝绸状纵向光束褶皱与垂向射线
    float foldCoord = u * 21.0 + q.x * 3.1 + r.x * 1.85 + uTime * 0.075 + uSeed;
    float curtainFolds = smoothstep(
      0.26,
      0.86,
      fbm(vec2(foldCoord, v * 0.34 - uTime * 0.045))
    );
    float silkRays = pow(
      clamp(fbm(vec2(u * 52.0 + r.y * 4.2 + uSeed * 2.0, v * 0.45 + uTime * 0.055)), 0.0, 1.0),
      2.1
    );

    // 海拔光谱过渡：底缘高能荧光绿/香槟金 → 中高空薰衣草紫/玫瑰粉
    float altT = smoothstep(bottomWave + 0.04, 0.86, v);
    vec3 lowRimColor = mix(uPrimary, vec3(0.85, 1.0, 0.96), 0.18 * (1.0 - uMix));
    vec3 highCrownColor = mix(uSecondary, uPrimary * 0.85 + uSecondary * 0.45, warpField * 0.35);
    vec3 color = mix(lowRimColor, highCrownColor, clamp(altT * 0.78 + r.x * 0.24, 0.0, 1.0));

    // 底缘亮带增强 + 垂直丝绸射线提亮
    float lowerBand = exp(-max(0.0, v - (bottomWave + 0.08)) * 7.5) * bottomEdge;
    color = mix(color, uPrimary * 1.24, lowerBand * 0.55 + silkRays * 0.28);

    float luminance = (0.34 + 0.66 * warpField) * (0.42 + 0.75 * curtainFolds + 0.55 * silkRays);
    luminance *= 0.88 + 0.22 * uMix;
    luminance *= 1.0 + 0.92 * uBurst;

    float alpha = verticalEnvelope * lengthFade * uOpacity * (0.24 + 0.76 * curtainFolds) * (0.72 + 0.45 * uBurst);
    alpha = clamp(alpha, 0.0, 0.92);

    gl_FragColor = vec4(color * luminance, alpha);
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 柔和发光弯月 Shader                                                 */
/* ------------------------------------------------------------------ */

const MOON_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MOON_FRAGMENT = /* glsl */ `
  uniform float uMix;
  uniform vec3 uCoolTint;
  uniform vec3 uWarmTint;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 p = vUv - 0.5;
    float d = length(p);

    float outerRadius = 0.205;
    float outerDisc = 1.0 - smoothstep(outerRadius - 0.012, outerRadius + 0.008, d);

    // 偏置内切圆裁出柔和弯月
    vec2 shadowOffset = vec2(0.078, 0.044);
    float shadowD = length(p - shadowOffset);
    float shadowMask = 1.0 - smoothstep(0.175, 0.202, shadowD);

    float crescent = clamp(outerDisc * (1.0 - shadowMask), 0.0, 1.0);
    float earthshine = outerDisc * shadowMask * 0.055;

    // 柔和月海纹理
    float maria = noise2(p * 18.0 + 3.1) * 0.55 + noise2(p * 34.0 + 7.4) * 0.45;
    vec3 moonSurface = mix(vec3(0.94, 0.97, 1.0), vec3(1.0, 0.94, 0.80), uMix);
    moonSurface *= 0.88 + 0.14 * maria;

    // 柔和双层月晕
    vec3 haloColor = mix(uCoolTint, uWarmTint, uMix);
    float innerHalo = exp(-max(0.0, d - outerRadius * 0.65) * 9.5) * 0.30;
    float outerHalo = exp(-max(0.0, d - outerRadius * 0.4) * 4.2) * 0.12;
    float edgeFade = smoothstep(0.5, 0.28, d);

    vec3 color = moonSurface * (crescent * 0.94 + earthshine) + haloColor * (innerHalo + outerHalo) * edgeFade;
    float alpha = clamp(crescent * 0.96 + earthshine + (innerHalo + outerHalo) * edgeFade, 0.0, 1.0);
    if (alpha < 0.003) discard;

    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 星空繁星 Shader                                                     */
/* ------------------------------------------------------------------ */

const STAR_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aSize;
  attribute float aWarm;
  varying float vTwinkle;
  varying float vWarm;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * (135.0 / max(0.1, -mvPosition.z)), 1.0, 8.0);
    gl_Position = projectionMatrix * mvPosition;
    vTwinkle = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.45 + aPhase * 4.0));
    vWarm = aWarm;
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  uniform float uMix;
  uniform vec3 uStarColor;
  uniform vec3 uAccentColor;
  uniform vec3 uWarmColor;
  varying float vTwinkle;
  varying float vWarm;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered) * 2.0;
    if (distanceToCenter > 1.0) discard;
    float soft = smoothstep(1.0, 0.05, distanceToCenter);
    vec3 coolMix = mix(uStarColor, uAccentColor, 0.22 + 0.28 * vTwinkle);
    vec3 color = mix(coolMix, uWarmColor, vWarm * (0.35 + 0.55 * uMix));
    gl_FragColor = vec4(color, soft * soft * vTwinkle * 0.92);
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 流星雨 Shader（weatherMode === 'meteor_shower'）                    */
/* ------------------------------------------------------------------ */

const METEOR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const METEOR_FRAGMENT = /* glsl */ `
  uniform float uIntensity;
  uniform float uProgress;
  uniform vec3 uHeadColor;
  uniform vec3 uTailColor;
  varying vec2 vUv;

  void main() {
    // vUv.x = 1 为流星头部，vUv.x = 0 为尾迹末端
    float headDist = abs(vUv.x - 0.94);
    float alongTail = smoothstep(0.0, 0.96, vUv.x);
    float tailProfile = pow(alongTail, 2.4) * (1.0 - smoothstep(0.94, 1.0, vUv.x));
    float headGlow = exp(-headDist * 26.0) * smoothstep(1.0, 0.94, vUv.x);

    float crossDist = abs(vUv.y - 0.5) * 2.0;
    float crossProfile = exp(-crossDist * crossDist * 9.5);
    float coreBeam = exp(-crossDist * crossDist * 28.0);

    float lifeFade = smoothstep(0.0, 0.14, uProgress) * smoothstep(1.0, 0.72, uProgress);
    float alpha = (tailProfile * crossProfile * 0.85 + headGlow * coreBeam * 1.45) * lifeFade * uIntensity;
    if (alpha < 0.004) discard;

    vec3 color = mix(uTailColor, uHeadColor, clamp(alongTail * 0.75 + headGlow, 0.0, 1.0));
    vec3 radiance = color * (0.95 + headGlow * 1.65);

    gl_FragColor = vec4(radiance, clamp(alpha, 0.0, 1.0));
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 几何生成                                                            */
/* ------------------------------------------------------------------ */

function createSkyGeometry(): THREE.SphereGeometry {
  return new THREE.SphereGeometry(88, 48, 28);
}

function createRibbonGeometry(
  radius: number,
  baseHeight: number,
  heightSpan: number,
  angleStart: number,
  angleEnd: number,
  phase: number,
): THREE.BufferGeometry {
  const along = 128;
  const across = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= along; i += 1) {
    const u = i / along;
    const theta = THREE.MathUtils.lerp(angleStart, angleEnd, u);
    const arcRadius =
      radius +
      Math.sin(u * 5.2 + phase) * 2.6 +
      Math.cos(u * 9.4 - phase * 0.7) * 1.1;
    const centerHeight =
      baseHeight +
      Math.sin(u * Math.PI) * 3.8 +
      Math.sin(u * 6.5 + phase) * 1.2;
    const curtainHeight = heightSpan * (0.72 + 0.28 * Math.sin(u * Math.PI));

    for (let j = 0; j <= across; j += 1) {
      const v = j / across;
      const vertical = (v - 0.5) * curtainHeight;
      const y =
        centerHeight +
        vertical +
        Math.sin(u * 4.5 + v * 2.4 + phase) * 0.95;
      // 极光幕帘随高度略向外侧与侧方倾斜，呈现透视深度感
      const radialLean = (v - 0.5) * 3.4 + Math.sin(u * 8.0 + phase) * (v - 0.5) * 1.1;
      const effectiveRadius = arcRadius + radialLean;
      const x = Math.sin(theta) * effectiveRadius;
      const z = -Math.cos(theta) * effectiveRadius;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < along; i += 1) {
    for (let j = 0; j < across; j += 1) {
      const a = i * (across + 1) + j;
      const b = a + 1;
      const c = a + across + 1;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createStarField(): THREE.BufferGeometry {
  let seed = 900719;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x1_0000_0000;
  };

  const count = 940;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const warms = new Float32Array(count);

  const galaxyNormal = new THREE.Vector3(0.42, 0.71, -0.56).normalize();
  const galU = new THREE.Vector3(1, 0, 0).cross(galaxyNormal).normalize();
  const galV = new THREE.Vector3().crossVectors(galaxyNormal, galU).normalize();
  const starDir = new THREE.Vector3();

  for (let index = 0; index < count; index += 1) {
    const inMilkyWay = index < Math.floor(count * 0.36);

    if (inMilkyWay) {
      const lon = random() * Math.PI * 2;
      // 高斯近似把部分星点聚拢在银河赤道带附近
      const lat = ((random() + random() + random()) / 3 - 0.5) * 0.56;
      const cosLat = Math.cos(lat);
      starDir
        .copy(galU)
        .multiplyScalar(Math.cos(lon) * cosLat)
        .addScaledVector(galV, Math.sin(lon) * cosLat)
        .addScaledVector(galaxyNormal, Math.sin(lat))
        .normalize();
      if (starDir.y < 0.04) {
        starDir.y = Math.abs(starDir.y) + 0.06;
        starDir.normalize();
      }
    } else {
      const theta = random() * Math.PI * 2;
      const y = 0.05 + random() * 0.95;
      const horizontal = Math.sqrt(Math.max(0, 1 - y * y));
      starDir.set(Math.cos(theta) * horizontal, y, Math.sin(theta) * horizontal);
    }

    const radius = 64 + random() * 15;
    positions[index * 3] = starDir.x * radius;
    positions[index * 3 + 1] = starDir.y * radius;
    positions[index * 3 + 2] = starDir.z * radius;
    phases[index] = random() * Math.PI * 2;
    sizes[index] = inMilkyWay ? 0.5 + random() * 1.35 : 0.7 + random() * 2.05;
    warms[index] = random() > 0.65 ? 1 : 0.2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aWarm', new THREE.BufferAttribute(warms, 1));
  return geometry;
}

/* ------------------------------------------------------------------ */
/* 流星轨迹配置                                                        */
/* ------------------------------------------------------------------ */

interface MeteorSpec {
  start: THREE.Vector3;
  dir: THREE.Vector3;
  travel: number;
  length: number;
  width: number;
  duration: number;
  period: number;
  phase: number;
  brightness: number;
  warmBias: number;
}

function createMeteorSpecs(): MeteorSpec[] {
  let seed = 20271231;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x1_0000_0000;
  };

  const specs: MeteorSpec[] = [];
  const count = 14;
  for (let i = 0; i < count; i += 1) {
    const theta = -1.35 + (i / (count - 1)) * 2.7 + (random() - 0.5) * 0.25;
    const radius = 58 + random() * 12;
    const startY = 25 + random() * 24;
    const start = new THREE.Vector3(
      Math.sin(theta) * radius,
      startY,
      -Math.cos(theta) * radius,
    );

    const dir = new THREE.Vector3(
      0.55 + random() * 0.45,
      -(0.48 + random() * 0.35),
      (random() - 0.5) * 0.35,
    ).normalize();

    specs.push({
      start,
      dir,
      travel: 26 + random() * 18,
      length: 5.5 + random() * 5.2,
      width: 0.34 + random() * 0.22,
      duration: 0.85 + random() * 0.55,
      period: 2.3 + random() * 1.9,
      phase: (i / count) * 3.8 + random() * 0.8,
      brightness: 0.8 + random() * 0.45,
      warmBias: random(),
    });
  }
  return specs;
}

/* ------------------------------------------------------------------ */
/* 主组件                                                              */
/* ------------------------------------------------------------------ */

const MOON_POSITION = new THREE.Vector3(-21, 18.5, -56);
const COOL_MOON = new THREE.Color('#8CE8FF');
const WARM_MOON = new THREE.Color('#FFD875');
const WHITE_HOT = new THREE.Color('#FFFFFF');

export default function AuroraSky() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const palette = useMemo(createDampedPalette, []);

  const skyGeometry = useMemo(createSkyGeometry, []);
  const ribbonOne = useMemo(
    () => createRibbonGeometry(43, 8.2, 16.5, -1.22, 1.18, 0.4),
    [],
  );
  const ribbonTwo = useMemo(
    () => createRibbonGeometry(52, 14.0, 18.0, -0.88, 1.02, 2.15),
    [],
  );
  const ribbonThree = useMemo(
    () => createRibbonGeometry(60, 18.5, 14.5, -1.35, 0.55, 4.1),
    [],
  );
  const moonGeometry = useMemo(() => new THREE.PlaneGeometry(13.5, 13.5), []);
  const starGeometry = useMemo(createStarField, []);
  const meteorGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const meteorSpecs = useMemo(createMeteorSpecs, []);

  const skyUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uMix: { value: 0 },
      uBurst: { value: 0 },
      uSkyTop: { value: new THREE.Color('#090E23') },
      uSkyHorizon: { value: new THREE.Color('#161D42') },
      uAuroraPrimary: { value: new THREE.Color('#4FFFB0') },
      uAuroraSecondary: { value: new THREE.Color('#B388FF') },
    }),
    [],
  );

  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: true,
      }),
    [skyUniforms],
  );

  const ribbonConfigs = useMemo(
    () => [
      { seed: 0.7, opacity: 0.56 },
      { seed: 3.9, opacity: 0.44 },
      { seed: 7.4, opacity: 0.34 },
    ],
    [],
  );

  const auroraUniformList = useMemo(
    () =>
      ribbonConfigs.map((cfg) => ({
        uTime: { value: 0 },
        uMix: { value: 0 },
        uBurst: { value: 0 },
        uSeed: { value: cfg.seed },
        uOpacity: { value: cfg.opacity },
        uPrimary: { value: new THREE.Color('#4FFFB0') },
        uSecondary: { value: new THREE.Color('#B388FF') },
      })),
    [ribbonConfigs],
  );

  const auroraMaterials = useMemo(
    () =>
      auroraUniformList.map(
        (uniforms) =>
          new THREE.ShaderMaterial({
            uniforms,
            vertexShader: AURORA_VERTEX,
            fragmentShader: AURORA_FRAGMENT,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            toneMapped: false,
            fog: false,
          }),
      ),
    [auroraUniformList],
  );

  const moonUniforms = useMemo(
    () => ({
      uMix: { value: 0 },
      uCoolTint: { value: COOL_MOON.clone() },
      uWarmTint: { value: WARM_MOON.clone() },
    }),
    [],
  );

  const moonMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: moonUniforms,
        vertexShader: MOON_VERTEX,
        fragmentShader: MOON_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        fog: false,
      }),
    [moonUniforms],
  );

  const starUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uMix: { value: 0 },
      uStarColor: { value: new THREE.Color('#EAF3FF') },
      uAccentColor: { value: new THREE.Color('#4FFFB0') },
      uWarmColor: { value: new THREE.Color('#FFD875') },
    }),
    [],
  );

  const starMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: starUniforms,
        vertexShader: STAR_VERTEX,
        fragmentShader: STAR_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      }),
    [starUniforms],
  );

  const meteorEntries = useMemo(
    () =>
      meteorSpecs.map((spec) => {
        const uniforms = {
          uIntensity: { value: 0 },
          uProgress: { value: 0 },
          uHeadColor: { value: new THREE.Color('#FFFFFF') },
          uTailColor: { value: new THREE.Color('#4FFFB0') },
        };
        const material = new THREE.ShaderMaterial({
          uniforms,
          vertexShader: METEOR_VERTEX,
          fragmentShader: METEOR_FRAGMENT,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
          fog: false,
        });
        return { spec, uniforms, material };
      }),
    [meteorSpecs],
  );

  const moonRef = useRef<THREE.Mesh>(null);
  const meteorGroupRef = useRef<THREE.Group>(null);
  const meteorMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const auroraPhaseRef = useRef(0);
  const burstMixRef = useRef(0);
  const meteorMixRef = useRef(0);

  const meteorScratch = useMemo(
    () => ({
      pos: new THREE.Vector3(),
      toOrigin: new THREE.Vector3(),
      side: new THREE.Vector3(),
      normal: new THREE.Vector3(),
      basis: new THREE.Matrix4(),
    }),
    [],
  );

  useLayoutEffect(() => {
    if (moonRef.current) {
      moonRef.current.lookAt(0, 0, 0);
    }
  }, []);

  useEffect(() => {
    return () => {
      skyGeometry.dispose();
      ribbonOne.dispose();
      ribbonTwo.dispose();
      ribbonThree.dispose();
      moonGeometry.dispose();
      starGeometry.dispose();
      meteorGeometry.dispose();
      skyMaterial.dispose();
      moonMaterial.dispose();
      starMaterial.dispose();
      auroraMaterials.forEach((mat) => mat.dispose());
      meteorEntries.forEach((entry) => entry.material.dispose());
    };
  }, [
    skyGeometry,
    ribbonOne,
    ribbonTwo,
    ribbonThree,
    moonGeometry,
    starGeometry,
    meteorGeometry,
    skyMaterial,
    moonMaterial,
    starMaterial,
    auroraMaterials,
    meteorEntries,
  ]);

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);
    const mix = dampPalette(palette, atmosphereMode, safeDelta, 1.4);

    // 安全读取气象模式（正常 / 极光爆发 / 流星雨）
    const weatherMode =
      (useIslandStore.getState() as { weatherMode?: string }).weatherMode ?? 'normal';
    const burstTarget = weatherMode === 'aurora_burst' ? 1 : 0;
    const meteorTarget = weatherMode === 'meteor_shower' ? 1 : 0;

    burstMixRef.current = THREE.MathUtils.damp(burstMixRef.current, burstTarget, 2.2, safeDelta);
    meteorMixRef.current = THREE.MathUtils.damp(meteorMixRef.current, meteorTarget, 2.6, safeDelta);

    // 累加式极光时间，使极光爆发加速时无相位跳变
    auroraPhaseRef.current += safeDelta * (1.0 + burstMixRef.current * 1.15);

    skyUniforms.uTime.value = elapsed;
    skyUniforms.uMix.value = mix;
    skyUniforms.uBurst.value = burstMixRef.current;
    (skyUniforms.uSkyTop.value as THREE.Color).copy(palette.skyTop);
    (skyUniforms.uSkyHorizon.value as THREE.Color).copy(palette.skyHorizon);
    (skyUniforms.uAuroraPrimary.value as THREE.Color).copy(palette.auroraPrimary);
    (skyUniforms.uAuroraSecondary.value as THREE.Color).copy(palette.auroraSecondary);

    for (let i = 0; i < auroraUniformList.length; i += 1) {
      const uniforms = auroraUniformList[i];
      uniforms.uTime.value = auroraPhaseRef.current;
      uniforms.uMix.value = mix;
      uniforms.uBurst.value = burstMixRef.current;
      (uniforms.uPrimary.value as THREE.Color).copy(palette.auroraPrimary);
      (uniforms.uSecondary.value as THREE.Color).copy(palette.auroraSecondary);
    }

    moonUniforms.uMix.value = mix;

    starUniforms.uTime.value = elapsed;
    starUniforms.uMix.value = mix;
    (starUniforms.uAccentColor.value as THREE.Color).copy(palette.auroraPrimary);
    (starUniforms.uWarmColor.value as THREE.Color).copy(palette.warmAccent);

    const meteorGroup = meteorGroupRef.current;
    if (meteorGroup) {
      const activeMeteors = meteorMixRef.current > 0.008;
      meteorGroup.visible = activeMeteors;
      if (activeMeteors) {
        const { pos, toOrigin, side, normal, basis } = meteorScratch;
        for (let index = 0; index < meteorEntries.length; index += 1) {
          const mesh = meteorMeshRefs.current[index];
          const { spec, uniforms } = meteorEntries[index];
          if (!mesh) {
            continue;
          }
          const cycle = (elapsed + spec.phase) % spec.period;
          const progress = cycle / spec.duration;
          if (progress >= 1.0) {
            mesh.visible = false;
            continue;
          }
          mesh.visible = true;
          pos.copy(spec.start).addScaledVector(spec.dir, progress * spec.travel);
          mesh.position.copy(pos);

          toOrigin.copy(pos).multiplyScalar(-1).normalize();
          side.crossVectors(toOrigin, spec.dir).normalize();
          normal.crossVectors(spec.dir, side).normalize();
          basis.makeBasis(spec.dir, side, normal);
          mesh.quaternion.setFromRotationMatrix(basis);
          mesh.scale.set(spec.length, spec.width, 1);

          uniforms.uProgress.value = progress;
          uniforms.uIntensity.value = meteorMixRef.current * spec.brightness;
          (uniforms.uHeadColor.value as THREE.Color)
            .copy(palette.warmAccent)
            .lerp(WHITE_HOT, 0.72);
          (uniforms.uTailColor.value as THREE.Color)
            .copy(palette.auroraPrimary)
            .lerp(palette.auroraSecondary, spec.warmBias * 0.65);
        }
      }
    }
  });

  return (
    <group>
      <mesh
        geometry={skyGeometry}
        material={skyMaterial}
        frustumCulled={false}
        renderOrder={-10}
      />

      <points
        geometry={starGeometry}
        material={starMaterial}
        frustumCulled={false}
        renderOrder={-8}
      />

      <mesh
        ref={moonRef}
        position={MOON_POSITION}
        geometry={moonGeometry}
        material={moonMaterial}
        frustumCulled={false}
        renderOrder={-7}
      />

      <group ref={meteorGroupRef} visible={false}>
        {meteorEntries.map((entry, index) => (
          <mesh
            key={`meteor-${index}`}
            ref={(node) => {
              meteorMeshRefs.current[index] = node;
            }}
            geometry={meteorGeometry}
            material={entry.material}
            frustumCulled={false}
            renderOrder={-5}
          />
        ))}
      </group>

      <mesh
        geometry={ribbonOne}
        material={auroraMaterials[0]}
        frustumCulled={false}
        renderOrder={-4}
      />

      <mesh
        geometry={ribbonTwo}
        material={auroraMaterials[1]}
        frustumCulled={false}
        renderOrder={-4}
      />

      <mesh
        geometry={ribbonThree}
        material={auroraMaterials[2]}
        frustumCulled={false}
        renderOrder={-4}
      />
    </group>
  );
}
