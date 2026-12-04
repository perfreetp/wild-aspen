// 伪装网图案：产品图案/遮光率的单一事实源。
// patternSample() 同时服务于 (1) Canvas 纹理绘制（three.js 材质）与 (2) 多层遮光/补缝采样分析，
// 保证“看到的图案”与“算出来的遮光”一致。
import type { NetProduct, PatternKind } from './types';

/** 确定性伪随机（按产品 id 播种，保证可复现） */
export function seededRandom(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PatternBlob {
  cx: number; // tile 内归一化中心 0..1
  cy: number;
  rx: number; // 归一化半径
  ry: number;
  colorIndex: number;
  irregular: number; // 边缘不规则幅度
  rot: number;
}

interface PatternDef {
  blobs: PatternBlob[];
  /** 印花斑块目标面积占比（标定到遮光率） */
  printCoverage: number;
  /** 网孔节距（米） */
  pitchM: number;
  /** 织线占节距比例（单方向） */
  strandFrac: number;
}

const defCache = new Map<string, PatternDef>();

function buildDef(product: NetProduct): PatternDef {
  const cached = defCache.get(product.id);
  if (cached) return cached;
  const rnd = seededRandom(product.id + product.patternKind);
  const kind: PatternKind = product.patternKind;
  const S = product.shadeRate;
  // 斑块数量/尺度随遮光率与图案风格标定，使一个 tile 的平均覆盖度 ≈ 标称遮光率
  const fine = kind === 'digital-woodland' || kind === 'dense-forest';
  const blobCount = fine ? Math.round(20 + S * 34) : Math.round(9 + S * 12);
  const sizeScale = fine ? 0.85 + S * 0.85 : 0.7 + S * 0.55;
  const blobs: PatternBlob[] = [];
  for (let i = 0; i < blobCount; i++) {
    const big = kind === 'blotch-jungle';
    const desert = kind === 'desert';
    const baseRx = big ? 0.1 + rnd() * 0.2 : desert ? 0.05 + rnd() * 0.12 : 0.03 + rnd() * 0.07;
    const baseRy = big ? 0.08 + rnd() * 0.16 : desert ? 0.04 + rnd() * 0.1 : 0.03 + rnd() * 0.06;
    blobs.push({
      cx: rnd(),
      cy: rnd(),
      rx: baseRx * sizeScale,
      ry: baseRy * sizeScale,
      colorIndex: Math.floor(rnd() * product.palette.patches.length),
      irregular: 0.25 + rnd() * 0.5,
      rot: rnd() * Math.PI,
    });
  }
  // 网眼织线占比：孔越小（meshHoleMm 小）织线越密
  const strandFrac = Math.max(0.1, Math.min(0.34, 0.1 + (16 - product.meshHoleMm) * 0.022));
  const pitchM = (product.meshHoleMm / 1000) * 2.6; // 孔 12mm → 节距约 31mm
  const def: PatternDef = { blobs, printCoverage: S, pitchM, strandFrac };
  defCache.set(product.id, def);
  return def;
}

function mod1(x: number): number {
  return ((x % 1) + 1) % 1;
}

/** 十六进制颜色转 rgb */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export interface PatternSample {
  /** 该点网面覆盖度 0..1（1=织物/印花不透明，0=网孔透空） */
  alpha: number;
  /** 颜色 rgb（0..255） */
  rgb: [number, number, number];
  /** 是否落在印花斑块内 */
  printed: boolean;
}

/**
 * 采样图案。fx,fy 为网面织物坐标（米，无限平面）；tile 周期 = product.tileMeters。
 * 相位平移由调用方在传入坐标前扣除（层错缝/错花）。
 */
export function patternSample(product: NetProduct, fx: number, fy: number): PatternSample {
  const def = buildDef(product);
  const tile = product.tileMeters;
  const tx = mod1(fx / tile);
  const ty = mod1(fy / tile);

  // 1) 迷彩印花斑块（带不规则边缘）
  let printed = false;
  let patchColor: [number, number, number] | null = null;
  for (const b of def.blobs) {
    // 处理 tile 环绕：取最近周期距离
    let dx = tx - b.cx;
    let dy = ty - b.cy;
    if (dx > 0.5) dx -= 1;
    if (dx < -0.5) dx += 1;
    if (dy > 0.5) dy -= 1;
    if (dy > 0.5) dy -= 1;
    const cos = Math.cos(b.rot);
    const sin = Math.sin(b.rot);
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    const r = Math.sqrt((lx / b.rx) ** 2 + (ly / b.ry) ** 2);
    // 不规则边缘：用确定性噪声扰动半径
    const edgeNoise =
      1 +
      b.irregular *
        (0.35 * Math.sin(tx * 90 + b.cx * 20) + 0.25 * Math.sin(ty * 70 + b.cy * 17) + 0.2 * Math.sin((tx + ty) * 120));
    if (r < edgeNoise) {
      printed = true;
      patchColor = hexToRgb(product.palette.patches[b.colorIndex]);
      break;
    }
  }

  const baseRgb = hexToRgb(product.palette.base);
  if (printed && patchColor) {
    // 印花主体色，叠加少量数码颗粒（digital 图案）
    let rgb = patchColor;
    if (product.patternKind === 'digital-woodland' || product.patternKind === 'dense-forest') {
      const cell = Math.floor(tx * 48) + Math.floor(ty * 48) * 48;
      const n = seededRandom('px' + product.id + cell)() ;
      rgb = mixRgb(rgb, hexToRgb(product.palette.print[n > 0.5 ? 0 : 1] ?? product.palette.print[0]), n * 0.22);
    }
    return { alpha: 0.98, rgb, printed: true };
  }

  // 2) 网眼织线（经纬交织）
  const p = def.pitchM;
  const fxm = ((fx % p) + p) % p / p;
  const fym = ((fy % p) + p) % p / p;
  const strand = def.strandFrac;
  const strandX = fxm < strand || fxm > 1 - strand;
  const strandY = fym < strand || fym > 1 - strand;
  if (strandX || strandY) {
    // 织线颜色：基底色略深，交织点略亮
    const thread = mixRgb(baseRgb, hexToRgb(product.palette.print[0] ?? product.palette.base), strandX && strandY ? 0.35 : 0.12);
    return { alpha: 0.92, rgb: thread, printed: false };
  }

  // 3) 网孔透空
  return { alpha: 0, rgb: baseRgb, printed: false };
}

/** 统计图案在一个 tile 内的平均覆盖率（用于标定校验/报告） */
export function patternMeanCoverage(product: NetProduct, samples = 220): number {
  let sum = 0;
  for (let j = 0; j < samples; j++) {
    for (let i = 0; i < samples; i++) {
      const fx = ((i + 0.5) / samples) * product.tileMeters;
      const fy = ((j + 0.5) / samples) * product.tileMeters;
      sum += patternSample(product, fx, fy).alpha;
    }
  }
  return sum / (samples * samples);
}

/**
 * 把产品图案绘制到 canvas（一个 tile），返回 canvas。
 * 逐像素采样 patternSample，保证与分析模型一致。
 */
export function renderPatternCanvas(product: NetProduct, size = 512): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const fx = (px / size) * product.tileMeters;
      const fy = (py / size) * product.tileMeters;
      const s = patternSample(product, fx, fy);
      const k = (py * size + px) * 4;
      data[k] = s.rgb[0];
      data[k + 1] = s.rgb[1];
      data[k + 2] = s.rgb[2];
      // alpha：网孔完全透明；织物/印花按采样 alpha
      data[k + 3] = Math.round(s.alpha * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  // 叠加细微织物纹理与数码格点感
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i + 0.5, 0);
    ctx.lineTo(i + 0.5, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i + 0.5);
    ctx.lineTo(size, i + 0.5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

/** 生成产品目录缩略图（小尺寸 canvas dataURL） */
export function renderProductThumb(product: NetProduct, size = 128): string {
  const c = renderPatternCanvas(product, size);
  return c.toDataURL('image/png');
}
