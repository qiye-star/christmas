/**
 * 圣诞树全屏剧场高清程序化贴图工坊（512×512 / 1024×128，零外部依赖、零方格锯齿）。
 *
 * - `createPinpointStarTexture`: 128×128 锐利碎钻星点贴图（彻底消除 PointsMaterial 方块像素）；
 * - `createLuxuryStarHaloTexture`: 512×512 光学八芒星辉 + 极淡虹彩光环；
 * - `createCinemaAnamorphicTexture`: 1024×128 电影变形宽银幕水平耀斑 + 微光光学鬼影；
 * - `createCrystalGlitterRoughnessMap`: 512×512 金属拉丝与微钻闪粉粗糙度/法线质感贴图；
 * - `createHdSnowAtlasTexture`: 512×512 四款高精六角雪晶图集（蕨枝/棱矛/窗花/星爆）；
 * - `createCinemaBokehTexture`: 256×256 电影大光圈柔和光斑贴图（带微亮边缘环）。
 */

import * as THREE from 'three';

function drawBranch(
  ctx: CanvasRenderingContext2D,
  dist: number,
  len: number,
  angleDeg = 55,
  width = 2.0,
): void {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(rad) * len;
  const dy = Math.cos(rad) * len;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(0, -dist);
  ctx.lineTo(dx, -dist - dy);
  ctx.moveTo(0, -dist);
  ctx.lineTo(-dx, -dist - dy);
  ctx.stroke();
}

