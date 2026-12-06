/**
 * 果冻海（spec §2.2）。
 *
 * - 半径 18、厚度 2.4 的立体水盆，顶面 124 × 40 高细分圆盘；
 * - 双层指数正弦 / Gerstner 风格波浪 + 解析法线；
 * - 菲涅尔边缘高光、背光 SSS 荧光波峰、近岛浅水提亮与浪花环；
 * - uRippleOrigin / uRippleTime 支持点击海面与旅人靠岸涟漪；
 * - uAtmosphereMix 在圣诞冰青与跨年粉金之间平滑过渡；
 * - 水下发光星砂粒子体现果冻体积感。
 */

import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useIslandStore } from '../../state/useIslandStore';
import { createDampedPalette, dampPalette } from './palette';
import { seaRippleSignal, triggerSeaRipple } from './seaRipple';

const WATER_RADIUS = 18;
const ANGULAR_SEGMENTS = 124;
const RADIAL_RINGS = 40;

/** uIslandCenters 的 vec3 约定为 (x, z, radius)。 */
const ISLAND_CENTERS = [
  new THREE.Vector3(4.0, 3.8, 6.2),
  new THREE.Vector3(0, -0.9, 4.3),
  new THREE.Vector3(-8.5, -1.8, 3.3),
  new THREE.Vector3(0, -11.6, 3.7),
];

