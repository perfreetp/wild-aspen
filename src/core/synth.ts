// 内置示例数据集生成器(确定性种子)。
// 没有外部数据素材时, 生成一套物理上自洽的双通道场:
//   IR 10.8um 亮温(K): 暖背景 + 多个冷云核的对流云系, 带高频纹理
//   VIS 0.65um 反照率(0..1): 地表反照率 + 与云量相关的高亮云区与对流纹理
// VIS 通道带已知导航偏差(平移+旋转+微缩放), 由 register 流程拟合校正, 残差可核对。
import { ValueNoise, mulberry32, hash2, clamp } from './rng';
import type { Affine2, ChannelData, Gcp } from './types';

export const DATA_W = 240;
export const DATA_H = 180;
export const PX_KM = 4;
export const DATA_SEED = 20261204;

export interface SyntheticDataset {
  ir: ChannelData;
  visRaw: ChannelData;
  /** 真实偏差仿射 IR 网格 -> VIS 原始像素(生成时注入) */
  trueMisreg: Affine2;
  gcps: Gcp[];
  checkGcps: Gcp[];
  region: string;
}

interface CloudSystem {
  cx: number; cy: number; r: number;
  amp: number;        // 最大降温 K
  rot: number;        // 椭圆旋转
  ex: number; ey: number; // 椭圆轴比
  cores: { dx: number; dy: number; r: number; amp: number }[];
  seed: number;
}

// 9 个云系, 位置刻意拉开间距又有近邻, 分割后预期 8-11 个分块(近邻多核心会被分水岭拆开)
const SYSTEMS: CloudSystem[] = [
  { cx: 42, cy: 38, r: 27, amp: 74, rot: 0.3, ex: 1.5, ey: 0.8, seed: 11,
    cores: [{ dx: -6, dy: 2, r: 6, amp: 18 }, { dx: 8, dy: -3, r: 5, amp: 14 }] },
  { cx: 118, cy: 30, r: 31, amp: 84, rot: -0.15, ex: 1.7, ey: 0.85, seed: 22,
    cores: [{ dx: -10, dy: 1, r: 7, amp: 22 }, { dx: 2, dy: -4, r: 6, amp: 20 }, { dx: 11, dy: 3, r: 5, amp: 15 }] },
  { cx: 197, cy: 44, r: 23, amp: 70, rot: 0.6, ex: 1.1, ey: 1.4, seed: 33,
    cores: [{ dx: 0, dy: 0, r: 7, amp: 24 }, { dx: 7, dy: 6, r: 4, amp: 12 }] },
  { cx: 66, cy: 97, r: 30, amp: 72, rot: 0.1, ex: 1.3, ey: 1.1, seed: 44,
    cores: [{ dx: -5, dy: -5, r: 7, amp: 19 }, { dx: 7, dy: 4, r: 6, amp: 16 }] },
  { cx: 140, cy: 92, r: 27, amp: 82, rot: -0.4, ex: 1.2, ey: 1.5, seed: 55,
    cores: [{ dx: -7, dy: 3, r: 6, amp: 22 }, { dx: 4, dy: -5, r: 7, amp: 24 }, { dx: 9, dy: 6, r: 4, amp: 13 }] },
  { cx: 208, cy: 102, r: 22, amp: 66, rot: 0.2, ex: 1.4, ey: 0.9, seed: 66,
    cores: [{ dx: 0, dy: 0, r: 6, amp: 20 }] },
  { cx: 38, cy: 149, r: 22, amp: 60, rot: -0.2, ex: 1.6, ey: 0.8, seed: 77,
    cores: [{ dx: -3, dy: 0, r: 5, amp: 16 }, { dx: 7, dy: 2, r: 4, amp: 11 }] },
  { cx: 112, cy: 151, r: 29, amp: 76, rot: 0.25, ex: 1.5, ey: 0.9, seed: 88,
    cores: [{ dx: -8, dy: -2, r: 7, amp: 21 }, { dx: 6, dy: 3, r: 6, amp: 17 }] },
  { cx: 178, cy: 157, r: 20, amp: 64, rot: -0.5, ex: 1.1, ey: 1.3, seed: 99,
    cores: [{ dx: 1, dy: -1, r: 5, amp: 19 }] },
];

