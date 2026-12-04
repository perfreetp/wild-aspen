// 交付物生成：工程化布置图 SVG、定稿方案 JSON、植被-网面匹配结论 Markdown。
// 纯字符串/数据构建，不依赖 DOM（浏览器下载与 scripts/gen-deliverables.ts 共用）。
// 注意：SVG 内一律使用原生 SVG 图元/文本（不能使用 HTML <table>/<ul>，
// 否则独立 .svg 文件不渲染、在 HTML innerHTML 中会被解析器移出 SVG）。
import {
  PRODUCT_CATALOG,
  RELOCATION,
  VEGETATION,
  VEG_CLASS_STYLE,
  getProduct,
  createDefaultSupports,
  INITIAL_MATCH_NOTES,
} from './surveyData';
import { coonsSample, type SimResult } from './netModel';
import type { AnalysisResult as AR, FinalLayout as FL, Vec2 } from './types';
import type { LayoutState } from './state';

export type { FinalLayout } from './types';

const SVG_W = 1240;
const SVG_H = 900;
const OX = 415; // 平面原点 SVG x
const OY = 478; // 平面原点 SVG y
const K = 28; // 像素/米

function sx(e: number): number {
  return OX + e * K;
}
function sy(n: number): number {
  return OY - n * K;
}

function esc(s: string | number): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n: number, d = 2): string {
  return n.toFixed(d);
}

function localDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 由当前状态 + 分析结果构建定稿方案 */
export function buildFinalLayout(
  state: LayoutState,
  analysis: AR | null,
  matchSummary: string[],
  finalizedAt: string,
): FL {
  const product = getProduct(state.productId);
  const defaultSupports = createDefaultSupports();
  const relocationLog: FL['relocationLog'] = [];
  if (state.relocated) {
    const cur = state.supports.find((s) => s.id === RELOCATION.supportId);
    const from = defaultSupports.find((s) => s.id === RELOCATION.supportId)!;
    if (cur) {
      relocationLog.push({
        supportId: RELOCATION.supportId,
        from: { e: from.e, n: from.n },
        to: { e: cur.e, n: cur.n },
        delta: { e: cur.e - from.e, n: cur.n - from.n },
        reason: RELOCATION.reason,
      });
    }
  }
  return {
    productId: product.id,
    productName: `${product.brand} ${product.model} ${product.name}`,
    orientationAz: 90,
    heightM: state.heightM,
    tiltDeg: state.tiltDeg,
    tiltDirDeg: state.tiltDirDeg,
    layers: state.layers.filter((l) => l.enabled).length,
    supports: state.supports.map((s) => ({ ...s })),
    relocationLog,
    contacts: analysis?.contacts ?? [],
    coverage: analysis?.coverage ?? {
      domainArea: 0, layerGeomArea: [], shadedArea: [], seamFilledArea: 0, residualGapArea: 0,
      layerOverlapVolume: 0, layerUnionVolume: 0, gapPoints: [], seamPoints: [],
    },
    matchSummary,
    finalizedAt,
    author: '阵地伪装组（伪装网布置仿真系统生成）',
  };
}

/** 动态生成植被-网面匹配结论（产品固定结论 + 本次量化校核） */
export function buildMatchSummary(state: LayoutState, analysis: AR | null): string[] {
  const product = getProduct(state.productId);
  const out = [...INITIAL_MATCH_NOTES];
  if (analysis) {
    const poke = analysis.contacts.filter((c) => c.kind === 'poke-ridge');
    const compact = analysis.contacts.filter((c) => c.kind === 'compact-contact');
    const totalVol = analysis.contacts.reduce((a, c) => a + c.overlapVolume, 0);
    const enabledCount = state.layers.filter((l) => l.enabled).length;
    out.push(
      `量化校核（${enabledCount} 层 / 架设高 ${state.heightM.toFixed(2)}m）：` +
        `顶褶接触 ${poke.length} 处${poke.map((c) => `（${c.vegId} 顶起 ${c.ridgeAmplitude.toFixed(2)}m）`).join('')}；` +
        `压实接触 ${compact.length} 处；manifold 网-植被布尔重叠总量 ${(totalVol * 1000).toFixed(1)} L。`,
    );
    out.push(
      `加密补缝：网面域 ${analysis.coverage.domainArea.toFixed(1)} m²；` +
        `拼缝被后续层错缝补住 ${analysis.coverage.seamFilledArea.toFixed(2)} m²；` +
        `三层累计遮光达标面积 ${(analysis.coverage.shadedArea[enabledCount - 1] ?? 0).toFixed(1)} m²，` +
        `残留透空 ${analysis.coverage.residualGapArea.toFixed(2)} m²。`,
    );
    if (state.relocated) {
      out.push(
        `选址修正已生效：P-NE 南移 0.60m 后 S04 荆条顶不再位于网面投影内，顶褶消除，网缘与灌丛南侧枝梢转为压实贴合——建议厂家在网缘 0.5m 增设加强边绳/可调节挂点，以适应灌木顶高差。`,
      );
    } else {
      out.push('当前 P-NE 未南移：S04 顶褶仍存在，照图架设前必须执行支撑点南移 0.60m 或加高至 2.8m 以上。');
    }
    out.push(
      `选型改进建议：①为 HD-LD85 增加一档灰绿低饱和斑块以匹配阴天漫射背景（PH-S）；②数码斑块 tile 0.9m 与荆条冠幅 1.5–1.7m 尺度匹配，可保留；③若阵地需三层加密，推荐 HD-DF95（遮光 95%、1m 拼缝）作为加密层备选，但应评估 460g/m² 重量与风阻。`,
    );
  }
  return out;
}

