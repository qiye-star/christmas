/**
 * 天空穹顶 + 双极光绸带 + 背景繁星（spec §2.1 / §2.2 视觉氛围）。
 *
 * 极光完全由 Shader 生成：柔和边缘、流动光带与细密射线，
 * 颜色随 uAtmosphereMix 在薄荷绿 / 薰衣草紫与香槟金 / 玫瑰粉之间过渡。
 */

import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { createDampedPalette, dampPalette } from './palette';

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uAuroraPrimary;
  varying vec3 vDirection;

  void main() {
    float up = clamp(vDirection.y, 0.0, 1.0);
    float gradient = pow(up, 0.55);
    vec3 color = mix(uSkyHorizon, uSkyTop, gradient);

    float horizonGlow = pow(1.0 - abs(vDirection.y), 8.0);
    color += uAuroraPrimary * horizonGlow * 0.22;

    float belowHorizon = smoothstep(0.0, -0.32, vDirection.y);
    color = mix(color, uSkyTop * 0.55, belowHorizon * 0.85);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const AURORA_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const AURORA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uMix;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying vec2 vUv;

  void main() {
    float across = vUv.y;
    float edge = smoothstep(0.0, 0.3, across) * smoothstep(1.0, 0.7, across);
    float lengthFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);

    float flow = 0.55 + 0.45 * sin(vUv.x * 12.0 + uTime * 0.55 + across * 4.2);
    float drift = 0.5 + 0.5 * sin(vUv.x * 5.0 - uTime * 0.32 + 1.7);
    float rays = pow(
      0.5 + 0.5 * sin(vUv.x * 74.0 + uTime * 0.85 + across * 9.0),
      4.0
    );

    float vertical = smoothstep(0.08, 0.9, across);
    vec3 color = mix(
      uPrimary,
      uSecondary,
      clamp(vertical * 0.72 + drift * 0.28, 0.0, 1.0)
    );
    color = mix(color, uPrimary * 1.15, rays * 0.35);

    float alpha = edge * lengthFade * (0.13 + 0.19 * flow + 0.2 * rays);
    alpha *= 0.72 + 0.28 * uMix;
    gl_FragColor = vec4(color * (0.75 + 0.55 * rays), alpha);
    #include <colorspace_fragment>
  }
`;

const STAR_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aSize;
  varying float vTwinkle;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (120.0 / max(0.1, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
    vTwinkle = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.4 + aPhase * 4.0));
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  uniform vec3 uStarColor;
  uniform vec3 uAccentColor;
  varying float vTwinkle;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered) * 2.0;
    if (distanceToCenter > 1.0) discard;
    float soft = smoothstep(1.0, 0.05, distanceToCenter);
    vec3 color = mix(uStarColor, uAccentColor, 0.25 + 0.35 * vTwinkle);
    gl_FragColor = vec4(color, soft * soft * vTwinkle * 0.9);
    #include <colorspace_fragment>
  }
`;

function createSkyGeometry(): THREE.SphereGeometry {
  return new THREE.SphereGeometry(88, 40, 24);
}