/** 构造注入用偏差仿射: IR 网格坐标 -> VIS 像素坐标 */
export function buildMisregAffine(): Affine2 {
  const cx = (DATA_W - 1) / 2;
  const cy = (DATA_H - 1) / 2;
  const tx = 6.4;   // 导航平移(像元)
  const ty = -4.7;
  const theta = 0.014; // ~0.8 度
  const s = 1.008;
  const cos = Math.cos(theta), sin = Math.sin(theta);
  const c1 = s * cos, c2 = -s * sin;
  const d1 = s * sin, d2 = s * cos;
  return {
    c0: cx - c1 * cx - c2 * cy + tx,
    c1, c2,
    d0: cy - d1 * cx - d2 * cy + ty,
    d1, d2,
  };
}

export function invertAffine(a: Affine2): Affine2 {
  // 仿射 [u;v] = [c0;d0] + M [x;y], 求逆
  const m11 = a.c1, m12 = a.c2, m21 = a.d1, m22 = a.d2;
  const det = m11 * m22 - m12 * m21 || 1e-9;
  const i11 = m22 / det, i12 = -m12 / det;
  const i21 = -m21 / det, i22 = m11 / det;
  // [x;y] = M^-1 ([u;v] - t)
  const tx = a.c0, ty = a.d0;
  return {
    c1: i11, c2: i12,
    d1: i21, d2: i22,
    c0: -i11 * tx - i12 * ty,
    d0: -i21 * tx - i22 * ty,
  };
}

function systemCooling(s: CloudSystem, x: number, y: number, noise: ValueNoise): { cool: number; cover: number } {
  const dx = x - s.cx, dy = y - s.cy;
  const cos = Math.cos(-s.rot), sin = Math.sin(-s.rot);
  const rx = (dx * cos - dy * sin) / s.ex;
  const ry = (dx * sin + dy * cos) / s.ey;
  const d = Math.hypot(rx, ry) / s.r;
  if (d > 1.25) return { cool: 0, cover: 0 };
  // 不规则云缘
  const edgeNoise = (noise.fbm(x * 0.11 + s.seed, y * 0.11 - s.seed, 3) - 0.5) * 0.5;
  const dd = clamp(d + edgeNoise * Math.min(1, d), 0, 1.4);
  const env = Math.pow(clamp(1 - dd, 0, 1), 0.85);
  let cool = s.amp * Math.exp(-Math.pow(dd * 1.5, 2) * 0.85) * (0.55 + 0.45 * env);
  // 冷核(云顶最强对流)
  for (const c of s.cores) {
    const cdx = dx - c.dx * s.ex, cdy = dy - c.dy * s.ey;
    const cd = Math.hypot(cdx, cdy) / c.r;
    cool += c.amp * Math.exp(-cd * cd * 1.6);
  }
  // 云内高频纹理起伏
  const tex = (noise.fbm(x * 0.42 + s.seed * 3, y * 0.42, 4) - 0.5) * 7 * env;
  cool = Math.max(0, cool + tex);
  const cover = clamp(cool / 42, 0, 1);
  return { cool, cover };
}

