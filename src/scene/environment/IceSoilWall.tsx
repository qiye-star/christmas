/**
 * 冰岩地质分层侧壁（spec §2.3）：沿圆角方形边界从海床延伸到底盖 y = -4.8。
 *
 * 层理由浅到深依次为：
 * 「表层积雪 → 冰蓝冻土 → 闪耀星砂矿脉 → 深海玄武岩层理」，
 * 边界用 fbm 噪声扭曲，避免出现机械的水平色带。
 */

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BLOCK_BOTTOM, createCurtainGeometry, terrainHeightAt } from './seabedField';
import { useIslandStore } from '../../state/useIslandStore';

const VERTEX = /* glsl */ `
  attribute float aTerrainY;
  attribute float aColumn;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vTerrainY;
  varying float vColumn;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vTerrainY = aTerrainY;
    vColumn = aColumn;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uAtmosphereMix;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vTerrainY;
  varying float vColumn;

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

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int index = 0; index < 4; index++) {
      value += amplitude * noise2(p);
      p = p * 2.03 + 11.7;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    float depth = vTerrainY - vWorldPos.y;
    vec2 q = vWorldPos.xz;
    float warp =
      (fbm(q * 0.42 + 3.2) - 0.5) * 0.55 +
      (fbm(q * 1.35 - 7.1) - 0.5) * 0.18;
    float layerNoise = fbm(q * 0.24 + 11.0);
    float dip = q.x * 0.04 - q.y * 0.028;
    float dd = depth + warp + (layerNoise - 0.5) * 0.36 + dip;

    vec3 snow = vec3(0.86, 0.93, 0.98);
    vec3 frozenSoil = vec3(0.36, 0.60, 0.74);
    vec3 iceBlue = vec3(0.20, 0.43, 0.64);
    vec3 starSand = vec3(0.92, 0.74, 0.34);
    vec3 basalt = vec3(0.075, 0.10, 0.17);

    vec3 color = snow;
    color = mix(color, frozenSoil, smoothstep(0.12, 0.38, dd));
    color = mix(color, iceBlue, smoothstep(0.44, 0.95, dd));
    color = mix(color, iceBlue * 0.72, smoothstep(1.15, 1.85, dd));

    // 星砂矿脉：两条被噪声扭曲的浅金色层理
    float veinA = smoothstep(0.055, 0.0, abs(dd - 0.86 - warp * 0.25));
    float veinB = smoothstep(0.04, 0.0, abs(dd - 1.62 + warp * 0.18));
    float vein = max(veinA, veinB) * (0.45 + 0.55 * fbm(q * 2.4 + dd));
    color = mix(color, starSand, vein * 0.72);

    // 深海玄武岩层理
    float rockBedding = smoothstep(0.72, 1.0, sin((vWorldPos.y + warp * 0.3) * 15.0) * 0.5 + 0.5);
    float deepRock = smoothstep(1.75, 2.45, dd);
    color = mix(color, basalt, deepRock * (0.72 + 0.28 * rockBedding));
    color *= 1.0 - rockBedding * deepRock * 0.18;

    // 冰晶颗粒与金色星砂闪点
    float grain = hash21(floor(q * 68.0) + floor(vWorldPos.y * 68.0));
    color *= 0.92 + grain * 0.16;
    float sparkle = step(0.965, hash21(floor(q * 42.0) + floor(vWorldPos.y * 42.0)));
    float twinkle = 0.4 + 0.6 * sin(uTime * 1.8 + q.x * 3.1 + vWorldPos.y * 5.2);
    color += starSand * sparkle * twinkle * (0.24 + uAtmosphereMix * 0.12);

    // 贴近水线的一圈积雪披檐
    float snowLip = 1.0 - smoothstep(0.02, 0.34, dd);
    color = mix(color, snow, snowLip * 0.9);

    vec3 N = normalize(vNormalW);
    float lambert = 0.62 + 0.38 * max(dot(N, normalize(uSunDir)), 0.0);
    color *= lambert;

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function IceSoilWall() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const geometry = useMemo(
    () =>
      createCurtainGeometry({
        rows: 12,
        inset: 0.012,
        top: (x, z) => terrainHeightAt(x, z) + 0.03,
        bottom: () => BLOCK_BOTTOM,
      }),
    [],
  );

  const uniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(0.42, 0.78, 0.46).normalize() },
      uTime: { value: 0 },
      uAtmosphereMix: { value: 0 },
    }),
    [],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: THREE.DoubleSide,
        toneMapped: true,
      }),
    [uniforms],
  );

  const mixRef = useRef(0);

  useFrame((state, delta) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    mixRef.current = THREE.MathUtils.damp(
      mixRef.current,
      atmosphereMode === 'newyear' ? 1 : 0,
      1.5,
      Math.min(delta, 0.08),
    );
    uniforms.uAtmosphereMix.value = mixRef.current;
  });

  return <mesh geometry={geometry} material={material} frustumCulled={false} />;
}
