/**
 * 1,000 颗柔和 Bokeh 飘雪（spec §2.4 粒子预算）。
 *
 * 片元着色器用径向软衰减绘制圆形光斑，杜绝生硬方块；
 * 跨年模式通过 uAtmosphereMix 混入暖金星尘。
 */

import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { createDampedPalette, dampPalette } from './palette';

const COOL_SNOW = new THREE.Color('#F4FAFF');

const SNOW_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aSize;
  attribute float aSpeed;
  attribute float aGold;
  varying float vGlow;
  varying float vGold;

  void main() {
    vec3 p = position;
    p.y = mod(position.y - uTime * aSpeed, 26.0);
    p.x += sin(uTime * 0.26 + aPhase) * 0.85;
    p.z += cos(uTime * 0.22 + aPhase * 1.37) * 0.75;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * (165.0 / max(0.1, -mvPosition.z)), 1.0, 22.0);
    gl_Position = projectionMatrix * mvPosition;
    vGlow = 0.55 + 0.45 * sin(uTime * 1.15 + aPhase * 2.7);
    vGold = aGold;
  }
`;

const SNOW_FRAGMENT = /* glsl */ `
  uniform float uMix;
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;
  varying float vGlow;
  varying float vGold;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered) * 2.0;
    if (distanceToCenter > 1.0) discard;

    float soft = smoothstep(1.0, 0.0, distanceToCenter);
    float bokehRim =
      smoothstep(0.98, 0.72, distanceToCenter) *
      smoothstep(0.48, 0.86, distanceToCenter);

    vec3 color = mix(uCoolColor, uWarmColor, clamp(uMix * (0.3 + 0.7 * vGold), 0.0, 1.0));
    float alpha = soft * soft * (0.27 + 0.36 * vGlow) + bokehRim * 0.1 * uMix;
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

export default function SnowParticles() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const palette = useMemo(createDampedPalette, []);

  const geometry = useMemo(() => {
    let seed = 20261224;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };

    const count = 1000;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const gold = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (random() - 0.5) * 44;
      positions[index * 3 + 1] = random() * 26;
      positions[index * 3 + 2] = (random() - 0.5) * 44;
      phases[index] = random() * Math.PI * 2;
      sizes[index] = 2.1 + random() * 3.6;
      speeds[index] = 0.5 + random() * 1.1;
      gold[index] = random() > 0.76 ? 1 : 0;
    }

    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    buffer.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    buffer.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    buffer.setAttribute('aGold', new THREE.BufferAttribute(gold, 1));
    return buffer;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uMix: { value: 0 },
      uCoolColor: { value: new THREE.Color('#DCEBFF') },
      uWarmColor: { value: new THREE.Color('#FFD875') },
    }),
    [],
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

  useFrame((state, delta) => {
    const mix = dampPalette(palette, atmosphereMode, Math.min(delta, 0.08), 1.5);
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uMix.value = mix;
    (uniforms.uCoolColor.value as THREE.Color).copy(palette.skyTop).lerp(COOL_SNOW, 0.72);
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
