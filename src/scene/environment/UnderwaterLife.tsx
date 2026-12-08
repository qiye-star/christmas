/**
 * 果冻海中层生态与浮冰互动秘境（spec §2.3 / §4.1）：
 *
 * - 精雕礁石生态：多分支圆润发光鹿角珊瑚（`CoralReef`）+ 球簇海葵（`SeaAnemones`）+
 *   多段丝滑摇曳半透明海带（`KelpForest`）+ 6 只半开珠光贝壳与圆润鹅卵石（`PearlSeashells` / `SeabedPebbles`）；
 * - 活性生物群落：上升星光气泡（`JellyBubbles`）、3 群共 12 条流线型摆尾发光鱼（`GlowFish`）、
 *   6 只虹彩呼吸收缩透明水母（`GlowJellyfish`）与在深水泻湖滑翔扇翼的星光小鳐鱼（`MantaRay`）；
 * - 海面 2 块摇曳浮冰（`FloatingIceFloes`）+ 挥手小企鹅（点击触发拍翅跳动与果冻海溅水波纹）。
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  injectSeaDisturbance,
  playWaterPlop,
  seaScatterSignal,
  triggerSeaRipple,
  triggerShoreSplash,
} from './seaRipple';
import {
  BLOCK_HALF,
  WATER_LEVEL,
  blockSDF,
  terrainHeightAt,
} from './seabedField';
import { sampleOceanWaveAt } from './oceanWaves';

const SCATTER_RADIUS = 4.0;
const HIDDEN_BOTTLE_X = 9.4;
const HIDDEN_BOTTLE_Z = 7.2;

interface UnderwaterSpot {
  x: number;
  z: number;
  groundY: number;
  depth: number;
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function findUnderwaterSpots(
  count: number,
  seed: number,
  minDepth = 1.25,
  maxDepth = 3.0,
  minSpacing = 1.05,
): UnderwaterSpot[] {
  const random = createRandom(seed);
  const spots: UnderwaterSpot[] = [];
  let attempts = 0;

  while (spots.length < count && attempts < 7000) {
    attempts += 1;
    const x = (random() * 2 - 1) * (BLOCK_HALF - 1.7);
    const z = (random() * 2 - 1) * (BLOCK_HALF - 1.7);
    if (blockSDF(x, z, 1.05) > 0) {
      continue;
    }
    if (Math.hypot(x - HIDDEN_BOTTLE_X, z - HIDDEN_BOTTLE_Z) < 0.72) {
      continue;
    }
    const groundY = terrainHeightAt(x, z);
    const depth = WATER_LEVEL - groundY;
    if (depth < minDepth || depth > maxDepth) {
      continue;
    }
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < minSpacing)) {
      continue;
    }
    spots.push({ x, z, groundY, depth });
  }

  return spots;
}

/** 轻量无依赖多几何体合并（保留 position / normal / 可选 color）。 */
function mergeSimpleGeometries(
  parts: THREE.BufferGeometry[],
  includeVertexColors = false,
): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  let totalVertices = 0;

  for (const part of parts) {
    const nonIdx = part.index ? part.toNonIndexed() : part.clone();
    if (!nonIdx.getAttribute('normal')) {
      nonIdx.computeVertexNormals();
    }
    normalized.push(nonIdx);
    totalVertices += nonIdx.getAttribute('position').count;
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const colors = includeVertexColors ? new Float32Array(totalVertices * 3) : null;

  let offset = 0;
  for (const geo of normalized) {
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const col = includeVertexColors ? geo.getAttribute('color') : null;

    for (let i = 0; i < pos.count; i += 1) {
      const dst = (offset + i) * 3;
      positions[dst] = pos.getX(i);
      positions[dst + 1] = pos.getY(i);
      positions[dst + 2] = pos.getZ(i);

      normals[dst] = norm.getX(i);
      normals[dst + 1] = norm.getY(i);
      normals[dst + 2] = norm.getZ(i);

      if (colors) {
        if (col) {
          colors[dst] = col.getX(i);
          colors[dst + 1] = col.getY(i);
          colors[dst + 2] = col.getZ(i);
        } else {
          colors[dst] = 1;
          colors[dst + 1] = 1;
          colors[dst + 2] = 1;
        }
      }
    }

    offset += pos.count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------------------------------------------ */
/* 共用惊散动力学辅助                                                  */
/* ------------------------------------------------------------------ */

interface ScatterBody {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  velX: number;
  velY: number;
  velZ: number;
  panic: number;
  lastX: number;
  lastZ: number;
  initialized: boolean;
}

function createScatterBody(): ScatterBody {
  return {
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    velX: 0,
    velY: 0,
    velZ: 0,
    panic: 0,
    lastX: 0,
    lastZ: 0,
    initialized: false,
  };
}

function applyScatterImpulse(
  body: ScatterBody,
  curX: number,
  curZ: number,
  sourceX: number,
  sourceZ: number,
  strength: number,
  phase: number,
  maxHorizontalImpulse: number,
  verticalDive: number,
): void {
  const dx = curX - sourceX;
  const dz = curZ - sourceZ;
  const dist = Math.hypot(dx, dz);
  if (dist >= SCATTER_RADIUS) {
    return;
  }

  const prox = 1 - dist / SCATTER_RADIUS;
  const dirX = dist > 0.05 ? dx / dist : Math.cos(phase);
  const dirZ = dist > 0.05 ? dz / dist : Math.sin(phase);
  const boost = prox * THREE.MathUtils.clamp(0.55 + strength * 0.78, 0.5, 1.65);

  body.velX += dirX * maxHorizontalImpulse * boost;
  body.velZ += dirZ * maxHorizontalImpulse * boost;
  body.velY -= verticalDive * boost;
  body.panic = Math.min(1, Math.max(body.panic, 0.45 + 0.55 * prox));
}

function stepScatterBody(
  body: ScatterBody,
  baseX: number,
  baseZ: number,
  safeDelta: number,
  dragRate: number,
  panicDecayRate: number,
  minClearDepth: number,
): { x: number; z: number } {
  body.panic = THREE.MathUtils.damp(body.panic, 0, panicDecayRate, safeDelta);

  body.offsetX += body.velX * safeDelta;
  body.offsetY += body.velY * safeDelta;
  body.offsetZ += body.velZ * safeDelta;

  const drag = Math.exp(-dragRate * safeDelta);
  body.velX *= drag;
  body.velY *= drag;
  body.velZ *= drag;

  const returnRate = THREE.MathUtils.lerp(1.35, 0.35, body.panic);
  body.offsetX = THREE.MathUtils.damp(body.offsetX, 0, returnRate, safeDelta);
  body.offsetY = THREE.MathUtils.damp(body.offsetY, 0, returnRate * 1.25, safeDelta);
  body.offsetZ = THREE.MathUtils.damp(body.offsetZ, 0, returnRate, safeDelta);

  let x = baseX + body.offsetX;
  let z = baseZ + body.offsetZ;

  if (blockSDF(x, z, 0.72) > 0 || terrainHeightAt(x, z) > WATER_LEVEL - minClearDepth) {
    body.offsetX *= 0.76;
    body.offsetZ *= 0.76;
    body.velX *= -0.35;
    body.velZ *= -0.35;
    x = baseX + body.offsetX;
    z = baseZ + body.offsetZ;
  }

  return { x, z };
}

/* ------------------------------------------------------------------ */
/* 多分支圆润发光鹿角珊瑚（CoralReef）                                   */
/* ------------------------------------------------------------------ */

const CORAL_COLORS = ['#6CF2DB', '#FF9ED6', '#FFD97A', '#9AEFFF', '#B89CFF'];

function createStaghornCoralGeometries(): {
  branchGeo: THREE.BufferGeometry;
  tipsGeo: THREE.BufferGeometry;
} {
  const branchSpecs = [
    {
      pts: [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.02, 0.22, 0.01),
        new THREE.Vector3(-0.02, 0.48, 0.02),
        new THREE.Vector3(0.01, 0.72, 0.0),
      ],
      radius: 0.068,
      tipRadius: 0.072,
    },
    {
      pts: [
        new THREE.Vector3(0.01, 0.16, 0),
        new THREE.Vector3(0.14, 0.32, 0.08),
        new THREE.Vector3(0.24, 0.54, 0.12),
      ],
      radius: 0.052,
      tipRadius: 0.058,
    },
    {
      pts: [
        new THREE.Vector3(-0.01, 0.2, 0),
        new THREE.Vector3(-0.15, 0.36, 0.09),
        new THREE.Vector3(-0.22, 0.56, 0.15),
      ],
      radius: 0.048,
      tipRadius: 0.056,
    },
    {
      pts: [
        new THREE.Vector3(0, 0.24, -0.02),
        new THREE.Vector3(0.05, 0.4, -0.15),
        new THREE.Vector3(0.08, 0.58, -0.22),
      ],
      radius: 0.045,
      tipRadius: 0.054,
    },
  ];

  const branchParts: THREE.BufferGeometry[] = [];
  const tipParts: THREE.BufferGeometry[] = [];

  for (const spec of branchSpecs) {
    const curve = new THREE.CatmullRomCurve3(spec.pts);
    branchParts.push(new THREE.TubeGeometry(curve, 6, spec.radius, 6, false));

    const end = spec.pts[spec.pts.length - 1];
    const bulb = new THREE.SphereGeometry(spec.tipRadius, 7, 5);
    bulb.translate(end.x, end.y, end.z);
    tipParts.push(bulb);
  }

  // 圆润底盘连接
  const baseCushion = new THREE.SphereGeometry(0.12, 7, 5);
  baseCushion.scale(1.15, 0.55, 1.15);
  baseCushion.translate(0, 0.03, 0);
  branchParts.push(baseCushion);

  const branchGeo = mergeSimpleGeometries(branchParts);
  const tipsGeo = mergeSimpleGeometries(tipParts);
  branchParts.forEach((p) => p.dispose());
  tipParts.forEach((p) => p.dispose());

  return { branchGeo, tipsGeo };
}

function CoralReef() {
  const random = useMemo(() => createRandom(20270101), []);
  const spots = useMemo(() => findUnderwaterSpots(21, 314159, 1.15, 2.95, 1.25), []);
  const branchRef = useRef<THREE.InstancedMesh>(null);
  const tipsRef = useRef<THREE.InstancedMesh>(null);

  const instances = useMemo(() => {
    const result: Array<{
      position: [number, number, number];
      quaternion: THREE.Quaternion;
      scale: THREE.Vector3;
      color: THREE.Color;
      tipColor: THREE.Color;
    }> = [];

    for (const spot of spots) {
      const clusterCount = 2 + Math.floor(random() * 2);
      for (let index = 0; index < clusterCount; index += 1) {
        const angle = random() * Math.PI * 2;
        const radius = random() * 0.36;
        const s = 0.65 + random() * 0.52;
        const scale = new THREE.Vector3(s * (0.9 + random() * 0.2), s * (0.85 + random() * 0.3), s * (0.9 + random() * 0.2));
        const quaternion = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            (random() - 0.5) * 0.3,
            random() * Math.PI * 2,
            (random() - 0.5) * 0.3,
          ),
        );
        const baseColor = new THREE.Color(
          CORAL_COLORS[Math.floor(random() * CORAL_COLORS.length)],
        );
        const tipColor = baseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.42).multiplyScalar(1.25);
        result.push({
          position: [
            spot.x + Math.cos(angle) * radius,
            spot.groundY + 0.01,
            spot.z + Math.sin(angle) * radius,
          ],
          quaternion,
          scale,
          color: baseColor,
          tipColor,
        });
      }
    }

    return result;
  }, [random, spots]);

  const { branchGeo, tipsGeo } = useMemo(createStaghornCoralGeometries, []);

  const branchMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.26,
        metalness: 0.02,
        clearcoat: 0.85,
        clearcoatRoughness: 0.14,
        transparent: true,
        opacity: 0.9,
        emissive: '#1D5E74',
        emissiveIntensity: 0.38,
      }),
    [],
  );

  const tipsMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        emissive: '#B8FFF4',
        emissiveIntensity: 0.62,
        roughness: 0.16,
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      branchGeo.dispose();
      tipsGeo.dispose();
      branchMaterial.dispose();
      tipsMaterial.dispose();
    };
  }, [branchGeo, tipsGeo, branchMaterial, tipsMaterial]);

  useLayoutEffect(() => {
    const branchMesh = branchRef.current;
    const tipsMesh = tipsRef.current;
    if (!branchMesh || !tipsMesh) {
      return;
    }
    const matrix = new THREE.Matrix4();
    instances.forEach((instance, index) => {
      matrix.compose(
        new THREE.Vector3(...instance.position),
        instance.quaternion,
        instance.scale,
      );
      branchMesh.setMatrixAt(index, matrix);
      branchMesh.setColorAt(index, instance.color);
      tipsMesh.setMatrixAt(index, matrix);
      tipsMesh.setColorAt(index, instance.tipColor);
    });
    branchMesh.instanceMatrix.needsUpdate = true;
    if (branchMesh.instanceColor) branchMesh.instanceColor.needsUpdate = true;
    tipsMesh.instanceMatrix.needsUpdate = true;
    if (tipsMesh.instanceColor) tipsMesh.instanceColor.needsUpdate = true;
  }, [instances]);

  return (
    <group>
      <instancedMesh
        ref={branchRef}
        args={[branchGeo, branchMaterial, instances.length]}
        frustumCulled={false}
        renderOrder={2}
      />
      <instancedMesh
        ref={tipsRef}
        args={[tipsGeo, tipsMaterial, instances.length]}
        frustumCulled={false}
        renderOrder={2}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 球簇发光海葵（SeaAnemones）                                          */
/* ------------------------------------------------------------------ */

const ANEMONE_COLORS = ['#FF9FD6', '#72F7DF', '#FFB980', '#C4A7FF'];

function createAnemoneGeometries(): {
  bodyGeo: THREE.BufferGeometry;
  tipsGeo: THREE.BufferGeometry;
} {
  const bodyParts: THREE.BufferGeometry[] = [];
  const tipParts: THREE.BufferGeometry[] = [];

  const cushion = new THREE.SphereGeometry(0.15, 8, 6);
  cushion.scale(1.1, 0.58, 1.1);
  cushion.translate(0, 0.04, 0);
  bodyParts.push(cushion);

  const armCount = 7;
  for (let i = 0; i < armCount; i += 1) {
    const angle = (i / armCount) * Math.PI * 2;
    const spread = i === 0 ? 0.04 : 0.14 + (i % 2) * 0.04;
    const height = i === 0 ? 0.34 : 0.25 + (i % 2) * 0.06;
    const tip = new THREE.Vector3(Math.cos(angle) * spread, height, Math.sin(angle) * spread);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(angle) * 0.04, 0.04, Math.sin(angle) * 0.04),
      new THREE.Vector3(Math.cos(angle) * spread * 0.55, height * 0.62, Math.sin(angle) * spread * 0.55),
      tip,
    ]);
    bodyParts.push(new THREE.TubeGeometry(curve, 5, 0.024, 5, false));

    const bulb = new THREE.SphereGeometry(0.038, 6, 5);
    bulb.translate(tip.x, tip.y, tip.z);
    tipParts.push(bulb);
  }

  const bodyGeo = mergeSimpleGeometries(bodyParts);
  const tipsGeo = mergeSimpleGeometries(tipParts);
  bodyParts.forEach((p) => p.dispose());
  tipParts.forEach((p) => p.dispose());

  return { bodyGeo, tipsGeo };
}

