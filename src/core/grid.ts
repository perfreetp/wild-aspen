// 网格运算: 双线性采样, 仿射变换, 最小二乘配准, 梯度/纹理, 连通域, Marching Squares 轮廓。
import type { Affine2, Gcp } from './types';
import { clamp } from './rng';

export function makeGrid(w: number, h: number, fill = 0): Float32Array {
  return new Float32Array(w * h).fill(fill);
}

export function idx(w: number, x: number, y: number): number {
  return y * w + x;
}

/** 双线性采样, 坐标为像元索引(可小数), 边缘钳制 */
export function sampleBilinear(data: Float32Array, w: number, h: number, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const cx0 = clamp(x0, 0, w - 1);
  const cx1 = clamp(x0 + 1, 0, w - 1);
  const cy0 = clamp(y0, 0, h - 1);
  const cy1 = clamp(y0 + 1, 0, h - 1);
  const v00 = data[cy0 * w + cx0];
  const v10 = data[cy0 * w + cx1];
  const v01 = data[cy1 * w + cx0];
  const v11 = data[cy1 * w + cx1];
  const a = v00 + (v10 - v00) * fx;
  const b = v01 + (v11 - v01) * fx;
  return a + (b - a) * fy;
}

export function applyAffine(a: Affine2, x: number, y: number): [number, number] {
  return [a.c0 + a.c1 * x + a.c2 * y, a.d0 + a.d1 * x + a.d2 * y];
}

/** 由控制点最小二乘拟合 IR->VIS 仿射 (6 参数) */
export function fitAffine(gcps: Gcp[]): Affine2 {
  // 法方程: 对输出 a,b 分别求解 [1,i,j] 的系数
  let s00 = 0, s11 = 0, s22 = 0, s01 = 0, s02 = 0, s12 = 0;
  let ta0 = 0, ta1 = 0, ta2 = 0, tb0 = 0, tb1 = 0, tb2 = 0;
  for (const g of gcps) {
    const [x, y] = g.ir;
    const [u, v] = g.vis;
    s00 += 1; s11 += x * x; s22 += y * y;
    s01 += x; s02 += y; s12 += x * y;
    ta0 += u; ta1 += u * x; ta2 += u * y;
    tb0 += v; tb1 += v * x; tb2 += v * y;
  }
  // 3x3 矩阵 (对称)
  const M = [
    [s00, s01, s02],
    [s01, s11, s12],
    [s02, s12, s22],
  ];
  const solve = (rhs: [number, number, number]): [number, number, number] => {
    const m = M.map((row, r) => [...row, rhs[r]]);
    for (let col = 0; col < 3; col++) {
      let piv = col;
      for (let r = col + 1; r < 3; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
      [m[col], m[piv]] = [m[piv], m[col]];
      const d = m[col][col] || 1e-9;
      for (let c = col; c < 4; c++) m[col][c] /= d;
      for (let r = 0; r < 3; r++) {
        if (r === col) continue;
        const f = m[r][col];
        for (let c = col; c < 4; c++) m[r][c] -= f * m[col][c];
      }
    }
    return [m[0][3], m[1][3], m[2][3]];
  };
  const [c0, c1, c2] = solve([ta0, ta1, ta2]);
  const [d0, d1, d2] = solve([tb0, tb1, tb2]);
  return { c0, c1, c2, d0, d1, d2 };
}

/** 用仿射把 src 网格重采样到 dst 网格坐标系: dst 每个像元 (x,y) 对应 src 中 applyAffine(inv?) ...
 *  这里 warpForward: dst(x,y) = sample(src, A(x,y)), A 为 dst坐标->src坐标 */
export function warpGrid(src: Float32Array, sw: number, sh: number, dw: number, dh: number, a: Affine2): Float32Array {
  const out = makeGrid(dw, dh);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const [sx, sy] = applyAffine(a, x, y);
      out[y * dw + x] = sampleBilinear(src, sw, sh, sx, sy);
    }
  }
  return out;
}

export function gaussianBlur3(data: Float32Array, w: number, h: number): Float32Array {
  const out = makeGrid(w, h);
  const k = [1, 2, 1];
  const tmp = makeGrid(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = clamp(y + dy, 0, h - 1);
        s += data[yy * w + x] * k[dy + 1];
      }
      tmp[y * w + x] = s / 4;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = clamp(x + dx, 0, w - 1);
        s += tmp[y * w + xx] * k[dx + 1];
      }
      out[y * w + x] = s / 4;
    }
  }
  return out;
}

