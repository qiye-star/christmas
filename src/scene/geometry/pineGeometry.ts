/**
 * 盲盒黏土风精雕雪松程序化几何体（spec §1.2 / §2.3）。
 *
 * 告别粗糙球体堆叠，构造统一手办级（Pop Mart / 动森质感）的黏土雪松套件：
 * - `foliageGeometry`：3 层舒展下垂的扇贝瓣状枝裙（每层 36 径向分段 × 12 纵向环），
 *   带有机扭转、花瓣垂卷尖端与柔和底部环境光遮蔽（AO）顶点色；
 * - `snowFrostGeometry`：贴合每层扇贝枝脊的蓬松奶油糖霜状积雪帽、树顶圆润雪团与树干基部堆雪领圈；
 * - `trunkGeometry`：柔和 S 形弯曲渐细的可可木色黏土树干；
 * - `ornamentPositions`：精准贴合在各层扇贝枝梢的暖光微型挂灯坐标。
 */

import * as THREE from 'three';

const RADIAL_SEGMENTS = 36;
const TIER_VERTICAL_RINGS = 12;
const TIER_OUTER_RINGS = 8;

interface TierSpec {
  lobes: number;
  rTop: number;
  rOuter: number;
  rInner: number;
  yTop: number;
  yRim: number;
  yUnder: number;
  twist: number;
  lobeAmp: number;
  droop: number;
  snowStart: number;
  snowBaseEnd: number;
  snowTipExtend: number;
  closedApex: boolean;
}

const TIER_SPECS: readonly TierSpec[] = [
  {
    lobes: 9,
    rTop: 0.24,
    rOuter: 0.94,
    rInner: 0.11,
    yTop: 1.16,
    yRim: 0.42,
    yUnder: 0.58,
    twist: 0.0,
    lobeAmp: 0.155,
    droop: 0.145,
    snowStart: 0.28,
    snowBaseEnd: 0.62,
    snowTipExtend: 0.24,
    closedApex: false,
  },
  {
    lobes: 8,
    rTop: 0.17,
    rOuter: 0.72,
    rInner: 0.09,
    yTop: 1.80,
    yRim: 1.04,
    yUnder: 1.20,
    twist: 0.41,
    lobeAmp: 0.16,
    droop: 0.125,
    snowStart: 0.24,
    snowBaseEnd: 0.60,
    snowTipExtend: 0.26,
    closedApex: false,
  },
  {
    lobes: 7,
    rTop: 0.0,
    rOuter: 0.49,
    rInner: 0.07,
    yTop: 2.42,
    yRim: 1.66,
    yUnder: 1.80,
    twist: 0.86,
    lobeAmp: 0.165,
    droop: 0.105,
    snowStart: 0.06,
    snowBaseEnd: 0.58,
    snowTipExtend: 0.28,
    closedApex: true,
  },
];

export interface ClayPineGeometries {
  foliageGeometry: THREE.BufferGeometry;
  snowFrostGeometry: THREE.BufferGeometry;
  trunkGeometry: THREE.BufferGeometry;
  ornamentPositions: THREE.Vector3[];
}

interface MeshBuilder {
  positions: number[];
  colors: number[];
  indices: number[];
}

function createMeshBuilder(): MeshBuilder {
  return { positions: [], colors: [], indices: [] };
}

function pushVertex(
  builder: MeshBuilder,
  x: number,
  y: number,
  z: number,
  color: THREE.Color,
): number {
  const index = builder.positions.length / 3;
  builder.positions.push(x, y, z);
  builder.colors.push(color.r, color.g, color.b);
  return index;
}