function SeaAnemones() {
  const spots = useMemo(() => findUnderwaterSpots(15, 519231, 0.68, 2.25, 1.55), []);
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const tipsRef = useRef<THREE.InstancedMesh>(null);

  const { bodyGeo, tipsGeo } = useMemo(createAnemoneGeometries, []);
  const bodyMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        roughness: 0.28,
        clearcoat: 0.75,
        emissive: '#3B285C',
        emissiveIntensity: 0.34,
        transparent: true,
        opacity: 0.9,
      }),
    [],
  );
  const tipsMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        emissive: '#FFE4F4',
        emissiveIntensity: 0.72,
        roughness: 0.16,
        toneMapped: false,
      }),
    [],
  );

  const meta = useMemo(() => {
    const random = createRandom(77312);
    return spots.map((spot, idx) => {
      const col = new THREE.Color(ANEMONE_COLORS[idx % ANEMONE_COLORS.length]);
      return {
        pos: new THREE.Vector3(spot.x, spot.groundY + 0.01, spot.z),
        baseScale: 0.85 + random() * 0.45,
        phase: random() * Math.PI * 2,
        yaw: random() * Math.PI * 2,
        color: col,
        tipColor: col.clone().lerp(new THREE.Color('#FFFFFF'), 0.45).multiplyScalar(1.25),
      };
    });
  }, [spots]);

  const scratchEuler = useMemo(() => new THREE.Euler(), []);
  const scratchQuat = useMemo(() => new THREE.Quaternion(), []);
  const scratchScale = useMemo(() => new THREE.Vector3(), []);
  const scratchMatrix = useMemo(() => new THREE.Matrix4(), []);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      tipsGeo.dispose();
      bodyMaterial.dispose();
      tipsMaterial.dispose();
    };
  }, [bodyGeo, tipsGeo, bodyMaterial, tipsMaterial]);

  useLayoutEffect(() => {
    const bodyMesh = bodyRef.current;
    const tipsMesh = tipsRef.current;
    if (!bodyMesh || !tipsMesh) return;
    meta.forEach((item, index) => {
      bodyMesh.setColorAt(index, item.color);
      tipsMesh.setColorAt(index, item.tipColor);
    });
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    if (tipsMesh.instanceColor) tipsMesh.instanceColor.needsUpdate = true;
  }, [meta]);

  useFrame((state) => {
    const bodyMesh = bodyRef.current;
    const tipsMesh = tipsRef.current;
    if (!bodyMesh || !tipsMesh) return;
    const elapsed = state.clock.elapsedTime;

    for (let i = 0; i < meta.length; i += 1) {
      const m = meta[i];
      const swayX = Math.sin(elapsed * 1.15 + m.phase) * 0.1;
      const swayZ = Math.cos(elapsed * 0.95 + m.phase) * 0.1;
      const breathe = 1 + Math.sin(elapsed * 1.65 + m.phase) * 0.07;

      scratchEuler.set(swayX, m.yaw, swayZ);
      scratchQuat.setFromEuler(scratchEuler);
      scratchScale.set(m.baseScale * breathe, m.baseScale * (2 - breathe), m.baseScale * breathe);
      scratchMatrix.compose(m.pos, scratchQuat, scratchScale);
      bodyMesh.setMatrixAt(i, scratchMatrix);
      tipsMesh.setMatrixAt(i, scratchMatrix);
    }

    bodyMesh.instanceMatrix.needsUpdate = true;
    tipsMesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh
        ref={bodyRef}
        args={[bodyGeo, bodyMaterial, meta.length]}
        frustumCulled={false}
        renderOrder={2}
      />
      <instancedMesh
        ref={tipsRef}
        args={[tipsGeo, tipsMaterial, meta.length]}
        frustumCulled={false}
        renderOrder={2}
      />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 丝带海带林（平滑多段波浪丝带）                                         */
/* ------------------------------------------------------------------ */

function createKelpRibbonGeometry(): THREE.BufferGeometry {
  const heightSegs = 14;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSegs; iy += 1) {
    const t = iy / heightSegs;
    const y = t * 1.15;
    // 底部纤细叶柄 -> 中段宽润丝带 -> 顶部圆润尖梢
    const halfWidth = 0.02 + Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.105;
    const edgeRipple = Math.sin(t * Math.PI * 5.0) * 0.018 * t;
    const zCurve = Math.sin(t * Math.PI * 1.4) * 0.08;

    for (let ix = 0; ix < 2; ix += 1) {
      const side = ix === 0 ? -1 : 1;
      const x = side * (halfWidth + edgeRipple);
      positions.push(x, y, zCurve + side * 0.014 * Math.cos(t * 9.0));
      normals.push(side * 0.15, 0.1, 1);
      uvs.push(ix, t);
    }
  }

  for (let iy = 0; iy < heightSegs; iy += 1) {
    const a = iy * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const KELP_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aTint;
  varying vec2 vUv;
  varying float vTint;
  varying vec3 vNormalV;

  void main() {
    vUv = uv;
    vTint = aTint;

    vec3 p = position;
    float flex = uv.y * uv.y;
    float wave1 = sin(uTime * 1.45 + uv.y * 4.4 + aPhase);
    float wave2 = cos(uTime * 1.12 + uv.y * 3.1 + aPhase * 1.3);
    p.x += wave1 * 0.16 * flex;
    p.z += wave2 * 0.11 * flex;

    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    vNormalV = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const KELP_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying float vTint;
  varying vec3 vNormalV;

  void main() {
    vec3 baseCol = mix(vec3(0.06, 0.36, 0.35), vec3(0.10, 0.44, 0.48), vTint);
    vec3 tipCol = mix(vec3(0.32, 0.94, 0.78), vec3(0.45, 0.96, 0.92), vTint);
    vec3 col = mix(baseCol, tipCol, smoothstep(0.08, 0.95, vUv.y));

    float rim = 1.0 - abs(vNormalV.z);
    col += vec3(0.22, 0.85, 0.75) * pow(rim, 2.0) * 0.35;

    float alpha = mix(0.92, 0.68, smoothstep(0.65, 1.0, vUv.y));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function KelpForest() {
  const spots = useMemo(() => findUnderwaterSpots(15, 271828, 1.35, 3.0, 1.3), []);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const bladeCount = spots.length * 3;

  const geometry = useMemo(() => {
    const geo = createKelpRibbonGeometry();
    const random = createRandom(1618033);
    const phases = new Float32Array(bladeCount);
    const tints = new Float32Array(bladeCount);
    for (let i = 0; i < bladeCount; i += 1) {
      phases[i] = random() * Math.PI * 2;
      tints[i] = random();
    }
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 1));
    return geo;
  }, [bladeCount]);

  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: KELP_VERTEX,
        fragmentShader: KELP_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      }),
    [uniforms],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const random = createRandom(628318);
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3();

    let idx = 0;
    for (const spot of spots) {
      for (let b = 0; b < 3; b += 1) {
        const angle = (b / 3) * Math.PI * 2 + random() * 0.8;
        const offsetR = 0.08 + random() * 0.14;
        const hScale = 0.72 + random() * 0.56;
        pos.set(
          spot.x + Math.cos(angle) * offsetR,
          spot.groundY + 0.01,
          spot.z + Math.sin(angle) * offsetR,
        );
        euler.set((random() - 0.5) * 0.14, angle, (random() - 0.5) * 0.14);
        quat.setFromEuler(euler);
        scale.set(0.85 + random() * 0.3, hScale, 0.85 + random() * 0.3);
        matrix.compose(pos, quat, scale);
        mesh.setMatrixAt(idx, matrix);
        idx += 1;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [spots]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, bladeCount]}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 发光珍珠贝壳与圆润鹅卵石（PearlSeashells & SeabedPebbles）             */
/* ------------------------------------------------------------------ */

function createClamshellValveGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.24, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.48);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(x, z + 0.24);
    const flute = Math.cos(angle * 7.0) * 0.015 * Math.hypot(x, z);
    // 扇形贝壳轮廓：z=-0.24 为窄铰链，z=+0.24 为宽扇贝前唇，平移至铰链在 z=0
    const fanScale = 0.85 + 0.35 * THREE.MathUtils.clamp((z + 0.24) / 0.48, 0, 1);
    pos.setXYZ(i, x * fanScale, y * 0.42 + flute, z + 0.22);
  }
  geo.computeVertexNormals();
  return geo;
}