// ---------------------------------------------------------------- SVG 图元 helpers

/** 原生 SVG 表格（表头 + 行 + 分隔线） */
function svgTable(opts: {
  x: number; y: number; w: number;
  colX: number[]; // 每列文本 x（对齐方式由 align 决定）
  align?: Array<'start' | 'end' | 'middle'>;
  header?: string[];
  rows: string[][];
  rowH?: number;
  fontSize?: number;
  headerFill?: string;
  rowHighlight?: (rowIndex: number) => boolean;
}): string {
  const { x, y, w, colX, align = [], header, rows, rowH = 22, fontSize = 11.5 } = opts;
  const line = '#d4d8cb';
  let out = '';
  let cy = y;
  if (header) {
    out += `<rect x="${x}" y="${cy - 15}" width="${w}" height="20" fill="#eef1e6"/>`;
    header.forEach((h, i) => {
      const a = align[i] ?? 'start';
      out += `<text x="${colX[i]}" y="${cy}" font-size="${fontSize - 0.5}" font-weight="700" fill="#2c3a24" text-anchor="${a}">${esc(h)}</text>`;
    });
    out += `<line x1="${x}" y1="${cy + 6}" x2="${x + w}" y2="${cy + 6}" stroke="${line}" stroke-width="1"/>`;
    cy += rowH;
  }
  rows.forEach((row, ri) => {
    if (opts.rowHighlight?.(ri)) {
      out += `<rect x="${x}" y="${cy - 14}" width="${w}" height="${rowH - 2}" fill="#fde2de" opacity="0.55"/>`;
    }
    row.forEach((cell, ci) => {
      const a = align[ci] ?? 'start';
      const bold = ci === 0;
      const red = opts.rowHighlight?.(ri) && ci === 0;
      out += `<text x="${colX[ci]}" y="${cy}" font-size="${fontSize}" font-weight="${bold ? 700 : 400}" fill="${red ? '#b3261c' : '#1c2b18'}" text-anchor="${a}">${esc(cell)}</text>`;
    });
    out += `<line x1="${x}" y1="${cy + 9}" x2="${x + w}" y2="${cy + 9}" stroke="${line}" stroke-width="0.7"/>`;
    cy += rowH;
  });
  return out;
}

function seamPolylines(state: LayoutState, sim: SimResult): Array<{ layer: number; color: string; pts: Vec2[] }> {
  const product = getProduct(state.productId);
  const colors = ['#ffffff', '#ffd24a', '#ff8a3d'];
  const out: Array<{ layer: number; color: string; pts: Vec2[] }> = [];
  state.layers.forEach((layer) => {
    if (!layer.enabled) return;
    const color = colors[layer.index - 1] ?? '#fff';
    const phE = layer.phaseFracE * product.seamPitch;
    const phN = layer.phaseFracN * product.seamPitch;
    for (let k = -2; k <= 8; k++) {
      const fu = phE + k * product.seamPitch;
      if (fu > 0.05 && fu < sim.paths.spanE - 0.05) {
        const u = fu / sim.paths.spanE;
        const pts: Vec2[] = [];
        for (let j = 0; j <= 40; j++) {
          const v = j / 40;
          const p = coonsSample(sim.paths, u, v);
          pts.push({ e: p.e, n: p.n });
        }
        out.push({ layer: layer.index, color, pts });
      }
    }
    for (let k = -2; k <= 8; k++) {
      const fv = phN + k * product.seamPitch;
      if (fv > 0.05 && fv < sim.paths.spanN - 0.05) {
        const v = fv / sim.paths.spanN;
        const pts: Vec2[] = [];
        for (let i = 0; i <= 40; i++) {
          const u = i / 40;
          const p = coonsSample(sim.paths, u, v);
          pts.push({ e: p.e, n: p.n });
        }
        out.push({ layer: layer.index, color, pts });
      }
    }
  });
  return out;
}

function polyPoints(pts: Vec2[]): string {
  return pts.map((p) => `${fmt(sx(p.e), 1)},${fmt(sy(p.n), 1)}`).join(' ');
}

/** 把站位收敛到图框范围内（仅用于图面标注，真实坐标见支撑点/照片元数据与报告） */
function clampMap(e: number, n: number, lim = 11.4): Vec2 {
  const r = Math.hypot(e, n);
  if (r <= lim) return { e, n };
  return { e: (e / r) * lim, n: (n / r) * lim };
}

