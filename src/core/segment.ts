// 云体分块: 亮温阈值 + 纹理特征联合掩膜 -> 形态学闭运算 -> 连通域 ->
// 冷核标记 + 优先级洪水(watershed)拆分多核心云系 -> 统计编号/云顶极值 ->
// Marching Squares 轮廓链环 + Chaikin 平滑, 输出与 Konva/Three/切面共用的轮廓。
import type { CloudBlock } from './types';
import { PX_KM } from './synth';
import {
  connectedComponents, closeMask, marchingSquares, chainLoops, chaikinClosed,
  pointToSegments,
} from './grid';
import { clamp } from './rng';

export interface SegmentParams {
  /** 亮温阈值 K, 低于此值判定为云顶冷区 */
  btTh: number;
  /** 纹理强度阈值 0..1 */
  texTh: number;
  /** 最小分块面积(像元) */
  minArea: number;
}

export const DEFAULT_SEGMENT: SegmentParams = { btTh: 246, texTh: 0.3, minArea: 120 };

export const BLOCK_PALETTE = [
  '#ff4d4f', '#ffd60a', '#34d399', '#38bdf8', '#c084fc',
  '#fb923c', '#f472b6', '#a3e635', '#22d3ee', '#e879f9',
  '#facc15', '#4ade80',
];

/** 多边形面积(鞋带公式, 网格坐标平方) */
function loopArea(loop: number[][]): number {
  let a = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = loop[i], q = loop[(i + 1) % loop.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

interface HeapNode { p: number; pri: number; label: number }

class MinHeap {
  private a: HeapNode[] = [];
  get size() { return this.a.length; }
  push(n: HeapNode) {
    const a = this.a; a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (a[par].pri <= a[i].pri) break;
      [a[par], a[i]] = [a[i], a[par]];
      i = par;
    }
  }
  pop(): HeapNode {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].pri < a[m].pri) m = l;
        if (r < a.length && a[r].pri < a[m].pri) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/** 在单个连通域内找冷核局部极小(5x5 最小滤波 + 距离 NMS) */
function findSeeds(bt: Float32Array, w: number, h: number, compCells: number[], btTh: number): number[] {
  const coreTh = btTh - 8;
  const candidates: { p: number; t: number }[] = [];
  const inComp = new Uint8Array(w * h);
  for (const p of compCells) inComp[p] = 1;
  for (const p of compCells) {
    const x = p % w, y = (p / w) | 0;
    const t = bt[p];
    if (t > coreTh) continue;
    let isMin = true;
    for (let dy = -2; dy <= 2 && isMin; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (inComp[q] && bt[q] < t - 0.01) { isMin = false; break; }
      }
    }
    if (isMin) candidates.push({ p, t });
  }
  candidates.sort((a, b) => a.t - b.t);
  const seeds: number[] = [];
  const minDist = 11;
  for (const c of candidates) {
    const x = c.p % w, y = (c.p / w) | 0;
    let ok = true;
    for (const sp of seeds) {
      const sx = sp % w, sy = (sp / w) | 0;
      if (Math.hypot(x - sx, y - sy) < minDist) { ok = false; break; }
    }
    if (ok) seeds.push(c.p);
  }
  return seeds.length ? seeds : [compCells[0]];
}

/** 多源优先级洪水 watershed, 返回每个掩膜像元的块内标签(从 1 起) */
function watershed(bt: Float32Array, w: number, h: number, mask: Uint8Array, seeds: number[]): Int32Array {
  const region = new Int32Array(w * h);
  const heap = new MinHeap();
  seeds.forEach((p, i) => { region[p] = i + 1; heap.push({ p, pri: bt[p], label: i + 1 }); });
  while (heap.size) {
    const node = heap.pop();
    const p = node.p;
    const x = p % w, y = (p / w) | 0;
    const neigh = [p - 1, p + 1, p - w, p + w];
    const valid = [x > 0, x < w - 1, y > 0, y < h - 1];
    for (let k = 0; k < 4; k++) {
      if (!valid[k]) continue;
      const n = neigh[k];
      if (!mask[n] || region[n]) continue;
      region[n] = node.label;
      heap.push({ p: n, pri: bt[n], label: node.label });
    }
  }
  return region;
}

