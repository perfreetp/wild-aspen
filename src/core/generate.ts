/**
 * 排布模型生成器：参数 -> 穹窿环砖 + 四壁砖 + 交圈校核 + 剖切结果 + 统计。
 * 任意参数变化后由 UI 层重新调用 generateLayout，实现“改一个参数整顶重排”。
 */
import type {
  LayoutParams,
  LayoutModel,
  DomeBrick,
  WallBrick,
  WallLayout,
  WallId,
  JunctionReport,
  RingGeometry,
  RingSide,
} from './types';
import {
  buildProfile,
  buildRings,
  sideGrid,
  bandInterval,
  layerPhaseFraction,
  frameToWorld,
  tangentPitch,
  wallCoursePitch,
  WALL_GEOM,
  JUNCTION_TOL_MM,
  clamp,
} from './geometry';
import { computeSection, jointWorldAxis } from './section';

const SIDE_ORDER: RingSide[] = ['py', 'px', 'ny', 'nx'];

/** 墓道端（南壁）门洞尺寸（m） */
export const DOOR = { width: 1.7, height: 2.05 };

function rotVec(v: [number, number], ang: number): [number, number] {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
}

/** 生成全部穹窿券砖（每块位置 / 多边形 / 缝向都算出） */
export function buildDomeBricks(p: LayoutParams, rings: RingGeometry[]): DomeBrick[] {
  const bricks: DomeBrick[] = [];
  let no = p.numberStart;
  const skewRad = (p.jointSkewDeg * Math.PI) / 180;

  for (const ring of rings) {
    const k = ring.layer;
    const frac = layerPhaseFraction(p, k);
    for (const side of SIDE_ORDER) {
      const g = sideGrid(ring, side, p, frac);
      const band = bandInterval(rings, k, side);
      const v0 = band.vIn + p.mortar / 2;
      const v1 = Math.max(v0 + 0.01, band.vOut - p.mortar / 2);
      const edgeR = side === 'px' || side === 'nx' ? ring.hx : ring.hy;
      // 灰缝走向：竖缝 trace 沿环带法线，按偏角斜置
      const jointDir = rotVec(g.normal, skewRad);
      const jointAngle = Math.atan2(jointDir[1], jointDir[0]);

      for (let i = 0; i < g.centersT.length; i++) {
        const c = g.centersT[i];
        // 砖沿切线的区间（砖长），端部按边长裁切形成找头/角砖
        const uA = clamp(c - p.brickLen / 2, 0, g.length);
        const uB = clamp(c + p.brickLen / 2, 0, g.length);
        if (uB - uA < 0.02) continue;
        const localCorners: Array<[number, number]> = [
          [uA, v0],
          [uB, v0],
          [uB, v1],
          [uA, v1],
        ];
        const poly = localCorners.map(([u, v]) => frameToWorld(g, u, v));
        const cu = (uA + uB) / 2;
        const cv = (v0 + v1) / 2;
        const [cx, cy] = frameToWorld(g, cu, cv);
        const corner = i === 0 || i === g.centersT.length - 1;
        bricks.push({
          id: `D${k}-${side}-${i}`,
          no: no++,
          layer: k,
          side,
          indexInSide: i,
          cx,
          cy,
          cz: ring.z,
          poly,
          tangent: g.tangent,
          normal: g.normal,
          len: uB - uA,
          wid: v1 - v0,
          thick: p.brickThick,
          jointAngle,
          corner,
        });
        void edgeR;
      }
    }
  }
  return bricks;
}