const PEARL_COLORS = ['#FFF2FC', '#D6FFF7', '#FFE9B8', '#E9DEFF', '#FFD9EE', '#D8F5FF'];

function PearlSeashells() {
  const spots = useMemo(() => findUnderwaterSpots(6, 424242, 0.44, 1.32, 2.7), []);
  const topValvesRef = useRef<Array<THREE.Group | null>>([]);

  const valveGeometry = useMemo(createClamshellValveGeometry, []);
  const pearlGeometry = useMemo(() => new THREE.SphereGeometry(0.088, 12, 10), []);

  const shellMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#F5E8FA',
        emissive: '#6D4F92',
        emissiveIntensity: 0.24,
        roughness: 0.18,
        metalness: 0.05,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        iridescence: 0.82,
        iridescenceIOR: 1.36,
        sheen: 0.75,
        sheenColor: new THREE.Color('#FFD8F2'),
        side: THREE.DoubleSide,
      }),
    [],
  );

  const pearlMaterials = useMemo(
    () =>
      PEARL_COLORS.map(
        (hex) =>
          new THREE.MeshStandardMaterial({
            color: hex,
            emissive: hex,
            emissiveIntensity: 1.05,
            roughness: 0.12,
            metalness: 0.1,
            toneMapped: false,
          }),
      ),
    [],
  );

  const shellMeta = useMemo(
    () =>
      spots.map((spot, idx) => ({
        spot,
        yaw: Math.atan2(spot.x, spot.z),
        phase: idx * 1.18,
      })),
    [spots],
  );

  useEffect(() => {
    return () => {
      valveGeometry.dispose();
      pearlGeometry.dispose();
      shellMaterial.dispose();
      pearlMaterials.forEach((m) => m.dispose());
    };
  }, [valveGeometry, pearlGeometry, shellMaterial, pearlMaterials]);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    topValvesRef.current.forEach((group, idx) => {
      if (!group) return;
      const phase = shellMeta[idx]?.phase ?? 0;
      group.rotation.x = -(0.52 + Math.sin(elapsed * 0.75 + phase) * 0.11);
    });
  });

  return (
    <group>
      {shellMeta.map(({ spot, yaw }, idx) => (
        <group
          key={`seashell-${idx}`}
          position={[spot.x, spot.groundY + 0.05, spot.z]}
          rotation={[0, yaw, 0]}
          scale={1.08}
        >
          {/* 下贝壳（仰面托住珍珠，前唇朝 +Z） */}
          <mesh
            geometry={valveGeometry}
            material={shellMaterial}
            rotation={[0, 0, Math.PI]}
            position={[0, 0.04, -0.22]}
            renderOrder={2}
          />
          {/* 上贝壳（围绕后缘铰链向上张开） */}
          <group
            position={[0, 0.04, -0.22]}
            ref={(node) => {
              topValvesRef.current[idx] = node;
            }}
          >
            <mesh geometry={valveGeometry} material={shellMaterial} renderOrder={2} />
          </group>
          {/* 发光珍珠 */}
          <mesh
            geometry={pearlGeometry}
            material={pearlMaterials[idx % pearlMaterials.length]}
            position={[0, 0.09, 0.02]}
            renderOrder={2}
          />
        </group>
      ))}
    </group>
  );
}

const PEBBLE_PALETTE = ['#A7CFE0', '#C9E6F0', '#7BA5C0', '#D9EEF6', '#94B6CC'];