function drawHex(ctx: CanvasRenderingContext2D, r: number, rot = 0): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = rot + (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** 128×128 锐利十字星芒碎钻贴图，供彗星火花、背景星辰与顶星微钻使用，杜绝方块粒子。 */
export function createPinpointStarTexture(): THREE.CanvasTexture {
  const size = 128;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.14, 'rgba(255,248,232,0.92)');
    grad.addColorStop(0.36, 'rgba(255,215,235,0.28)');
    grad.addColorStop(1, 'rgba(255,215,235,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);
    for (let i = 0; i < 2; i += 1) {
      const flare = ctx.createLinearGradient(-half * 0.92, 0, half * 0.92, 0);
      flare.addColorStop(0, 'rgba(255,255,255,0)');
      flare.addColorStop(0.42, 'rgba(255,250,235,0.42)');
      flare.addColorStop(0.5, 'rgba(255,255,255,0.96)');
      flare.addColorStop(0.58, 'rgba(255,250,235,0.42)');
      flare.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.ellipse(0, 0, half * 0.92, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 512×512 高定珠宝八芒光学星辉 + 柔和香槟虹彩光环。 */
export function createLuxuryStarHaloTexture(): THREE.CanvasTexture {
  const size = 512;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 柔雾暖金核心光晕
    const rad = ctx.createRadialGradient(half, half, 0, half, half, half);
    rad.addColorStop(0, 'rgba(255, 253, 240, 0.94)');
    rad.addColorStop(0.12, 'rgba(255, 232, 168, 0.52)');
    rad.addColorStop(0.32, 'rgba(255, 172, 218, 0.16)');
    rad.addColorStop(0.58, 'rgba(182, 146, 255, 0.05)');
    rad.addColorStop(1, 'rgba(255, 168, 214, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, size, size);

    // 极细光学衍射虹彩环
    const ring = ctx.createRadialGradient(half, half, half * 0.34, half, half, half * 0.44);
    ring.addColorStop(0, 'rgba(255, 224, 168, 0)');
    ring.addColorStop(0.45, 'rgba(255, 226, 178, 0.12)');
    ring.addColorStop(0.65, 'rgba(255, 162, 218, 0.09)');
    ring.addColorStop(1, 'rgba(160, 218, 255, 0)');
    ctx.fillStyle = ring;
    ctx.fillRect(0, 0, size, size);

    // 8 芒针尖渐变光学星芒（4 长主芒 + 4 短副芒）
    ctx.save();
    ctx.translate(half, half);
    const rays = [
      { angle: 0, len: half * 0.95, thick: 3.4, alpha: 0.72 },
      { angle: Math.PI / 2, len: half * 0.95, thick: 3.4, alpha: 0.72 },
      { angle: Math.PI / 4, len: half * 0.62, thick: 2.2, alpha: 0.48 },
      { angle: (3 * Math.PI) / 4, len: half * 0.62, thick: 2.2, alpha: 0.48 },
    ];
    for (const ray of rays) {
      ctx.save();
      ctx.rotate(ray.angle);
      const g = ctx.createLinearGradient(-ray.len, 0, ray.len, 0);
      g.addColorStop(0, 'rgba(255,244,210,0)');
      g.addColorStop(0.36, `rgba(255,236,192,${ray.alpha * 0.25})`);
      g.addColorStop(0.5, `rgba(255,255,255,${ray.alpha})`);
      g.addColorStop(0.64, `rgba(255,236,192,${ray.alpha * 0.25})`);
      g.addColorStop(1, 'rgba(255,244,210,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, ray.len, ray.thick, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 1024×128 电影级变形宽银幕水平镜头耀斑 + 微光对称光学镜头鬼影。 */
export function createCinemaAnamorphicTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = w / 2;
    const cy = h / 2;

    // 主丝滑粉金宽横耀斑带
    const outer = ctx.createLinearGradient(0, cy, w, cy);
    outer.addColorStop(0, 'rgba(255,140,210,0)');
    outer.addColorStop(0.18, 'rgba(255,160,220,0.22)');
    outer.addColorStop(0.42, 'rgba(255,226,166,0.72)');
    outer.addColorStop(0.5, 'rgba(255,255,255,1.0)');
    outer.addColorStop(0.58, 'rgba(255,226,166,0.72)');
    outer.addColorStop(0.82, 'rgba(255,160,220,0.22)');
    outer.addColorStop(1, 'rgba(255,140,210,0)');

    ctx.fillStyle = outer;
    ctx.fillRect(0, 0, w, h);

    // 纵向高斯衰减蒙版
    const vMask = ctx.createLinearGradient(cx, 0, cx, h);
    vMask.addColorStop(0, 'rgba(255,255,255,0)');
    vMask.addColorStop(0.32, 'rgba(255,255,255,0.24)');
    vMask.addColorStop(0.46, 'rgba(255,255,255,0.85)');
    vMask.addColorStop(0.5, 'rgba(255,255,255,1)');
    vMask.addColorStop(0.54, 'rgba(255,255,255,0.85)');
    vMask.addColorStop(0.68, 'rgba(255,255,255,0.24)');
    vMask.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = vMask;
    ctx.fillRect(0, 0, w, h);

    // 叠加对称圆形光学镜头鬼影光斑
    ctx.globalCompositeOperation = 'lighter';
    for (const offset of [-210, -110, 110, 210]) {
      const r = Math.abs(offset) > 150 ? 28 : 18;
      const g = ctx.createRadialGradient(cx + offset, cy, 2, cx + offset, cy, r);
      g.addColorStop(0, 'rgba(255,218,242,0.28)');
      g.addColorStop(0.7, 'rgba(255,232,184,0.12)');
      g.addColorStop(1, 'rgba(255,218,242,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + offset, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 512×512 奢华微钻星砂拉丝粗糙度/凹凸贴图（赋予五角星、水晶挂坠与珍珠真实细腻反光质感）。 */
export function createCrystalGlitterMap(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgb(74, 74, 74)';
    ctx.fillRect(0, 0, size, size);

    // 细腻斜向珠宝金属拉丝纹理
    let seed = 20261208;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };

    ctx.strokeStyle = 'rgba(130, 130, 130, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 420; i += 1) {
      const y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + (rand() - 0.5) * 28);
      ctx.stroke();
    }

    // 细碎高光微钻晶粒（暗点代表极光滑镜面微晶）
    for (let i = 0; i < 1600; i += 1) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.8 + rand() * 2.2;
      const v = rand() > 0.5 ? 24 : 185;
      ctx.fillStyle = `rgba(${v},${v},${v},0.48)`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

/** 512×512 四款高精六角晶体雪花图集（2×2，零锯齿高分辨率细节）。 */
export function createHdSnowAtlasTexture(): THREE.CanvasTexture {
  const atlas = 512;
  const cell = atlas / 2;
  const canvas = document.createElement('canvas');
  canvas.width = atlas;
  canvas.height = atlas;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, atlas, atlas);
    for (let tile = 0; tile < 4; tile += 1) {
      const col = tile % 2;
      const row = Math.floor(tile / 2);
      const cx = col * cell + cell * 0.5;
      const cy = (1 - row) * cell + cell * 0.5;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = 'rgba(255,250,255,0.96)';
      ctx.fillStyle = 'rgba(255,248,255,0.92)';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 62);
      halo.addColorStop(0, 'rgba(255,255,255,0.72)');
      halo.addColorStop(0.45, 'rgba(255,226,246,0.24)');
      halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 62, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,250,255,0.94)';
      if (tile === 0) {
        ctx.lineWidth = 2.4;
        drawHex(ctx, 18, Math.PI / 6);
        ctx.stroke();
        for (let arm = 0; arm < 6; arm += 1) {
          ctx.save();
          ctx.rotate((arm * Math.PI) / 3);
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(0, -12);
          ctx.lineTo(0, -96);
          ctx.stroke();
          drawBranch(ctx, 34, 28, 56, 2.5);
          drawBranch(ctx, 56, 22, 54, 2.2);
          drawBranch(ctx, 76, 14, 52, 1.8);
          ctx.restore();
        }
      } else if (tile === 1) {
        ctx.fillStyle = 'rgba(255,240,250,0.42)';
        drawHex(ctx, 26, Math.PI / 6);
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        for (let arm = 0; arm < 6; arm += 1) {
          ctx.save();
          ctx.rotate((arm * Math.PI) / 3);
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(0, -14);
          ctx.lineTo(0, -92);
          ctx.stroke();
          drawBranch(ctx, 44, 23, 50, 2.5);
          drawBranch(ctx, 68, 14, 48, 2.0);
          ctx.beginPath();
          ctx.moveTo(0, -100);
          ctx.lineTo(6, -86);
          ctx.lineTo(0, -75);
          ctx.lineTo(-6, -86);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else if (tile === 2) {
        ctx.lineWidth = 2.2;
        drawHex(ctx, 22, 0);
        ctx.stroke();
        drawHex(ctx, 38, Math.PI / 6);
        ctx.stroke();
        for (let arm = 0; arm < 6; arm += 1) {
          ctx.save();
          ctx.rotate((arm * Math.PI) / 3);
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(0, -18);
          ctx.lineTo(0, -92);
          ctx.stroke();
          drawBranch(ctx, 50, 21, 60, 2.2);
          drawBranch(ctx, 72, 13, 54, 1.8);
          ctx.beginPath();
          ctx.arc(0, -94, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else {
        for (let arm = 0; arm < 6; arm += 1) {
          ctx.save();
          ctx.rotate((arm * Math.PI) / 3);
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.moveTo(0, -8);
          ctx.lineTo(0, -98);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,248,255,0.75)';
          ctx.beginPath();
          ctx.moveTo(0, -60);
          ctx.lineTo(9, -42);
          ctx.lineTo(0, -26);
          ctx.lineTo(-9, -42);
          ctx.closePath();
          ctx.fill();
          drawBranch(ctx, 66, 16, 48, 2.0);
          ctx.rotate(Math.PI / 6);
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(0, -14);
          ctx.lineTo(0, -52);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** 256×256 电影大光圈光学散景光斑（带微亮边缘环，高级镜头味）。 */
export function createCinemaBokehTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255, 224, 244, 0.24)');
    grad.addColorStop(0.68, 'rgba(255, 204, 236, 0.14)');
    grad.addColorStop(0.86, 'rgba(255, 240, 210, 0.34)');
    grad.addColorStop(0.94, 'rgba(255, 216, 238, 0.14)');
    grad.addColorStop(1, 'rgba(255, 216, 238, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
