/**
 * 真·立体果冻海（spec §2.2）。
 *
 * 复刻 `nano-sun99/island-jelly` 的立体水盒结构：
 * - 顶面 `NearSea`：地形高度图驱动水深色与透明度（0.10 → 0.44，菲涅尔到 0.85），
 *   五次方菲涅尔天空反射、260 次方锐利高光、岸线泡沫与点击波纹；
 * - 侧面 `WaterWall`：沿圆角方形边界贴合海床的半透明水柱切面；
 * - 上下 `BlockRim` / `BlockBottomRim`：clearcoat 玻璃亮边；
 * - `Caustics`：复制地形网格抬高 0.025 的 AdditiveBlending 动态焦散；
 * - `UnderwaterLife`：冰晶珊瑚、海藻、气泡与环绕游动的发光光鱼。
 */

import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { createDampedPalette, dampPalette } from './palette';
import { seaRippleSignal, triggerSeaRipple } from './seaRipple';
import {
  BLOCK_BOTTOM,
  BLOCK_RADIUS,
  BLOCK_SIZE,
  TERRAIN_SAMPLE_GLSL,
  WATER_LEVEL,
  blockSDF,
  createCausticGeometry,
  createCurtainGeometry,
  createSeabedTerrainGeometry,
  createTerrainTexture,
  createTerrainUniforms,
  terrainHeightAt,
} from './seabedField';
import UnderwaterLife from './UnderwaterLife';

const SURFACE_SEGMENTS = 96;
const WHITE = new THREE.Color('#FFFFFF');

function createWaterSurfaceGeometry(): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(
    BLOCK_SIZE,
    BLOCK_SIZE,
    SURFACE_SEGMENTS,
    SURFACE_SEGMENTS,
  );
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function createWaterWallGeometry(): THREE.BufferGeometry {
  return createCurtainGeometry({
    rows: 12,
    inset: 0.018,
    top: () => WATER_LEVEL + 0.015,
    bottom: (x, z) => terrainHeightAt(x, z) - 0.02,
  });
}

/* ------------------------------------------------------------------ */
/* 圆角玻璃亮边                                                        */
/* ------------------------------------------------------------------ */

function appendRoundedRect(path: THREE.Shape | THREE.Path, size: number, radius: number): void {
  const half = size / 2;
  const x = -half;
  const y = -half;
  path.moveTo(x + radius, y);
  path.lineTo(x + size - radius, y);
  path.quadraticCurveTo(x + size, y, x + size, y + radius);
  path.lineTo(x + size, y + size - radius);
  path.quadraticCurveTo(x + size, y + size, x + size - radius, y + size);
  path.lineTo(x + radius, y + size);
  path.quadraticCurveTo(x, y + size, x, y + size - radius);
  path.lineTo(x, y + radius);
  path.quadraticCurveTo(x, y, x + radius, y);
}

function createBlockRimGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  appendRoundedRect(shape, BLOCK_SIZE, BLOCK_RADIUS);
  const hole = new THREE.Path();
  appendRoundedRect(hole, BLOCK_SIZE - 0.16, BLOCK_RADIUS - 0.08);
  shape.holes.push(hole);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 1,
    curveSegments: 32,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/* ------------------------------------------------------------------ */
/* Shader                                                              */
/* ------------------------------------------------------------------ */