/** Sobel 梯度幅值 */
export function sobelMagnitude(data: Float32Array, w: number, h: number): Float32Array {
  const out = makeGrid(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xm = clamp(x - 1, 0, w - 1), xp = clamp(x + 1, 0, w - 1);
      const ym = clamp(y - 1, 0, h - 1), yp = clamp(y + 1, 0, h - 1);
      const gx =
        -data[ym * w + xm] - 2 * data[y * w + xm] - data[yp * w + xm] +
        data[ym * w + xp] + 2 * data[y * w + xp] + data[yp * w + xp];
      const gy =
        -data[ym * w + xm] - 2 * data[ym * w + x] - data[ym * w + xp] +
        data[yp * w + xm] + 2 * data[yp * w + x] + data[yp * w + xp];
      out[y * w + x] = Math.hypot(gx, gy) / 4;
    }
  }
  return out;
}

/** 局部标准差(窗口半径 r, 用积分图加速) */
export function localStd(data: Float32Array, w: number, h: number, r = 3): Float32Array {
  const sat = new Float64Array((w + 1) * (h + 1));
  const sat2 = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0, rowSum2 = 0;
    for (let x = 0; x < w; x++) {
      const v = data[y * w + x];
      rowSum += v; rowSum2 += v * v;
      sat[(y + 1) * (w + 1) + (x + 1)] = sat[y * (w + 1) + (x + 1)] + rowSum;
      sat2[(y + 1) * (w + 1) + (x + 1)] = sat2[y * (w + 1) + (x + 1)] + rowSum2;
    }
  }
  const out = makeGrid(w, h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
      const area = (y1 - y0 + 1) * (x1 - x0 + 1);
      const s = sat[(y1 + 1) * (w + 1) + (x1 + 1)] - sat[y0 * (w + 1) + (x1 + 1)] -
        sat[(y1 + 1) * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
      const s2 = sat2[(y1 + 1) * (w + 1) + (x1 + 1)] - sat2[y0 * (w + 1) + (x1 + 1)] -
        sat2[(y1 + 1) * (w + 1) + x0] + sat2[y0 * (w + 1) + x0];
      const mean = s / area;
      const variance = Math.max(0, s2 / area - mean * mean);
      out[y * w + x] = Math.sqrt(variance);
    }
  }
  return out;
}

export function normalize01(data: Float32Array): Float32Array {
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < data.length; i++) { if (data[i] < mn) mn = data[i]; if (data[i] > mx) mx = data[i]; }
  const range = mx - mn || 1;
  const out = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = (data[i] - mn) / range;
  return out;
}

/** 4-连通域标记, 返回 label 数组(0=背景) 与每个标签的像元索引列表 */
export function connectedComponents(mask: Uint8Array, w: number, h: number): {
  labels: Int32Array;
  comps: number[][];
} {
  const labels = new Int32Array(w * h);
  const comps: number[][] = [];
  const stack: number[] = [];
  let label = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (!mask[p] || labels[p]) continue;
      label++;
      const cells: number[] = [];
      labels[p] = label;
      stack.push(p);
      while (stack.length) {
        const q = stack.pop()!;
        cells.push(q);
        const qx = q % w, qy = (q / w) | 0;
        if (qx > 0) { const n = q - 1; if (mask[n] && !labels[n]) { labels[n] = label; stack.push(n); } }
        if (qx < w - 1) { const n = q + 1; if (mask[n] && !labels[n]) { labels[n] = label; stack.push(n); } }
        if (qy > 0) { const n = q - w; if (mask[n] && !labels[n]) { labels[n] = label; stack.push(n); } }
        if (qy < h - 1) { const n = q + w; if (mask[n] && !labels[n]) { labels[n] = label; stack.push(n); } }
      }
      comps.push(cells);
    }
  }
  return { labels, comps };
}

/** 3x3 形态学闭运算(先膨胀后腐蚀), 用于填补云区小空洞/桥接缝隙 */
export function closeMask(mask: Uint8Array, w: number, h: number, iterations = 1): Uint8Array {
  let cur = mask;
  for (let it = 0; it < iterations; it++) {
    // 膨胀
    const dil = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!cur[y * w + x]) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = clamp(x + dx, 0, w - 1), yy = clamp(y + dy, 0, h - 1);
        dil[yy * w + xx] = 1;
      }
    }
    // 腐蚀
    const ero = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let ok = 1;
      for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = clamp(x + dx, 0, w - 1), yy = clamp(y + dy, 0, h - 1);
        if (!dil[yy * w + xx]) { ok = 0; break; }
      }
      ero[y * w + x] = ok ? 1 : 0;
    }
    cur = ero;
  }
  return cur;
}

/**
 * Marching Squares 等值线。
 * field(x,y) 在像元角点上取值(这里直接用网格数据, 角点即像元中心坐标)。
 * threshold 等值; 返回线段数组, 每条 [x1,y1,x2,y2] (网格坐标)。
 */
