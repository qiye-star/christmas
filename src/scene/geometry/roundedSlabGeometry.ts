/**
 * 圆角雪阶 / 木板通用几何：圆角矩形倒角挤出，避免生硬方块边缘。
 * 生成后底面位于 y = 0，顶面位于 y ≈ height + bevel。
 */

import * as THREE from 'three';

function roundedRectPath(
  shape: THREE.Shape,
  x: number,
  y: number,
  width: number,
  depth: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, depth / 2);
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + depth - r);
  shape.quadraticCurveTo(x + width, y + depth, x + width - r, y + depth);
  shape.lineTo(x + r, y + depth);
  shape.quadraticCurveTo(x, y + depth, x, y + depth - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
}

export function createRoundedSlabGeometry(
  width: number,
  depth: number,
  height: number,
  radius = 0.08,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  roundedRectPath(shape, -width / 2, -depth / 2, width, depth, radius);

  const bevel = Math.min(0.035, height * 0.35, width * 0.08);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, height - bevel * 2),
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: 5,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, bevel, 0);
  geometry.computeVertexNormals();
  return geometry;
}