export function generateDataset(): SyntheticDataset {
  const rng = mulberry32(DATA_SEED);
  const noise = new ValueNoise(rng, 72, 54);
  const w = DATA_W, h = DATA_H;
  const irData = new Float32Array(w * h);
  const visTruth = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // 暖背景亮温: 大尺度起伏 + 轻微南北梯度 + 细噪声
      const bg = 291.5 + (noise.fbm(x * 0.028 + 4, y * 0.028 + 9, 4) - 0.5) * 9 +
        (y / h - 0.5) * 3.5 + (hash2(x, y, 7) - 0.5) * 1.6;
      let cool = 0;
      let cover = 0;
      for (const s of SYSTEMS) {
        const r = systemCooling(s, x, y, noise);
        if (r.cool > cool) { cool = r.cool; cover = Math.max(cover, r.cover); }
        else if (r.cover > cover) cover = r.cover;
      }
      const bt = clamp(bg - cool, 188, 302);
      irData[y * w + x] = bt;

      // 可见光反照率: 地表 0.12..0.26, 云区高亮 0.55..0.96, 带条带状对流纹理
      const land = 0.13 + noise.fbm(x * 0.045 + 20, y * 0.045 + 2, 3) * 0.13 +
        (hash2(x, y, 21) - 0.5) * 0.03;
      const striation = (noise.fbm(x * 0.55, y * 0.13 + cool * 0.05, 4) - 0.5) * 0.16 * cover;
      const cloudAlb = clamp(0.52 + 0.42 * cover + striation + (hash2(x, y, 31) - 0.5) * 0.05, 0, 0.98);
      visTruth[y * w + x] = clamp(land * (1 - cover * 0.92) + cloudAlb * cover, 0.02, 0.99);
    }
  }

  const misreg = buildMisregAffine();
  const inv = invertAffine(misreg);
  // VIS 原始通道: 每个 VIS 像素 q 反查场景点 p = M^-1(q), 从真值场采样
  const visRawData = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [px, py] = [inv.c0 + inv.c1 * x + inv.c2 * y, inv.d0 + inv.d1 * x + inv.d2 * y];
      // 双线性(局部内联避免循环依赖)
      const x0 = Math.floor(px), y0 = Math.floor(py);
      const fx = px - x0, fy = py - y0;
      const cx0 = clamp(x0, 0, w - 1), cx1 = clamp(x0 + 1, 0, w - 1);
      const cy0 = clamp(y0, 0, h - 1), cy1 = clamp(y0 + 1, 0, h - 1);
      const v00 = visTruth[cy0 * w + cx0], v10 = visTruth[cy0 * w + cx1];
      const v01 = visTruth[cy1 * w + cx0], v11 = visTruth[cy1 * w + cx1];
      const a = v00 + (v10 - v00) * fx;
      const b = v01 + (v11 - v01) * fx;
      let v = a + (b - a) * fy;
      v = clamp(v + (hash2(x, y, 51) - 0.5) * 0.012, 0, 1); // 传感器噪声
      visRawData[y * w + x] = v;
    }
  }

  // 控制点: 18 个均匀铺开 + 抖动; 检查点 10 个独立
  const gcpRng = mulberry32(DATA_SEED + 1);
  const gcps: Gcp[] = [];
  const cols = 6, rows = 3;
  for (let ry = 0; ry < rows; ry++) {
    for (let rx = 0; rx < cols; rx++) {
      const px = 14 + (rx + 0.5) * ((w - 28) / cols) + (gcpRng() - 0.5) * 10;
      const py = 12 + (ry + 0.5) * ((h - 24) / rows) + (gcpRng() - 0.5) * 8;
      const [qx, qy] = [misreg.c0 + misreg.c1 * px + misreg.c2 * py, misreg.d0 + misreg.d1 * px + misreg.d2 * py];
      gcps.push({ ir: [px, py], vis: [qx + (gcpRng() - 0.5) * 0.24, qy + (gcpRng() - 0.5) * 0.24] });
    }
  }
  const checkGcps: Gcp[] = [];
  for (let k = 0; k < 10; k++) {
    const px = 10 + gcpRng() * (w - 20);
    const py = 10 + gcpRng() * (h - 20);
    const [qx, qy] = [misreg.c0 + misreg.c1 * px + misreg.c2 * py, misreg.d0 + misreg.d1 * px + misreg.d2 * py];
    checkGcps.push({ ir: [px, py], vis: [qx + (gcpRng() - 0.5) * 0.36, qy + (gcpRng() - 0.5) * 0.36] });
  }

  const now = Date.now();
  const ir: ChannelData = {
    kind: 'IR', name: 'FY-4B / AGRI 通道12 10.8µm 亮温', unit: 'K',
    w, h, data: irData, pxKm: PX_KM, lon0: 121.6, lat0: 31.2, loadedAt: now,
  };
  const visRaw: ChannelData = {
    kind: 'VIS', name: 'FY-4B / AGRI 通道2 0.65µm 可见光反照率', unit: 'albedo',
    w, h, data: visRawData, pxKm: PX_KM, lon0: 121.6, lat0: 31.2, loadedAt: now + 1,
  };
  return {
    ir, visRaw, trueMisreg: misreg, gcps, checkGcps,
    region: '华东沿海及东海 · 投影: 等经纬度网格 · 网格 240×180 · 采样 4km',
  };
}
