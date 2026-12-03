// 纹理增强: 融合 IR 亮温梯度/局部方差 与 配准后 VIS 反照率梯度/局部方差,
// 得到边缘与纹理密集区权重; 在伪彩图上对这些区域提亮, 生成增强后画布。
import type { EnhanceParams } from './types';
import { sobelMagnitude, localStd, normalize01, sampleBilinear } from './grid';
import { clamp } from './rng';

export interface TextureFeatures {
  /** 融合纹理强度 0..1 */
  score: Float32Array;
  edge: Float32Array;   // 归一化边缘
  dense: Float32Array; // 归一化纹理密度
  /** 边缘像元占比(供面板读数) */
  edgeRatio: number;
  denseRatio: number;
}

/** 计算融合纹理特征。visReg 为配准到 IR 网格的可见光反照率(可空) */
export function computeTexture(bt: Float32Array, w: number, h: number, visReg: Float32Array | null): TextureFeatures {
  const btEdge = normalize01(sobelMagnitude(bt, w, h));
  const btStd = normalize01(localStd(bt, w, h, 3));
  let edge = btEdge;
  let dense = btStd;
  if (visReg) {
    const visEdge = normalize01(sobelMagnitude(visReg, w, h));
    const visStd = normalize01(localStd(visReg, w, h, 3));
    edge = new Float32Array(w * h);
    dense = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      // 可见光纹理对云区细节更敏感, 权重略高
      edge[i] = clamp(btEdge[i] * 0.45 + visEdge[i] * 0.55, 0, 1);
      dense[i] = clamp(btStd[i] * 0.4 + visStd[i] * 0.6, 0, 1);
    }
  }
  const score = new Float32Array(w * h);
  let edgeCount = 0, denseCount = 0;
  for (let i = 0; i < w * h; i++) {
    score[i] = clamp(edge[i] * 0.62 + dense[i] * 0.38, 0, 1);
    if (edge[i] > 0.42) edgeCount++;
    if (dense[i] > 0.4) denseCount++;
  }
  return {
    score, edge, dense,
    edgeRatio: edgeCount / (w * h),
    denseRatio: denseCount / (w * h),
  };
}

/**
 * 生成增强后伪彩画布。
 * 思路: 以伪彩 RGB 为底, 按纹理权重对边缘/密集区做提亮(向冷色高光/白色抬升),
 * 并叠加轻微锐化对比度, 使云缘与对流纹理更清楚。
 */
export function renderEnhancedCanvas(
  base: HTMLCanvasElement,
  feat: TextureFeatures,
  params: EnhanceParams,
): HTMLCanvasElement {
  const w = base.width, h = base.height;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const bctx = base.getContext('2d')!;
  const src = bctx.getImageData(0, 0, w, h).data;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const edgeGain = params.enabled ? params.edge / 100 : 0;
  const texGain = params.enabled ? params.tex / 100 : 0;
  for (let i = 0; i < w * h; i++) {
    const e = feat.edge[i];
    const d = feat.dense[i];
    // 提亮量: 边缘主导 + 纹理密度主导
    const lift = clamp(e * edgeGain * 1.15 + d * texGain * 0.85, 0, 1.6);
    const o = i * 4;
    let r = src[o], g = src[o + 1], b = src[o + 2];
    if (lift > 0.001) {
      // 1) 整体亮度抬升(乘性)
      const mul = 1 + 0.28 * lift;
      r *= mul; g *= mul; b *= mul;
      // 2) 向高光色(冷白青)加性提亮, 边缘最明显
      const glow = lift * 0.55;
      r += 210 * glow * 0.55;
      g += 235 * glow;
      b += 255 * glow;
      // 3) 局部对比度: 纹理强处拉大与邻域? 这里用权重做轻微饱和增强
      const sat = 1 + 0.22 * lift;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * sat;
      g = gray + (g - gray) * sat;
      b = gray + (b - gray) * sat;
    }
    img.data[o] = clamp(r, 0, 255);
    img.data[o + 1] = clamp(g, 0, 255);
    img.data[o + 2] = clamp(b, 0, 255);
    img.data[o + 3] = 255;
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/** 冷亮温低值区高亮覆盖画布(青色半透明 + 核心更亮), 供 2D 叠加与 3D 贴图使用 */
export function renderColdHighlightCanvas(bt: Float32Array, w: number, h: number, coldTh: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < bt.length; i++) {
    // coldTh 以下开始高亮, 每低 12K 增强一档
    const k = clamp((coldTh - bt[i]) / 14, 0, 1);
    if (k <= 0) continue;
    const o = i * 4;
    img.data[o] = 90 + 60 * k;     // R
    img.data[o + 1] = 225 + 30 * k; // G
    img.data[o + 2] = 255;         // B
    img.data[o + 3] = Math.round(70 + 150 * k); // alpha
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** 生成增强前后对比合成画布: pos 左侧为 before(base), 右侧为 after(enhanced) */
export function renderCompareCanvas(before: HTMLCanvasElement, after: HTMLCanvasElement, pos: number): HTMLCanvasElement {
  const w = before.width, h = before.height;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(before, 0, 0);
  const split = Math.round(clamp(pos, 0, 1) * w);
  ctx.save();
  ctx.beginPath();
  ctx.rect(split, 0, w - split, h);
  ctx.clip();
  ctx.drawImage(after, 0, 0);
  ctx.restore();
  return canvas;
}

/** 沿任意切面线采样网格(供切面视图/3D 切面共用) */
export function sampleSection(
  field: Float32Array, w: number, h: number,
  x0: number, y0: number, x1: number, y1: number, n: number,
): { x: number; y: number; v: number }[] {
  const out: { x: number; y: number; v: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    out.push({ x, y, v: sampleBilinear(field, w, h, x, y) });
  }
  return out;
}
