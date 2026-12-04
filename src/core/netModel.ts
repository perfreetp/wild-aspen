// 网面几何与布置仿真（纯 TS，不依赖 three/DOM，可在浏览器与 tsx 脚本中复用）
// 坐标：map (e=东, n=北)，高程 y（米，基准见 surveyData）；three 世界坐标 = (e, y, -n)。
import {
  TERRAIN_GRID,
  TERRAIN_CONTROL_POINTS,
  VEGETATION,
  getProduct,
} from './surveyData';
import type {
  ContactResult,
  CoverageStats,
  NetLayerConfig,
  SupportPoint,
  Vec2,
  VegetationObject,
} from './types';
import type { LayoutState } from './state';
import { patternSample } from './pattern';

// ---------------------------------------------------------------- 地形

const gridHeight = new Map<string, number>();
for (const p of TERRAIN_CONTROL_POINTS) {
  if (TERRAIN_GRID.xs.includes(p.e) && TERRAIN_GRID.ns.includes(p.n)) {
    gridHeight.set(`${p.e},${p.n}`, p.h);
  }
}

function bilinearGrid(e: number, n: number): number {
  const xs = TERRAIN_GRID.xs;
  const ns = TERRAIN_GRID.ns;
  const clamp = (v: number, arr: number[]) => Math.max(arr[0], Math.min(arr[arr.length - 1], v));
  const ce = clamp(e, xs);
  const cn = clamp(n, ns);
  let ei = 0;
  while (ei < xs.length - 2 && ce > xs[ei + 1]) ei++;
  let ni = 0;
  while (ni < ns.length - 2 && cn > ns[ni + 1]) ni++;
  const e0 = xs[ei];
  const e1 = xs[ei + 1];
  const n0 = ns[ni];
  const n1 = ns[ni + 1];
  const fx = e1 === e0 ? 0 : (ce - e0) / (e1 - e0);
  const fy = n1 === n0 ? 0 : (cn - n0) / (n1 - n0);
  const h00 = gridHeight.get(`${e0},${n0}`) ?? 0;
  const h10 = gridHeight.get(`${e1},${n0}`) ?? 0;
  const h01 = gridHeight.get(`${e0},${n1}`) ?? 0;
  const h11 = gridHeight.get(`${e1},${n1}`) ?? 0;
  return (
    (1 - fx) * (1 - fy) * h00 +
    fx * (1 - fy) * h10 +
    (1 - fx) * fy * h01 +
    fx * fy * h11
  );
}

/** 地形高程（RTK 控制点双线性内插，范围外按边缘延拓） */
export function terrainHeight(e: number, n: number): number {
  return bilinearGrid(e, n);
}

/** 倾斜平面在 map 点上的高程修正：tiltDirDeg 为下坡朝向方位角 */
export function tiltOffset(e: number, n: number, tiltDeg: number, tiltDirDeg: number): number {
  if (Math.abs(tiltDeg) < 1e-6) return 0;
  const tau = (tiltDeg * Math.PI) / 180;
  const phi = (tiltDirDeg * Math.PI) / 180;
  return -Math.tan(tau) * (e * Math.sin(phi) + n * Math.cos(phi));
}

/** 支撑点杆顶（网面锚点）世界高程 */
export function supportAnchorY(s: SupportPoint, state: LayoutState): number {
  return terrainHeight(s.e, s.n) + state.heightM + tiltOffset(s.e, s.n, state.tiltDeg, state.tiltDirDeg);
}

// ---------------------------------------------------------------- 折线采样

interface P3 {
  e: number;
  n: number;
  y: number;
}

class Polyline3 {
  pts: P3[];
  cum: number[] = [0];
  total = 0;
  constructor(pts: P3[]) {
    this.pts = pts;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i].e - pts[i - 1].e, pts[i].n - pts[i - 1].n);
      this.total += d;
      this.cum.push(this.total);
    }
  }
  at(t: number): P3 {
    const tt = Math.max(0, Math.min(1, t));
    if (this.total < 1e-9) return { ...this.pts[0] };
    const target = tt * this.total;
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < target) i++;
    const segLen = this.cum[i] - this.cum[i - 1] || 1;
    const f = (target - this.cum[i - 1]) / segLen;
    const a = this.pts[i - 1];
    const b = this.pts[i];
    return {
      e: a.e + (b.e - a.e) * f,
      n: a.n + (b.n - a.n) * f,
      y: a.y + (b.y - a.y) * f,
    };
  }
}

