/**
 * 几何内核：全站仪曲率 -> 穹窿剖面圆弧 -> 分层环几何 -> 层数核定
 * 全部长度单位 m，角度 rad（UI 层用度）。
 */
import type { LayoutParams, DomeProfile, RingGeometry, RingSide } from './types';

export const DEFAULTS: LayoutParams = {
  domeRadius: 2.6, // 全站仪拟合顶面曲率半径
  springHeight: 2.3, // 起券高度 h0（墙顶 / 起券线标高）
  chamberLength: 4.0, // 墓室沿墓道 X 向净长
  chamberWidth: 3.6, // 墓室东西 Y 向净宽
  wallThickness: 0.36,
  brickLen: 0.24, // 砖长（环向）
  brickWid: 0.115, // 砖宽（券向 / 层距模数）
  brickThick: 0.053, // 标准砖厚
  mortar: 0.01, // 灰缝宽
  layerCount: 0, // 0 = 自动核定
  staggerMode: 'half',
  jointPhase: 0, // 灰缝走向相位补偿（占一个环向砖距的比例）
  jointSkewDeg: 0, // 灰缝走向偏角
  cutY: 0, // 剖切位置 y
  activeWall: 'east',
  showNumbers: false,
  showDims: true,
  showJoints: true,
  showCutPlane: true,
  showAxes: true,
  numberStart: 1,
};

/** 起券高度设计基准（场景演示：由此抬高约 20cm） */
export const SPRING_REF = 2.3;
/** 交圈对缝合格阈值（mm） */
export const JUNCTION_TOL_MM = 12;