const WATER_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform vec2 uRippleOrigin;
  uniform float uRippleTime;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec2 vXz;
  varying float vHeight;
  varying float vCrest;

  float swell(vec2 p, vec2 dir, float frequency, float speed, float amplitude, inout vec2 gradient) {
    float phase = dot(p, dir) * frequency + uTime * speed;
    float sine = sin(phase) * 0.5 + 0.5;
    float height = amplitude * sine * sine;
    float slope = amplitude * sine * cos(phase) * frequency;
    gradient += dir * slope;
    return height;
  }

  void main() {
    vec2 p = position.xz;
    vec2 gradient = vec2(0.0);
    float height = 0.0;

    height += swell(p, normalize(vec2(1.0, 0.34)), 0.34, 0.9, 0.045, gradient);
    height += swell(p, normalize(vec2(-0.42, 1.0)), 0.58, 1.25, 0.028, gradient);
    height += swell(p, normalize(vec2(0.8, -0.7)), 1.35, 1.8, 0.012, gradient);

    float elapsed = uTime - uRippleTime;
    if (elapsed > 0.0 && elapsed < 6.0) {
      vec2 delta = p - uRippleOrigin;
      float distanceToOrigin = length(delta) + 0.0001;
      float phase = distanceToOrigin * 2.8 - elapsed * 5.4;
      float envelope =
        exp(-elapsed * 0.85) *
        exp(-distanceToOrigin * 0.10) *
        smoothstep(0.0, 0.5, elapsed);
      height += 0.075 * sin(phase) * envelope;
      float slope = 0.075 * (2.8 * cos(phase) - 0.10 * sin(phase)) * envelope;
      gradient += (delta / distanceToOrigin) * slope;
    }

    vec3 displaced = vec3(position.x, position.y + height, position.z);
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPosition.xyz;
    vXz = p;
    vHeight = height;
    vCrest = smoothstep(0.028, 0.075, height);
    vNormalW = normalize(vec3(-gradient.x, 1.0, -gradient.y));
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAtmosphereMix;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSssColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uLightDir;
  uniform vec2 uRippleOrigin;
  uniform float uRippleTime;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec2 vXz;
  varying float vHeight;
  varying float vCrest;

  ${TERRAIN_SAMPLE_GLSL}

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
    vec2 p = vWorldPos.xz;
    float border = sdRoundBox(p, vec2(uBlockHalf), uBlockRadius);
    if (border > 0.0) discard;
    float blockEdge = smoothstep(0.0, -0.03, border);

    float groundY = sampleTerrain(p);
    float depth = max(0.0, uWaterLevel - groundY);
    float land = 1.0 - smoothstep(uWaterLevel - 0.03, uWaterLevel + 0.02, groundY);
    if (land < 0.01) discard;

    vec3 detail = vec3(
      sin(p.x * 2.5 + uTime * 1.35) * 0.045
        + sin(p.y * 3.3 - uTime * 1.1 + p.x * 0.9) * 0.024,
      0.0,
      cos(p.y * 2.8 - uTime * 1.2) * 0.045
        + cos(p.x * 3.7 + uTime * 0.9 + p.y * 0.7) * 0.022
    );
    float fine =
      sin(p.x * 7.4 + p.y * 5.4 - uTime * 2.2) * 0.011 +
      sin(p.x * 8.8 - p.y * 6.8 + uTime * 1.9) * 0.007;
    detail.x += fine;
    detail.z += fine * 0.8;
    detail.x += (noise2(p * 3.0 + vec2(uTime * 0.2, -uTime * 0.15)) - 0.5) * 0.05;
    detail.z += (noise2(p * 3.0 + vec2(7.1, 2.3) + vec2(-uTime * 0.17, uTime * 0.19)) - 0.5) * 0.05;

    vec3 N = normalize(vNormalW + detail);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = max(dot(N, V), 0.0);
    float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

    vec3 R = reflect(-V, N);
    vec3 skyRef = mix(uSkyHorizon, uSkyTop, smoothstep(-0.02, 0.72, R.y));
    vec3 L = normalize(uLightDir);
    float sunGlow = pow(max(dot(R, L), 0.0), 220.0);
    skyRef += uSunColor * sunGlow * 0.9;
    skyRef += uSunColor * pow(max(dot(R, L), 0.0), 22.0) * 0.14;
    skyRef += mix(uShallowColor, uFoamColor, 0.4) * pow(1.0 - abs(R.y), 6.0) * 0.2;

    float dt = smoothstep(0.0, 2.9, depth);
    vec3 color = mix(uShallowColor, uDeepColor, dt);
    color = mix(color, uSssColor, (1.0 - smoothstep(0.0, 0.5, depth)) * 0.22);
    color = mix(color, skyRef, clamp(F * 0.68 + 0.04, 0.0, 0.84));

    vec3 H = normalize(L + V);
    float specular =
      pow(max(dot(N, H), 0.0), 260.0) * 2.4 +
      pow(max(dot(N, H), 0.0), 30.0) * 0.08 +
      pow(max(dot(N, H), 0.0), 12.0) * 0.05;
    color += uSunColor * specular;

    float shoreBand = 1.0 - smoothstep(0.02, 0.24, depth);
    float foamNoise = noise2(p * 8.2 + vec2(uTime * 0.18, -uTime * 0.12));
    float foam = shoreBand * smoothstep(0.56, 0.82, foamNoise) * 0.72;
    float crest = smoothstep(0.04, 0.09, vHeight);
    foam += crest * smoothstep(0.42, 0.8, noise2(p * 10.5 + uTime * 0.25)) * 0.36;
    foam = clamp(foam, 0.0, 1.0);
    color = mix(color, uFoamColor, foam * (0.34 + uAtmosphereMix * 0.06));

    float rippleGlow = 0.0;
    float rippleElapsed = uTime - uRippleTime;
    if (rippleElapsed > 0.0 && rippleElapsed < 6.0) {
      float ringDistance = distance(p, uRippleOrigin);
      float ring = sin(ringDistance * 2.8 - rippleElapsed * 5.4);
      rippleGlow =
        smoothstep(0.5, 1.0, ring) *
        exp(-rippleElapsed * 0.7) *
        exp(-ringDistance * 0.06);
    }
    color += mix(uShallowColor, uFoamColor, 0.5) * rippleGlow * 0.5;

    float blockFoam = smoothstep(-0.12, 0.0, border);
    color = mix(color, uFoamColor, blockFoam * 0.08);

    float alpha = mix(0.10, 0.44, smoothstep(0.0, 2.8, depth));
    alpha = mix(alpha, 0.85, F * 0.62);
    alpha = mix(alpha, 0.92, foam * 0.35);
    alpha = clamp(alpha, 0.10, 0.92);

    gl_FragColor = vec4(color, alpha * blockEdge * land);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WALL_VERTEX = /* glsl */ `
  attribute float aColumn;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vColumn;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vColumn = aColumn;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WALL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uWaterLevel;
  uniform float uAtmosphereMix;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSssColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkyTop;

  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vColumn;

  void main() {
    if (vWorldPos.y > uWaterLevel) discard;

    float columnMix = smoothstep(0.18, 2.9, vColumn);
    float depthRatio = clamp((uWaterLevel - vWorldPos.y) / max(vColumn, 0.01), 0.0, 1.0);
    vec3 color = mix(uShallowColor, uSssColor, 0.22 + depthRatio * 0.18);
    color = mix(color, uDeepColor, smoothstep(0.24, 1.0, depthRatio) * 0.85);
    color = mix(uShallowColor, color, 0.32 + columnMix * 0.6);

    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - abs(dot(N, V)), 3.0);
    color = mix(color, uSkyTop, fresnel * 0.2);

    float shimmer =
      0.5 + 0.5 * sin(vWorldPos.y * 19.0 + uTime * 1.2 + vWorldPos.x * 0.7);
    color += mix(uShallowColor, uFoamColor, 0.4) * pow(shimmer, 9.0) * 0.08;

    float alpha = mix(0.10, 0.30, columnMix) * mix(0.85, 1.15, depthRatio);
    alpha = mix(alpha, alpha + 0.13, fresnel);
    alpha = mix(alpha, alpha + 0.08, uAtmosphereMix * 0.3);
    gl_FragColor = vec4(color, clamp(alpha, 0.08, 0.58));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const CAUSTIC_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vGroundY;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vGroundY = position.y - 0.025;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const CAUSTIC_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAtmosphereMix;
  uniform float uWaterLevel;
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;

  varying vec3 vWorldPos;
  varying float vGroundY;

  float caustic(vec2 p, float t) {
    vec2 q = p;
    q.x += sin(q.y * 1.6 + t * 0.55) * 0.35;
    q.y += cos(q.x * 1.25 - t * 0.45) * 0.35;
    float a = sin(q.x * 2.4 + t * 0.8) + sin(q.y * 2.8 - t * 0.7);
    float b = sin((q.x + q.y) * 2.0 + t * 0.65) + sin((q.x - q.y) * 2.2 - t * 0.55);
    float v = abs(a) + abs(b);
    return pow(max(0.0, 1.0 - v * 0.33), 4.0);
  }

  void main() {
    float depth = uWaterLevel - vGroundY;
    if (depth < 0.01) discard;
    float c = caustic(vWorldPos.xz * 3.0, uTime * 0.3);
    float fade = smoothstep(0.0, 0.18, depth) * (1.0 - smoothstep(2.6, 3.6, depth));
    vec3 color = mix(uCoolColor, uWarmColor, uAtmosphereMix * 0.5);
    gl_FragColor = vec4(color * c * fade * 0.13, 1.0);
    #include <colorspace_fragment>
  }
`;

/* ------------------------------------------------------------------ */
/* 组件                                                                */
/* ------------------------------------------------------------------ */

export default function JellySea() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const palette = useMemo(createDampedPalette, []);

  const terrainTexture = useMemo(createTerrainTexture, []);
  const terrainGeometry = useMemo(createSeabedTerrainGeometry, []);
  const causticGeometry = useMemo(
    () => createCausticGeometry(terrainGeometry),
    [terrainGeometry],
  );
  const surfaceGeometry = useMemo(createWaterSurfaceGeometry, []);
  const wallGeometry = useMemo(createWaterWallGeometry, []);
  const rimGeometry = useMemo(createBlockRimGeometry, []);

  const surfaceUniforms = useMemo(() => {
    return {
      ...createTerrainUniforms(terrainTexture),
      uTime: { value: 0 },
      uAtmosphereMix: { value: 0 },
      uDeepColor: { value: new THREE.Color() },
      uShallowColor: { value: new THREE.Color() },
      uSssColor: { value: new THREE.Color() },
      uFoamColor: { value: new THREE.Color() },
      uSkyTop: { value: new THREE.Color() },
      uSkyHorizon: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uLightDir: { value: new THREE.Vector3(0.42, 0.78, 0.46).normalize() },
      uRippleOrigin: { value: new THREE.Vector2(8.4, -0.8) },
      uRippleTime: { value: -1000 },
    };
  }, [terrainTexture]);

  const wallUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uWaterLevel: { value: WATER_LEVEL },
      uAtmosphereMix: { value: 0 },
      uDeepColor: { value: new THREE.Color() },
      uShallowColor: { value: new THREE.Color() },
      uSssColor: { value: new THREE.Color() },
      uFoamColor: { value: new THREE.Color() },
      uSkyTop: { value: new THREE.Color() },
    }),
    [],
  );

  const causticUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAtmosphereMix: { value: 0 },
      uWaterLevel: { value: WATER_LEVEL },
      uCoolColor: { value: new THREE.Color('#9EFFEB') },
      uWarmColor: { value: new THREE.Color('#FFD875') },
    }),
    [],
  );

  const surfaceMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: surfaceUniforms,
        vertexShader: WATER_VERTEX,
        fragmentShader: WATER_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      }),
    [surfaceUniforms],
  );

  const wallMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: wallUniforms,
        vertexShader: WALL_VERTEX,
        fragmentShader: WALL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      }),
    [wallUniforms],
  );

  const causticMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: causticUniforms,
        vertexShader: CAUSTIC_VERTEX,
        fragmentShader: CAUSTIC_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [causticUniforms],
  );

  const rimMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#DDF8F2',
        roughness: 0.16,
        metalness: 0,
        transparent: true,
        opacity: 0.62,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.15,
        depthWrite: false,
      }),
    [],
  );

  const bottomRimMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#8FE4D8',
        roughness: 0.18,
        metalness: 0,
        transparent: true,
        opacity: 0.46,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.05,
        depthWrite: false,
      }),
    [],
  );

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);
    const mix = dampPalette(palette, atmosphereMode, safeDelta, 1.55);
    const ripple = seaRippleSignal.current;

    surfaceUniforms.uTime.value = elapsed;
    surfaceUniforms.uAtmosphereMix.value = mix;
    (surfaceUniforms.uDeepColor.value as THREE.Color).copy(palette.jellyDeep);
    (surfaceUniforms.uShallowColor.value as THREE.Color).copy(palette.jellyShallow);
    (surfaceUniforms.uSssColor.value as THREE.Color).copy(palette.jellySss);
    (surfaceUniforms.uFoamColor.value as THREE.Color).copy(palette.foam);
    (surfaceUniforms.uSkyTop.value as THREE.Color).copy(palette.skyTop);
    (surfaceUniforms.uSkyHorizon.value as THREE.Color).copy(palette.skyHorizon);
    (surfaceUniforms.uSunColor.value as THREE.Color).copy(palette.warmAccent);
    (surfaceUniforms.uRippleOrigin.value as THREE.Vector2).set(ripple.x, ripple.z);
    surfaceUniforms.uRippleTime.value = ripple.time;

    wallUniforms.uTime.value = elapsed;
    wallUniforms.uAtmosphereMix.value = mix;
    (wallUniforms.uDeepColor.value as THREE.Color).copy(palette.jellyDeep);
    (wallUniforms.uShallowColor.value as THREE.Color).copy(palette.jellyShallow);
    (wallUniforms.uSssColor.value as THREE.Color).copy(palette.jellySss);
    (wallUniforms.uFoamColor.value as THREE.Color).copy(palette.foam);
    (wallUniforms.uSkyTop.value as THREE.Color).copy(palette.skyTop);

    causticUniforms.uTime.value = elapsed;
    causticUniforms.uAtmosphereMix.value = mix;
    (causticUniforms.uCoolColor.value as THREE.Color).copy(palette.jellySss);
    (causticUniforms.uWarmColor.value as THREE.Color).copy(palette.warmAccent);

    rimMaterial.color.copy(palette.foam).lerp(WHITE, 0.35);
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const { x, z } = event.point;
    if (blockSDF(x, z) > 0) {
      return;
    }
    if (terrainHeightAt(x, z) > WATER_LEVEL - 0.02) {
      return;
    }
    const elapsed = surfaceUniforms.uTime.value as number;
    triggerSeaRipple(x, z, elapsed);
  };

  return (
    <group>
      <mesh
        geometry={causticGeometry}
        material={causticMaterial}
        renderOrder={1}
        frustumCulled={false}
      />

      <UnderwaterLife />

      <mesh
        geometry={surfaceGeometry}
        material={surfaceMaterial}
        position={[0, WATER_LEVEL, 0]}
        renderOrder={4}
        onClick={handleClick}
      />

      <mesh
        geometry={wallGeometry}
        material={wallMaterial}
        renderOrder={3}
        frustumCulled={false}
      />

      <mesh
        geometry={rimGeometry}
        material={rimMaterial}
        position={[0, WATER_LEVEL - 0.03, 0]}
        renderOrder={5}
      />
      <mesh
        geometry={rimGeometry}
        material={bottomRimMaterial}
        position={[0, BLOCK_BOTTOM, 0]}
        renderOrder={5}
      />
    </group>
  );
}
