/**
 * 高分段圆润岛屿几何生成器（spec §2.3）。
 *
 * 以极坐标环形网格代替低面数棱角块体：顶部平缓雪坡 → 中层冰蓝岩壁 →
 * 水下暗礁，并通过顶点色做柔和过渡；底部封口保证几何闭合。
 */

import * as THREE from 'three';

export interface IslandGeometryOptions {
  center: [number, number];
  radius: number;
  stretch?: [number, number];
  /** 岛顶相对水面的高度。 */
  height: number;
  seed: number;
  angularSegments?: number;
  radialRings?: number;
}

const SNOW = new THREE.Color('#F1F5FA');
const SNOW_SHADE = new THREE.Color('#D7E7F5');
const ROCK = new THREE.Color('#465B7E');
const ABYSS = new THREE.Color('#1A2542');

function smootherstep(value: number): number {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** 外轮廓的柔和起伏，让圆岛不是标准圆。 */
function boundaryWobble(angle: number, seed: number): number {
  return (
    1 +
    0.055 * Math.sin(angle * 3 + seed) +
    0.032 * Math.sin(angle * 5 - seed * 1.7) +
    0.018 * Math.sin(angle * 8 + seed * 0.6)
  );
}

/** 雪坡轻微起伏，避免完全几何化的圆锥感。 */
function dune(angle: number, t: number, seed: number): number {
  return (
    0.085 *
    Math.sin(angle * 6 + seed * 2.3) *
    Math.sin(t * Math.PI * 1.25) *
    Math.max(0, 1 - t / 0.78)
  );
}

function plateauProfile(t: number, height: number): number {
  if (t <= 0.62) {
    const k = t / 0.62;
    return height * (0.985 + 0.015 * Math.cos(k * Math.PI * 0.5));
  }
  if (t <= 0.84) {
    const k = smootherstep((t - 0.62) / 0.22);
    return height * 0.985 * (1 - k) + 0.12 * k;
  }
  const k = smootherstep((t - 0.84) / 0.16);
  return 0.12 * (1 - k) - 2.15 * k;
}

export function createIslandGeometry(options: IslandGeometryOptions): THREE.BufferGeometry {
  const {
    center,
    radius,
    stretch = [1, 1],
    height,
    seed,
    angularSegments = 80,
    radialRings = 18,
  } = options;

  const segments = Math.max(24, angularSegments);
  const rings = Math.max(8, radialRings);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  const [centerX, centerZ] = center;

  const pushVertex = (x: number, y: number, z: number, vertexColor: THREE.Color) => {
    positions.push(x, y, z);
    colors.push(vertexColor.r, vertexColor.g, vertexColor.b);
  };

  const colorAt = (t: number, y: number, angle: number, out: THREE.Color) => {
    const noisyT = t + 0.035 * Math.sin(angle * 7 + seed * 1.3);
    const snowAmount = 1 - THREE.MathUtils.smoothstep(noisyT, 0.4, 0.67);
    out.copy(ROCK).lerp(SNOW, snowAmount);
    out.lerp(SNOW_SHADE, 0.18 * Math.sin(angle * 4 + seed) ** 2 * snowAmount);
    const deepAmount = THREE.MathUtils.smoothstep(-y, 0.02, 1.7);
    out.lerp(ABYSS, deepAmount);
    const shimmer = 0.965 + 0.035 * Math.sin(angle * 11 + t * 9 + seed);
    out.multiplyScalar(shimmer);
  };

  // 岛心
  colorAt(0, plateauProfile(0, height), 0, color);
  pushVertex(centerX, plateauProfile(0, height), centerZ, color);

  // 环形顶点
  for (let ring = 1; ring <= rings; ring += 1) {
    const t = ring / rings;
    for (let seg = 0; seg < segments; seg += 1) {
      const angle = (seg / segments) * Math.PI * 2;
      const boundary = radius * boundaryWobble(angle, seed);
      const x = centerX + Math.cos(angle) * boundary * t * stretch[0];
      const z = centerZ + Math.sin(angle) * boundary * t * stretch[1];
      const y =
        plateauProfile(t, height) +
        dune(angle, t, seed) * THREE.MathUtils.clamp(height * 0.5 + 0.2, 0.2, 1.4);
      colorAt(t, y, angle, color);
      pushVertex(x, y, z, color);
    }
  }

  const ringStart = (ring: number) => 1 + (ring - 1) * segments;

  // 中心到第一圈
  for (let seg = 0; seg < segments; seg += 1) {
    const a = ringStart(1) + seg;
    const b = ringStart(1) + ((seg + 1) % segments);
    indices.push(0, b, a);
  }

  // 环形四边形
  for (let ring = 1; ring < rings; ring += 1) {
    const inner = ringStart(ring);
    const outer = ringStart(ring + 1);
    for (let seg = 0; seg < segments; seg += 1) {
      const next = (seg + 1) % segments;
      const a = inner + seg;
      const b = inner + next;
      const c = outer + seg;
      const d = outer + next;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // 底部封口（水下，保证几何闭合）
  const bottomIndex = positions.length / 3;
  color.copy(ABYSS).multiplyScalar(0.72);
  pushVertex(centerX, -2.35, centerZ, color);
  const lastRing = ringStart(rings);
  for (let seg = 0; seg < segments; seg += 1) {
    const a = lastRing + seg;
    const b = lastRing + ((seg + 1) % segments);
    indices.push(a, b, bottomIndex);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