export const WALL_IDS: Array<{ id: LayoutParams['activeWall']; name: string; short: string }> = [
  { id: 'east', name: '东壁', short: 'E' },
  { id: 'west', name: '西壁', short: 'W' },
  { id: 'south', name: '南壁（墓道端）', short: 'S' },
  { id: 'north', name: '北壁（后壁）', short: 'N' },
];

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function roundTo(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

/** 砖距模数（沿砖排方向，中到中） */
export function tangentPitch(p: LayoutParams): number {
  return p.brickLen + p.mortar;
}

/** 层距模数（沿券弧，砖宽 + 灰缝） */
export function layerPitch(p: LayoutParams): number {
  return p.brickWid + p.mortar;
}

/** 壁面皮距（砖厚 + 灰缝） */
export function wallCoursePitch(p: LayoutParams): number {
  return p.brickThick + p.mortar;
}

/**
 * 由曲率半径 R 与半跨 s 求圆弧剖面参数。
 * 圆弧经过起券点 (s, h0) 与顶心 (0, h0+rise)，圆心在轴线上 z = h0 - d。
 */
export function arcProfile(R: number, s: number, h0: number): {
  centerZ: number;
  rise: number;
  thetaMax: number;
  arcLength: number;
  d: number;
} {
  const rr = Math.max(R, s + 1e-6); // 半径必须不小于半跨
  const d = Math.sqrt(Math.max(0, rr * rr - s * s));
  const rise = rr - d;
  const thetaMax = Math.asin(clamp(s / rr, -1, 1));
  return { centerZ: h0 - d, rise, thetaMax, arcLength: rr * thetaMax, d };
}

/**
 * 层数核定规则（程序计算说明）：
 *  1) 主控方向取沿墓道 X 弧（半跨 L/2），券弧展开长 L弧 = R·θmaxX；
 *  2) 按券向模数 p = 砖宽 + 灰缝 排层：nArc = round(L弧 / p) + 1；
 *  3) 起券高度 h0 相对设计基准每变化一个壁面皮距 wp = 砖厚 + 灰缝，
 *     券脚交圈带需增补一皮起券环（同占一个层距），即 dN = round((h0-h0Ref)/wp)；
 *  4) 若用户显式给定 layerCount(>0)，以用户值为准。
 * 返回核定层数与明细，供面板与导出标题使用。
 */
export function resolveLayerCount(p: LayoutParams, profile: DomeProfile): {
  layers: number;
  baseLayers: number;
  springExtra: number;
  auto: boolean;
  note: string;
} {
  if (p.layerCount > 0) {
    return {
      layers: Math.round(p.layerCount),
      baseLayers: Math.round(p.layerCount),
      springExtra: 0,
      auto: false,
      note: `层数采用手动指定值 ${Math.round(p.layerCount)} 层。`,
    };
  }
  const pitch = layerPitch(p);
  const base = Math.round(profile.arcLengthX / pitch) + 1;
  const wp = wallCoursePitch(p);
  const springExtra = Math.round((p.springHeight - SPRING_REF) / wp);
  const layers = clamp(base + springExtra, 6, 64);
  const note =
    `自动核定：券弧展开长 ${profile.arcLengthX.toFixed(3)} m ÷ 层距 ${pitch.toFixed(3)} m ` +
    `=> 基础 ${base} 层；起券标高 ${p.springHeight.toFixed(2)} m 相对基准 ${SPRING_REF.toFixed(2)} m ` +
    `联动 ${springExtra >= 0 ? '+' : ''}${springExtra} 皮起券环 => 共 ${layers} 层。`;
  return { layers, baseLayers: base, springExtra, auto: true, note };
}

/** 计算完整剖面参数 */
export function buildProfile(p: LayoutParams): DomeProfile {
  const R = p.domeRadius;
  const bx = p.chamberLength / 2;
  const by = p.chamberWidth / 2;
  const ax = arcProfile(R, bx, p.springHeight);
  const ay = arcProfile(R, by, p.springHeight);
  const provisional: DomeProfile = {
    halfSpanX: bx,
    halfSpanY: by,
    radius: R,
    centerZX: ax.centerZ,
    centerZY: ay.centerZ,
    riseX: ax.rise,
    riseY: ay.rise,
    thetaMaxX: ax.thetaMax,
    thetaMaxY: ay.thetaMax,
    arcLengthX: ax.arcLength,
    autoLayers: 0,
    layers: 0,
    layerPitch: layerPitch(p),
  };
  const resolved = resolveLayerCount(p, provisional);
  provisional.autoLayers = resolved.baseLayers;
  provisional.layers = resolved.layers;
  return provisional;
}

/**
 * 生成各层环几何。层 k 按归一化弧参数 u = k/n 从起券点走向顶心（末层留一个层距给冠顶收口）：
 *  - X 向：主控圆弧（半径 R，半跨 L/2），thetaX = thetaMaxX*(1-u)
 *  - Y 向：同归一化弧分位映射到横向圆弧 thetaY = thetaMaxY*(1-u)
 *  - 环标高 z 取主控 X 弧上的高度（水平层）
 * 环矩形半尺寸 hx = R sin θX，hy = R sin θY；逐层收敛到顶心。
 */
export function buildRings(p: LayoutParams, profile: DomeProfile): RingGeometry[] {
  const n = profile.layers;
  const tp = tangentPitch(p);
  const rings: RingGeometry[] = [];
  for (let k = 0; k < n; k++) {
    // u = k/n：k=0 为起券底圈；末层距顶心尚差一个层距，由冠顶收口砖封闭
    const u = n <= 1 ? 0 : k / n;
    const thetaX = profile.thetaMaxX * (1 - u);
    const thetaY = profile.thetaMaxY * (1 - u);
    const hx = profile.radius * Math.sin(thetaX);
    const hy = profile.radius * Math.sin(thetaY);
    const z = profile.centerZX + profile.radius * Math.cos(thetaX);
    const arcDist = u * profile.arcLengthX;
    const sideLen: Record<RingSide, number> = {
      px: 2 * hy, // +X 侧（墓道端墙侧），沿 Y
      nx: 2 * hy, // -X 侧（后壁侧），沿 Y
      py: 2 * hx, // +Y 侧（东壁），沿 X
      ny: 2 * hx, // -Y 侧（西壁），沿 X
    };
    const bricksPerSide = {} as Record<RingSide, number>;
    (Object.keys(sideLen) as RingSide[]).forEach((s) => {
      bricksPerSide[s] = Math.max(1, Math.round(sideLen[s] / tp));
    });
    rings.push({ layer: k, arcDist, thetaX, thetaY, hx, hy, z, tangentPitch: tp, bricksPerSide });
  }
  return rings;
}

/**
 * 某层环某边的砖排网格：返回沿边坐标（世界坐标）与每块砖的中心/竖缝。
 * 边的局部参数 t 沿切线方向，范围 [0, sideLen]。
 * phaseFraction：网格相位平移，占该边实际砖距 pitch 的比例（0~1 循环）；
 *   半砖错缝 = 0.5，灰缝走向补偿 = jointPhase。
 * 采用“整砖数均布”：m 块砖均布边长，实际砖距 = sideLen/m；端部找头砖收头。
 */
export interface SideGrid {
  side: RingSide;
  /** 该边切线单位向量（世界 XY） */
  tangent: [number, number];
  /** 该边外法线单位向量（指向环外） */
  normal: [number, number];
  /** 局部帧原点（u=0、v=0 在中轴上的点）；世界点 = origin + tangent*u + normal*v */
  origin: [number, number];
  /** 边中点世界坐标 */
  mid: [number, number];
  /** 边长 */
  length: number;
  /** 砖数 */
  count: number;
  /** 实际中到中砖距 */
  pitch: number;
  /** 相位平移（沿切线，m） */
  shift: number;
  /** 每块砖沿切线的中心局部 t 坐标（相对边起点） */
  centersT: number[];
  /** 竖缝位置局部 t（含两端） */
  jointsT: number[];
}

export function sideGrid(
  ring: RingGeometry,
  side: RingSide,
  p: LayoutParams,
  phaseFraction: number,
): SideGrid {
  const m = ring.bricksPerSide[side];
  let length = 0;
  let tangent: [number, number] = [1, 0];
  let normal: [number, number] = [0, 1];
  let origin: [number, number] = [0, 0];
  let edgeR = 0;
  switch (side) {
    case 'px': // x = +hx，沿 +Y 方向为切线
      length = 2 * ring.hy;
      tangent = [0, 1];
      normal = [1, 0];
      origin = [0, -ring.hy];
      edgeR = ring.hx;
      break;
    case 'nx': // x = -hx，切线取 +Y（保持砖号方向一致）
      length = 2 * ring.hy;
      tangent = [0, 1];
      normal = [-1, 0];
      origin = [0, -ring.hy];
      edgeR = ring.hx;
      break;
    case 'py': // y = +hy（东壁），沿 +X
      length = 2 * ring.hx;
      tangent = [1, 0];
      normal = [0, 1];
      origin = [-ring.hx, 0];
      edgeR = ring.hy;
      break;
    case 'ny': // y = -hy（西壁），沿 +X
      length = 2 * ring.hx;
      tangent = [1, 0];
      normal = [0, -1];
      origin = [-ring.hx, 0];
      edgeR = ring.hy;
      break;
  }
  const mid: [number, number] = [
    origin[0] + tangent[0] * (length / 2) + normal[0] * edgeR,
    origin[1] + tangent[1] * (length / 2) + normal[1] * edgeR,
  ];
  const pitch = length / m;
  // 相位按实际砖距取模到 [0, pitch)
  const frac = ((phaseFraction % 1) + 1) % 1;
  const shift = frac * pitch;
  // 网格中心：m 块砖均布，中心位于 (i+0.5)*pitch；整体加相位平移
  const centersT: number[] = [];
  for (let i = 0; i < m; i++) centersT.push((i + 0.5) * pitch + shift);
  // 竖缝（砖间灰缝）位置：相邻砖中心中点 + 端部
  const jointsT: number[] = [];
  jointsT.push(centersT[0] - pitch / 2);
  for (let i = 1; i < m; i++) jointsT.push((centersT[i - 1] + centersT[i]) / 2);
  jointsT.push(centersT[m - 1] + pitch / 2);
  return { side, tangent, normal, origin, mid, length, count: m, pitch, shift, centersT, jointsT };
}

/** 第 k 层环的排砖相位分数：全局灰缝走向补偿 + 半砖错缝 */
export function layerPhaseFraction(p: LayoutParams, k: number): number {
  const stagger = p.staggerMode === 'half' && k % 2 === 1 ? 0.5 : 0;
  return (p.jointPhase + stagger) % 1;
}

/** 局部帧 (u,v) -> 世界 XY */
export function frameToWorld(
  g: SideGrid,
  u: number,
  v: number,
): [number, number] {
  return [
    g.origin[0] + g.tangent[0] * u + g.normal[0] * v,
    g.origin[1] + g.tangent[1] * u + g.normal[1] * v,
  ];
}

/**
 * 第 k 层环在某边局部帧中的环带径向区间（v 为自中轴向外的绝对距离，m）。
 * 相邻层环边半径取中点作为层间分界；底圈外边界即墙内皮（h0 处半跨）；
 * 末层内边界收敛到中轴（冠顶由收口砖封闭）。
 */
export function bandInterval(rings: RingGeometry[], k: number, side: RingSide): { vIn: number; vOut: number } {
  const n = rings.length;
  const edge = (r: RingGeometry): number => (side === 'px' || side === 'nx' ? r.hx : r.hy);
  const eK = edge(rings[k]);
  const vOut = k === 0 ? eK : (eK + edge(rings[k - 1])) / 2;
  const vIn = k === n - 1 ? 0 : (eK + edge(rings[k + 1])) / 2;
  return { vIn: Math.min(vIn, vOut), vOut };
}

/** 墙定义：墙 id -> 沿墙方向、长度、对应穹窿边 */
export const WALL_GEOM: Record<
  LayoutParams['activeWall'],
  { name: string; length: (p: LayoutParams) => number; axis: 'x' | 'y'; at: (p: LayoutParams) => number; side: RingSide }
> = {
  east: { name: '东壁', length: (p) => p.chamberLength, axis: 'x', at: (p) => p.chamberWidth / 2, side: 'py' },
  west: { name: '西壁', length: (p) => p.chamberLength, axis: 'x', at: (p) => -p.chamberWidth / 2, side: 'ny' },
  south: { name: '南壁（墓道端）', length: (p) => p.chamberWidth, axis: 'y', at: (p) => -p.chamberLength / 2, side: 'nx' },
  north: { name: '北壁（后壁）', length: (p) => p.chamberWidth, axis: 'y', at: (p) => p.chamberLength / 2, side: 'px' },
};
