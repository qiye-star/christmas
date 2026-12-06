/**
 * 圆润多层雪松：以 CatmullRom 平滑的 LatheGeometry 旋转成型，
 * 顶点色从墨绿松针过渡到顶部积雪，避免锥体的尖锐感。
 */

import * as THREE from 'three';

const NEEDLE = new THREE.Color('#1F4549');
const NEEDLE_LIGHT = new THREE.Color('#2F6B64');
const FROST = new THREE.Color('#DCEBF7');

export function createPineGeometry(): THREE.BufferGeometry {
  const control = [
    [0, 0],
    [0.42, 0.08],
    [0.56, 0.24],
    [0.43, 0.42],
    [0.64, 0.48],
    [0.44, 0.74],
    [0.52, 0.8],
    [0.31, 1.04],
    [0.36, 1.14],
    [0.18, 1.4],
    [0.22, 1.52],
    [0.08, 1.78],
    [0, 1.98],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0));

  const curve = new THREE.CatmullRomCurve3(control, false, 'centripetal', 0.5);
  const sampled = curve.getPoints(22);
  const profile = sampled.map((point) => new THREE.Vector2(Math.max(0.001, point.x), point.y));

  const geometry = new THREE.LatheGeometry(profile, 10);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();

  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    const angle = Math.atan2(z, x);
    const snowLine = 0.82 + 0.12 * Math.sin(angle * 5 + y * 3.1);
    const snow = THREE.MathUtils.smoothstep(y, snowLine, 1.5);
    color.copy(NEEDLE).lerp(NEEDLE_LIGHT, 0.25 + 0.2 * Math.sin(angle * 3 + y * 4));
    color.lerp(FROST, snow * 0.92);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
