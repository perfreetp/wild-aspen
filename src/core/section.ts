/**
 * 剖切计算：切面 P: y = cutY（平行 X–Z，沿墓道方向）。
 * 由真实排砖网格求切面处的截砖/灰缝，保证“灰缝走向跟着切口对得上”：
 *  - 与 X 向边（东/西壁侧 py/ny，砖长沿 X）相交时，切面沿砖长方向剖开整排砖；
 *  - 与 Y 向边（墓道端/后壁侧 px/nx，砖长沿 Y）相交时，切面在某块砖或某条竖缝处
 *    横切砖端，切脸沿设计券弧切线方向布置；
 *  - jointSkewDeg 使竖缝平面斜置，切口处缝位随 cutY 按 tan(偏角) 偏移。
 */
import type {
  LayoutParams,
  DomeProfile,
  RingGeometry,
  SectionResult,
  CutBrick,
  RingSide,
} from './types';
import { bandInterval, sideGrid, layerPhaseFraction, frameToWorld } from './geometry';

const EPS = 0.02;

/** 采样主控设计券弧（完整拱，x 从 -b 到 +b），返回数学坐标 [x, z] */
export function sampleDesignArc(profile: DomeProfile, segments = 96): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const R = profile.radius;
  const cz = profile.centerZX;
  const tMax = profile.thetaMaxX;
  for (let i = 0; i <= segments; i++) {
    const phi = -tMax + (2 * tMax * i) / segments;
    pts.push([R * Math.sin(phi), cz + R * Math.cos(phi)]);
  }
  return pts;
}

/** 某条 Y 向边在切口 yc 处对应的局部 u */
function cutUForYSide(ring: RingGeometry, side: RingSide, yc: number): number {
  // px/nx 帧 origin = [0, -hy]，tangent=[0,1] => worldY = -hy + u
  return yc + ring.hy;
}