export interface BoundaryPaths {
  south: Polyline3; // SW → SM → SE（u: 0→1 西→东）
  north: Polyline3; // NW → NM → NE（u: 0→1 西→东）
  west: Polyline3; // SW → NW（v: 0→1 南→北）
  east: Polyline3; // SE → NE（v: 0→1 南→北）
  polygon: Vec2[]; // 绕序 SW,SM,SE,NE,NM,NW
  spanE: number; // 南缘弧长（织物 fu 尺度）
  spanN: number; // 西缘弧长（织物 fv 尺度）
}

export function buildBoundaryPaths(state: LayoutState): BoundaryPaths {
  const byId = new Map(state.supports.map((s) => [s.id, s]));
  const get = (id: string): SupportPoint => {
    const s = byId.get(id);
    if (!s) throw new Error(`缺少支撑点 ${id}`);
    return s;
  };
  const p3 = (id: string): P3 => {
    const s = get(id);
    return { e: s.e, n: s.n, y: supportAnchorY(s, state) };
  };
  const south = new Polyline3([p3('P-SW'), p3('P-SM'), p3('P-SE')]);
  const north = new Polyline3([p3('P-NW'), p3('P-NM'), p3('P-NE')]);
  const west = new Polyline3([p3('P-SW'), p3('P-NW')]);
  const east = new Polyline3([p3('P-SE'), p3('P-NE')]);
  const polygon: Vec2[] = [
    { e: get('P-SW').e, n: get('P-SW').n },
    { e: get('P-SM').e, n: get('P-SM').n },
    { e: get('P-SE').e, n: get('P-SE').n },
    { e: get('P-NE').e, n: get('P-NE').n },
    { e: get('P-NM').e, n: get('P-NM').n },
    { e: get('P-NW').e, n: get('P-NW').n },
  ];
  return { south, north, west, east, polygon, spanE: south.total, spanN: west.total };
}

/** Coons 面片映射：参数 (u,v) → map 坐标与基准高程（未含垂度/褶皱） */
export function coonsSample(paths: BoundaryPaths, u: number, v: number): P3 {
  const S = paths.south.at(u);
  const N = paths.north.at(u);
  const W = paths.west.at(v);
  const E = paths.east.at(v);
  const SW = paths.south.at(0);
  const SE = paths.south.at(1);
  const NW = paths.north.at(0);
  const NE = paths.north.at(1);
  const wS = 1 - v;
  const wN = v;
  const wW = 1 - u;
  const wE = u;
  const c00 = (1 - u) * (1 - v);
  const c10 = u * (1 - v);
  const c01 = (1 - u) * v;
  const c11 = u * v;
  return {
    e: wS * S.e + wN * N.e + wW * W.e + wE * E.e - (c00 * SW.e + c10 * SE.e + c01 * NW.e + c11 * NE.e),
    n: wS * S.n + wN * N.n + wW * W.n + wE * E.n - (c00 * SW.n + c10 * SE.n + c01 * NW.n + c11 * NE.n),
    y: wS * S.y + wN * N.y + wW * W.y + wE * E.y - (c00 * SW.y + c10 * SE.y + c01 * NW.y + c11 * NE.y),
  };
}

export function sagDrop(u: number, v: number, sagScale: number): number {
  const SAG = 0.18;
  return SAG * sagScale * Math.pow(Math.sin(Math.PI * u), 0.85) * Math.pow(Math.sin(Math.PI * v), 0.85);
}