function createJellySurfaceGeometry(): THREE.BufferGeometry {
  const positions: number[] = [0, 0, 0];
  const indices: number[] = [];

  for (let ring = 1; ring <= RADIAL_RINGS; ring += 1) {
    const radius = (ring / RADIAL_RINGS) * WATER_RADIUS;
    for (let seg = 0; seg < ANGULAR_SEGMENTS; seg += 1) {
      const angle = (seg / ANGULAR_SEGMENTS) * Math.PI * 2;
      positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    }
  }

  const ringStart = (ring: number) => 1 + (ring - 1) * ANGULAR_SEGMENTS;

  for (let seg = 0; seg < ANGULAR_SEGMENTS; seg += 1) {
    const a = ringStart(1) + seg;
    const b = ringStart(1) + ((seg + 1) % ANGULAR_SEGMENTS);
    indices.push(0, b, a);
  }

  for (let ring = 1; ring < RADIAL_RINGS; ring += 1) {
    const inner = ringStart(ring);
    const outer = ringStart(ring + 1);
    for (let seg = 0; seg < ANGULAR_SEGMENTS; seg += 1) {
      const next = (seg + 1) % ANGULAR_SEGMENTS;
      const a = inner + seg;
      const b = inner + next;
      const c = outer + seg;
      const d = outer + next;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createJellyWallGeometry(): THREE.LatheGeometry {
  const profile = [
    new THREE.Vector2(WATER_RADIUS, 0.02),
    new THREE.Vector2(WATER_RADIUS + 0.26, -0.12),
    new THREE.Vector2(WATER_RADIUS + 0.4, -0.55),
    new THREE.Vector2(WATER_RADIUS + 0.22, -1.25),
    new THREE.Vector2(WATER_RADIUS - 0.15, -2.15),
    new THREE.Vector2(WATER_RADIUS - 0.3, -2.45),
  ];
  return new THREE.LatheGeometry(profile, 128);
}

interface StarSandBuffers {
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
}

function createStarSand(): StarSandBuffers {
  let seed = 20270101;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x1_0000_0000;
  };

  const count = 820;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const gold = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    const radius = Math.sqrt(random()) * (WATER_RADIUS - 1.1);
    const angle = random() * Math.PI * 2;
    positions[index * 3] = Math.cos(angle) * radius;
    positions[index * 3 + 1] = -0.2 - random() * 1.9;
    positions[index * 3 + 2] = Math.sin(angle) * radius;
    phases[index] = random() * Math.PI * 2;
    sizes[index] = 1.1 + random() * 2.6;
    gold[index] = random() > 0.82 ? 1 : 0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aGold', new THREE.BufferAttribute(gold, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMix: { value: 0 },
      uColorA: { value: new THREE.Color('#9EFFEB') },
      uColorB: { value: new THREE.Color('#FFE494') },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aPhase;
      attribute float aSize;
      attribute float aGold;
      varying float vTwinkle;
      varying float vGold;

      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.6 + aPhase) * 0.05;
        p.x += sin(uTime * 0.3 + aPhase * 1.7) * 0.05;
        p.z += cos(uTime * 0.26 + aPhase * 1.3) * 0.05;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * (86.0 / max(0.1, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
        vTwinkle = 0.42 + 0.58 * sin(uTime * 1.7 + aPhase * 3.1);
        vGold = aGold;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uMix;
      varying float vTwinkle;
      varying float vGold;

      void main() {
        vec2 centered = gl_PointCoord - 0.5;
        float distanceToCenter = length(centered) * 2.0;
        if (distanceToCenter > 1.0) discard;
        float soft = smoothstep(1.0, 0.08, distanceToCenter);
        vec3 cool = uColorA * (0.55 + 0.3 * vTwinkle);
        vec3 warm = mix(uColorB, vec3(1.0, 0.78, 0.4), vGold * 0.4);
        vec3 color = mix(cool, warm, clamp(uMix + vGold * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(color, soft * soft * (0.1 + 0.16 * vTwinkle));
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  return { geometry, material };
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uRippleOrigin;
  uniform float uRippleTime;

  varying vec3 vWorldPos;
  varying vec3 vNormalWorld;
  varying float vHeight;
  varying vec2 vXz;
  varying float vCrest;

  float swellWave(
    vec2 p,
    vec2 dir,
    float frequency,
    float speed,
    float amplitude,
    float time,
    out float slope
  ) {
    float phase = dot(p, dir) * frequency + time * speed;
    float sine = sin(phase) * 0.5 + 0.5;
    float height = amplitude * sine * sine;
    slope = amplitude * sine * cos(phase) * frequency;
    return height;
  }

  void main() {
    vec2 p = position.xz;
    vec2 graded = vec2(0.0);
    float height = 0.0;
    float slope = 0.0;

    vec2 dir1 = normalize(vec2(1.0, 0.36));
    height += swellWave(p, dir1, 0.42, 1.05, 0.105, uTime, slope);
    graded += dir1 * slope;

    vec2 dir2 = normalize(vec2(-0.45, 1.0));
    height += swellWave(p, dir2, 0.72, 1.45, 0.062, uTime, slope);
    graded += dir2 * slope;

    vec2 dir3 = normalize(vec2(0.8, -0.7));
    height += swellWave(p, dir3, 1.65, 2.1, 0.026, uTime, slope);
    graded += dir3 * slope;

    float ripple = 0.0;
    float elapsed = uTime - uRippleTime;
    if (elapsed > 0.0 && elapsed < 6.0) {
      vec2 delta = p - uRippleOrigin;
      float distanceToOrigin = length(delta) + 0.0001;
      float phase = distanceToOrigin * 2.65 - elapsed * 5.2;
      float envelope =
        exp(-elapsed * 0.85) *
        exp(-distanceToOrigin * 0.11) *
        smoothstep(0.0, 0.55, elapsed);
      ripple = 0.11 * sin(phase) * envelope;
      float slopeR = 0.11 * (2.65 * cos(phase) - 0.11 * sin(phase)) * envelope;
      graded += (delta / distanceToOrigin) * slopeR;
      height += ripple;
    }

    vec3 displaced = vec3(position.x, position.y + height, position.z);
    vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = worldPosition.xyz;
    vXz = p;
    vHeight = height;
    vCrest = smoothstep(0.03, 0.16, height);
    vNormalWorld = normalize(mat3(modelMatrix) * normalize(vec3(-graded.x, 1.0, -graded.y)));
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAtmosphereMix;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSssColor;
  uniform vec3 uFoamColor;
  uniform vec3 uLightDir;
  uniform vec3 uIslandCenters[4];
  uniform vec2 uRippleOrigin;
  uniform float uRippleTime;

  varying vec3 vWorldPos;
  varying vec3 vNormalWorld;
  varying float vHeight;
  varying vec2 vXz;
  varying float vCrest;

  void main() {
    vec3 normal = normalize(vNormalWorld);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);

    float minShore = 100.0;
    for (int index = 0; index < 4; index += 1) {
      vec2 center = uIslandCenters[index].xy;
      float radius = uIslandCenters[index].z;
      minShore = min(minShore, distance(vXz, center) - radius);
    }

    float shallow = smoothstep(2.5, -0.25, minShore);
    float foamRing =
      smoothstep(0.85, 0.0, minShore) *
      smoothstep(-0.9, 0.05, minShore);
    float foamPattern =
      0.5 +
      0.5 * sin(vXz.x * 3.2 + uTime * 1.35) * sin(vXz.y * 2.7 - uTime * 1.05 + 0.7);
    float shoreFoam = foamRing * smoothstep(0.22, 0.92, foamPattern) * 0.22;

    float crest = vCrest;
    float crestBreak =
      smoothstep(
        0.55,
        0.98,
        sin(vXz.x * 1.9 + vXz.y * 2.35 + uTime * 1.25) * 0.5 + 0.5
      );
    float waveFoam = crest * crestBreak * 0.12;

    vec3 base = mix(uDeepColor, uShallowColor, clamp(shallow * 0.5 + crest * 0.24, 0.0, 1.0));

    float backLight = pow(clamp(dot(viewDir, -uLightDir), 0.0, 1.0), 3.5);
    float sssMask = smoothstep(-0.03, 0.13, vHeight) * (0.35 + 0.65 * crest) * backLight;
    vec3 subsurface = uSssColor * sssMask * 0.9;
    vec3 foamTint = mix(uShallowColor, uFoamColor, 0.55);

    vec3 halfVector = normalize(uLightDir + viewDir);
    float specular = pow(max(dot(normal, halfVector), 0.0), 96.0) * 0.85;
    float glint = pow(max(dot(normal, halfVector), 0.0), 260.0) * 1.05;
    vec3 specularColor = mix(vec3(1.0), uFoamColor, 0.35 + uAtmosphereMix * 0.2);

    float rippleGlow = 0.0;
    float rippleElapsed = uTime - uRippleTime;
    if (rippleElapsed > 0.0 && rippleElapsed < 6.0) {
      float ringDistance = distance(vXz, uRippleOrigin);
      float ring = sin(ringDistance * 2.65 - rippleElapsed * 5.2);
      rippleGlow =
        smoothstep(0.55, 1.0, ring) *
        exp(-rippleElapsed * 0.7) *
        exp(-ringDistance * 0.07);
    }

    vec3 color = base + subsurface;
    color += specularColor * (specular + glint);
    color += foamTint * (shoreFoam + waveFoam + rippleGlow * 0.55);
    color += mix(uShallowColor, uFoamColor, 0.4) * fresnel * 0.34;

    float alpha = clamp(
      0.8 + fresnel * 0.07 + (shoreFoam + waveFoam) * 0.09,
      0.78,
      0.92
    );
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WALL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalWorld;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAtmosphereMix;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFoamColor;
  varying vec3 vWorldPos;
  varying vec3 vNormalWorld;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(normalize(vNormalWorld), viewDir), 0.0), 2.3);
    float depthMix = smoothstep(-2.45, 0.05, vWorldPos.y);
    vec3 color = mix(uDeepColor * 0.45, uShallowColor, depthMix * 0.66);
    color += uShallowColor * fresnel * 0.3;

    float shimmer =
      0.5 + 0.5 * sin(vWorldPos.y * 21.0 + uTime * 1.35 + vWorldPos.x * 0.8);
    color += mix(uShallowColor, uFoamColor, 0.42) * pow(shimmer, 9.0) * 0.09 * (0.35 + depthMix);

    float rimFoam =
      smoothstep(0.42, 0.0, abs(vWorldPos.y)) *
      (0.35 + 0.65 * (sin(vWorldPos.x * 2.4 + vWorldPos.z * 1.7 + uTime) * 0.5 + 0.5));
    color += uFoamColor * rimFoam * 0.1;

    float alpha = clamp(0.58 + fresnel * 0.24 + depthMix * 0.08, 0.54, 0.88);
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function JellySea() {
  const atmosphereMode = useIslandStore((state) => state.atmosphereMode);
  const palette = useMemo(createDampedPalette, []);
  const surfaceGeometry = useMemo(createJellySurfaceGeometry, []);
  const wallGeometry = useMemo(createJellyWallGeometry, []);
  const starSand = useMemo(createStarSand, []);
  const bottomGeometry = useMemo(() => {
    const geometry = new THREE.CircleGeometry(WATER_RADIUS - 0.35, 96);
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }, []);

  const uniforms = useMemo(() => {
    return {
      uTime: { value: 0 },
      uAtmosphereMix: { value: 0 },
      uDeepColor: { value: new THREE.Color() },
      uShallowColor: { value: new THREE.Color() },
      uSssColor: { value: new THREE.Color() },
      uFoamColor: { value: new THREE.Color() },
      uLightDir: { value: new THREE.Vector3(-0.35, -0.5, -0.8).normalize() },
      uRippleOrigin: { value: new THREE.Vector2(8.4, -0.8) },
      uRippleTime: { value: -1000 },
      uIslandCenters: { value: ISLAND_CENTERS },
    };
  }, []);

  const wallUniforms = useMemo(() => {
    return {
      uTime: { value: 0 },
      uAtmosphereMix: { value: 0 },
      uDeepColor: { value: new THREE.Color() },
      uShallowColor: { value: new THREE.Color() },
      uFoamColor: { value: new THREE.Color() },
    };
  }, []);

  const waterMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: WATER_VERTEX_SHADER,
        fragmentShader: WATER_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        toneMapped: true,
      }),
    [uniforms],
  );

  const wallMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: wallUniforms,
        vertexShader: WALL_VERTEX_SHADER,
        fragmentShader: WALL_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      }),
    [wallUniforms],
  );

  const bottomMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#061225'),
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    [],
  );

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.08);
    const mix = dampPalette(palette, atmosphereMode, safeDelta, 1.6);
    const ripple = seaRippleSignal.current;

    waterMaterial.uniforms.uTime.value = elapsed;
    waterMaterial.uniforms.uAtmosphereMix.value = mix;
    (waterMaterial.uniforms.uDeepColor.value as THREE.Color).copy(palette.jellyDeep);
    (waterMaterial.uniforms.uShallowColor.value as THREE.Color).copy(palette.jellyShallow);
    (waterMaterial.uniforms.uSssColor.value as THREE.Color).copy(palette.jellySss);
    (waterMaterial.uniforms.uFoamColor.value as THREE.Color).copy(palette.foam);
    (waterMaterial.uniforms.uRippleOrigin.value as THREE.Vector2).set(ripple.x, ripple.z);
    waterMaterial.uniforms.uRippleTime.value = ripple.time;

    wallMaterial.uniforms.uTime.value = elapsed;
    wallMaterial.uniforms.uAtmosphereMix.value = mix;
    (wallMaterial.uniforms.uDeepColor.value as THREE.Color).copy(palette.jellyDeep);
    (wallMaterial.uniforms.uShallowColor.value as THREE.Color).copy(palette.jellyShallow);
    (wallMaterial.uniforms.uFoamColor.value as THREE.Color).copy(palette.foam);

    const sandMaterial = starSand.material;
    sandMaterial.uniforms.uTime.value = elapsed;
    sandMaterial.uniforms.uMix.value = mix;
    (sandMaterial.uniforms.uColorA.value as THREE.Color).copy(palette.jellySss);
    (sandMaterial.uniforms.uColorB.value as THREE.Color).copy(palette.warmAccent);
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const time = waterMaterial.uniforms.uTime.value as number;
    triggerSeaRipple(event.point.x, event.point.z, time);
  };

  return (
    <group>
      <mesh
        geometry={surfaceGeometry}
        material={waterMaterial}
        onClick={handleClick}
        renderOrder={4}
      />

      <mesh
        geometry={wallGeometry}
        material={wallMaterial}
        position={[0, 0, 0]}
        renderOrder={3}
      />

      <mesh
        geometry={bottomGeometry}
        material={bottomMaterial}
        position={[0, -2.44, 0]}
        renderOrder={1}
      />

      <points
        geometry={starSand.geometry}
        material={starSand.material}
        frustumCulled={false}
        renderOrder={2}
      />
    </group>
  );
}
