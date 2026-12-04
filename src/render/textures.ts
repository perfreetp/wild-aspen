import * as THREE from 'three';
import type { DamageZone, FragmentSpec } from '../types';

/** 确定性伪随机,保证同一残片每次生成的影像一致。 */
function rng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const DAMAGE_STYLE: Record<DamageZone['kind'], { fill: string; stroke: string }> = {
  crack: { fill: 'rgba(40,24,18,0.55)', stroke: 'rgba(20,12,8,0.9)' },
  loss: { fill: 'rgba(196,150,96,0.85)', stroke: 'rgba(120,82,44,0.95)' },
  flaking: { fill: 'rgba(232,214,178,0.7)', stroke: 'rgba(150,120,70,0.9)' },
  stain: { fill: 'rgba(96,78,54,0.45)', stroke: 'rgba(70,56,38,0.8)' },
};

/**
 * 残片正射影像贴图:泥灰底 + 颜料人形(由编号确定性生成)+
 * 残损分区叠加 + 编号标尺。真实项目中替换为 orthoUrl 加载的影像即可。
 */
export function makeOrthoTexture(frag: FragmentSpec): THREE.CanvasTexture {
  const W = 512;
  const H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const rand = rng(frag.number * 7919 + 13);

  // 泥灰底(带颗粒)
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#cbb48f');
  grad.addColorStop(1, '#b89d72');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const g = 150 + Math.floor(rand() * 70);
    ctx.fillStyle = `rgba(${g},${g - 18},${g - 45},${0.05 + rand() * 0.12})`;
    ctx.fillRect(rand() * W, rand() * H, 1.6, 1.6);
  }

  // 颜料人物:朱红袍 + 墨黑发 + 赭石脸,位置随编号变化
  const fx = W * (0.3 + rand() * 0.4);
  const fy = H * (0.18 + rand() * 0.12);
  const scale = 0.85 + rand() * 0.4;
  ctx.save();
  ctx.translate(fx, fy);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#8f3b2e';
  ctx.beginPath();
  ctx.moveTo(-42, 90);
  ctx.quadraticCurveTo(-58, 200, -30, 250);
  ctx.lineTo(30, 250);
  ctx.quadraticCurveTo(58, 200, 42, 90);
  ctx.quadraticCurveTo(0, 70, -42, 90);
  ctx.fill();
  // 左臂(第 37 块的错缝部位)
  ctx.fillStyle = '#9c4635';
  ctx.beginPath();
  ctx.moveTo(-40, 96);
  ctx.quadraticCurveTo(-92, 150, -78, 205);
  ctx.lineTo(-58, 210);
  ctx.quadraticCurveTo(-66, 156, -26, 116);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8f3b2e';
  ctx.beginPath();
  ctx.moveTo(40, 96);
  ctx.quadraticCurveTo(92, 150, 78, 205);
  ctx.lineTo(58, 210);
  ctx.quadraticCurveTo(66, 156, 26, 116);
  ctx.closePath();
  ctx.fill();
  // 头颈
  ctx.fillStyle = '#c89a6a';
  ctx.beginPath();
  ctx.arc(0, 60, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2c2118';
  ctx.beginPath();
  ctx.arc(0, 46, 27, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 残损分区
  for (const zone of frag.damageZones) {
    const style = DAMAGE_STYLE[zone.kind];
    ctx.beginPath();
    zone.polygon.forEach(([u, v], i) => {
      const x = u * W;
      const y = v * H;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = style.fill;
    ctx.fill();
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // 编号与比例尺(正射影像标配)
  ctx.fillStyle = 'rgba(255,250,235,0.88)';
  ctx.fillRect(8, H - 40, 118, 32);
  ctx.fillStyle = '#3a2c1c';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(frag.id, 16, H - 17);
  ctx.strokeStyle = '#3a2c1c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W - 92, H - 22);
  ctx.lineTo(W - 28, H - 22);
  ctx.stroke();
  ctx.font = '12px monospace';
  ctx.fillText('10 cm', W - 88, H - 28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 券砖叠砌纹理(用于断口封盖):错缝平砌、灰缝分明。 */
export function makeBrickCapTexture(axis: 'x' | 'z' | 'both'): THREE.CanvasTexture {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7d6c58';
  ctx.fillRect(0, 0, S, S);
  const rowH = 42;
  const brickW = 96;
  const mortar = 5;
  for (let row = 0; row * rowH < S + rowH; row++) {
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    for (let col = -1; col * brickW < S + brickW; col++) {
      const x = col * brickW + offset + mortar / 2;
      const y = row * rowH + mortar / 2;
      const shade = 138 + ((row * 7 + col * 13) % 30);
      ctx.fillStyle = `rgb(${shade + 26},${shade + 8},${shade - 12})`;
      ctx.fillRect(x, y, brickW - mortar, rowH - mortar);
      // 砖面粗糙痕
      ctx.fillStyle = 'rgba(60,45,30,0.12)';
      ctx.fillRect(x + 6, y + rowH * 0.55, brickW - mortar - 12, 3);
    }
  }
  // 剖切轴角标提示(不同朝向用细微色差区分)
  if (axis === 'x') {
    ctx.fillStyle = 'rgba(120,40,30,0.10)';
  } else {
    ctx.fillStyle = 'rgba(30,60,90,0.10)';
  }
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 生土/墓圹纹理。 */
export function makeSoilTexture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8a6f4d';
  ctx.fillRect(0, 0, S, S);
  const rand = rng(42);
  for (let i = 0; i < 4000; i++) {
    const v = 90 + rand() * 70;
    ctx.fillStyle = `rgba(${v + 30},${v + 10},${v - 15},${0.08 + rand() * 0.15})`;
    const r = 1 + rand() * 2.2;
    ctx.beginPath();
    ctx.arc(rand() * S, rand() * S, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 白灰地仗纹理(细裂纹白灰面)。 */
export function makePlasterTexture(): THREE.CanvasTexture {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e6e0d2';
  ctx.fillRect(0, 0, S, S);
  const rand = rng(7);
  for (let i = 0; i < 1200; i++) {
    const v = 200 + rand() * 45;
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 14},${0.06 + rand() * 0.1})`;
    ctx.fillRect(rand() * S, rand() * S, 1.5, 1.5);
  }
  ctx.strokeStyle = 'rgba(120,110,95,0.25)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    let x = rand() * S;
    let y = rand() * S;
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rand() - 0.5) * 40;
      y += (rand() - 0.5) * 40;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