// ---------------------------------------------------------------- 几何工具

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    const intersect =
      a.n > p.n !== b.n > p.n && p.e < ((b.e - a.e) * (p.n - a.n)) / (b.n - a.n || 1e-9) + a.e;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distanceToPolygon(p: Vec2, poly: Vec2[]): number {
  let min = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    const dx = b.e - a.e;
    const dn = b.n - a.n;
    const len2 = dx * dx + dn * dn || 1e-9;
    let t = ((p.e - a.e) * dx + (p.n - a.n) * dn) / len2;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(p.e - (a.e + dx * t), p.n - (a.n + dn * t));
    if (d < min) min = d;
  }
  return min;
}

/** Coons 映射反解（Newton 迭代），返回参数 uv；失败返回 null */
export function invertMap(paths: BoundaryPaths, target: Vec2): { u: number; v: number } | null {
  let u = Math.max(0, Math.min(1, (target.e + 3.5) / 7));
  let v = Math.max(0, Math.min(1, (target.n + 3) / 6));
  const eps = 1e-3;
  for (let k = 0; k < 18; k++) {
    const p = coonsSample(paths, u, v);
    const rx = p.e - target.e;
    const rn = p.n - target.n;
    if (Math.hypot(rx, rn) < 1e-4) return { u, v };
    const pu = coonsSample(paths, Math.min(1, u + eps), v);
    const pv = coonsSample(paths, u, Math.min(1, v + eps));
    const ju_e = (pu.e - p.e) / eps;
    const ju_n = (pu.n - p.n) / eps;
    const jv_e = (pv.e - p.e) / eps;
    const jv_n = (pv.n - p.n) / eps;
    const det = ju_e * jv_n - jv_e * ju_n;
    if (Math.abs(det) < 1e-8) break;
    const du = (-rx * jv_n + jv_e * rn) / det;
    const dv = (ju_e * -rn + ju_n * rx) / det;
    u = Math.max(-0.08, Math.min(1.08, u + du));
    v = Math.max(-0.08, Math.min(1.08, v + dv));
  }
  const p = coonsSample(paths, u, v);
  if (Math.hypot(p.e - target.e, p.n - target.n) > 0.06) return null;
  return { u: Math.max(0, Math.min(1, u)), v: Math.max(0, Math.min(1, v)) };
}

// ---------------------------------------------------------------- 植被碰撞场

export interface CollisionBox {
  veg: VegetationObject;
  hx: number;
  hz: number;
  y0: number;
  y1: number;
  /** 是否为与网面同高、可产生顶褶/压实的对象（灌木）；乔木冠层仅作背景与布尔对照 */
  deform: boolean;
  /** 是否为顶褶源（中心穿透） */
  poke: boolean;
  centerPen: number;
  /** 褶线轴向（map 单位向量，指向最近角支撑） */
  axisE: number;
  axisN: number;
  creaseAmp: number;
}

const SOFT_MARGIN = 0.28;
const CONTACT_GAP = 0.012;

function softBoxMask(de: number, dn: number, hx: number, hz: number): number {
  const out = Math.max(Math.abs(de) - hx, Math.abs(dn) - hz, 0);
  if (out <= 0) return 1;
  if (out >= SOFT_MARGIN) return 0;
  const t = 1 - out / SOFT_MARGIN;
  return t * t * (3 - 2 * t); // smoothstep
}

interface FieldEval {
  dy: number; // 贴合抬升
  crease: number; // 褶裥附加
  compact: number; // 压实度 0..1
}

