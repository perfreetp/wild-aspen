// 确定性随机与值噪声, 保证内置示例数据每次载入一致(可复现, 便于评审核对)。

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 整数格点哈希, 返回 0..1, 用于逐像元细粒度扰动 */
export function hash2(x: number, y: number, seed = 1337): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 二维值噪声(格点随机值 + smoothstep 双线性插值) */
export class ValueNoise {
  private lattice: Float32Array;
  private nx: number;
  private ny: number;

  constructor(rng: () => number, nx = 64, ny = 48) {
    this.nx = nx;
    this.ny = ny;
    this.lattice = new Float32Array(nx * ny);
    for (let k = 0; k < this.lattice.length; k++) this.lattice[k] = rng();
  }

  /** x,y 为任意连续坐标(格点单位) */
  sample(x: number, y: number): number {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const at = (ix: number, iy: number) => {
      const cx = ((ix % this.nx) + this.nx) % this.nx;
      const cy = ((iy % this.ny) + this.ny) % this.ny;
      return this.lattice[cy * this.nx + cx];
    };
    const v00 = at(x0, y0);
    const v10 = at(x0 + 1, y0);
    const v01 = at(x0, y0 + 1);
    const v11 = at(x0 + 1, y0 + 1);
    const a = v00 + (v10 - v00) * fx;
    const b = v01 + (v11 - v01) * fx;
    return a + (b - a) * fy;
  }

  /** 分形叠加, 返回约 0..1 */
  fbm(x: number, y: number, octaves = 4, gain = 0.5, lacunarity = 2.03): number {
    let amp = 0.5;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.sample(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 平滑阶跃 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