function createRibbonGeometry(
  radius: number,
  baseHeight: number,
  width: number,
  angleStart: number,
  angleEnd: number,
  phase: number,
): THREE.BufferGeometry {
  const along = 64;
  const across = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= along; i += 1) {
    const u = i / along;
    const theta = THREE.MathUtils.lerp(angleStart, angleEnd, u);
    const arcRadius = radius + Math.sin(u * 4.4 + phase) * 1.7;
    const centerHeight =
      baseHeight + Math.sin(u * Math.PI) * 2.8 + Math.sin(u * 7.0 + phase) * 0.8;
    const ribbonWidth = width * (0.68 + 0.32 * Math.sin(u * Math.PI));

    for (let j = 0; j <= across; j += 1) {
      const v = j / across;
      const vertical = (v - 0.5) * ribbonWidth;
      const y =
        centerHeight +
        vertical +
        Math.sin(u * 4.0 + v * 2.8 + phase) * 1.05;
      const radialOffset = Math.cos(theta) * (v - 0.5) * 1.6;
      const x = Math.sin(theta) * arcRadius + Math.sin(theta) * radialOffset;
      const z = -Math.cos(theta) * arcRadius + Math.cos(theta) * radialOffset;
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

  const count = 780;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    const theta = random() * Math.PI * 2;
    const y = 0.06 + random() * 0.94;
    const horizontal = Math.sqrt(Math.max(0, 1 - y * y));
    const radius = 62 + random() * 16;
    positions[index * 3] = Math.cos(theta) * horizontal * radius;
    positions[index * 3 + 1] = y * radius;
    positions[index * 3 + 2] = Math.sin(theta) * horizontal * radius;
    phases[index] = random() * Math.PI * 2;
    sizes[index] = 0.6 + random() * 1.8;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  return geometry;
}

export default function AuroraSky() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const palette = useMemo(createDampedPalette, []);
  const skyGeometry = useMemo(createSkyGeometry, []);
  const ribbonOne = useMemo(
    () => createRibbonGeometry(42, 5.4, 13, -1.05, 1.05, 0.4),
    [],
  );
  const ribbonTwo = useMemo(
    () => createRibbonGeometry(53, 22, 10, -0.72, 0.78, 2.1),
    [],
  );
  const starGeometry = useMemo(createStarField, []);

  const skyUniforms = useMemo(
    () => ({
      uSkyTop: { value: new THREE.Color('#090E23') },
      uSkyHorizon: { value: new THREE.Color('#161D42') },
      uAuroraPrimary: { value: new THREE.Color('#4FFFB0') },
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

  const auroraUniformsOne = useMemo(
    () => ({
      uTime: { value: 0 },
      uMix: { value: 0 },
      uPrimary: { value: new THREE.Color('#4FFFB0') },
      uSecondary: { value: new THREE.Color('#B388FF') },
    }),
    [],
  );

  const auroraUniformsTwo = useMemo(
    () => ({
      uTime: { value: 0 },
      uMix: { value: 0 },
      uPrimary: { value: new THREE.Color('#4FFFB0') },
      uSecondary: { value: new THREE.Color('#B388FF') },
    }),
    [],
  );

  const auroraMaterialOne = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: auroraUniformsOne,
        vertexShader: AURORA_VERTEX,
        fragmentShader: AURORA_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      }),
    [auroraUniformsOne],
  );

  const auroraMaterialTwo = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: auroraUniformsTwo,
        vertexShader: AURORA_VERTEX,
        fragmentShader: AURORA_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      }),
    [auroraUniformsTwo],
  );

  const starUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uStarColor: { value: new THREE.Color('#EAF3FF') },
      uAccentColor: { value: new THREE.Color('#4FFFB0') },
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

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const mix = dampPalette(palette, atmosphereMode, Math.min(delta, 0.08), 1.4);

    (skyUniforms.uSkyTop.value as THREE.Color).copy(palette.skyTop);
    (skyUniforms.uSkyHorizon.value as THREE.Color).copy(palette.skyHorizon);
    (skyUniforms.uAuroraPrimary.value as THREE.Color).copy(palette.auroraPrimary);

    for (const uniforms of [auroraUniformsOne, auroraUniformsTwo]) {
      uniforms.uTime.value = elapsed;
      uniforms.uMix.value = mix;
      (uniforms.uPrimary.value as THREE.Color).copy(palette.auroraPrimary);
      (uniforms.uSecondary.value as THREE.Color).copy(palette.auroraSecondary);
    }

    starUniforms.uTime.value = elapsed;
    (starUniforms.uAccentColor.value as THREE.Color).copy(palette.auroraPrimary);
  });

  return (
    <group>
      <mesh
        geometry={skyGeometry}
        material={skyMaterial}
        frustumCulled={false}
        renderOrder={-10}
      />

      <mesh
        geometry={ribbonOne}
        material={auroraMaterialOne}
        frustumCulled={false}
        renderOrder={-4}
      />

      <mesh
        geometry={ribbonTwo}
        material={auroraMaterialTwo}
        frustumCulled={false}
        renderOrder={-4}
      />

      <points
        geometry={starGeometry}
        material={starMaterial}
        frustumCulled={false}
        renderOrder={-6}
      />
    </group>
  );
}