function makeCollisionFields(state: LayoutState, paths: BoundaryPaths): CollisionBox[] {
  const fields: CollisionBox[] = [];
  const cornerSupports = state.supports.filter((s) => s.corner);
  for (const veg of VEGETATION) {
    const ground = terrainHeight(veg.e, veg.n);
    let hx = veg.radius;
    let hz = veg.radius;
    let y0: number;
    let y1: number;
    if (veg.cls.startsWith('shrub')) {
      y0 = ground;
      y1 = ground + veg.height;
    } else {
      y0 = ground + (veg.crownCenterAGL ?? veg.height * 0.6) - (veg.crownRadiusY ?? veg.radius);
      y1 = ground + (veg.crownCenterAGL ?? veg.height * 0.6) + (veg.crownRadiusY ?? veg.radius);
    }
    // 中心处网面名义高度（L1）
    let centerPen = 0;
    let poke = false;
    const uv = invertMap(paths, { e: veg.e, n: veg.n });
    if (uv && pointInPolygon({ e: veg.e, n: veg.n }, paths.polygon)) {
      const base = coonsSample(paths, uv.u, uv.v);
      const clothY = base.y - sagDrop(uv.u, uv.v, 1.0);
      centerPen = y1 - clothY;
      poke = centerPen > 0.045 && veg.cls.startsWith('shrub');
    }
    // 褶线轴向：从灌丛指向最近的角支撑
    let axisE = 1;
    let axisN = 0;
    let best = Infinity;
    for (const cs of cornerSupports) {
      const d = Math.hypot(cs.e - veg.e, cs.n - veg.n);
      if (d < best) {
        best = d;
        axisE = (cs.e - veg.e) / d;
        axisN = (cs.n - veg.n) / d;
      }
    }
    fields.push({
      veg,
      hx,
      hz,
      y0,
      y1,
      deform: veg.cls.startsWith('shrub'),
      poke,
      centerPen: Math.max(0, centerPen),
      axisE,
      axisN,
      creaseAmp: poke ? Math.min(0.1, Math.max(0.04, centerPen * 0.7)) : 0,
    });
  }
  return fields;
}

/** 任意 map 点 + 该点名义网高下的变形场求值 */
function evalFields(fields: CollisionBox[], e: number, n: number, nominalY: number): FieldEval {
  let dy = 0;
  let crease = 0;
  let compact = 0;
  for (const f of fields) {
    if (!f.deform) continue; // 乔木冠层高于网面，不参与布面变形
    const de = e - f.veg.e;
    const dn = n - f.veg.n;
    const mask = softBoxMask(de, dn, f.hx, f.hz);
    if (mask <= 0) continue;
    const lift = Math.max(0, f.y1 + CONTACT_GAP - nominalY) * mask;
    if (lift > dy) dy = lift;
    // 压实度：变形后网面贴近植被块顶
    const finalY = nominalY + lift;
    const prox = Math.max(0, 1 - Math.abs(finalY - (f.y1 + CONTACT_GAP)) / 0.12);
    compact = Math.max(compact, mask * prox);
    if (f.poke) {
      const along = de * f.axisE + dn * f.axisN;
      const perp = Math.abs(-de * f.axisN + dn * f.axisE);
      const ridge =
        f.creaseAmp *
        Math.exp(-(perp * perp) / (2 * 0.085 * 0.085)) *
        Math.exp(-((along - 0.55) * (along - 0.55)) / (2 * 0.95 * 0.95));
      const ripple =
        0.012 * Math.sin(along * 24 + 1.3) * Math.exp(-(perp * perp) / (2 * 0.3 * 0.3)) *
        Math.exp(-(along * along) / (2 * 1.2 * 1.2));
      crease += (ridge + ripple) * mask;
      compact = Math.max(compact, mask * 0.85 * Math.exp(-(perp * perp) / (2 * 0.22 * 0.22)));
    }
  }
  return { dy, crease, compact: Math.min(1, compact) };
}

// ---------------------------------------------------------------- 拼幅面板

export interface PanelGeom {
  layerIndex: number;
  productId: string;
  /** 面板网格分段数（节点数 = (segU+1)*(segV+1)） */
  segU: number;
  segV: number;
  positions: Float32Array; // world xyz
  uvs: Float32Array; // tile 单位
  compaction: Float32Array; // 每顶点 0..1
  indices: Uint32Array;
  /** 面板在参数空间的范围（分析/调试用） */
  uRange: [number, number];
  vRange: [number, number];
}

export interface RidgeMark {
  vegId: string;
  vegName: string;
  points: Array<[number, number, number]>; // world 折线
}

export interface SimResult {
  panels: PanelGeom[];
  paths: BoundaryPaths;
  fields: CollisionBox[];
  contacts: ContactResult[];
  coverage: CoverageStats;
  ridgeMarks: RidgeMark[];
  /** L1 虚拟采样网格（供分析与高亮） */
  gridE: Float32Array;
  gridN: Float32Array;
  gridNominalY: Float32Array;
  gridFinalY: Float32Array;
  gridCompact: Float32Array;
  gridNU: number;
  gridNV: number;
}