export function marchingSquares(field: Float32Array, w: number, h: number, threshold: number): number[][] {
  const segs: number[][] = [];
  // 角点值: 用 field 的 (x,y) 直接作为角点采样(网格坐标 0..w-1)
  const interp = (v1: number, v2: number) => {
    const t = clamp((threshold - v1) / (v2 - v1 || 1e-9), 0, 1);
    return t;
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const v0 = field[y * w + x];             // 左上
      const v1 = field[y * w + x + 1];         // 右上
      const v2 = field[(y + 1) * w + x + 1];   // 右下
      const v3 = field[(y + 1) * w + x];       // 左下
      const a = v0 >= threshold ? 1 : 0;
      const b = v1 >= threshold ? 1 : 0;
      const c = v2 >= threshold ? 1 : 0;
      const d = v3 >= threshold ? 1 : 0;
      const code = a | (b << 1) | (c << 2) | (d << 3);
      if (code === 0 || code === 15) continue;
      // 四条边的交点(网格坐标)
      const top: [number, number] = [x + interp(v0, v1), y];
      const right: [number, number] = [x + 1, y + interp(v1, v2)];
      const bottom: [number, number] = [x + interp(v3, v2), y + 1];
      const left: [number, number] = [x, y + interp(v0, v3)];
      const push = (p: [number, number], q: [number, number]) => segs.push([p[0], p[1], q[0], q[1]]);
      switch (code) {
        case 1: push(left, top); break;
        case 2: push(top, right); break;
        case 3: push(left, right); break;
        case 4: push(right, bottom); break;
        case 5: push(left, top); push(right, bottom); break;
        case 6: push(top, bottom); break;
        case 7: push(left, bottom); break;
        case 8: push(bottom, left); break;
        case 9: push(top, bottom); break;
        case 10: push(top, right); push(bottom, left); break;
        case 11: push(right, bottom); break;
        case 12: push(left, right); break;
        case 13: push(right, top); break;
        case 14: push(left, top); break;
      }
    }
  }
  return segs;
}

/** 把 MS 线段链成闭合环(简单端点匹配, 容差), 返回环数组 */
export function chainLoops(segs: number[][], tol = 0.02): number[][][] {
  const key = (x: number, y: number) => `${Math.round(x / tol)}_${Math.round(y / tol)}`;
  // 端点 -> 线段索引列表
  const endpointMap = new Map<string, number[]>();
  segs.forEach((s, i) => {
    for (const [px, py] of [[s[0], s[1]], [s[2], s[3]]] as [number, number][]) {
      const k = key(px, py);
      if (!endpointMap.has(k)) endpointMap.set(k, []);
      endpointMap.get(k)!.push(i);
    }
  });
  const used = new Uint8Array(segs.length);
  const loops: number[][][] = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    const loop: number[][] = [];
    let cur = i;
    let forward = true;
    const startKey = key(segs[i][0], segs[i][1]);
    loop.push([segs[i][0], segs[i][1]]);
    loop.push([segs[i][2], segs[i][3]]);
    used[i] = 1;
    let guard = 0;
    while (guard++ < segs.length * 2) {
      const s = segs[cur];
      const endX = forward ? s[2] : s[0];
      const endY = forward ? s[3] : s[1];
      const ek = key(endX, endY);
      if (ek === startKey && loop.length > 3) break;
      const candidates = endpointMap.get(ek) || [];
      let next = -1;
      for (const ci of candidates) if (!used[ci]) { next = ci; break; }
      if (next < 0) break;
      used[next] = 1;
      const ns = segs[next];
      // 判断方向: 哪一端接当前终点
      const d0 = Math.hypot(ns[0] - endX, ns[1] - endY);
      const d1 = Math.hypot(ns[2] - endX, ns[3] - endY);
      if (d0 <= d1) {
        forward = true;
        loop.push([ns[2], ns[3]]);
      } else {
        forward = false;
        loop.push([ns[0], ns[1]]);
      }
      cur = next;
    }
    if (loop.length >= 4) loops.push(loop);
  }
  return loops;
}

/** Chaikin 切角平滑闭合环 */
export function chaikinClosed(loop: number[][], iterations = 2): number[][] {
  let pts = loop;
  for (let it = 0; it < iterations; it++) {
    const out: number[][] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      out.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    pts = out;
  }
  return pts;
}

/** 点到线段最短距离 */
export function pointSegDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1e-9;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = clamp(t, 0, 1);
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/** 点到线段集合(扁平 segments)的最短距离 */
export function pointToSegments(px: number, py: number, segs: Float32Array | number[]): number {
  let best = Infinity;
  const n = segs.length / 4;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const d = pointSegDist(px, py, segs[o], segs[o + 1], segs[o + 2], segs[o + 3]);
    if (d < best) best = d;
  }
  return best;
}
