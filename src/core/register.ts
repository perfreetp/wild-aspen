// 配准流程: 用控制点最小二乘拟合 IR->VIS 仿射, 重采样 VIS 到 IR 网格,
// 用独立检查点算残差, 用配准前后梯度相关系数评价对齐质量。
import type { RegResult, Gcp, Affine2 } from './types';
import { fitAffine, warpGrid, sobelMagnitude, normalize01 } from './grid';

export interface RegistrationOutput {
  reg: RegResult;
  visRegistered: Float32Array;
}

function pearson(a: Float32Array, b: Float32Array): number {
  let sa = 0, sb = 0;
  const n = a.length;
  for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; }
  const ma = sa / n, mb = sb / n;
  let cov = 0, va = 0, vb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma, db = b[i] - mb;
    cov += da * db; va += da * da; vb += db * db;
  }
  return cov / (Math.sqrt(va * vb) || 1);
}

export function runRegistration(
  irData: Float32Array, irW: number, irH: number,
  visRaw: Float32Array, visW: number, visH: number,
  gcps: Gcp[], checkGcps: Gcp[], pxKm: number,
): RegistrationOutput {
  const affine: Affine2 = fitAffine(gcps);
  // VIS 重采样到 IR 网格: dst(IR) 坐标 -> src(VIS) 坐标 = 拟合仿射
  const visRegistered = warpGrid(visRaw, visW, visH, irW, irH, affine);

  // 拟合尺度(用于把 VIS 像元残差换算到 IR 像元)
  const scale = Math.hypot(affine.c1, affine.d1);
  const toIr = 1 / (scale || 1);

  const residuals = gcps.map((g, i) => {
    const [px, py] = g.ir;
    const [qx, qy] = [affine.c0 + affine.c1 * px + affine.c2 * py, affine.d0 + affine.d1 * px + affine.d2 * py];
    const dx = (qx - g.vis[0]) * toIr;
    const dy = (qy - g.vis[1]) * toIr;
    return { index: i, dxIr: dx, dyIr: dy, rIr: Math.hypot(dx, dy) };
  });

  // 配准前: 假设两通道同网格直接对齐(仅按投影头), 控制点坐标差即偏差
  let beforeSq = 0;
  for (const g of gcps) {
    beforeSq += (g.vis[0] - g.ir[0]) ** 2 + (g.vis[1] - g.ir[1]) ** 2;
  }
  const beforeRmsPx = Math.sqrt(beforeSq / gcps.length / 2);

  // 独立检查点残差
  let chkSq = 0, maxPx = 0;
  for (const g of checkGcps) {
    const [px, py] = g.ir;
    const [qx, qy] = [affine.c0 + affine.c1 * px + affine.c2 * py, affine.d0 + affine.d1 * px + affine.d2 * py];
    const r = Math.hypot(qx - g.vis[0], qy - g.vis[1]) * toIr;
    chkSq += r * r;
    if (r > maxPx) maxPx = r;
  }
  const rmsPx = Math.sqrt(chkSq / checkGcps.length);

  // 结构相关: 两通道梯度场
  const gIr = normalize01(sobelMagnitude(irData, irW, irH));
  const gVis = normalize01(sobelMagnitude(visRegistered, irW, irH));
  const ncc = pearson(gIr, gVis);

  const reg: RegResult = {
    affine,
    beforeRmsPx,
    rmsPx,
    maxPx,
    rmsKm: rmsPx * pxKm,
    maxKm: maxPx * pxKm,
    gcpResiduals: residuals,
    ncc,
    gcpCount: gcps.length,
    checkCount: checkGcps.length,
  };
  return { reg, visRegistered };
}