const SHORT_VEG_LEGEND: Record<string, string> = {
  pine: '油松·常绿乔木',
  broadleaf: '杨槐·落叶乔木',
  'shrub-olive': '荆条·橄榄绿灌',
  'shrub-ochre': '酸枣·赭黄灌',
  'shrub-mixed': '杂灌·灰绿灌',
};

export function renderPlanSvg(layout: FL, state?: LayoutState, sim?: SimResult): string {
  const product = getProduct(layout.productId);
  const contactByVeg = new Map(layout.contacts.map((c) => [c.vegId, c]));
  const rel = layout.relocationLog[0];

  // ---- 植被块 ----
  const vegRects = VEGETATION.map((v) => {
    const style = VEG_CLASS_STYLE[v.cls];
    const x = sx(v.e - v.radius);
    const y = sy(v.n + v.radius);
    const w = v.radius * 2 * K;
    const h = v.radius * 2 * K;
    const contact = contactByVeg.get(v.id);
    const highlight = v.id === 'S04';
    const stroke = highlight ? '#d83a2e' : style.color;
    const sw = highlight ? 2.6 : 1.2;
    const op = v.cls.startsWith('shrub') ? 0.5 : 0.3;
    const label = `${v.id} ${v.name.split('（')[0].replace(/^[^ ]+ /, '')}`;
    const labelFill = highlight ? '#b3261c' : '#33402a';
    return `
    <g>
      <rect x="${fmt(x, 1)}" y="${fmt(y, 1)}" width="${fmt(w, 1)}" height="${fmt(h, 1)}" rx="3"
        fill="${style.color}" fill-opacity="${op}" stroke="${stroke}" stroke-width="${sw}" ${highlight ? 'stroke-dasharray="7 4"' : ''}/>
      <text class="halo" x="${fmt(x + 4, 1)}" y="${fmt(y + 13, 1)}" font-size="${highlight ? 12 : 10.5}" font-weight="${highlight ? 800 : 600}"
        fill="${labelFill}">${esc(label)}</text>
      ${contact && contact.kind !== 'clear' ? `<circle cx="${fmt(sx(v.e), 1)}" cy="${fmt(sy(v.n), 1)}" r="4.5" fill="${contact.kind === 'poke-ridge' ? '#d83a2e' : contact.kind === 'compact-contact' ? '#e08a1e' : '#2f6fb0'}" stroke="#fff" stroke-width="1.4"/>` : ''}
    </g>`;
  }).join('');

  // ---- 照片站位与方位射线（站位收敛到图框内） ----
  const photoDefs = [
    { id: 'PH-NE', b: 45, e: -10.5, n: -10.5, anchor: 'start' as const },
    { id: 'PH-N', b: 0, e: 0, n: -13.5, anchor: 'start' as const },
    { id: 'PH-E', b: 90, e: -13, n: 0.5, anchor: 'end' as const },
    { id: 'PH-SE', b: 135, e: -9.5, n: 9.5, anchor: 'start' as const },
    { id: 'PH-S', b: 180, e: 0.5, n: 13.5, anchor: 'start' as const },
    { id: 'PH-W', b: 270, e: 13, n: -0.5, anchor: 'end' as const },
  ];
  const photoRays = photoDefs
    .map((p) => {
      const pos = clampMap(p.e, p.n);
      const rad = (p.b * Math.PI) / 180;
      const e2 = pos.e + Math.sin(rad) * 9;
      const n2 = pos.n + Math.cos(rad) * 9;
      const px = sx(pos.e);
      const py = sy(pos.n);
      const lx = p.anchor === 'end' ? px - 9 : px + 9;
      return `
    <g opacity="0.9">
      <line x1="${fmt(px, 1)}" y1="${fmt(py, 1)}" x2="${fmt(sx(e2), 1)}" y2="${fmt(sy(n2), 1)}"
        stroke="#3d6ea8" stroke-width="1.2" stroke-dasharray="5 4"/>
      <path d="M ${fmt(px, 1)} ${fmt(py - 7, 1)} L ${fmt(px + 7, 1)} ${fmt(py + 5, 1)} L ${fmt(px - 7, 1)} ${fmt(py + 5, 1)} Z"
        fill="#3d6ea8" stroke="#1d3c66" stroke-width="1"/>
      <text class="halo" x="${fmt(lx, 1)}" y="${fmt(py + 4, 1)}" font-size="10.5" fill="#1d3c66" font-weight="700" text-anchor="${p.anchor}">${p.id} ${String(p.b).padStart(3, '0')}°</text>
    </g>`;
    })
    .join('');

  // ---- 网面多边形（按支撑点绕序） ----
  const netPts = layout.supports.length === 6
    ? [layout.supports[3], layout.supports[5], layout.supports[2], layout.supports[1], layout.supports[4], layout.supports[0]]
    : layout.supports;
  const netPoly = netPts.map((s) => `${fmt(sx(s.e), 1)},${fmt(sy(s.n), 1)}`).join(' ');

  const seamSvg = state && sim
    ? seamPolylines(state, sim)
        .map(
          (s) =>
            `<polyline points="${polyPoints(s.pts)}" fill="none" stroke="${s.color}" stroke-width="${s.layer === 1 ? 1.1 : 1.5}" stroke-dasharray="${s.layer === 1 ? '6 5' : '3 4'}" opacity="0.92"/>`,
        )
        .join('')
    : '';

  // ---- 支撑点标注（按点位定制偏移，避免东北角重叠） ----
  const labelLayout: Record<string, { dx: number; dy: number; anchor: 'start' | 'end' | 'middle' }> = {
    'P-NW': { dx: -12, dy: -12, anchor: 'end' },
    'P-NE': { dx: 13, dy: -14, anchor: 'start' },
    'P-NM': { dx: 0, dy: -15, anchor: 'middle' },
    'P-SW': { dx: -12, dy: 20, anchor: 'end' },
    'P-SM': { dx: 0, dy: 22, anchor: 'middle' },
    'P-SE': { dx: 12, dy: 20, anchor: 'start' },
  };
  const supportSvg = layout.supports
    .map((s) => {
      const isMoved = rel?.to.e === s.e && rel?.to.n === s.n;
      const ll = labelLayout[s.id] ?? { dx: 10, dy: -8, anchor: 'start' as const };
      const lx = sx(s.e) + ll.dx;
      const ly = sy(s.n) + ll.dy;
      return `
    <g>
      <circle cx="${fmt(sx(s.e), 1)}" cy="${fmt(sy(s.n), 1)}" r="7.5" fill="#ffffff" stroke="${isMoved ? '#d83a2e' : '#1f3a1f'}" stroke-width="2.4"/>
      <circle cx="${fmt(sx(s.e), 1)}" cy="${fmt(sy(s.n), 1)}" r="2.4" fill="${isMoved ? '#d83a2e' : '#1f3a1f'}"/>
      <text class="halo" x="${fmt(lx, 1)}" y="${fmt(ly, 1)}" font-size="12" font-weight="800" fill="${isMoved ? '#b3261c' : '#16301a'}" text-anchor="${ll.anchor}">${esc(s.id)}${isMoved ? ' ●' : ''}</text>
      <text class="halo" x="${fmt(lx, 1)}" y="${fmt(ly + 13, 1)}" font-size="9.8" fill="#16301a" text-anchor="${ll.anchor}">H${fmt(layout.heightM)}m</text>
    </g>`;
    })
    .join('');

  // ---- 南移修正：真实箭头 + 引出说明框 ----
  const relocationSvg = rel
    ? `
    <g>
      <circle cx="${fmt(sx(rel.from.e), 1)}" cy="${fmt(sy(rel.from.n), 1)}" r="8" fill="none" stroke="#8a8a8a" stroke-width="1.6" stroke-dasharray="4 3"/>
      <line x1="${fmt(sx(rel.from.e), 1)}" y1="${fmt(sy(rel.from.n), 1)}" x2="${fmt(sx(rel.to.e), 1)}" y2="${fmt(sy(rel.to.n), 1)}"
        stroke="#d83a2e" stroke-width="2.6" marker-end="url(#arrowRed)"/>
      <polyline points="${fmt(sx(rel.to.e) + 6, 1)},${fmt(sy(rel.to.n) - 6, 1)} 548,330 560,330" fill="none" stroke="#d83a2e" stroke-width="1.3"/>
      <rect x="560" y="300" width="238" height="46" rx="7" fill="#fff5f3" stroke="#d83a2e" stroke-width="1.4"/>
      <text x="572" y="320" font-size="12" font-weight="800" fill="#b3261c">P-NE 向南挪 0.60m</text>
      <text x="572" y="338" font-size="10.5" fill="#7a2a22">E3.50 / N3.00 → E3.50 / N2.40</text>
    </g>`
    : '';

  // ---- 坐标网格（去掉底部 E 文字，避免与比例尺冲突；保留左侧 N 标注） ----
  let gridSvg = '';
  for (let g = -12; g <= 12; g += 2) {
    gridSvg += `<line x1="${sx(g)}" y1="${sy(-12.5)}" x2="${sx(g)}" y2="${sy(12.5)}" stroke="#dfe6da" stroke-width="1"/>`;
    gridSvg += `<line x1="${sx(-12.5)}" y1="${sy(g)}" x2="${sx(12.5)}" y2="${sy(g)}" stroke="#dfe6da" stroke-width="1"/>`;
    if (g % 4 === 0) {
      gridSvg += `<text x="${sx(-12.9) - 6}" y="${sy(g) + 3.5}" font-size="10" fill="#8a9384" text-anchor="end">N${g}</text>`;
    }
  }
  gridSvg += `<text x="${sx(-12.5)}" y="${sy(-12.9) + 4}" font-size="10" fill="#8a9384">E 东向（米）</text>`;
  gridSvg += `<text x="${sx(-12.9) - 6}" y="${sy(12.6)}" font-size="10" fill="#8a9384" text-anchor="end">N 北向</text>`;

  // 坡向箭头（西南 225°）
  const asp = (225 * Math.PI) / 180;
  const ax0 = sx(-7.5);
  const ay0 = sy(6.5);
  const ax1 = sx(-7.5 + Math.sin(asp) * 2.6);
  const ay1 = sy(6.5 + Math.cos(asp) * 2.6);

  // ---- 右栏表格数据 ----
  const paramRows: string[][] = [
    ['选用产品', `${layout.productId} ${product.name}`],
    ['图案 / 遮光率', `${product.patternKind} · 遮光 ${(product.shadeRate * 100).toFixed(0)}%`],
    ['网面朝向', '主边 090°（东西走向）'],
    ['架设高度', `H = ${layout.heightM.toFixed(2)} m（杆顶离地）`],
    ['倾斜角 / 方向', `${layout.tiltDeg.toFixed(1)}° ／ 下坡方位 ${layout.tiltDirDeg}°`],
    ['加密层数', `${layout.layers} 层（L1 主网 + ${layout.layers - 1} 错缝层）`],
  ];
  const supportRows: string[][] = layout.supports.map((s) => [
    s.id,
    s.label.replace(/^P-[A-Z]+ /, ''),
    s.e.toFixed(2),
    s.n.toFixed(2),
    layout.heightM.toFixed(2),
  ]);
  const kindLabel: Record<string, string> = {
    'poke-ridge': '顶褶',
    'compact-contact': '压实',
    'edge-near': '邻近',
    clear: '净空',
  };
  const contactRows: string[][] = [...layout.contacts]
    .filter((c) => c.kind !== 'clear')
    .sort((a, b) => {
      const rank = (k: string) => (k === 'poke-ridge' ? 0 : k === 'compact-contact' ? 1 : 2);
      return rank(a.kind) - rank(b.kind) || b.overlapVolume - a.overlapVolume;
    })
    .slice(0, 4)
    .map((c) => [c.vegId, kindLabel[c.kind] ?? c.kind, c.penetration.toFixed(2), `${(c.overlapVolume * 1000).toFixed(1)}L`]);

  const cov = layout.coverage;
  const unionL = (cov.layerUnionVolume * 1000).toFixed(1);
  const overlapL = (cov.layerOverlapVolume * 1000).toFixed(1);
  const shadeLast = cov.shadedArea[layout.layers - 1] ?? 0;
  const conclusionLines = [
    `选定 ${layout.productId}：林地数码配色/斑块尺度与本地植被匹配。`,
    `${layout.layers} 层累计遮光≈${(1 - Math.pow(1 - product.shadeRate, layout.layers)) * 100 | 0}%；补缝 ${cov.seamFilledArea.toFixed(1)}m²，残留透空 ${cov.residualGapArea.toFixed(2)}m²。`,
    rel ? 'P-NE 南移 0.60m 后 S04 顶褶消除，转为边缘压实贴合。' : 'P-NE 未南移：S04 顶褶仍在，架设前必须南移或加高。',
    '建议厂家增灰绿低饱和斑块、网缘加可调挂点；HD-DF95 可作加密备选。',
  ];

  const legendEntries = Object.entries(VEG_CLASS_STYLE) as Array<[keyof typeof VEG_CLASS_STYLE, (typeof VEG_CLASS_STYLE)[keyof typeof VEG_CLASS_STYLE]]>;
  const legendVeg = legendEntries
    .map(
      ([key, st], i) =>
        `<g transform="translate(0,${i * 18})"><rect x="0" y="-9" width="14" height="14" rx="2" fill="${st.color}" fill-opacity="0.6" stroke="${st.color}"/>
      <text x="20" y="3" font-size="11" fill="#2c3527">${esc(SHORT_VEG_LEGEND[key] ?? st.label)}</text></g>`,
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SVG_W}" height="${SVG_H}" viewBox="0 0 ${SVG_W} ${SVG_H}" font-family="'Microsoft YaHei','PingFang SC',sans-serif">
  <defs>
    <pattern id="netPat" patternUnits="userSpaceOnUse" width="30" height="30">
      <rect width="30" height="30" fill="${product.palette.base}"/>
      <circle cx="7" cy="8" r="6" fill="${product.palette.patches[0]}" opacity="0.9"/>
      <circle cx="22" cy="20" r="7" fill="${product.palette.patches[1]}" opacity="0.9"/>
      <rect x="16" y="4" width="9" height="7" fill="${product.palette.patches[2]}" opacity="0.85" transform="rotate(18 20 7)"/>
      <circle cx="6" cy="24" r="4" fill="${product.palette.print[0]}" opacity="0.9"/>
    </pattern>
    <marker id="arrowRed" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L8,3 L0,6 Z" fill="#d83a2e"/>
    </marker>
    <marker id="arrowDark" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L8,3 L0,6 Z" fill="#33402a"/>
    </marker>
    <clipPath id="planClip"><rect x="40" y="92" width="770" height="762" rx="6"/></clipPath>
  </defs>
  <style>
    .sheet-bg{fill:#f7f5ee;}
    .card{fill:#ffffff;stroke:#c9cdbf;stroke-width:1.2;}
    .h-title{font-size:26px;font-weight:800;fill:#1c2b18;letter-spacing:2px;}
    .h-sub{font-size:12.5px;fill:#5a6650;}
    .sec{font-size:15px;font-weight:800;fill:#1c2b18;}
    .halo{paint-order:stroke;stroke:#fbfcf7;stroke-width:3.4px;stroke-linejoin:round;}
    .note{font-size:10.8px;fill:#46513e;}
  </style>

  <rect class="sheet-bg" x="0" y="0" width="${SVG_W}" height="${SVG_H}"/>
  <rect x="14" y="14" width="${SVG_W - 28}" height="${SVG_H - 28}" fill="none" stroke="#8d9783" stroke-width="2"/>

  <!-- 标题栏 -->
  <text x="36" y="46" class="h-title">阵地伪装网布置图</text>
  <text x="38" y="68" class="h-sub">POSITION CAMOUFLAGE NET LAYOUT PLAN ｜ 产品：${esc(layout.productName)} ｜ 编号 CN-2026-047326 ｜ 成图日期 ${localDate(layout.finalizedAt)}</text>
  <text x="${SVG_W - 36}" y="44" text-anchor="end" font-size="13" font-weight="700" fill="#b3261c">定 稿 · 照 图 架 设</text>
  <text x="${SVG_W - 36}" y="66" text-anchor="end" class="h-sub">编制：${esc(layout.author)}</text>

  <!-- 平面图框 -->
  <rect x="40" y="92" width="770" height="762" rx="6" fill="#fbfcf7" stroke="#b9c0ae" stroke-width="1.4"/>
  <g clip-path="url(#planClip)">
    ${gridSvg}
    ${vegRects}
    ${photoRays}
    <polygon points="${netPoly}" fill="url(#netPat)" fill-opacity="0.72" stroke="#24401f" stroke-width="2.6" stroke-linejoin="round"/>
    ${seamSvg}
    ${relocationSvg}
    ${supportSvg}
    <!-- 坡向箭头 -->
    <line x1="${fmt(ax0, 1)}" y1="${fmt(ay0, 1)}" x2="${fmt(ax1, 1)}" y2="${fmt(ay1, 1)}" stroke="#33402a" stroke-width="2" marker-end="url(#arrowDark)"/>
    <text class="halo" x="${fmt(ax1 - 96, 1)}" y="${fmt(ay1 + 18, 1)}" font-size="11.5" font-weight="700" fill="#33402a">坡向 225°（西南）坡度 5.2%</text>
    <!-- 指北针 -->
    <g transform="translate(760,140)">
      <circle r="22" fill="#ffffff" fill-opacity="0.92" stroke="#33402a" stroke-width="1.4"/>
      <path d="M0,-16 L6,8 L0,3 L-6,8 Z" fill="#1c2b18"/>
      <text x="0" y="-24" text-anchor="middle" font-size="13" font-weight="800" fill="#1c2b18">N</text>
    </g>
    <!-- 比例尺（底部居中偏右） -->
    <g transform="translate(430,820)">
      <rect x="0" y="0" width="${5 * K}" height="8" fill="#1c2b18"/>
      <rect x="${5 * K}" y="0" width="${5 * K}" height="8" fill="#ffffff" stroke="#1c2b18" stroke-width="1"/>
      <line x1="0" y1="0" x2="0" y2="14" stroke="#1c2b18"/>
      <line x1="${5 * K}" y1="0" x2="${5 * K}" y2="14" stroke="#1c2b18"/>
      <line x1="${10 * K}" y1="0" x2="${10 * K}" y2="14" stroke="#1c2b18"/>
      <text x="0" y="27" font-size="11" fill="#1c2b18">0</text>
      <text x="${5 * K - 6}" y="27" font-size="11" fill="#1c2b18">5</text>
      <text x="${10 * K - 14}" y="27" font-size="11" fill="#1c2b18">10 m</text>
    </g>
  </g>
  <text x="52" y="112" font-size="12.5" font-weight="700" fill="#1c2b18">现地勘察复原平面图（坐标单位 m，E 东 / N 北，比例约 1:${Math.round(1000 / K)}）</text>

  <!-- 图例 -->
  <g transform="translate(52,128)">
    <rect x="0" y="0" width="300" height="140" rx="6" fill="#ffffff" fill-opacity="0.94" stroke="#c9cdbf"/>
    <text x="12" y="20" font-size="12.5" font-weight="800" fill="#1c2b18">图例</text>
    <g transform="translate(12,40)">${legendVeg}</g>
    <g transform="translate(172,40)">
      <line x1="0" y1="0" x2="22" y2="0" stroke="#24401f" stroke-width="3"/>
      <text x="28" y="4" font-size="11" fill="#2c3527">网面边绳/支撑</text>
      <line x1="0" y1="22" x2="22" y2="22" stroke="#8a8a8a" stroke-width="2" stroke-dasharray="5 4"/>
      <text x="28" y="26" font-size="11" fill="#2c3527">L1 拼缝</text>
      <line x1="0" y1="44" x2="22" y2="44" stroke="#d9a900" stroke-width="2" stroke-dasharray="3 4"/>
      <text x="28" y="48" font-size="11" fill="#2c3527">L2 错缝</text>
      <line x1="0" y1="66" x2="22" y2="66" stroke="#d96a2b" stroke-width="2" stroke-dasharray="3 4"/>
      <text x="28" y="70" font-size="11" fill="#2c3527">L3 错缝</text>
      <circle cx="11" cy="90" r="5" fill="#d83a2e" stroke="#fff" stroke-width="1.2"/>
      <text x="28" y="94" font-size="11" fill="#2c3527">接触/顶褶点</text>
    </g>
  </g>

  <!-- 右栏一：技术参数（原生 SVG 表） -->
  <rect class="card" x="830" y="92" width="396" height="182" rx="8"/>
  <text x="846" y="116" class="sec">一、架设技术参数（定稿）</text>
  ${svgTable({ x: 846, y: 146, w: 364, colX: [846, 958], align: ['start', 'start'], rows: paramRows, rowH: 21, fontSize: 11.5 })}

  <!-- 右栏二：支撑点坐标 -->
  <rect class="card" x="830" y="286" width="396" height="226" rx="8"/>
  <text x="846" y="310" class="sec">二、支撑点位置坐标（RTK 复核）</text>
  ${svgTable({
    x: 846, y: 330, w: 364,
    colX: [852, 912, 1028, 1082, 1152],
    align: ['start', 'start', 'end', 'end', 'end'],
    header: ['编号', '点位', 'E(m)', 'N(m)', '杆高'],
    rows: supportRows,
    rowH: 24,
    fontSize: 11,
    rowHighlight: (ri) => layout.supports[ri]?.id === 'P-NE' && rel !== undefined,
  })}
  <text x="846" y="498" class="note">注：坐标原点为阵地中心 O；红底行为已南移的 P-NE。</text>

  <!-- 右栏三：校核与补缝 -->
  <rect class="card" x="830" y="524" width="396" height="190" rx="8"/>
  <text x="846" y="548" class="sec">三、遮挡校核与加密补缝（manifold 布尔）</text>
  ${contactRows.length
    ? svgTable({
        x: 846, y: 568, w: 364,
        colX: [852, 918, 1030, 1152],
        align: ['start', 'start', 'end', 'end'],
        header: ['地物', '关系', '穿透(m)', '重叠量'],
        rows: contactRows,
        rowH: 19,
        fontSize: 10.8,
      })
    : '<text x="846" y="588" class="note">无接触异常</text>'}
  <text x="846" y="668" class="note">补缝面积 ${fmt(cov.seamFilledArea, 2)} m² ｜ 残留透空 ${fmt(cov.residualGapArea, 2)} m²</text>
  <text x="846" y="686" class="note">网面域 ${fmt(cov.domainArea, 1)} m² ｜ 叠层实体 ${unionL} L ｜ 层间叠压 ${overlapL} L</text>
  <text x="846" y="704" class="note">累计遮光达标面积（${layout.layers} 层）：${fmt(shadeLast, 1)} m²</text>

  <!-- 右栏四：匹配结论 -->
  <rect class="card" x="830" y="726" width="396" height="128" rx="8"/>
  <text x="846" y="750" class="sec">四、植被-网面匹配结论（致厂家）</text>
  ${conclusionLines
    .map((l, i) => `<text x="846" y="${772 + i * 19}" font-size="10.8" fill="#46513e">• ${esc(l)}</text>`)
    .join('')}

  <!-- 签批/作业说明栏 -->
  <g>
    <rect x="40" y="860" width="1186" height="24" fill="#eef1e6" stroke="#b9c0ae"/>
    <text x="56" y="876" font-size="12" fill="#2c3a24">阵地伪装组作业：按本图坐标立 6 杆 → 张挂 L1（${esc(layout.productId)}，H=${fmt(layout.heightM)}m，主边 090°）→ P-NE 就位至 E3.50/N2.40 → 依次加 L2、L3 错缝层 → 核对 S04 处无顶褶、拼缝不透空。</text>
  </g>
</svg>`;
  return svg;
}

// ---------------------------------------------------------------- Markdown 报告

export function renderMatchReport(layout: FL): string {
  const product = getProduct(layout.productId);
  const lines: string[] = [];
  lines.push(`# 阵地伪装网与现地植被匹配结论（厂家选型改进反馈）`);
  lines.push('');
  lines.push(`- 方案编号：CN-2026-047326`);
  lines.push(`- 成图时间：${layout.finalizedAt}`);
  lines.push(`- 选定产品：${layout.productName}`);
  lines.push(`- 图案类型：${product.patternKind}；标称遮光率：${(product.shadeRate * 100).toFixed(0)}%；网孔 ${product.meshHoleMm}mm；拼缝模数 ${product.seamPitch}m；面密度 ${product.massGsm} g/m²`);
  lines.push(`- 定稿架设：高度 ${layout.heightM.toFixed(2)}m；倾斜 ${layout.tiltDeg}°（方向 ${layout.tiltDirDeg}°）；朝向主边 ${layout.orientationAz}°；加密 ${layout.layers} 层`);
  lines.push('');
  lines.push('## 一、现地植被背景（勘察照片 + 测量数据复原）');
  lines.push('');
  lines.push('| 编号 | 植被 | 类别色 | 位置 E/N (m) | 冠幅半径(m) | 高度(m) | 主要照片 |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const v of VEGETATION) {
    lines.push(
      `| ${v.id} | ${v.name} | ${VEG_CLASS_STYLE[v.cls].label} | ${v.e.toFixed(2)} / ${v.n.toFixed(2)} | ${v.radius.toFixed(2)} | ${v.height.toFixed(2)} | ${v.sourcePhotoIds.join('、')} |`,
    );
  }
  lines.push('');
  lines.push(`地形：RTK 控制点 31 个；坡向 225°（西南下坡），平均坡度 5.2%；东北侧地面较中心高约 0.20m。`);
  lines.push('');
  lines.push('## 二、支撑点与南移修正');
  lines.push('');
  lines.push('| 编号 | 点位 | E(m) | N(m) | 杆高(m) | 角色 |');
  lines.push('|---|---|---|---|---|---|');
  for (const s of layout.supports) {
    lines.push(`| ${s.id} | ${s.label} | ${s.e.toFixed(2)} | ${s.n.toFixed(2)} | ${layout.heightM.toFixed(2)} | ${s.role} |`);
  }
  for (const r of layout.relocationLog) {
    lines.push('');
    lines.push(`**修正记录**：${r.supportId} 由 (E${r.from.e}, N${r.from.n}) 南移至 (E${r.to.e}, N${r.to.n})，ΔN=${r.delta.n.toFixed(2)}m。`);
    lines.push(`原因：${r.reason}`);
  }
  lines.push('');
  lines.push('## 三、遮挡关系与加密补缝量化（three.js 场景 + manifold-3d 布尔）');
  lines.push('');
  lines.push('| 地物 | 关系类型 | 穿透/顶起(m) | manifold 重叠体积 | 结论 |');
  lines.push('|---|---|---|---|---|');
  for (const c of layout.contacts) {
    lines.push(`| ${c.vegId} | ${c.kind} | ${c.penetration.toFixed(2)} | ${(c.overlapVolume * 1000).toFixed(1)} L | ${c.conclusion} |`);
  }
  lines.push('');
  lines.push(`- 网面域面积：${layout.coverage.domainArea.toFixed(2)} m²`);
  layout.coverage.layerGeomArea.forEach((a, i) => lines.push(`- L${i + 1} 几何覆盖（扣拼缝）：${a.toFixed(2)} m²`));
  layout.coverage.shadedArea.forEach((a, i) => lines.push(`- 累计至 L${i + 1} 遮光达标面积（有效遮光≥60%）：${a.toFixed(2)} m²`));
  lines.push(`- 拼缝被后续错缝层补住：${layout.coverage.seamFilledArea.toFixed(2)} m²`);
  lines.push(`- 残留透空面积：${layout.coverage.residualGapArea.toFixed(2)} m²`);
  lines.push(`- manifold 叠层实体体积：${(layout.coverage.layerUnionVolume * 1000).toFixed(1)} L；相邻层紧密叠压交集体积：${(layout.coverage.layerOverlapVolume * 1000).toFixed(1)} L`);
  lines.push('');
  lines.push('## 四、植被—网面匹配结论与厂家改进建议');
  lines.push('');
  for (const m of layout.matchSummary) lines.push(`- ${m}`);
  lines.push('');
  lines.push('## 五、产品目录备选对比');
  lines.push('');
  lines.push('| 产品 | 图案 | 遮光率 | 拼缝模数 | 面密度 | 适用性结论 |');
  lines.push('|---|---|---|---|---|---|');
  const advice: Record<string, string> = {
    'HD-LD85': '★ 选定：林地数码与本场植被配色/尺度匹配，85% 遮光靠三层加密达标。',
    'HD-JC90': '丛林大斑块与乔木背景匹配，但对荆条细碎灌层易显整，可作乔木侧备用。',
    'HD-HM70': '荒漠配色与绿色背景色差大，不适用本阵地。',
    'HD-DF95': '高遮光深绿、1m 拼缝，适合作为 L2/L3 加密备选；偏重、风阻大需加固。',
  };
  for (const p of PRODUCT_CATALOG) {
    lines.push(`| ${p.model} | ${p.name}（${p.patternKind}） | ${(p.shadeRate * 100).toFixed(0)}% | ${p.seamPitch}m | ${p.massGsm} g/m² | ${advice[p.id] ?? ''} |`);
  }
  lines.push('');
  lines.push('---');
  lines.push(`本报告由阵地伪装网布置系统（原生 TypeScript + Web Components + three.js + manifold-3d）生成，供伪装组照图架设与厂家选型改进使用。`);
  return lines.join('\n');
}

/** 方案 JSON（结构化交付/归档） */
export function layoutJson(layout: FL): string {
  return JSON.stringify(layout, null, 2);
}