export function computeSection(p: LayoutParams, profile: DomeProfile, rings: RingGeometry[]): SectionResult {
  const yc = p.cutY;
  const cutBricks: CutBrick[] = [];
  const cutTraces: SectionResult['cutTraces'] = [];
  let noCounter = 0;

  const skewRad = (p.jointSkewDeg * Math.PI) / 180;
  // 斜缝在切口处相对于正交缝的 x 向偏移系数（Y 向边的竖缝沿法线 X 走向，斜置后）
  const skewShiftX = Math.tan(skewRad);

  for (const ring of rings) {
    const k = ring.layer;
    const frac = layerPhaseFraction(p, k);

    // —— A) Y 向边 px / nx：切面横切砖排端部，每层每侧至多一个切脸 ——
    for (const side of ['px', 'nx'] as RingSide[]) {
      if (ring.hy < 0.02) continue;
      const uCut = cutUForYSide(ring, side, yc);
      if (uCut < -EPS || uCut > ring.hy * 2 + EPS) continue;
      const g = sideGrid(ring, side, p, frac);
      // 找切口落在哪个砖的切线区间（砖本身长度 = brickLen）
      let hitIndex = -1;
      for (let i = 0; i < g.centersT.length; i++) {
        const c = g.centersT[i];
        if (uCut >= c - p.brickLen / 2 && uCut <= c + p.brickLen / 2) {
          hitIndex = i;
          break;
        }
      }
      const phi = side === 'px' ? ring.thetaX : -ring.thetaX;
      const cx = profile.radius * Math.sin(phi); // ±hx
      const cz = ring.z;
      // 券弧切向（指向顶心）与径向
      const tCrown: [number, number] = phi >= 0 ? [-Math.cos(phi), Math.sin(phi)] : [Math.cos(phi), -Math.sin(phi)];
      const nArc: [number, number] = [Math.sin(phi), Math.cos(phi)];
      // 斜缝导致的切脸中心 x 微调（切口偏离环边中心线时）
      const sideEdgeY = side === 'px' ? ring.hy : -ring.hy;
      const yDev = yc - sideEdgeY;
      const xSkew = -yDev * skewShiftX * (side === 'px' ? 1 : -1);

      cutTraces.push({ layer: k, x1: cx - 0.02, z1: cz, x2: cx + 0.02, z2: cz });

      if (hitIndex >= 0) {
        const hw = p.brickWid / 2; // 券向（沿弧）半长
        const ht = p.brickThick / 2; // 拱厚方向半厚
        const ccx = cx + xSkew;
        const corners: Array<[number, number]> = [
          [ccx + tCrown[0] * hw + nArc[0] * ht, cz + tCrown[1] * hw + nArc[1] * ht],
          [ccx - tCrown[0] * hw + nArc[0] * ht, cz - tCrown[1] * hw + nArc[1] * ht],
          [ccx - tCrown[0] * hw - nArc[0] * ht, cz - tCrown[1] * hw - nArc[1] * ht],
          [ccx + tCrown[0] * hw - nArc[0] * ht, cz + tCrown[1] * hw - nArc[1] * ht],
        ];
        const c = g.centersT[hitIndex];
        cutBricks.push({
          brickId: `D${k}-${side}-${hitIndex}`,
          no: p.numberStart + noCounter++,
          layer: k,
          side,
          kind: 'brick',
          polyXZ: corners,
          x: ccx,
          z: cz,
          truncated: true,
          jointSegments: [
            {
              x1: ccx + tCrown[0] * hw, z1: cz + tCrown[1] * hw,
              x2: ccx - tCrown[0] * hw, z2: cz - tCrown[1] * hw,
            },
          ],
        });
        void c;
      } else {
        // 切口正落在竖灰缝上：画窄灰缝条
        const hw = Math.max(p.mortar / 2 + 0.006, 0.008);
        const ht = p.brickThick / 2;
        const ccx = cx + xSkew;
        const corners: Array<[number, number]> = [
          [ccx + tCrown[0] * hw + nArc[0] * ht, cz + tCrown[1] * hw + nArc[1] * ht],
          [ccx - tCrown[0] * hw + nArc[0] * ht, cz - tCrown[1] * hw + nArc[1] * ht],
          [ccx - tCrown[0] * hw - nArc[0] * ht, cz - tCrown[1] * hw - nArc[1] * ht],
          [ccx + tCrown[0] * hw - nArc[0] * ht, cz + tCrown[1] * hw - nArc[1] * ht],
        ];
        cutBricks.push({
          brickId: `J${k}-${side}`,
          no: -1,
          layer: k,
          side,
          kind: 'joint',
          polyXZ: corners,
          x: ccx,
          z: cz,
          truncated: false,
          jointSegments: [],
        });
      }
    }

    // —— B) X 向边 py / ny：切面沿砖长方向剖开整排 ——
    for (const side of ['py', 'ny'] as RingSide[]) {
      const band = bandInterval(rings, k, side);
      const yAbs = Math.abs(yc);
      const signOk = side === 'py' ? yc >= -EPS : yc <= EPS;
      const inBand = yAbs >= band.vIn - EPS && yAbs <= band.vOut + EPS;
      if (!signOk || !inBand) continue;
      const g = sideGrid(ring, side, p, frac);
      const x0Base = g.origin[0]; // py/ny origin.x = -hx
      for (let i = 0; i < g.centersT.length; i++) {
        const c = g.centersT[i];
        const uA = Math.max(0, c - p.brickLen / 2);
        const uB = Math.min(g.length, c + p.brickLen / 2);
        if (uB - uA < 0.015) continue;
        const xA = x0Base + uA;
        const xB = x0Base + uB;
        const zA = ring.z - p.brickThick / 2;
        const zB = ring.z + p.brickThick / 2;
        // 斜缝使缝位随切口 y 相对环边的偏差平移（体现在两端缝线上）
        const edgeY = side === 'py' ? ring.hy : -ring.hy;
        const yDev = yc - edgeY;
        const dxSkew = -yDev * skewShiftX;
        cutBricks.push({
          brickId: `D${k}-${side}-${i}`,
          no: p.numberStart + noCounter++,
          layer: k,
          side,
          kind: 'brick',
          polyXZ: [
            [xA + dxSkew * 0.5, zA],
            [xB + dxSkew * 0.5, zA],
            [xB + dxSkew * 0.5, zB],
            [xA + dxSkew * 0.5, zB],
          ],
          x: (xA + xB) / 2 + dxSkew * 0.5,
          z: ring.z,
          truncated: true,
          jointSegments: [
            { x1: xA + dxSkew * 0.5, z1: zA, x2: xA + dxSkew * 0.5, z2: zB },
            { x1: xB + dxSkew * 0.5, z1: zA, x2: xB + dxSkew * 0.5, z2: zB },
          ],
        });
      }
    }
  }

  const atEastWall = p.cutY >= p.chamberWidth / 2 - 0.09;
  const atWestWall = p.cutY <= -p.chamberWidth / 2 + 0.09;

  return {
    cutY: yc,
    designArcXZ: sampleDesignArc(profile),
    transverseArcAtCut: [],
    cutBricks,
    cutTraces,
    atEastWall,
    atWestWall,
  };
}

/** 供场景/导出使用：切口线在平面上的两个端点（plan 视图） */
export function cutLineEndpoints(p: LayoutParams): { a: [number, number]; b: [number, number] } {
  const hx = p.chamberLength / 2 + p.wallThickness;
  return { a: [p.cutY, -hx], b: [p.cutY, hx] };
}

/** 缝点（局部 u，环边 v=edgeR）映射到世界轴坐标（交圈校核复用） */
export function jointWorldAxis(
  g: ReturnType<typeof sideGrid>,
  u: number,
  edgeR: number,
  axis: 'x' | 'y',
): number {
  const pt = frameToWorld(g, u, edgeR);
  return axis === 'x' ? pt[0] : pt[1];
}