/** 生成四面墙的砌砖（独立一块），南壁带墓道门洞 */
export function buildWalls(p: LayoutParams): Record<WallId, WallLayout> {
  const result = {} as Record<WallId, WallLayout>;
  const tp = tangentPitch(p);
  const wp = wallCoursePitch(p);

  (Object.keys(WALL_GEOM) as WallId[]).forEach((wid) => {
    const def = WALL_GEOM[wid];
    const Lw = def.length(p);
    const H = p.springHeight;
    const courseCount = Math.max(1, Math.round(H / wp));
    const pz = H / courseCount; // 每皮等高（砖厚+灰缝模数微调）
    const m = Math.max(1, Math.round(Lw / tp));
    const uPitch = Lw / m;
    const bricks: WallBrick[] = [];

    const doorU0 = Lw / 2 - DOOR.width / 2;
    const doorU1 = Lw / 2 + DOOR.width / 2;

    for (let c = 0; c < courseCount; c++) {
      const z0 = c * pz + p.mortar / 2;
      const z1 = (c + 1) * pz - p.mortar / 2;
      const zc = (z0 + z1) / 2;
      const offset = p.staggerMode === 'half' && c % 2 === 1 ? uPitch / 2 : 0;
      for (let i = 0; i < m; i++) {
        const uc = (i + 0.5) * uPitch + offset;
        const uA = clamp(uc - p.brickLen / 2, 0, Lw);
        const uB = clamp(uc + p.brickLen / 2, 0, Lw);
        if (uB - uA < 0.02) continue;
        // 墓道门洞：剔除与门洞重叠的砖
        if (wid === 'south' && z0 < DOOR.height && uB > doorU0 && uA < doorU1) continue;
        bricks.push({
          id: `W-${wid}-${c}-${i}`,
          wall: wid,
          course: c,
          indexInCourse: i,
          u: uc,
          z: zc,
          len: uB - uA,
          thick: z1 - z0,
          rect: [uA, z0, uB, z1],
          topCourse: c === courseCount - 1,
        });
      }
    }

    // 墙顶交圈皮的竖缝（局部 u -> 世界轴坐标）
    const topC = courseCount - 1;
    const topOffset = p.staggerMode === 'half' && topC % 2 === 1 ? uPitch / 2 : 0;
    const topJointLocal: number[] = [];
    const firstC = 0.5 * uPitch + topOffset;
    topJointLocal.push(firstC - uPitch / 2);
    for (let i = 1; i < m; i++) {
      const ci = (i + 0.5) * uPitch + topOffset;
      const prev = (i - 1 + 0.5) * uPitch + topOffset;
      topJointLocal.push((ci + prev) / 2);
    }
    topJointLocal.push((m - 0.5) * uPitch + topOffset + uPitch / 2);
    const axisMin = def.axis === 'x' ? -p.chamberLength / 2 : -p.chamberWidth / 2;
    const topJointUs = topJointLocal
      .filter((u) => u >= -0.02 && u <= Lw + 0.02)
      .map((u) => axisMin + clamp(u, 0, Lw));

    result[wid] = {
      id: wid,
      name: def.name,
      length: Lw,
      height: H,
      courseCount,
      bricks,
      topJointUs,
      topPhase: topOffset,
    };
  });
  return result;
}

/** 计算一道墙的交圈对位报告 */
function buildJunction(
  p: LayoutParams,
  rings: RingGeometry[],
  wall: WallLayout,
  wid: WallId,
): JunctionReport {
  const side = WALL_GEOM[wid].side;
  const axis = WALL_GEOM[wid].axis;
  const ring0 = rings[0];
  const g = sideGrid(ring0, side, p, p.jointPhase); // 底圈 k=0 无错缝叠加
  const edgeR = side === 'px' || side === 'nx' ? ring0.hx : ring0.hy;

  const domeJointUs = g.jointsT
    .filter((u) => u >= -0.03 && u <= g.length + 0.03)
    .map((u) => jointWorldAxis(g, clamp(u, 0, g.length), edgeR, axis));

  const wallJointUs = wall.topJointUs;
  const deviationsMm: number[] = [];
  for (const wj of wallJointUs) {
    let best = Infinity;
    for (const dj of domeJointUs) best = Math.min(best, Math.abs(wj - dj));
    deviationsMm.push(Math.round(best * 1000));
  }
  const maxDeviationMm = deviationsMm.length ? Math.max(...deviationsMm) : 0;
  const meanDeviationMm = deviationsMm.length
    ? Math.round((deviationsMm.reduce((a, b) => a + b, 0) / deviationsMm.length) * 10) / 10
    : 0;
  const aligned = maxDeviationMm <= JUNCTION_TOL_MM;

  // 建议补偿：扫描 jointPhase 0..1，使该墙顶缝与底圈缝最大偏差最小
  const suggested = solvePhaseForWall(p, rings, wid);
  const appliedShiftM = g.shift;

  return {
    wall: wid,
    name: wall.name,
    domeJointUs,
    wallJointUs,
    deviationsMm,
    maxDeviationMm,
    meanDeviationMm,
    aligned,
    suggestedShiftM: suggested.shiftM,
    appliedShiftM,
  };
}

