import * as THREE from 'three';

/**
 * 给内置 PointsMaterial 注入「近相机平滑隐退」：
 * 加色粒子飘到镜头极近处会被放大成巨型高亮片，经 Bloom mipmapBlur 扩散成整屏白闪；
 * 在 near..far 视距区间内将透明度平滑淡出即可根治，远处观感完全不变。
 */
export function applyNearCameraFade(
  material: THREE.PointsMaterial,
  near: number,
  far: number,
): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vNearFade;')
      .replace(
        'gl_PointSize = size;',
        `gl_PointSize = size;\n\tvNearFade = smoothstep(${near.toFixed(2)}, ${far.toFixed(2)}, max(0.5, -mvPosition.z));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vNearFade;')
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        'vec4 diffuseColor = vec4( diffuse, opacity * vNearFade );',
      );
  };
  material.needsUpdate = true;
}

/** 近相机隐退系数（供 InstancedMesh/Group 在 useFrame 中按实例距离缩放）。 */
export function nearCameraFadeScale(
  dist: number,
  near: number,
  far: number,
): number {
  return THREE.MathUtils.smoothstep(dist, near, far);
}