function SeabedPebbles() {
  const spots = useMemo(() => findUnderwaterSpots(32, 818181, 0.25, 1.9, 0.92), []);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.SphereGeometry(0.13, 9, 7), []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.62,
        metalness: 0.04,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const random = createRandom(919191);
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();

    spots.forEach((spot, idx) => {
      pos.set(spot.x, spot.groundY + 0.025, spot.z);
      euler.set((random() - 0.5) * 0.22, random() * Math.PI * 2, (random() - 0.5) * 0.22);
      quat.setFromEuler(euler);
      scale.set(0.85 + random() * 0.65, 0.42 + random() * 0.22, 0.72 + random() * 0.55);
      matrix.compose(pos, quat, scale);
      mesh.setMatrixAt(idx, matrix);
      color.set(PEBBLE_PALETTE[idx % PEBBLE_PALETTE.length]);
      mesh.setColorAt(idx, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [spots]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, spots.length]}
      frustumCulled={false}
      renderOrder={1}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 上升气泡                                                            */
/* ------------------------------------------------------------------ */

const BUBBLE_VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSize;
  attribute float aGold;
  varying float vTwinkle;
  varying float vGold;

  void main() {
    vec3 p = position;
    float rise = mod(p.y + uTime * aSpeed + 3.4, 3.5);
    p.y = -3.4 + rise;
    p.x += sin(uTime * 0.9 + aPhase * 2.4) * 0.09;
    p.z += cos(uTime * 0.7 + aPhase * 1.8) * 0.09;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * (92.0 / max(0.1, -mvPosition.z)), 1.0, 14.0);
    gl_Position = projectionMatrix * mvPosition;
    vTwinkle = 0.45 + 0.55 * sin(uTime * 1.6 + aPhase * 3.0);
    vGold = aGold;
  }
`;

const BUBBLE_FRAGMENT = /* glsl */ `
  uniform vec3 uCoolColor;
  uniform vec3 uWarmColor;
  varying float vTwinkle;
  varying float vGold;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered) * 2.0;
    if (distanceToCenter > 1.0) discard;
    float ring = smoothstep(1.0, 0.72, distanceToCenter) * smoothstep(0.38, 0.72, distanceToCenter);
    float core = smoothstep(1.0, 0.0, distanceToCenter);
    vec3 color = mix(uCoolColor, uWarmColor, vGold);
    gl_FragColor = vec4(color, core * 0.14 + ring * 0.46 * vTwinkle);
    #include <colorspace_fragment>
  }