/** 扫描灰缝相位，求使指定墙交圈偏差最小的 jointPhase（0..1） */
export function solvePhaseForWall(
  p: LayoutParams,
  rings: RingGeometry[],
  wid: WallId,
): { phase: number; shiftM: number; maxDevMm: number } {
  const side = WALL_GEOM[wid].side;
  const axis = WALL_GEOM[wid].axis;
  const ring0 = rings[0];
  const wall = buildWalls(p)[wid]; // 仅取墙顶缝（与相位无关的墙体部分）
  const wallJoints = wall.topJointUs;
  const edgeR = side === 'px' || side === 'nx' ? ring0.hx : ring0.hy;

  let best = { phase: p.jointPhase, shiftM: 0, maxDevMm: Infinity };
  const N = 201;
  for (let s = 0; s < N; s++) {
    const phase = s / (N - 1);
    const g = sideGrid(ring0, side, p, phase);
    const domeJ = g.jointsT
      .filter((u) => u >= -0.03 && u <= g.length + 0.03)
      .map((u) => jointWorldAxis(g, clamp(u, 0, g.length), edgeR, axis));
    let maxDev = 0;
    for (const wj of wallJoints) {
      let bestD = Infinity;
      for (const dj of domeJ) bestD = Math.min(bestD, Math.abs(wj - dj));
      maxDev = Math.max(maxDev, bestD);
    }
    if (maxDev < best.maxDevMm) {
      best = { phase, shiftM: g.shift, maxDevMm: Math.round(maxDev * 1000) };
    }
  }
  return best;
}

/** 生成完整排布模型 */
export function generateLayout(p: LayoutParams): LayoutModel {
  const profile = buildProfile(p);
  const rings = buildRings(p, profile);
  const domeBricks = buildDomeBricks(p, rings);
  const walls = buildWalls(p);
  const junctions = {} as Record<WallId, JunctionReport>;
  (Object.keys(WALL_GEOM) as WallId[]).forEach((wid) => {
    junctions[wid] = buildJunction(p, rings, walls[wid], wid);
  });
  const section = computeSection(p, profile, rings);

  const wallBrickCount = (Object.keys(walls) as WallId[]).reduce((sum, id) => sum + walls[id].bricks.length, 0);

  // 灰缝总长估算（统计/材料参考）
  let mortarLen = 0;
  for (const r of rings) {
    for (const side of SIDE_ORDER) {
      const g = sideGrid(r, side, p, layerPhaseFraction(p, r.layer));
      const band = bandInterval(rings, r.layer, side);
      const depth = band.vOut - band.vIn;
      mortarLen += (g.count + 1) * depth; // 环向竖缝
    }
    mortarLen += 2 * (2 * r.hx + 2 * r.hy); // 层间环缝（周长近似）
  }
  (Object.keys(walls) as WallId[]).forEach((id) => {
    const w = walls[id];
    mortarLen += w.courseCount * w.length; // 水平灰缝
    mortarLen += w.bricks.length * p.brickThick; // 竖缝近似
  });

  const ruleNote = `${profile.layers} 层穹窿环砖；${resolveNote(p, profile)}`;

  return {
    params: p,
    profile,
    rings,
    domeBricks,
    walls,
    junctions,
    section,
    stats: {
      domeBrickCount: domeBricks.length,
      wallBrickCount,
      totalBrickCount: domeBricks.length + wallBrickCount,
      layerCount: profile.layers,
      mortarTotalLengthM: Math.round(mortarLen * 10) / 10,
    },
    ruleNote,
  };
}

function resolveNote(p: LayoutParams, profile: ReturnType<typeof buildProfile>): string {
  if (p.layerCount > 0) return `层数手动指定 ${profile.layers}`;
  const pitch = p.brickWid + p.mortar;
  const base = Math.round(profile.arcLengthX / pitch) + 1;
  const extra = Math.round((p.springHeight - 2.3) / (p.brickThick + p.mortar));
  return `券弧长 ${profile.arcLengthX.toFixed(2)}m ÷ 层距 ${pitch.toFixed(3)}m = 基础 ${base} 层，起券联动 ${extra >= 0 ? '+' : ''}${extra} 层`;
}