const SEAM_GAP_M = 0.05;

/** 计算某层在织物坐标方向上的拼缝区间（返回面板区间 [a,b] 列表，米） */
function panelIntervals(span: number, pitch: number, phaseM: number): Array<[number, number]> {
  const seams: number[] = [];
  const k0 = Math.floor((phaseM - span) / pitch) - 1;
  const k1 = Math.ceil((phaseM + span) / pitch) + 1;
  for (let k = k0; k <= k1; k++) {
    const s = phaseM + k * pitch;
    if (s > SEAM_GAP_M && s < span - SEAM_GAP_M) seams.push(s);
  }
  seams.sort((a, b) => a - b);
  const intervals: Array<[number, number]> = [];
  let cursor = 0;
  for (const s of seams) {
    intervals.push([cursor, s - SEAM_GAP_M / 2]);
    cursor = s + SEAM_GAP_M / 2;
  }
  intervals.push([cursor, span]);
  return intervals.filter(([a, b]) => b - a > 0.05);
}

function buildPanel(
  state: LayoutState,
  paths: BoundaryPaths,
  fields: CollisionBox[],
  layer: NetLayerConfig,
  productId: string,
  u0: number, u1: number, v0: number, v1: number,
  fu0: number, fu1: number, fv0: number, fv1: number,
  phaseE: number, phaseN: number, tileM: number,
): PanelGeom {
  const segU = Math.max(6, Math.min(26, Math.round((fu1 - fu0) / 0.13)));
  const segV = Math.max(6, Math.min(26, Math.round((fv1 - fv0) / 0.13)));
  const nu = segU;
  const nv = segV;
  const count = (nu + 1) * (nv + 1);
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const compaction = new Float32Array(count);
  let vi = 0;
  for (let j = 0; j <= nv; j++) {
    const fv = fv0 + ((fv1 - fv0) / nv) * j;
    const v = v0 + ((v1 - v0) / nv) * j;
    for (let i = 0; i <= nu; i++) {
      const fu = fu0 + ((fu1 - fu0) / nu) * i;
      const u = u0 + ((u1 - u0) / nu) * i;
      const base = coonsSample(paths, u, v);
      const nomY = base.y - sagDrop(u, v, layer.sagScale);
      // 域外侧边界（网缘绳）锚定于支撑点路径，不施加植被褶皱变形
      const onOuter = u <= 1e-6 || u >= 1 - 1e-6 || v <= 1e-6 || v >= 1 - 1e-6;
      const ef = onOuter ? { dy: 0, crease: 0, compact: 0 } : evalFields(fields, base.e, base.n, nomY);
      const y = nomY + ef.dy + ef.crease + layer.yOffset;
      positions[vi * 3] = base.e;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = -base.n;
      uvs[vi * 2] = (fu - phaseE) / tileM;
      uvs[vi * 2 + 1] = (fv - phaseN) / tileM;
      compaction[vi] = ef.compact;
      vi++;
    }
  }
  const indices = new Uint32Array(nu * nv * 6);
  let ii = 0;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + (nu + 1);
      const d = c + 1;
      // 绕序使法线朝上（world: x=e, z=-n；u 增→e 增，v 增→n 增→z 减）
      indices[ii++] = a; indices[ii++] = c; indices[ii++] = b;
      indices[ii++] = b; indices[ii++] = c; indices[ii++] = d;
    }
  }
  return { layerIndex: layer.index, productId, segU: nu, segV: nv, positions, uvs, compaction, indices, uRange: [u0, u1], vRange: [v0, v1] };
}

// ---------------------------------------------------------------- 覆盖/补缝采样

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** 某层在织物坐标 (fu,fv) 处是否落在拼缝空隙 */
export function isSeamGap(layer: NetLayerConfig, productPitch: number, fu: number, fv: number): boolean {
  const phE = layer.phaseFracE * productPitch;
  const phN = layer.phaseFracN * productPitch;
  const mx = mod(fu - phE, productPitch);
  const my = mod(fv - phN, productPitch);
  const h = SEAM_GAP_M / 2;
  return mx < h || mx > productPitch - h || my < h || my > productPitch - h;
}