export function segmentClouds(
  bt: Float32Array,
  tex: Float32Array,
  w: number,
  h: number,
  params: SegmentParams,
): CloudBlock[] {
  const { btTh, texTh, minArea } = params;
  // 1) 联合掩膜: 冷亮温区 或 (强纹理且偏冷边缘)
  const mask0 = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const cold = bt[i] <= btTh;
    const texEdge = tex[i] >= texTh && bt[i] <= btTh + 22;
    if (cold || texEdge) mask0[i] = 1;
  }
  const mask = closeMask(mask0, w, h, 1);

  // 2) 连通域
  const { labels, comps } = connectedComponents(mask, w, h);

  // 3) 每个连通域内做核心分裂, 汇总全局块标签图 blockLabel(0=非云)
  const blockLabel = new Int32Array(w * h);
  interface RawRegion { cells: number[]; }
  const regions: RawRegion[] = [];
  let nextBlock = 0;

  for (const comp of comps) {
    if (comp.length < minArea * 0.5) continue; // 噪声碎块丢弃
    const compMask = new Uint8Array(w * h);
    for (const p of comp) compMask[p] = 1;
    const seeds = findSeeds(bt, w, h, comp, btTh);
    const local = watershed(bt, w, h, compMask, seeds);
    // 收集该组件内的子区域
    const localMap = new Map<number, number[]>();
    for (const p of comp) {
      const l = local[p];
      if (!l) continue;
      if (!localMap.has(l)) localMap.set(l, []);
      localMap.get(l)!.push(p);
    }
    for (const cells of localMap.values()) {
      if (cells.length < minArea * 0.35) continue; // 分水岭碎块
      nextBlock++;
      regions.push({ cells });
      const bid = nextBlock;
      for (const p of cells) blockLabel[p] = bid;
    }
  }

  // 4) 统计 + 轮廓
  const isoSegs = marchingSquares(bt, w, h, btTh);
  const blocks: CloudBlock[] = [];
  regions.forEach((reg, bi) => {
    const bid = bi + 1;
    const cells = reg.cells;
    let minBt = Infinity, minP: [number, number] = [0, 0];
    let sumBt = 0, maxTex = 0;
    let sx = 0, sy = 0;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    const bin = new Float32Array(w * h);
    for (const p of cells) {
      const x = p % w, y = (p / w) | 0;
      const t = bt[p];
      sumBt += t;
      if (t < minBt) { minBt = t; minP = [x, y]; }
      if (tex[p] > maxTex) maxTex = tex[p];
      sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      bin[p] = 1;
    }
    const centroid: [number, number] = [sx / cells.length, sy / cells.length];
    const segs = marchingSquares(bin, w, h, 0.5);
    const rawFlat = new Float32Array(segs.length * 4);
    segs.forEach((s, i) => { rawFlat[i * 4] = s[0]; rawFlat[i * 4 + 1] = s[1]; rawFlat[i * 4 + 2] = s[2]; rawFlat[i * 4 + 3] = s[3]; });
    const rawLoops = chainLoops(segs, 0.05);
    // Chaikin 平滑后丢弃面积过小的碎环(分水岭碎块/单像元毛刺)
    const loops = rawLoops
      .map((l) => chaikinClosed(l, 2))
      .filter((l) => l.length >= 6 && loopArea(l) > 55);

    // 贴合偏差: 平滑轮廓点到原始提取线段的 RMS(曲线保持精度), 换算米
    let sq = 0, mx = 0, cnt = 0;
    for (const loop of loops) {
      for (let i = 0; i < loop.length; i += 2) {
        const [px, py] = loop[i];
        const dCells = pointToSegments(px, py, rawFlat);
        sq += dCells * dCells;
        if (dCells > mx) mx = dCells;
        cnt++;
      }
    }
    const fitRmsM = cnt ? Math.sqrt(sq / cnt) * PX_KM * 1000 : 0;
    const fitMaxM = mx * PX_KM * 1000;

    blocks.push({
      id: '', index: blocks.length, color: BLOCK_PALETTE[blocks.length % BLOCK_PALETTE.length],
      minBt, minPos: minP, meanBt: sumBt / cells.length, maxTex,
      areaCells: cells.length, areaKm2: cells.length * PX_KM * PX_KM,
      centroid, bbox: [x0, y0, x1, y1],
      loops, segments: rawFlat, cellIndices: cells,
      fitRmsM, fitMaxM,
    });
    void bid; void isoSegs;
  });

  // 5) 按阅读顺序(北->南, 西->东)编号并分配稳定颜色
  blocks.sort((a, b) => {
    const bandA = Math.floor(a.centroid[1] / 45);
    const bandB = Math.floor(b.centroid[1] / 45);
    if (bandA !== bandB) return bandA - bandB;
    return a.centroid[0] - b.centroid[0];
  });
  blocks.forEach((b, i) => {
    b.id = `C${String(i + 1).padStart(2, '0')}`;
    b.index = i;
    b.color = BLOCK_PALETTE[i % BLOCK_PALETTE.length];
  });

  return blocks;
}

/** 计算切面线端点(网格坐标): angleDeg 为线方向角(0=沿 i 方向东西向), pos 0..1 沿法线扫过 */
export function cutLineEndpoints(w: number, h: number, angleDeg: number, pos: number): {
  x0: number; y0: number; x1: number; y1: number; nx: number; ny: number;
} {
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const th = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(th), dy = Math.sin(th); // 线方向
  const nx = -dy, ny = dx;                    // 法线
  const span = Math.hypot(w, h) * 0.62;       // 线半长足够覆盖全域
  const offset = (pos - 0.5) * Math.hypot(w, h) * 0.55;
  const ox = cx + nx * offset, oy = cy + ny * offset;
  return {
    x0: ox - dx * span, y0: oy - dy * span,
    x1: ox + dx * span, y1: oy + dy * span,
    nx, ny,
  };
}

export interface Chord { x0: number; y0: number; x1: number; y1: number; lenCells: number; dx: number; dy: number; }

/** 切面直线与网格矩形的弦(Liang-Barsky), 供地图线/剖面/三维平面共用 */
export function cutChord(w: number, h: number, angleDeg: number, pos: number): Chord {
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const th = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(th), dy = Math.sin(th);
  const nx = -dy, ny = dx;
  const offset = (pos - 0.5) * Math.hypot(w, h) * 0.55;
  const px = cx + nx * offset, py = cy + ny * offset;
  let t0 = -Infinity, t1 = Infinity;
  const clipAxis = (p: number, d: number, lo: number, hi: number) => {
    if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
    let ta = (lo - p) / d, tb = (hi - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    return t0 <= t1;
  };
  const ok = clipAxis(px, dx, 0, w - 1) && clipAxis(py, dy, 0, h - 1);
  if (!ok || !isFinite(t0) || !isFinite(t1)) {
    return { x0: px - dx * 80, y0: py - dy * 80, x1: px + dx * 80, y1: py + dy * 80, lenCells: 160, dx, dy };
  }
  const x0 = px + t0 * dx, y0 = py + t0 * dy;
  const x1 = px + t1 * dx, y1 = py + t1 * dy;
  return { x0, y0, x1, y1, lenCells: Math.hypot(x1 - x0, y1 - y0), dx, dy };
}