function finalizeGeometry(builder: MeshBuilder): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(builder.positions, 3),
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(builder.colors, 3));
  geometry.setIndex(builder.indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function smoothstep(min: number, max: number, value: number): number {
  const t = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * 计算单层扇贝瓣状枝裙外表面点 `(r, y, uLobe)`。
 * `s` 在 `[0, 1]` 之间从顶颈部过渡到垂卷叶梢。
 */
function sampleTierOuterSurface(
  spec: TierSpec,
  tierIndex: number,
  s: number,
  theta: number,
): { r: number; y: number; uLobe: number; petalEnvelope: number } {
  const petalPhase = theta * spec.lobes + spec.twist + s * 0.24;
  const asymmetricWobble = 0.05 * Math.sin(theta * 2 + tierIndex * 1.9);
  const rawCos = THREE.MathUtils.clamp(Math.cos(petalPhase) + asymmetricWobble, -1, 1);
  const uLobe = Math.pow(0.5 + 0.5 * rawCos, 0.72);
  const scallop = uLobe * 2 - 1;

  const rEnv = spec.closedApex
    ? spec.rOuter * Math.pow(Math.sin(s * Math.PI * 0.5), 0.76)
    : THREE.MathUtils.lerp(spec.rTop, spec.rOuter, Math.pow(s, 0.82));

  const petalEnvelope = smoothstep(0.08, 0.92, s);
  const r = rEnv * (1 + spec.lobeAmp * petalEnvelope * scallop);

  const ySlope = spec.closedApex
    ? spec.yTop - (spec.yTop - spec.yRim) * Math.pow(s, 1.38)
    : THREE.MathUtils.lerp(spec.yTop, spec.yRim, Math.pow(s, 1.15));

  const droopCurl = spec.droop * Math.pow(s, 1.85) * (0.28 + 0.72 * uLobe);
  const y = ySlope - droopCurl;

  return { r, y, uLobe, petalEnvelope };
}

function buildFoliageGeometry(): THREE.BufferGeometry {
  const builder = createMeshBuilder();
  const litRidgeColor = new THREE.Color('#FFFFFF');
  const midSlopeColor = new THREE.Color('#EAF8F1');
  const creaseAoColor = new THREE.Color('#B4D8CE');
  const underAoColor = new THREE.Color('#3B6665');
  const neckAoColor = new THREE.Color('#5E8E88');
  const scratchColor = new THREE.Color();

  TIER_SPECS.forEach((spec, tierIndex) => {
    const ringIndices: number[][] = [];
    let apexVertexIndex = -1;

    for (let ring = 0; ring <= TIER_VERTICAL_RINGS; ring += 1) {
      if (ring === 0 && spec.closedApex) {
        scratchColor.copy(litRidgeColor);
        apexVertexIndex = pushVertex(builder, 0, spec.yTop, 0, scratchColor);
        ringIndices.push([]);
        continue;
      }

      const row: number[] = [];
      for (let seg = 0; seg < RADIAL_SEGMENTS; seg += 1) {
        const theta = (seg / RADIAL_SEGMENTS) * Math.PI * 2;
        let r: number;
        let y: number;

        if (ring <= TIER_OUTER_RINGS) {
          const s = ring / TIER_OUTER_RINGS;
          const surface = sampleTierOuterSurface(spec, tierIndex, s, theta);
          r = surface.r;
          y = surface.y;

          const valleyShade = 1 - surface.uLobe;
          scratchColor
            .copy(midSlopeColor)
            .lerp(litRidgeColor, surface.uLobe * 0.85 * surface.petalEnvelope);
          scratchColor.lerp(creaseAoColor, valleyShade * 0.42 * surface.petalEnvelope);

          // 上一层树冠遮挡住的颈部区域（ring 0..2）柔暗化
          if (!spec.closedApex && ring <= 2) {
            const neckWeight = 1 - ring / 3;
            scratchColor.lerp(neckAoColor, neckWeight * 0.72);
          }
          // 靠近垂卷缘角轻微过渡到暖影
          if (ring >= TIER_OUTER_RINGS - 1) {
            scratchColor.lerp(underAoColor, ring === TIER_OUTER_RINGS ? 0.22 : 0.08);
          }
        } else {
          // rings 9..12：圆润厚实的黏土卷边与底部内收兜底，保证全角度实心且具深邃底阴影
          const rimSurface = sampleTierOuterSurface(spec, tierIndex, 1, theta);
          const k = (ring - TIER_OUTER_RINGS) / (TIER_VERTICAL_RINGS - TIER_OUTER_RINGS);
          const lipBulge = Math.sin(Math.min(1, k * 2.1) * Math.PI) * 0.032;
          r = THREE.MathUtils.lerp(rimSurface.r, spec.rInner, Math.pow(k, 1.38)) + lipBulge * 0.35;
          y =
            THREE.MathUtils.lerp(rimSurface.y, spec.yUnder, smoothstep(0.18, 1.0, k)) -
            lipBulge * 1.15;

          const aoWeight = smoothstep(0.0, 0.75, k);
          scratchColor.copy(midSlopeColor).lerp(underAoColor, 0.34 + aoWeight * 0.62);
        }

        const x = Math.cos(theta) * r;
        const z = Math.sin(theta) * r;
        row.push(pushVertex(builder, x, y, z, scratchColor));
      }
      ringIndices.push(row);
    }

    // 封闭顶部尖顶扇面（仅最顶层）
    const firstQuadRing = spec.closedApex ? 1 : 0;
    if (spec.closedApex && apexVertexIndex >= 0) {
      const firstRow = ringIndices[1];
      for (let seg = 0; seg < RADIAL_SEGMENTS; seg += 1) {
        const nextSeg = (seg + 1) % RADIAL_SEGMENTS;
        builder.indices.push(apexVertexIndex, firstRow[nextSeg], firstRow[seg]);
      }
    }

    // 环带四边形（无缝首尾闭合，保证法线零接缝）
    for (let ring = firstQuadRing; ring < TIER_VERTICAL_RINGS; ring += 1) {
      const topRow = ringIndices[ring];
      const botRow = ringIndices[ring + 1];
      for (let seg = 0; seg < RADIAL_SEGMENTS; seg += 1) {
        const nextSeg = (seg + 1) % RADIAL_SEGMENTS;
        const a = topRow[seg];
        const b = topRow[nextSeg];
        const c = botRow[seg];
        const d = botRow[nextSeg];
        builder.indices.push(a, b, c, b, d, c);
      }
    }
  });

  return finalizeGeometry(builder);
}

function buildSnowFrostGeometry(): THREE.BufferGeometry {
  const builder = createMeshBuilder();
  const snowBright = new THREE.Color('#FFFFFF');
  const snowMid = new THREE.Color('#F0F7FF');
  const snowShadow = new THREE.Color('#C5DCF2');
  const scratchColor = new THREE.Color();

  // 1. 三层扇贝枝脊上的蓬松奶油糖霜积雪帽
  const SNOW_OUTER_RINGS = 4;
  const SNOW_TOTAL_RINGS = 6; // rings 0..4 为覆雪正面，5..6 为圆润收边底缘

  TIER_SPECS.forEach((spec, tierIndex) => {
    const ringIndices: number[][] = [];

    for (let ring = 0; ring <= SNOW_TOTAL_RINGS; ring += 1) {
      const row: number[] = [];
      for (let seg = 0; seg < RADIAL_SEGMENTS; seg += 1) {
        const theta = (seg / RADIAL_SEGMENTS) * Math.PI * 2;
        const petalProbe = sampleTierOuterSurface(spec, tierIndex, 0.75, theta);
        const sEnd = Math.min(
          0.92,
          spec.snowBaseEnd + spec.snowTipExtend * petalProbe.uLobe,
        );

        let r: number;
        let y: number;

        if (ring <= SNOW_OUTER_RINGS) {
          const t = ring / SNOW_OUTER_RINGS;
          const s = THREE.MathUtils.lerp(spec.snowStart, sEnd, t);
          const surface = sampleTierOuterSurface(spec, tierIndex, s, theta);
          // 糖霜厚度在瓣脊中段最丰满，边缘柔顺贴回树枝
          const pillow = Math.sin(t * Math.PI * 0.88);
          const thickness =
            (0.022 + 0.044 * pillow) * (0.65 + 0.45 * surface.uLobe) -
            (t > 0.9 ? (t - 0.9) * 0.08 : 0);

          r = surface.r + thickness * 0.62;
          y = surface.y + thickness * 0.92;

          scratchColor
            .copy(snowMid)
            .lerp(snowBright, pillow * (0.6 + 0.4 * surface.uLobe));
        } else {
          const edgeSurface = sampleTierOuterSurface(spec, tierIndex, sEnd, theta);
          const k = (ring - SNOW_OUTER_RINGS) / (SNOW_TOTAL_RINGS - SNOW_OUTER_RINGS);
          const lipCurve = Math.sin(k * Math.PI * 0.5);
          // 圆润收边，略微向下向外再向内贴紧松枝表面
          r = edgeSurface.r + 0.028 * (1 - k * 1.15);
          y = edgeSurface.y + 0.024 * (1 - k * 1.25) - lipCurve * 0.012;

          scratchColor.copy(snowMid).lerp(snowShadow, 0.35 + k * 0.55);
        }

        row.push(
          pushVertex(builder, Math.cos(theta) * r, y, Math.sin(theta) * r, scratchColor),
        );
      }
      ringIndices.push(row);
    }

    for (let ring = 0; ring < SNOW_TOTAL_RINGS; ring += 1) {
      const topRow = ringIndices[ring];
      const botRow = ringIndices[ring + 1];
      for (let seg = 0; seg < RADIAL_SEGMENTS; seg += 1) {
        const nextSeg = (seg + 1) % RADIAL_SEGMENTS;
        const a = topRow[seg];
        const b = topRow[nextSeg];
        const c = botRow[seg];
        const d = botRow[nextSeg];
        builder.indices.push(a, b, c, b, d, c);
      }
    }
  });

  // 2. 树顶 Q 版小雪团帽（圆润覆盖最顶层尖端）
  const apexSegments = 16;
  const apexRings = 5;
  const apexCenterY = 2.41;
  const apexRadius = 0.145;
  const apexHeight = 0.145;
  scratchColor.copy(snowBright);
  const topPole = pushVertex(builder, 0, apexCenterY + apexHeight, 0, scratchColor);
  const apexRows: number[][] = [];

  for (let ring = 1; ring <= apexRings; ring += 1) {
    const t = ring / apexRings;
    const phi = t * Math.PI * 0.62;
    const row: number[] = [];
    for (let seg = 0; seg < apexSegments; seg += 1) {
      const theta = (seg / apexSegments) * Math.PI * 2;
      const scallop = 1 + 0.09 * Math.cos(theta * 5 + 0.4) * smoothstep(0.2, 0.9, t);
      const r = Math.sin(phi) * apexRadius * scallop;
      const y = apexCenterY + Math.cos(phi) * apexHeight * (1 - 0.1 * t);
      scratchColor.copy(snowBright).lerp(snowShadow, smoothstep(0.55, 1.0, t) * 0.65);
      row.push(pushVertex(builder, Math.cos(theta) * r, y, Math.sin(theta) * r, scratchColor));
    }
    apexRows.push(row);
  }

  for (let seg = 0; seg < apexSegments; seg += 1) {
    const nextSeg = (seg + 1) % apexSegments;
    builder.indices.push(topPole, apexRows[0][nextSeg], apexRows[0][seg]);
  }
  for (let ring = 0; ring < apexRows.length - 1; ring += 1) {
    const topRow = apexRows[ring];
    const botRow = apexRows[ring + 1];
    for (let seg = 0; seg < apexSegments; seg += 1) {
      const nextSeg = (seg + 1) % apexSegments;
      builder.indices.push(
        topRow[seg],
        topRow[nextSeg],
        botRow[seg],
        topRow[nextSeg],
        botRow[nextSeg],
        botRow[seg],
      );
    }
  }

  // 3. 树干根部蓬松堆雪领圈（无缝衔接雪地表面）
  const collarSegments = 24;
  const collarRings = 5;
  const collarRows: number[][] = [];
  for (let ring = 0; ring <= collarRings; ring += 1) {
    const t = ring / collarRings;
    const row: number[] = [];
    for (let seg = 0; seg < collarSegments; seg += 1) {
      const theta = (seg / collarSegments) * Math.PI * 2;
      const puffWave = 1 + 0.14 * Math.cos(theta * 6 - 0.5) * smoothstep(0.15, 0.85, t);
      const r = THREE.MathUtils.lerp(0.11, 0.36, Math.pow(t, 0.85)) * puffWave;
      const y =
        0.165 * Math.cos(t * Math.PI * 0.54) +
        0.022 * Math.sin(t * Math.PI) * (0.5 + 0.5 * Math.cos(theta * 6 - 0.5));
      scratchColor.copy(snowBright).lerp(snowShadow, smoothstep(0.6, 1.0, t) * 0.72);
      row.push(pushVertex(builder, Math.cos(theta) * r, y, Math.sin(theta) * r, scratchColor));
    }
    collarRows.push(row);
  }
  for (let ring = 0; ring < collarRings; ring += 1) {
    const topRow = collarRows[ring];
    const botRow = collarRows[ring + 1];
    for (let seg = 0; seg < collarSegments; seg += 1) {
      const nextSeg = (seg + 1) % collarSegments;
      builder.indices.push(
        topRow[seg],
        topRow[nextSeg],
        botRow[seg],
        topRow[nextSeg],
        botRow[nextSeg],
        botRow[seg],
      );
    }
  }

  return finalizeGeometry(builder);
}

function buildTrunkGeometry(): THREE.BufferGeometry {
  const builder = createMeshBuilder();
  const radialSegments = 14;
  const verticalRings = 10;
  const trunkHeight = 1.92;

  const woodBright = new THREE.Color('#FFFFFF');
  const woodShadow = new THREE.Color('#8E7466');
  const scratchColor = new THREE.Color();

  const rows: number[][] = [];
  for (let ring = 0; ring <= verticalRings; ring += 1) {
    const t = ring / verticalRings;
    const y = THREE.MathUtils.lerp(-0.04, trunkHeight, t);
    // 柔和 S 形手办弯曲
    const swayX = Math.sin(t * Math.PI * 1.15) * 0.026;
    const swayZ = Math.cos(t * Math.PI * 0.9) * 0.016 - 0.016;
    // 底部根颈微微外扩，上段收细深入树冠
    const flare = Math.pow(Math.max(0, 1 - t * 3.2), 2) * 0.045;
    const radius = THREE.MathUtils.lerp(0.125, 0.04, Math.pow(t, 0.88)) + flare;

    scratchColor.copy(woodBright).lerp(woodShadow, smoothstep(0.28, 0.78, t));
    if (t < 0.14) {
      scratchColor.lerp(woodShadow, (1 - t / 0.14) * 0.45);
    }

    const row: number[] = [];
    for (let seg = 0; seg < radialSegments; seg += 1) {
      const theta = (seg / radialSegments) * Math.PI * 2;
      const x = swayX + Math.cos(theta) * radius;
      const z = swayZ + Math.sin(theta) * radius;
      row.push(pushVertex(builder, x, y, z, scratchColor));
    }
    rows.push(row);
  }

  // 注意此处 ring=0 在下方、ring=verticalRings 在上方（与树冠从上到下相反），故颠倒绕序保证外法线朝外
  for (let ring = 0; ring < verticalRings; ring += 1) {
    const botRow = rows[ring];
    const topRow = rows[ring + 1];
    for (let seg = 0; seg < radialSegments; seg += 1) {
      const nextSeg = (seg + 1) % radialSegments;
      builder.indices.push(
        topRow[seg],
        topRow[nextSeg],
        botRow[seg],
        topRow[nextSeg],
        botRow[nextSeg],
        botRow[seg],
      );
    }
  }

  return finalizeGeometry(builder);
}

function buildOrnamentPositions(): THREE.Vector3[] {
  const spots: Array<{ tierIndex: number; lobeIndex: number; s: number }> = [
    // 底层 9 瓣取 3 瓣挂灯
    { tierIndex: 0, lobeIndex: 0, s: 0.85 },
    { tierIndex: 0, lobeIndex: 3, s: 0.85 },
    { tierIndex: 0, lobeIndex: 6, s: 0.85 },
    // 中层 8 瓣交错取 3 瓣
    { tierIndex: 1, lobeIndex: 1, s: 0.84 },
    { tierIndex: 1, lobeIndex: 4, s: 0.84 },
    { tierIndex: 1, lobeIndex: 6, s: 0.84 },
    // 顶层 7 瓣对角取 2 瓣
    { tierIndex: 2, lobeIndex: 1, s: 0.82 },
    { tierIndex: 2, lobeIndex: 5, s: 0.82 },
  ];

  return spots.map(({ tierIndex, lobeIndex, s }) => {
    const spec = TIER_SPECS[tierIndex];
    const theta = (lobeIndex * Math.PI * 2 - spec.twist - s * 0.24) / spec.lobes;
    const surface = sampleTierOuterSurface(spec, tierIndex, s, theta);
    const outR = surface.r + 0.036;
    const outY = surface.y - 0.022;
    return new THREE.Vector3(Math.cos(theta) * outR, outY, Math.sin(theta) * outR);
  });
}

/**
 * 构建盲盒黏土风精雕雪松共享几何体套件。
 */
export function createClayPineGeometries(): ClayPineGeometries {
  return {
    foliageGeometry: buildFoliageGeometry(),
    snowFrostGeometry: buildSnowFrostGeometry(),
    trunkGeometry: buildTrunkGeometry(),
    ornamentPositions: buildOrnamentPositions(),
  };
}

/**
 * 兼容旧入口：返回雕塑松针枝冠几何体。
 */
export function createPineGeometry(): THREE.BufferGeometry {
  return buildFoliageGeometry();
}