`;

function JellyBubbles() {
  const geometry = useMemo(() => {
    const random = createRandom(900913);
    const count = 170;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    const gold = new Float32Array(count);

    for (let index = 0; index < count; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * (BLOCK_HALF - 2.2);
      positions[index * 3] = Math.cos(angle) * radius;
      positions[index * 3 + 1] = -0.2 - random() * 3.0;
      positions[index * 3 + 2] = Math.sin(angle) * radius;
      phases[index] = random() * Math.PI * 2;
      speeds[index] = 0.18 + random() * 0.32;
      sizes[index] = 0.9 + random() * 2.2;
      gold[index] = random() > 0.8 ? 1 : 0;
    }

    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    buffer.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    buffer.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    buffer.setAttribute('aGold', new THREE.BufferAttribute(gold, 1));
    return buffer;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCoolColor: { value: new THREE.Color('#B8FFF4') },
      uWarmColor: { value: new THREE.Color('#FFD875') },
    }),
    [],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: BUBBLE_VERTEX,
        fragmentShader: BUBBLE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [uniforms],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <points
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}

/* ------------------------------------------------------------------ */
/* 流线型摆尾发光鱼群（3 群 12 条，半透明扇形尾鳍 + 受惊避让）              */
/* ------------------------------------------------------------------ */

interface FishSchool {
  centerX: number;
  centerZ: number;
  radius: number;
  count: number;
  speed: number;
  phase: number;
  color: string;
}

const FISH_SCHOOLS: FishSchool[] = [
  { centerX: 8.4, centerZ: -6.8, radius: 2.1, count: 4, speed: 0.26, phase: 0.2, color: '#6BF7DF' },
  { centerX: -8.0, centerZ: 7.4, radius: 1.75, count: 4, speed: 0.22, phase: 2.3, color: '#FFD875' },
  { centerX: 10.0, centerZ: 9.4, radius: 1.05, count: 4, speed: 0.29, phase: 4.1, color: '#FF9FD6' },
];

interface FishRuntime {
  group: THREE.Group | null;
  body: THREE.Mesh | null;
  tail: THREE.Mesh | null;
  school: FishSchool;
  angleOffset: number;
  depth: number;
  scale: number;
  phase: number;
  scatter: ScatterBody;
}

function createFusiformFishBody(): THREE.BufferGeometry {
  // LatheGeometry 沿 +Y 旋转，之后绕 X 旋转 90° 让头部朝向 +Z
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.19),
    new THREE.Vector2(0.02, -0.16),
    new THREE.Vector2(0.042, -0.09),
    new THREE.Vector2(0.068, 0.01),
    new THREE.Vector2(0.066, 0.09),
    new THREE.Vector2(0.044, 0.16),
    new THREE.Vector2(0.018, 0.195),
    new THREE.Vector2(0.0, 0.205),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.82, 1.04, 1.0);
  geo.computeVertexNormals();
  return geo;
}

function createFanningTailGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(-0.08, 0.11, -0.17, 0.13);
  shape.quadraticCurveTo(-0.11, 0.0, -0.17, -0.13);
  shape.quadraticCurveTo(-0.08, -0.11, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 5);
  // 放到 YZ 平面，往 -Z 伸展
  geo.rotateY(Math.PI / 2);
  return geo;
}

function createDorsalFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.05, 0);
  shape.quadraticCurveTo(0.0, 0.095, -0.09, 0.045);
  shape.lineTo(-0.06, 0);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 4);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function GlowFish() {
  const runtime = useRef<FishRuntime[]>([]);
  const lastSeqRef = useRef(seaScatterSignal.current.seq);

  const bodyGeometry = useMemo(createFusiformFishBody, []);
  const tailGeometry = useMemo(createFanningTailGeometry, []);
  const dorsalGeometry = useMemo(createDorsalFinGeometry, []);

  useEffect(() => {
    return () => {
      bodyGeometry.dispose();
      tailGeometry.dispose();
      dorsalGeometry.dispose();
    };
  }, [bodyGeometry, tailGeometry, dorsalGeometry]);

  const fishes = useMemo(() => {
    const list: FishRuntime[] = [];
    FISH_SCHOOLS.forEach((school, schoolIndex) => {
      for (let index = 0; index < school.count; index += 1) {
        const laneOffset = ((index % 2) - 0.5) * 0.24;
        list.push({
          group: null,
          body: null,
          tail: null,
          school,
          angleOffset: (index / school.count) * Math.PI * 2 + school.phase,
          depth: 0.6 + ((index + schoolIndex) % 3) * 0.24 + laneOffset * 0.15,
          scale: 0.88 + ((index * 7 + schoolIndex * 3) % 4) * 0.11,
          phase: index * 1.65 + schoolIndex * 1.1,
          scatter: createScatterBody(),
        });
      }
    });
    return list;
  }, []);

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.05);
    const signal = seaScatterSignal.current;
    const hasNewImpulse = signal.seq !== lastSeqRef.current;
    if (hasNewImpulse) {
      lastSeqRef.current = signal.seq;
    }

    runtime.current.forEach((fish) => {
      if (!fish.group) {
        return;
      }

      const angle = fish.angleOffset + elapsed * fish.school.speed;
      const radialWobble = Math.sin(elapsed * 0.9 + fish.phase) * 0.16;
      const baseX = fish.school.centerX + Math.cos(angle) * (fish.school.radius + radialWobble);
      const baseZ = fish.school.centerZ + Math.sin(angle) * (fish.school.radius - radialWobble * 0.7);

      if (!fish.scatter.initialized) {
        fish.scatter.lastX = baseX;
        fish.scatter.lastZ = baseZ;
        fish.scatter.initialized = true;
      }

      if (hasNewImpulse) {
        applyScatterImpulse(
          fish.scatter,
          fish.scatter.lastX,
          fish.scatter.lastZ,
          signal.x,
          signal.z,
          signal.strength,
          fish.phase,
          4.5,
          0.55,
        );
      }

      const pos = stepScatterBody(
        fish.scatter,
        baseX,
        baseZ,
        safeDelta,
        3.1,
        1.05,
        0.5,
      );

      const ground = terrainHeightAt(pos.x, pos.z);
      const targetY =
        Math.max(ground + 0.5, WATER_LEVEL - fish.depth + fish.scatter.offsetY);
      const y = Math.min(WATER_LEVEL - 0.24, targetY);
      fish.group.position.set(
        pos.x,
        y + Math.sin(elapsed * 1.6 + fish.phase) * 0.05,
        pos.z,
      );

      const vx =
        safeDelta > 0.0001
          ? (pos.x - fish.scatter.lastX) / safeDelta
          : -Math.sin(angle) * fish.school.speed;
      const vz =
        safeDelta > 0.0001
          ? (pos.z - fish.scatter.lastZ) / safeDelta
          : Math.cos(angle) * fish.school.speed;
      if (Math.hypot(vx, vz) > 0.01) {
        const desiredYaw = Math.atan2(vx, vz);
        let diff = desiredYaw - fish.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        fish.group.rotation.y += diff * Math.min(1, safeDelta * (8 + fish.scatter.panic * 10));
      }

      fish.scatter.lastX = pos.x;
      fish.scatter.lastZ = pos.z;

      const tailFreq = 8.4 + fish.scatter.panic * 14.5;
      const swimSin = Math.sin(elapsed * tailFreq + fish.phase);
      if (fish.tail) {
        const tailAmp = 0.52 + fish.scatter.panic * 0.34;
        fish.tail.rotation.y = swimSin * tailAmp;
      }
      if (fish.body) {
        fish.body.rotation.y = -swimSin * 0.09;
      }
    });
  });

  return (
    <group>
      {fishes.map((fish, index) => (
        <group
          key={`fish-${index}`}
          ref={(node) => {
            fish.group = node;
            runtime.current[index] = fish;
          }}
          scale={fish.scale}
          renderOrder={2}
        >
          <mesh
            geometry={bodyGeometry}
            ref={(node) => {
              fish.body = node;
            }}
            renderOrder={2}
          >
            <meshPhysicalMaterial
              color={fish.school.color}
              emissive={fish.school.color}
              emissiveIntensity={0.78}
              roughness={0.22}
              metalness={0.1}
              clearcoat={0.9}
              toneMapped={false}
            />
          </mesh>
          <mesh
            geometry={tailGeometry}
            position={[0, 0, -0.175]}
            ref={(node) => {
              fish.tail = node;
            }}
          >
            <meshStandardMaterial
              color={fish.school.color}
              emissive={fish.school.color}
              emissiveIntensity={0.62}
              transparent
              opacity={0.76}
              roughness={0.35}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh geometry={dorsalGeometry} position={[0, 0.055, 0.01]}>
            <meshStandardMaterial
              color={fish.school.color}
              emissive={fish.school.color}
              emissiveIntensity={0.55}
              transparent
              opacity={0.7}
              roughness={0.4}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0.044, 0.022, 0.125]}>
            <sphereGeometry args={[0.012, 6, 5]} />
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
          <mesh position={[-0.044, 0.022, 0.125]}>
            <sphereGeometry args={[0.012, 6, 5]} />
            <meshBasicMaterial color="#FFFFFF" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 虹彩呼吸收缩水母（6 只，clearcoat 1 + iridescence 0.65 + 多段波浪触须） */
/* ------------------------------------------------------------------ */

interface JellyfishConfig {
  centerX: number;
  centerZ: number;
  driftRadius: number;
  depth: number;
  scale: number;
  speed: number;
  phase: number;
  color: string;
  coreColor: string;
}

const JELLYFISH_CONFIGS: JellyfishConfig[] = [
  {
    centerX: -8.6,
    centerZ: 7.4,
    driftRadius: 1.15,
    depth: 1.35,
    scale: 1.05,
    speed: 0.14,
    phase: 0.4,
    color: '#FF9FD6',
    coreColor: '#FFE5F4',
  },
  {
    centerX: 8.8,
    centerZ: -7.5,
    driftRadius: 1.25,
    depth: 1.45,
    scale: 1.12,
    speed: 0.12,
    phase: 1.9,
    color: '#7BF5DD',
    coreColor: '#B8FFF0',
  },
  {
    centerX: 10.2,
    centerZ: 2.8,
    driftRadius: 0.95,
    depth: 1.2,
    scale: 0.92,
    speed: 0.16,
    phase: 3.1,
    color: '#FFD875',
    coreColor: '#FFF3BA',
  },
  {
    centerX: 9.8,
    centerZ: 9.2,
    driftRadius: 1.0,
    depth: 1.4,
    scale: 0.98,
    speed: 0.13,
    phase: 4.4,
    color: '#B99CFF',
    coreColor: '#E4D4FF',
  },
  {
    centerX: -9.4,
    centerZ: -8.2,
    driftRadius: 1.1,
    depth: 1.38,
    scale: 1.02,
    speed: 0.15,
    phase: 5.7,
    color: '#8CE8FF',
    coreColor: '#D6FAFF',
  },
  {
    centerX: 5.8,
    centerZ: -8.2,
    driftRadius: 0.92,
    depth: 1.28,
    scale: 0.88,
    speed: 0.15,
    phase: 2.6,
    color: '#A8FFDC',
    coreColor: '#E8FFF6',
  },
];

interface JellyfishRuntime {
  config: JellyfishConfig;
  group: THREE.Group | null;
  bellGroup: THREE.Group | null;
  tentacleUppers: Array<THREE.Group | null>;
  tentacleLowers: Array<THREE.Group | null>;
  oralArms: Array<THREE.Group | null>;
  bellMaterial: THREE.MeshPhysicalMaterial;
  coreMaterial: THREE.MeshBasicMaterial;
  tentacleMaterial: THREE.MeshStandardMaterial;
  pulsePhase: number;
  scatter: ScatterBody;
}

function GlowJellyfish() {
  const lastSeqRef = useRef(seaScatterSignal.current.seq);

  const domeGeometry = useMemo(
    () => new THREE.SphereGeometry(0.28, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
    [],
  );
  const coreGeometry = useMemo(() => {
    const geometry = new THREE.SphereGeometry(0.118, 12, 10);
    geometry.scale(1, 0.72, 1);
    return geometry;
  }, []);
  const rimGeometry = useMemo(() => {
    const geometry = new THREE.TorusGeometry(0.262, 0.018, 8, 28);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }, []);

  // 多段关节式触须：上段 + 下段，跟随相位差自然波浪起伏
  const tentacleUpperGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.025, -0.14, 0.015),
      new THREE.Vector3(-0.02, -0.28, -0.01),
    ]);
    return new THREE.TubeGeometry(curve, 7, 0.014, 5, false);
  }, []);

  const tentacleLowerGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.028, -0.15, -0.015),
      new THREE.Vector3(-0.022, -0.32, 0.018),
    ]);
    return new THREE.TubeGeometry(curve, 7, 0.01, 5, false);
  }, []);

  const oralArmGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.025, -0.16, 0.025),
      new THREE.Vector3(0.025, -0.34, -0.02),
      new THREE.Vector3(-0.015, -0.48, 0.01),
    ]);
    return new THREE.TubeGeometry(curve, 9, 0.02, 5, false);
  }, []);

  const jellies = useMemo<JellyfishRuntime[]>(() => {
    return JELLYFISH_CONFIGS.map((config) => {
      const bellMaterial = new THREE.MeshPhysicalMaterial({
        color: config.color,
        emissive: new THREE.Color(config.color),
        emissiveIntensity: 0.56,
        roughness: 0.1,
        metalness: 0.02,
        transparent: true,
        opacity: 0.66,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
        iridescence: 0.65,
        iridescenceIOR: 1.34,
        sheen: 0.8,
        sheenColor: new THREE.Color(config.coreColor),
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const coreMaterial = new THREE.MeshBasicMaterial({
        color: new THREE.Color(config.coreColor).multiplyScalar(1.2),
        transparent: true,
        opacity: 0.86,
        toneMapped: false,
      });

      const tentacleMaterial = new THREE.MeshStandardMaterial({
        color: config.color,
        emissive: config.color,
        emissiveIntensity: 0.72,
        roughness: 0.34,
        transparent: true,
        opacity: 0.66,
        toneMapped: false,
      });

      return {
        config,
        group: null,
        bellGroup: null,
        tentacleUppers: [],
        tentacleLowers: [],
        oralArms: [],
        bellMaterial,
        coreMaterial,
        tentacleMaterial,
        pulsePhase: config.phase,
        scatter: createScatterBody(),
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      domeGeometry.dispose();
      coreGeometry.dispose();
      rimGeometry.dispose();
      tentacleUpperGeo.dispose();
      tentacleLowerGeo.dispose();
      oralArmGeometry.dispose();
      jellies.forEach((jelly) => {
        jelly.bellMaterial.dispose();
        jelly.coreMaterial.dispose();
        jelly.tentacleMaterial.dispose();
      });
    };
  }, [
    domeGeometry,
    coreGeometry,
    rimGeometry,
    tentacleUpperGeo,
    tentacleLowerGeo,
    oralArmGeometry,
    jellies,
  ]);

  const tentacleAnchors = useMemo(
    () =>
      Array.from({ length: 6 }, (_, index) => {
        const angle = (index / 6) * Math.PI * 2;
        return {
          x: Math.cos(angle) * 0.16,
          z: Math.sin(angle) * 0.16,
          angle,
        };
      }),
    [],
  );

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.05);
    const signal = seaScatterSignal.current;
    const hasNewImpulse = signal.seq !== lastSeqRef.current;
    if (hasNewImpulse) {
      lastSeqRef.current = signal.seq;
    }

    jellies.forEach((jelly, jellyIdx) => {
      if (!jelly.group) {
        return;
      }

      const { config, scatter } = jelly;
      const driftAngle = config.phase + elapsed * config.speed;
      const baseX = config.centerX + Math.cos(driftAngle) * config.driftRadius;
      const baseZ = config.centerZ + Math.sin(driftAngle * 0.85) * config.driftRadius;

      if (!scatter.initialized) {
        scatter.lastX = baseX;
        scatter.lastZ = baseZ;
        scatter.initialized = true;
      }

      if (hasNewImpulse) {
        applyScatterImpulse(
          scatter,
          scatter.lastX,
          scatter.lastZ,
          signal.x,
          signal.z,
          signal.strength,
          config.phase,
          2.6,
          0.38,
        );
      }

      const pos = stepScatterBody(
        scatter,
        baseX,
        baseZ,
        safeDelta,
        2.3,
        0.9,
        0.65,
      );

      jelly.pulsePhase += safeDelta * (2.25 + scatter.panic * 4.4);
      // 非对称呼吸游动脉冲：用力收缩喷水 -> 柔和舒展滑翔
      const rawSin = Math.sin(jelly.pulsePhase);
      const pulse = rawSin + 0.28 * Math.sin(jelly.pulsePhase * 2.0 - 0.5);
      const pulseGlow = 0.5 + 0.5 * rawSin;

      const ground = terrainHeightAt(pos.x, pos.z);
      const floatBob = Math.sin(jelly.pulsePhase - 0.65) * 0.11;
      const desiredY = WATER_LEVEL - config.depth + scatter.offsetY + floatBob;
      const y = THREE.MathUtils.clamp(desiredY, ground + 0.68, WATER_LEVEL - 0.44);

      jelly.group.position.set(pos.x, y, pos.z);

      const vx = safeDelta > 0.0001 ? (pos.x - scatter.lastX) / safeDelta : 0;
      const vz = safeDelta > 0.0001 ? (pos.z - scatter.lastZ) / safeDelta : 0;
      const tiltZ = THREE.MathUtils.clamp(-vx * 0.14, -0.35, 0.35);
      const tiltX = THREE.MathUtils.clamp(vz * 0.14, -0.35, 0.35);
      jelly.group.rotation.z = THREE.MathUtils.damp(jelly.group.rotation.z, tiltZ, 4.5, safeDelta);
      jelly.group.rotation.x = THREE.MathUtils.damp(jelly.group.rotation.x, tiltX, 4.5, safeDelta);
      jelly.group.rotation.y = elapsed * 0.18 + jellyIdx * 1.1;

      scatter.lastX = pos.x;
      scatter.lastZ = pos.z;

      if (jelly.bellGroup) {
        const scaleXZ = 1 - 0.16 * pulse;
        const scaleY = 1 + 0.21 * pulse;
        jelly.bellGroup.scale.set(scaleXZ, scaleY, scaleXZ);
      }

      jelly.bellMaterial.emissiveIntensity =
        0.46 + pulseGlow * 0.44 + scatter.panic * 0.55;
      jelly.coreMaterial.opacity = 0.72 + pulseGlow * 0.22;
      jelly.tentacleMaterial.emissiveIntensity =
        0.55 + pulseGlow * 0.38 + scatter.panic * 0.48;

      const tentacleSpeed = 2.6 + scatter.panic * 5.0;
      const tentacleAmp = 0.17 + scatter.panic * 0.22;
      jelly.tentacleUppers.forEach((upper, tIdx) => {
        const lower = jelly.tentacleLowers[tIdx];
        const tPhase = elapsed * tentacleSpeed + tIdx * 1.05 + config.phase;
        if (upper) {
          upper.rotation.x = Math.sin(tPhase) * tentacleAmp + pulse * 0.1;
          upper.rotation.z = Math.cos(tPhase * 0.85) * tentacleAmp;
        }
        if (lower) {
          // 下段触须滞后 1.1 rad，形成丝滑水流波浪传导感
          lower.rotation.x = Math.sin(tPhase - 1.1) * tentacleAmp * 1.35;
          lower.rotation.z = Math.cos(tPhase * 0.85 - 1.1) * tentacleAmp * 1.25;
        }
      });

      jelly.oralArms.forEach((arm, armIdx) => {
        if (!arm) return;
        const tPhase = elapsed * (tentacleSpeed * 0.85) + armIdx * 1.8 + config.phase;
        arm.rotation.x = Math.sin(tPhase - 0.4) * tentacleAmp * 0.85;
        arm.rotation.z = Math.cos(tPhase * 0.9) * tentacleAmp * 0.75;
      });
    });
  });

  return (
    <group>
      {jellies.map((jelly, jellyIndex) => (
        <group
          key={`jellyfish-${jellyIndex}`}
          ref={(node) => {
            jelly.group = node;
          }}
          scale={jelly.config.scale}
          renderOrder={2}
        >
          <group
            ref={(node) => {
              jelly.bellGroup = node;
            }}
          >
            <mesh
              geometry={domeGeometry}
              material={jelly.bellMaterial}
              position={[0, -0.05, 0]}
              renderOrder={2}
            />
            <mesh
              geometry={rimGeometry}
              material={jelly.tentacleMaterial}
              position={[0, -0.045, 0]}
              renderOrder={2}
            />
            <mesh
              geometry={coreGeometry}
              material={jelly.coreMaterial}
              position={[0, 0.055, 0]}
              renderOrder={2}
            />
          </group>

          {tentacleAnchors.map((anchor, tentacleIndex) => (
            <group
              key={`jelly-tentacle-${jellyIndex}-${tentacleIndex}`}
              position={[anchor.x, -0.04, anchor.z]}
              rotation={[0, anchor.angle, 0]}
              ref={(node) => {
                jelly.tentacleUppers[tentacleIndex] = node;
              }}
            >
              <mesh
                geometry={tentacleUpperGeo}
                material={jelly.tentacleMaterial}
                renderOrder={2}
              />
              <group
                position={[-0.02, -0.28, -0.01]}
                ref={(node) => {
                  jelly.tentacleLowers[tentacleIndex] = node;
                }}
              >
                <mesh
                  geometry={tentacleLowerGeo}
                  material={jelly.tentacleMaterial}
                  renderOrder={2}
                />
              </group>
            </group>
          ))}

          {[-1, 1].map((side, oralIndex) => (
            <group
              key={`jelly-oral-${jellyIndex}-${oralIndex}`}
              position={[side * 0.045, -0.02, 0]}
              ref={(node) => {
                jelly.oralArms[oralIndex] = node;
              }}
            >
              <mesh
                geometry={oralArmGeometry}
                material={jelly.tentacleMaterial}
                renderOrder={2}
              />
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 星光小鳐鱼（MantaRay：自定义翼展网格 + 正弦波扇翼 + 发光纤尾）          */
/* ------------------------------------------------------------------ */

const MANTA_WING_SPAN = 1.26;

interface MantaWingMeshData {
  geometry: THREE.BufferGeometry;
  basePositions: Float32Array;
  baseNormals: Float32Array;
}

function createMantaWingGeometry(): MantaWingMeshData {
  const segU = 22;
  const segV = 12;
  const cols = segU + 1;
  const rows = segV + 1;
  const gridVerts = cols * rows;

  const positions = new Float32Array(gridVerts * 2 * 3);
  const colors = new Float32Array(gridVerts * 2 * 3);
  const indices: number[] = [];

  const dorsalDeep = new THREE.Color('#195382');
  const dorsalWing = new THREE.Color('#3BA8D8');
  const dorsalGlow = new THREE.Color('#80F9FF');
  const bellyLight = new THREE.Color('#D5FFF7');
  const scratchCol = new THREE.Color();

  const zFrontAt = (ax: number) => {
    const headCurve = 0.62 * (1 - Math.pow(ax, 1.35));
    const sweepBack = -0.14 * Math.pow(ax, 1.2);
    const cephalicIndent = -0.06 * Math.exp(-Math.pow((ax - 0.14) / 0.09, 2));
    return headCurve + sweepBack + cephalicIndent;
  };

  const zBackAt = (ax: number) => -0.56 * (1 - ax * 0.62) - 0.06 * Math.sin(ax * Math.PI);

  for (let side = 0; side < 2; side += 1) {
    const signY = side === 0 ? 1 : -1;
    const baseVertex = side * gridVerts;

    for (let iv = 0; iv <= segV; iv += 1) {
      const v = iv / segV;
      for (let iu = 0; iu <= segU; iu += 1) {
        const u = (iu / segU) * 2 - 1;
        const ax = Math.abs(u);
        const x = u * MANTA_WING_SPAN;
        const z = THREE.MathUtils.lerp(zBackAt(ax), zFrontAt(ax), v);

        const chordBell = Math.sin(v * Math.PI);
        const spanBell = Math.pow(Math.max(0, 1 - ax * 0.94), 1.35);
        const halfThick = (0.012 + 0.11 * spanBell) * Math.pow(chordBell, 0.72);
        const y = signY * halfThick + 0.015 * chordBell * (1 - ax);

        const idx3 = (baseVertex + iv * cols + iu) * 3;
        positions[idx3] = x;
        positions[idx3 + 1] = y;
        positions[idx3 + 2] = z;

        if (side === 0) {
          const stripe =
            Math.exp(-Math.pow((ax - 0.34) / 0.15, 2)) *
            Math.exp(-Math.pow((v - 0.58) / 0.22, 2));
          const tipGlow = Math.pow(ax, 1.6) * 0.72;
          scratchCol.copy(dorsalDeep).lerp(dorsalWing, ax * 0.85);
          scratchCol.lerp(dorsalGlow, Math.min(1, stripe * 0.85 + tipGlow * 0.55));
        } else {
          scratchCol.copy(bellyLight).lerp(dorsalWing, ax * 0.28);
        }
        colors[idx3] = scratchCol.r;
        colors[idx3 + 1] = scratchCol.g;
        colors[idx3 + 2] = scratchCol.b;
      }
    }
  }

  // 顶面与底面三角形索引（保证法线朝外）
  for (let iv = 0; iv < segV; iv += 1) {
    for (let iu = 0; iu < segU; iu += 1) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);

      const ba = gridVerts + a;
      const bb = gridVerts + b;
      const bc = gridVerts + c;
      const bd = gridVerts + d;
      indices.push(ba, bc, bb, bb, bc, bd);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const normalAttr = geometry.getAttribute('normal');
  const basePositions = new Float32Array(positions);
  const baseNormals = new Float32Array(normalAttr.array as Float32Array);

  return { geometry, basePositions, baseNormals };
}

function MantaRay() {
  const groupRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Mesh>(null);
  const wingMeshData = useMemo(createMantaWingGeometry, []);

  const tailGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.01, -0.5),
      new THREE.Vector3(0, -0.015, -0.92),
      new THREE.Vector3(0, 0.02, -1.35),
      new THREE.Vector3(0, 0.04, -1.72),
    ]);
    return new THREE.TubeGeometry(curve, 12, 0.018, 6, false);
  }, []);

  const lobeGeometry = useMemo(() => {
    const geo = new THREE.CapsuleGeometry(0.032, 0.14, 4, 6);
    geo.rotateX(Math.PI / 2);
    return geo;
  }, []);

  const bodyMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        emissive: '#1D6B9E',
        emissiveIntensity: 0.45,
        roughness: 0.16,
        metalness: 0.06,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        iridescence: 0.55,
        iridescenceIOR: 1.33,
      }),
    [],
  );

  const tailMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#8BF7FF',
        emissive: '#6CEEFF',
        emissiveIntensity: 0.82,
        roughness: 0.25,
        transparent: true,
        opacity: 0.88,
        toneMapped: false,
      }),
    [],
  );

  // 西南深水泻湖宽阔游弋环线（depth >= 1.65，圆角盒内零碰壁）
  const glideCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-10.1, WATER_LEVEL - 1.15, 6.0),
          new THREE.Vector3(-9.4, WATER_LEVEL - 1.25, 9.7),
          new THREE.Vector3(-5.8, WATER_LEVEL - 1.12, 10.2),
          new THREE.Vector3(-5.5, WATER_LEVEL - 1.05, 7.2),
          new THREE.Vector3(-7.6, WATER_LEVEL - 1.15, 5.1),
        ],
        true,
        'centripetal',
        0.5,
      ),
    [],
  );

  const scratchPos = useMemo(() => new THREE.Vector3(), []);
  const scratchTangent = useMemo(() => new THREE.Vector3(), []);
  const scratchNextTangent = useMemo(() => new THREE.Vector3(), []);
  const scratchYawRef = useRef(0);
  const scratchRollRef = useRef(0);

  useEffect(() => {
    return () => {
      wingMeshData.geometry.dispose();
      tailGeometry.dispose();
      lobeGeometry.dispose();
      bodyMaterial.dispose();
      tailMaterial.dispose();
    };
  }, [wingMeshData, tailGeometry, lobeGeometry, bodyMaterial, tailMaterial]);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const elapsed = state.clock.elapsedTime;
    const safeDelta = Math.min(delta, 0.05);

    // 1. 慢速优雅巡游轨迹 + 顺滑转弯倾斜（bank roll）
    const t = (elapsed * 0.042) % 1;
    const tAhead = (t + 0.015) % 1;
    glideCurve.getPointAt(t, scratchPos);
    glideCurve.getTangentAt(t, scratchTangent);
    glideCurve.getTangentAt(tAhead, scratchNextTangent);

    const groundY = terrainHeightAt(scratchPos.x, scratchPos.z);
    const bob = Math.sin(elapsed * 1.45) * 0.06;
    const clampedY = THREE.MathUtils.clamp(
      scratchPos.y + bob,
      groundY + 0.56,
      WATER_LEVEL - 0.55,
    );
    group.position.set(scratchPos.x, clampedY, scratchPos.z);

    const desiredYaw = Math.atan2(scratchTangent.x, scratchTangent.z);
    let yawDiff = desiredYaw - scratchYawRef.current;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    scratchYawRef.current += yawDiff * Math.min(1, safeDelta * 5.5);

    const nextYaw = Math.atan2(scratchNextTangent.x, scratchNextTangent.z);
    let turnRate = nextYaw - desiredYaw;
    while (turnRate > Math.PI) turnRate -= Math.PI * 2;
    while (turnRate < -Math.PI) turnRate += Math.PI * 2;
    const desiredRoll = THREE.MathUtils.clamp(-turnRate * 4.8, -0.38, 0.38);
    scratchRollRef.current = THREE.MathUtils.damp(
      scratchRollRef.current,
      desiredRoll,
      3.5,
      safeDelta,
    );

    group.rotation.set(
      THREE.MathUtils.clamp(-scratchTangent.y * 0.65, -0.22, 0.22),
      scratchYawRef.current,
      scratchRollRef.current,
    );

    // 2. 实时正弦波扇翼变形 + 解析法线更新
    const posAttr = wingMeshData.geometry.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = wingMeshData.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const baseP = wingMeshData.basePositions;
    const baseN = wingMeshData.baseNormals;
    const flapPhase = elapsed * 2.15;

    for (let i = 0; i < posAttr.count; i += 1) {
      const i3 = i * 3;
      const bx = baseP[i3];
      const by = baseP[i3 + 1];
      const bz = baseP[i3 + 2];

      const ax = Math.abs(bx) / MANTA_WING_SPAN;
      const flex = Math.pow(ax, 1.36);
      const wavePhase = flapPhase - ax * 1.65 - bz * 0.8;
      const sinP = Math.sin(wavePhase);
      const cosP = Math.cos(wavePhase);
      const dy = sinP * flex * 0.34;

      posAttr.setY(i, by + dy);

      if (ax > 0.02) {
        const signX = bx >= 0 ? 1 : -1;
        const dFlex = (1.36 * Math.pow(ax, 0.36)) / MANTA_WING_SPAN;
        const slopeX =
          signX * (dFlex * sinP - (flex * 1.65) / MANTA_WING_SPAN * cosP) * 0.34;
        const bnx = baseN[i3];
        const bny = baseN[i3 + 1];
        const bnz = baseN[i3 + 2];
        const nx = bnx - bny * slopeX;
        const invLen = 1 / (Math.hypot(nx, bny, bnz) || 1);
        normAttr.setXYZ(i, nx * invLen, bny * invLen, bnz * invLen);
      }
    }
    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;

    if (tailRef.current) {
      tailRef.current.rotation.y = Math.sin(flapPhase - 1.4) * 0.16;
      tailRef.current.rotation.x = Math.cos(flapPhase - 1.1) * 0.08;
    }
  });

  return (
    <group ref={groupRef} scale={0.92} renderOrder={2}>
      <mesh geometry={wingMeshData.geometry} material={bodyMaterial} renderOrder={2} />
      <mesh ref={tailRef} geometry={tailGeometry} material={tailMaterial} renderOrder={2} />

      {/* 头部双侧头鳍（cephalic lobes） */}
      <mesh
        geometry={lobeGeometry}
        material={tailMaterial}
        position={[0.17, -0.01, 0.56]}
        rotation={[0.08, -0.18, 0]}
        renderOrder={2}
      />
      <mesh
        geometry={lobeGeometry}
        material={tailMaterial}
        position={[-0.17, -0.01, 0.56]}
        rotation={[0.08, 0.18, 0]}
        renderOrder={2}
      />

      {/* 微光双眸 */}
      <mesh position={[0.16, 0.045, 0.44]}>
        <sphereGeometry args={[0.018, 6, 5]} />
        <meshBasicMaterial color="#E6FFFF" toneMapped={false} />
      </mesh>
      <mesh position={[-0.16, 0.045, 0.44]}>
        <sphereGeometry args={[0.018, 6, 5]} />
        <meshBasicMaterial color="#E6FFFF" toneMapped={false} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 2 块摇曳浮冰 + 可点击挥手小企鹅（FloatingIceFloes）                    */
/* ------------------------------------------------------------------ */

function createIceFloeGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const random = createRandom(seed);
  const shape = new THREE.Shape();
  const points = 9;
  for (let i = 0; i < points; i += 1) {
    const angle = (i / points) * Math.PI * 2;
    const r = radius * (0.82 + random() * 0.34);
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r * 0.86;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -0.08, 0);
  geo.computeVertexNormals();
  return geo;
}

function FloatingIceFloes() {
  const floe1Ref = useRef<THREE.Group>(null);
  const floe2Ref = useRef<THREE.Group>(null);
  const penguinBodyRef = useRef<THREE.Group>(null);
  const leftFlipperRef = useRef<THREE.Group>(null);
  const rightFlipperRef = useRef<THREE.Group>(null);
  const tapAnimRef = useRef(0);
  const elapsedRef = useRef(0);

  const floe1Geo = useMemo(() => createIceFloeGeometry(0.76, 112233), []);
  const floe2Geo = useMemo(() => createIceFloeGeometry(0.64, 445566), []);
  const snowCapGeo = useMemo(() => {
    const geo = new THREE.CylinderGeometry(0.56, 0.64, 0.06, 12);
    geo.scale(1.0, 1.0, 0.86);
    return geo;
  }, []);

  const iceMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#DDF6FF',
        emissive: '#3C92B0',
        emissiveIntensity: 0.22,
        roughness: 0.18,
        metalness: 0.02,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        sheen: 0.5,
      }),
    [],
  );

  const snowCapMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#F4FAFF',
        roughness: 0.86,
        metalness: 0.02,
      }),
    [],
  );

  const penguinNavyMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#243552', roughness: 0.52 }),
    [],
  );
  const penguinWhiteMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#F7FBFF', roughness: 0.62 }),
    [],
  );
  const penguinOrangeMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#FFB046', roughness: 0.42 }),
    [],
  );
  const penguinScarfMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FF708D',
        emissive: '#A82644',
        emissiveIntensity: 0.25,
        roughness: 0.68,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      floe1Geo.dispose();
      floe2Geo.dispose();
      snowCapGeo.dispose();
      iceMaterial.dispose();
      snowCapMaterial.dispose();
      penguinNavyMat.dispose();
      penguinWhiteMat.dispose();
      penguinOrangeMat.dispose();
      penguinScarfMat.dispose();
    };
  }, [
    floe1Geo,
    floe2Geo,
    snowCapGeo,
    iceMaterial,
    snowCapMaterial,
    penguinNavyMat,
    penguinWhiteMat,
    penguinOrangeMat,
    penguinScarfMat,
  ]);

  const handlePenguinTap = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    tapAnimRef.current = 1.0;
    const elapsed = elapsedRef.current;
    triggerSeaRipple(-8.8, 7.6, elapsed);
    injectSeaDisturbance(-8.8, 7.6, 0.92, 1.02, elapsed);
    triggerShoreSplash(-8.8, 7.6, 1.0);
    playWaterPlop(0.9);
  };

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    elapsedRef.current = elapsed;
    const safeDelta = Math.min(delta, 0.06);

    if (tapAnimRef.current > 0) {
      tapAnimRef.current = Math.max(0, tapAnimRef.current - safeDelta * 0.56);
    }
    const excitement = tapAnimRef.current;

    if (floe1Ref.current) {
      const wave1 = sampleOceanWaveAt(-8.8, 7.6, elapsed);
      const rockExtra = Math.sin(elapsed * 8.5) * excitement * 0.1;
      floe1Ref.current.position.y =
        WATER_LEVEL + wave1.y * 0.92 + 0.02 - excitement * 0.03;
      floe1Ref.current.rotation.x = THREE.MathUtils.clamp(wave1.slopeZ * 0.65, -0.26, 0.26) + rockExtra;
      floe1Ref.current.rotation.z = THREE.MathUtils.clamp(-wave1.slopeX * 0.65, -0.26, 0.26);
      floe1Ref.current.rotation.y = 0.52 + Math.sin(elapsed * 0.28) * 0.08;
    }

    if (floe2Ref.current) {
      const wave2 = sampleOceanWaveAt(9.8, -6.2, elapsed);
      floe2Ref.current.position.y = WATER_LEVEL + wave2.y * 0.92 + 0.02;
      floe2Ref.current.rotation.x = THREE.MathUtils.clamp(wave2.slopeZ * 0.68, -0.28, 0.28);
      floe2Ref.current.rotation.z = THREE.MathUtils.clamp(-wave2.slopeX * 0.68, -0.28, 0.28);
      floe2Ref.current.rotation.y = -0.35 + Math.cos(elapsed * 0.24) * 0.07;
    }

    if (penguinBodyRef.current) {
      const hop = Math.abs(Math.sin(elapsed * 8.5)) * excitement * 0.16;
      const waddle = Math.sin(elapsed * 2.1) * 0.045;
      const squashY = 1 + Math.sin(elapsed * 16.0) * excitement * 0.12;
      const squashXZ = 1 / Math.sqrt(squashY);
      penguinBodyRef.current.position.y = 0.14 + hop;
      penguinBodyRef.current.rotation.z = waddle;
      penguinBodyRef.current.scale.set(squashXZ, squashY, squashXZ);
    }

    const idleWave = Math.max(0, Math.sin(elapsed * 0.9) - 0.55) * 0.7;
    const flapSpeed = excitement > 0 ? 15.0 : 4.2;
    const flapAmp = excitement > 0 ? 0.82 * excitement + 0.25 : idleWave;
    if (leftFlipperRef.current) {
      leftFlipperRef.current.rotation.z = 0.35 + Math.abs(Math.sin(elapsed * flapSpeed)) * flapAmp;
    }
    if (rightFlipperRef.current) {
      rightFlipperRef.current.rotation.z =
        -(0.35 + Math.abs(Math.sin(elapsed * flapSpeed + 0.3)) * flapAmp);
    }
  });

  return (
    <group>
      {/* 西南泻湖主浮冰（[-8.8, WATER_LEVEL, 7.6]）+ 挥手迷你小企鹅 */}
      <group
        ref={floe1Ref}
        position={[-8.8, WATER_LEVEL, 7.6]}
        onClick={handlePenguinTap}
        onPointerOver={(event) => {
          event.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = '';
        }}
      >
        <mesh geometry={floe1Geo} material={iceMaterial} castShadow receiveShadow renderOrder={5} />
        <mesh
          geometry={snowCapGeo}
          material={snowCapMaterial}
          position={[0, 0.11, 0]}
          receiveShadow
          renderOrder={5}
        />

        {/* 可爱圆滚滚雪企鹅 */}
        <group ref={penguinBodyRef} position={[0, 0.14, 0.04]} scale={1.06}>
          {/* 胖圆身躯 */}
          <mesh material={penguinNavyMat} position={[0, 0.22, 0]} scale={[0.92, 1.15, 0.88]} castShadow>
            <sphereGeometry args={[0.19, 14, 12]} />
          </mesh>
          {/* 奶白肚皮 */}
          <mesh material={penguinWhiteMat} position={[0, 0.2, 0.075]} scale={[0.76, 0.96, 0.62]}>
            <sphereGeometry args={[0.16, 12, 10]} />
          </mesh>
          {/* 圆头 */}
          <mesh material={penguinNavyMat} position={[0, 0.44, 0.02]} castShadow>
            <sphereGeometry args={[0.135, 14, 12]} />
          </mesh>
          {/* 脸颊白绒 */}
          <mesh material={penguinWhiteMat} position={[0.042, 0.425, 0.095]} scale={[0.68, 0.72, 0.55]}>
            <sphereGeometry args={[0.065, 10, 8]} />
          </mesh>
          <mesh material={penguinWhiteMat} position={[-0.042, 0.425, 0.095]} scale={[0.68, 0.72, 0.55]}>
            <sphereGeometry args={[0.065, 10, 8]} />
          </mesh>
          {/* 圆润橙色小嘴 */}
          <mesh material={penguinOrangeMat} position={[0, 0.415, 0.148]} scale={[1.2, 0.65, 1.35]}>
            <sphereGeometry args={[0.032, 8, 6]} />
          </mesh>
          {/* 亮晶晶眼睛 */}
          <mesh position={[0.048, 0.452, 0.125]}>
            <sphereGeometry args={[0.017, 8, 6]} />
            <meshBasicMaterial color="#0E1525" />
          </mesh>
          <mesh position={[-0.048, 0.452, 0.125]}>
            <sphereGeometry args={[0.017, 8, 6]} />
            <meshBasicMaterial color="#0E1525" />
          </mesh>
          {/* 冬日小围巾 */}
          <mesh
            material={penguinScarfMat}
            position={[0, 0.34, 0.01]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <torusGeometry args={[0.125, 0.032, 7, 16]} />
          </mesh>
          <mesh
            material={penguinScarfMat}
            position={[0.09, 0.28, 0.09]}
            rotation={[0.25, 0, -0.35]}
          >
            <capsuleGeometry args={[0.022, 0.08, 4, 6]} />
          </mesh>

          {/* 左右可挥动小鳍翅 */}
          <group
            ref={leftFlipperRef}
            position={[0.16, 0.27, 0.01]}
            rotation={[0, 0, 0.35]}
          >
            <mesh material={penguinNavyMat} position={[0.055, -0.05, 0]} scale={[0.45, 1.15, 0.72]}>
              <sphereGeometry args={[0.075, 10, 8]} />
            </mesh>
          </group>
          <group
            ref={rightFlipperRef}
            position={[-0.16, 0.27, 0.01]}
            rotation={[0, 0, -0.35]}
          >
            <mesh material={penguinNavyMat} position={[-0.055, -0.05, 0]} scale={[0.45, 1.15, 0.72]}>
              <sphereGeometry args={[0.075, 10, 8]} />
            </mesh>
          </group>

          {/* 小脚丫 */}
          <mesh material={penguinOrangeMat} position={[0.068, 0.015, 0.075]} scale={[0.8, 0.38, 1.25]}>
            <sphereGeometry args={[0.052, 8, 6]} />
          </mesh>
          <mesh material={penguinOrangeMat} position={[-0.068, 0.015, 0.075]} scale={[0.8, 0.38, 1.25]}>
            <sphereGeometry args={[0.052, 8, 6]} />
          </mesh>

          {/* 宽松隐形点击碰撞球，确保触屏轻松点击小企鹅 */}
          <mesh>
            <sphereGeometry args={[0.58, 10, 8]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </group>
      </group>

      {/* 东北开阔水湾浮冰（[9.8, WATER_LEVEL, -6.2]） */}
      <group ref={floe2Ref} position={[9.8, WATER_LEVEL, -6.2]}>
        <mesh geometry={floe2Geo} material={iceMaterial} castShadow receiveShadow renderOrder={5} />
        <mesh
          geometry={snowCapGeo}
          material={snowCapMaterial}
          position={[0, 0.1, 0]}
          scale={0.84}
          receiveShadow
          renderOrder={5}
        />
        {/* 小晶簇冰块点缀 */}
        <mesh position={[-0.18, 0.18, -0.08]} rotation={[0.18, 0.5, 0.12]}>
          <octahedronGeometry args={[0.11, 0]} />
          <meshPhysicalMaterial
            color="#B8FFF4"
            emissive="#4FE2D8"
            emissiveIntensity={0.35}
            roughness={0.12}
            clearcoat={1}
          />
        </mesh>
        <mesh position={[0.14, 0.15, 0.1]} rotation={[-0.15, -0.4, 0.2]}>
          <octahedronGeometry args={[0.075, 0]} />
          <meshPhysicalMaterial
            color="#D6F8FF"
            emissive="#64C8FF"
            emissiveIntensity={0.3}
            roughness={0.14}
            clearcoat={1}
          />
        </mesh>
      </group>
    </group>
  );
}

export default function UnderwaterLife() {
  return (
    <group>
      <CoralReef />
      <SeaAnemones />
      <KelpForest />
      <PearlSeashells />
      <SeabedPebbles />
      <JellyBubbles />
      <GlowFish />
      <GlowJellyfish />
      <MantaRay />
      <FloatingIceFloes />
    </group>
  );
}