// ---------------------------------------------------------------- 主构建

export function buildSimulation(state: LayoutState): SimResult {
  const product = getProduct(state.productId);
  const paths = buildBoundaryPaths(state);
  const fields = makeCollisionFields(state, paths);

  // —— 面板几何（仅启用层） ——
  const panels: PanelGeom[] = [];
  for (const layer of state.layers) {
    if (!layer.enabled) continue;
    const phE = layer.phaseFracE * product.seamPitch;
    const phN = layer.phaseFracN * product.seamPitch;
    const intsE = panelIntervals(paths.spanE, product.seamPitch, phE);
    const intsN = panelIntervals(paths.spanN, product.seamPitch, phN);
    for (const [fu0, fu1] of intsE) {
      for (const [fv0, fv1] of intsN) {
        const u0 = fu0 / paths.spanE;
        const u1 = fu1 / paths.spanE;
        const v0 = fv0 / paths.spanN;
        const v1 = fv1 / paths.spanN;
        panels.push(
          buildPanel(
            state, paths, fields, layer, product.id,
            u0, u1, v0, v1,
            fu0, fu1, fv0, fv1,
            phE, phN, product.tileMeters,
          ),
        );
      }
    }
  }

  // —— L1 全参数采样网格（接触扫描 + 分析基准） ——
  const gridNU = 110;
  const gridNV = 92;
  const gCount = (gridNU + 1) * (gridNV + 1);
  const gridE = new Float32Array(gCount);
  const gridN = new Float32Array(gCount);
  const gridNominalY = new Float32Array(gCount);
  const gridCompact = new Float32Array(gCount);
  const gridFinalY = new Float32Array(gCount);
  for (let j = 0; j <= gridNV; j++) {
    const v = j / gridNV;
    for (let i = 0; i <= gridNU; i++) {
      const u = i / gridNU;
      const idx = j * (gridNU + 1) + i;
      const base = coonsSample(paths, u, v);
      const nomY = base.y - sagDrop(u, v, 1.0);
      const ef = evalFields(fields, base.e, base.n, nomY);
      gridE[idx] = base.e;
      gridN[idx] = base.n;
      gridNominalY[idx] = nomY;
      gridCompact[idx] = ef.compact;
      gridFinalY[idx] = nomY + ef.dy + ef.crease;
    }
  }

  // —— 接触结果（几何部分；manifold 体积由 analysis 补充） ——
  const contacts: ContactResult[] = fields.map((f) => {
    const distEdge = distanceToPolygon({ e: f.veg.e, n: f.veg.n }, paths.polygon);
    // 乔木等高背景植被不与网面同级接触，直接归为背景
    if (!f.deform) {
      return {
        vegId: f.veg.id,
        vegName: f.veg.name,
        cls: f.veg.cls,
        kind: 'clear' as const,
        penetration: 0,
        ridgeAmplitude: 0,
        overlapVolume: 0,
        contactE: f.veg.e,
        contactN: f.veg.n,
        conclusion: `背景乔木（冠层底高约 ${f.y0.toFixed(1)}m），高于网面，构成背景林冠遮挡，不接触网面。`,
      };
    }
    let maxTotalDelta = 0; // 该植被影响区内网面总变形（含褶线），用于顶褶幅度
    let maxOwnLift = 0; // 仅本植被块造成的贴合抬升，用于压实判定
    let compactMax = 0;
    let nearNodes = 0;
    const rowStride = gridNU + 1;
    for (let j = 0; j <= gridNV; j++) {
      for (let i = 0; i <= gridNU; i++) {
        // 域外边界（网缘绳）在面板几何中不施加褶皱变形，扫描时同样排除
        if (i === 0 || i === gridNU || j === 0 || j === gridNV) continue;
        const idx = j * rowStride + i;
        const de = gridE[idx] - f.veg.e;
        const dn = gridN[idx] - f.veg.n;
        const mask = softBoxMask(de, dn, f.hx, f.hz);
        if (mask > 0.4) {
          nearNodes++;
          maxTotalDelta = Math.max(maxTotalDelta, gridFinalY[idx] - gridNominalY[idx]);
          maxOwnLift = Math.max(maxOwnLift, Math.max(0, f.y1 + CONTACT_GAP - gridNominalY[idx]) * mask);
          compactMax = Math.max(compactMax, gridCompact[idx]);
        }
      }
    }
    let kind: ContactResult['kind'] = 'clear';
    let conclusion = '';
    const centerInside = pointInPolygon({ e: f.veg.e, n: f.veg.n }, paths.polygon);
    const uvC = invertMap(paths, { e: f.veg.e, n: f.veg.n });
    const clothCenterY = uvC
      ? coonsSample(paths, uvC.u, uvC.v).y - sagDrop(uvC.u, uvC.v, 1.0)
      : f.y1;
    if (f.poke) {
      kind = 'poke-ridge';
      conclusion = `S04 类顶触：灌丛顶高出网面约 ${f.centerPen.toFixed(2)}m，网面被顶起 ${maxTotalDelta.toFixed(2)}m 形成褶裥，需调整支撑点或加高。`;
    } else if (maxOwnLift > 0.03) {
      kind = 'compact-contact';
      conclusion = `网面与${f.veg.name}冠块重叠，重叠区压实贴合（抬升 ${maxOwnLift.toFixed(2)}m，压实度 ${(compactMax * 100).toFixed(0)}%），遮挡连续。`;
    } else if (centerInside) {
      kind = 'clear';
      conclusion = `灌丛位于网面投影内但顶高低于网面（净空约 ${(clothCenterY - f.y1).toFixed(2)}m），透过网孔可见，不接触。`;
    } else if (distEdge < f.hx + 0.4) {
      kind = 'edge-near';
      conclusion = `地物在网缘外侧 ${distEdge.toFixed(2)}m，冠幅与网缘相交形成边缘陪衬遮挡，无顶褶。`;
    } else {
      conclusion = `与网面净距充足（距网缘 ${distEdge.toFixed(1)}m），作为背景植被层。`;
    }
    return {
      vegId: f.veg.id,
      vegName: f.veg.name,
      cls: f.veg.cls,
      kind,
      penetration: f.centerPen,
      ridgeAmplitude: f.poke ? maxTotalDelta : 0,
      overlapVolume: 0,
      contactE: f.veg.e,
      contactN: f.veg.n,
      conclusion,
    };
  });

  // —— 褶线高亮 ——
  const ridgeMarks: RidgeMark[] = [];
  for (const f of fields) {
    if (!f.poke) continue;
    const uv = invertMap(paths, { e: f.veg.e, n: f.veg.n });
    const pts: Array<[number, number, number]> = [];
    for (let k = 0; k <= 26; k++) {
      const along = -0.35 + (2.0 * k) / 26;
      const e = f.veg.e + f.axisE * along;
      const n = f.veg.n + f.axisN * along;
      let ny = terrainHeight(e, n) + state.heightM; // 兜底
      if (uv) {
        // 用沿轴位置反推参数：直接在轴线上取点后用 coons 反解
        const uvv = invertMap(paths, { e, n });
        if (uvv) {
          const b = coonsSample(paths, uvv.u, uvv.v);
          ny = b.y - sagDrop(uvv.u, uvv.v, 1.0);
        }
      }
      const ef = evalFields(fields, e, n, ny);
      pts.push([e, ny + ef.dy + ef.crease + 0.02, -n]);
    }
    ridgeMarks.push({ vegId: f.veg.id, vegName: f.veg.name, points: pts });
  }

  // —— 多层遮光 / 拼缝补缝采样（单元面积加权） ——
  const sampleNU = 100;
  const sampleNV = 84;
  const enabledLayers = state.layers.filter((l) => l.enabled);
  const layerGeomArea = new Array(enabledLayers.length).fill(0);
  const shadedArea = new Array(enabledLayers.length).fill(0);
  let domainArea = 0;
  let seamFilledArea = 0;
  let residualGapArea = 0;
  const gapPoints: Vec2[] = [];
  const seamPoints: Vec2[] = [];
  let cellIndex = 0;
  const accShade = new Array(sampleNU * sampleNV).fill(0); // 累计不透光率 D
  const l1Seam = new Uint8Array(sampleNU * sampleNV);
  const anyLaterCover = new Uint8Array(sampleNU * sampleNV);

  for (let j = 0; j < sampleNV; j++) {
    for (let i = 0; i < sampleNU; i++) {
      const u = (i + 0.5) / sampleNU;
      const v = (j + 0.5) / sampleNV;
      // 单元四角面积（map 平面鞋带公式）
      const u0 = i / sampleNU;
      const u1 = (i + 1) / sampleNU;
      const v0 = j / sampleNV;
      const v1 = (j + 1) / sampleNV;
      const c00 = coonsSample(paths, u0, v0);
      const c10 = coonsSample(paths, u1, v0);
      const c11 = coonsSample(paths, u1, v1);
      const c01 = coonsSample(paths, u0, v1);
      const area =
        0.5 *
        Math.abs(
          c00.e * c10.n - c10.e * c00.n +
            c10.e * c11.n - c11.e * c10.n +
            c11.e * c01.n - c01.e * c11.n +
            c01.e * c00.n - c00.e * c01.n,
        );
      domainArea += area;
      const center = coonsSample(paths, u, v);
      const fu = u * paths.spanE;
      const fv = v * paths.spanN;

      let trans = 1;
      let d = 0;
      enabledLayers.forEach((layer, li) => {
        const phE = layer.phaseFracE * product.seamPitch;
        const phN = layer.phaseFracN * product.seamPitch;
        const seam = isSeamGap(layer, product.seamPitch, fu, fv);
        let c = 0;
        if (!seam) {
          c = patternSample(product, fu - phE, fv - phN).alpha;
          layerGeomArea[li] += area;
        }
        trans *= 1 - c;
        d = 1 - trans;
        accShade[cellIndex] = d;
        if (d >= 0.6) shadedArea[li] += area;
        if (li === 0 && seam) l1Seam[cellIndex] = 1;
        if (li >= 1 && !seam && c > 0.3) anyLaterCover[cellIndex] = 1;
      });

      if (l1Seam[cellIndex] && anyLaterCover[cellIndex]) seamFilledArea += area;
      if (d < 0.6) {
        residualGapArea += area;
        if ((cellIndex % 24) === 0 && gapPoints.length < 80) gapPoints.push({ e: center.e, n: center.n });
      }
      if (l1Seam[cellIndex] && (cellIndex % 17) === 0 && seamPoints.length < 60) {
        seamPoints.push({ e: center.e, n: center.n });
      }
      cellIndex++;
    }
  }

  const coverage: CoverageStats = {
    domainArea,
    layerGeomArea,
    shadedArea,
    seamFilledArea,
    residualGapArea,
    layerOverlapVolume: 0,
    layerUnionVolume: 0,
    gapPoints,
    seamPoints,
  };

  return {
    panels,
    paths,
    fields,
    contacts,
    coverage,
    ridgeMarks,
    gridE,
    gridN,
    gridNominalY,
    gridFinalY,
    gridCompact,
    gridNU,
    gridNV,
  };
}

/** 供场景/报告使用：植被块世界包围盒（与 manifold 实体一致） */
export function vegetationBlockBounds(veg: VegetationObject): {
  min: [number, number, number];
  max: [number, number, number];
} {
  const ground = terrainHeight(veg.e, veg.n);
  if (veg.cls.startsWith('shrub')) {
    return {
      min: [veg.e - veg.radius, ground, -veg.n - veg.radius],
      max: [veg.e + veg.radius, ground + veg.height, -veg.n + veg.radius],
    };
  }
  const cy = ground + (veg.crownCenterAGL ?? veg.height * 0.6);
  const ry = veg.crownRadiusY ?? veg.radius;
  return {
    min: [veg.e - veg.radius, cy - ry, -veg.n - veg.radius],
    max: [veg.e + veg.radius, cy + ry, -veg.n + veg.radius],
  };
}
