// 排布结果导出：按部件分组的 SVG 标记层、透明 PNG、分组 JSON 工程/数据
import type { ProjectState, Vec } from './types';
import { axisInfo } from './layout';
import { bodyOutline, headOutline, neckOutline, polygonToSvgPath, stringLines, sideLabelPlacement } from './geometry';
import { SVG_THEME as T } from './theme';

export interface ExportGroupOptions {
  outline: boolean;
  strings: boolean;
  positions: boolean;
  holes: boolean;
  ghosts: boolean;
  dimensions: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ExportGroupOptions = {
  outline: true,
  strings: true,
  positions: true,
  holes: true,
  ghosts: true,
  dimensions: true,
};

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function allContentPoints(state: ProjectState, opts: ExportGroupOptions): Vec[] {
  const spec = state.spec;
  const pts: Vec[] = [];
  if (opts.outline) {
    pts.push(...bodyOutline(spec.body), ...neckOutline(spec.neck), ...headOutline(spec.neck));
  }
  if (opts.strings) {
    pts.push(state.nut, state.bridge);
    for (const l of stringLines(spec, state.nut, state.bridge)) pts.push(l.a, l.b);
  }
  if (opts.positions || opts.holes || opts.ghosts) {
    for (const p of state.points) {
      if (opts.positions && p.group === 'string-positions') pts.push(p.pos, p.canonical);
      if (opts.holes && p.group === 'sound-holes') pts.push(p.pos);
      if (opts.ghosts && p.ghost) pts.push(p.ghost);
    }
  }
  if (opts.dimensions) {
    pts.push(state.nut, state.bridge);
  }
  return pts;
}

/** 构建按部件分组的 SVG 标记层字符串（坐标系单位 = mm，透明背景） */
export function buildSVG(state: ProjectState, opts: ExportGroupOptions, pxPerMm?: number): string {
  const spec = state.spec;
  const ax = axisInfo(state);
  const content = allContentPoints(state, opts);
  let minX = -120, minY = -260, maxX = 120, maxY = 900;
  if (content.length) {
    minX = Math.min(...content.map((p) => p.x)) - 46;
    minY = Math.min(...content.map((p) => p.y)) - 46;
    maxX = Math.max(...content.map((p) => p.x)) + 46;
    maxY = Math.max(...content.map((p) => p.y)) + 46;
  }
  const w = maxX - minX;
  const h = maxY - minY;
  const widthAttr = pxPerMm ? `width="${(w * pxPerMm).toFixed(0)}px" height="${(h * pxPerMm).toFixed(0)}px"` : `width="${w.toFixed(1)}mm" height="${h.toFixed(1)}mm"`;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" ${widthAttr} viewBox="${minX.toFixed(2)} ${minY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" data-unit="mm" data-instrument="${esc(spec.name)}">`,
  );
  parts.push(`<metadata>${esc(JSON.stringify({
    app: 'instrument-panel-layout',
    instrument: { id: spec.id, name: spec.name, family: spec.familyName },
    scaleLengthMm: Number(ax.length.toFixed(2)),
    music: state.music,
    groups: Object.keys(opts).filter((k) => opts[k as keyof ExportGroupOptions]),
    exportedAt: new Date().toISOString(),
  }))}</metadata>`);
  parts.push(`<style>
    .ol{fill:${T.outlineBodyFill};stroke:${T.outlineStroke};stroke-width:1.6;stroke-linejoin:round}
    .nk{fill:${T.outlineNeckFill};stroke:${T.outlineStroke};stroke-width:1.4;stroke-linejoin:round}
    .str{stroke:${T.stringLine};stroke-width:0.7;opacity:.85}
    .loc-nut{fill:${T.nut};stroke:#08111f;stroke-width:1.2}
    .loc-bridge{fill:${T.bridge};stroke:#08111f;stroke-width:1.2}
    .pos{fill:${T.positionFill};stroke:${T.position};stroke-width:1.8}
    .pos-lock{fill:#3a2f12;stroke:${T.locked};stroke-width:2.2}
    .hole{fill:${T.holeFill};stroke:${T.hole};stroke-width:2}
    .hole-lock{fill:#3a2f12;stroke:${T.locked};stroke-width:2.4}
    .ghost{fill:none;stroke:${T.ghost};stroke-width:1.4;stroke-dasharray:5 4;opacity:.9}
    .lbl{font-family:"Segoe UI","Microsoft YaHei",sans-serif;font-size:15px;fill:${T.label};text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:#0a0f1e;stroke-width:3px;stroke-linejoin:round}
    .lbl-lock{fill:${T.locked}}
    .dim{stroke:${T.dim};stroke-width:1;stroke-dasharray:6 4;fill:none}
    .dim-txt{font-family:"Segoe UI","Microsoft YaHei",sans-serif;font-size:13px;fill:${T.dim};text-anchor:middle;paint-order:stroke;stroke:#0a0f1e;stroke-width:3px}
  </style>`);

  // ---- 结构轮廓组（琴筒 / 琴杆 / 琴头）----
  if (opts.outline) {
    parts.push(`<g id="layer-structure-outline" data-component="structure-outline">`);
    parts.push(`<path class="ol" d="${polygonToSvgPath(bodyOutline(spec.body))}" data-part="body-${spec.body.shape}"/>`);
    parts.push(`<path class="nk" d="${polygonToSvgPath(neckOutline(spec.neck))}" data-part="neck"/>`);
    parts.push(`<path class="nk" d="${polygonToSvgPath(headOutline(spec.neck))}" data-part="headstock"/>`);
    parts.push(`</g>`);
  }

  // ---- 弦层：弦线 + 两个弦枕定位点 ----
  if (opts.strings) {
    parts.push(`<g id="layer-strings" data-component="strings">`);
    for (const l of stringLines(spec, state.nut, state.bridge)) {
      parts.push(`<line class="str" x1="${l.a.x.toFixed(2)}" y1="${l.a.y.toFixed(2)}" x2="${l.b.x.toFixed(2)}" y2="${l.b.y.toFixed(2)}"/>`);
    }
    parts.push(`<circle class="loc-nut" cx="${state.nut.x}" cy="${state.nut.y}" r="8" data-role="nut"/>`);
    parts.push(`<circle class="loc-bridge" cx="${state.bridge.x}" cy="${state.bridge.y}" r="8" data-role="bridge"/>`);
    parts.push(`<text class="lbl" x="${state.nut.x}" y="${state.nut.y - 22}">上弦枕</text>`);
    parts.push(`<text class="lbl" x="${state.bridge.x}" y="${state.bridge.y + 26}">下弦枕/琴马</text>`);
    parts.push(`</g>`);
  }

  // ---- 虚影组（拖走点的原位置偏差对照）----
  if (opts.ghosts) {
    parts.push(`<g id="layer-deviation-ghosts" data-component="deviation-ghosts">`);
    for (const p of state.points) {
      if (!p.ghost) continue;
      const r = p.group === 'sound-holes' ? (p.radius ?? 12) : 8;
      parts.push(`<circle class="ghost" cx="${p.ghost.x.toFixed(2)}" cy="${p.ghost.y.toFixed(2)}" r="${r}"/>`);
    }
    parts.push(`</g>`);
  }

  // ---- 弦位 / 音位标记组 ----
  if (opts.positions) {
    parts.push(`<g id="layer-string-positions" data-component="string-positions">`);
    for (const p of state.points.filter((q) => q.group === 'string-positions')) {
      const cls = p.locked ? 'pos-lock' : 'pos';
      parts.push(`<circle class="${cls}" cx="${p.pos.x.toFixed(2)}" cy="${p.pos.y.toFixed(2)}" r="7.5" data-id="${esc(p.id)}" data-label="${esc(p.label)}" data-locked="${p.locked}"/>`);
      const idx = Number(p.slotKey.split('-')[1] ?? 0);
      const lp = sideLabelPlacement(p.pos, ax.perp, idx, 22);
      parts.push(`<text class="lbl${p.locked ? ' lbl-lock' : ''}" x="${lp.x.toFixed(2)}" y="${lp.y.toFixed(2)}" style="text-anchor:${lp.anchor}" data-id="${esc(p.id)}">${esc(p.label)}${p.locked ? ' 🔒' : ''}</text>`);
    }
    parts.push(`</g>`);
  }

  // ---- 音孔组 ----
  if (opts.holes) {
    parts.push(`<g id="layer-sound-holes" data-component="sound-holes">`);
    for (const p of state.points.filter((q) => q.group === 'sound-holes')) {
      const r = p.radius ?? 14;
      const cls = p.locked ? 'hole-lock' : 'hole';
      parts.push(`<circle class="${cls}" cx="${p.pos.x.toFixed(2)}" cy="${p.pos.y.toFixed(2)}" r="${r.toFixed(2)}" data-id="${esc(p.id)}" data-label="${esc(p.label)}" data-locked="${p.locked}"/>`);
      parts.push(`<text class="lbl${p.locked ? ' lbl-lock' : ''}" x="${p.pos.x.toFixed(2)}" y="${(p.pos.y + r + 18).toFixed(2)}" data-id="${esc(p.id)}">${esc(p.label)}${p.locked ? ' 🔒' : ''}</text>`);
    }
    parts.push(`</g>`);
  }

  // ---- 有效弦长尺寸标注 ----
  if (opts.dimensions) {
    const mid = { x: (state.nut.x + state.bridge.x) / 2, y: (state.nut.y + state.bridge.y) / 2 };
    // 沿法向偏移 40mm 画尺寸线
    const nx = -ax.axis.y;
    const ny = ax.axis.x;
    const off = 52;
    const a = { x: state.nut.x + nx * off, y: state.nut.y + ny * off };
    const b = { x: state.bridge.x + nx * off, y: state.bridge.y + ny * off };
    parts.push(`<g id="layer-dimensions" data-component="dimensions">`);
    parts.push(`<line class="dim" x1="${a.x.toFixed(2)}" y1="${a.y.toFixed(2)}" x2="${b.x.toFixed(2)}" y2="${b.y.toFixed(2)}"/>`);
    parts.push(`<line class="dim" x1="${state.nut.x}" y1="${state.nut.y}" x2="${a.x.toFixed(2)}" y2="${a.y.toFixed(2)}"/>`);
    parts.push(`<line class="dim" x1="${state.bridge.x}" y1="${state.bridge.y}" x2="${b.x.toFixed(2)}" y2="${b.y.toFixed(2)}"/>`);
    parts.push(`<text class="dim-txt" x="${(mid.x + nx * (off + 16)).toFixed(2)}" y="${(mid.y + ny * (off + 16)).toFixed(2)}">有效弦长 ${ax.length.toFixed(1)} mm</text>`);
    parts.push(`</g>`);
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}

/** 按部件分组的排布结果 JSON（可作为镜头标记层的数据交换格式） */
export function buildGroupedJSON(state: ProjectState): unknown {
  const spec = state.spec;
  const ax = axisInfo(state);
  return {
    meta: {
      app: 'instrument-panel-layout',
      exportedAt: new Date().toISOString(),
      coordinateUnit: 'mm',
      instrument: { id: spec.id, name: spec.name, familyId: spec.familyId, familyName: spec.familyName, stringCount: spec.stringCount },
      effectiveScaleLengthMm: Number(ax.length.toFixed(3)),
      music: state.music,
    },
    groups: {
      'structure-outline': {
        body: { shape: spec.body.shape, dimensions: spec.body, points: bodyOutline(spec.body) },
        neck: { dimensions: spec.neck, points: neckOutline(spec.neck) },
        headstock: { points: headOutline(spec.neck) },
      },
      strings: {
        locators: { nut: state.nut, bridge: state.bridge },
        stringLines: stringLines(spec, state.nut, state.bridge),
      },
      'string-positions': state.points
        .filter((p) => p.group === 'string-positions')
        .map((p) => ({
          id: p.id, slotKey: p.slotKey, label: p.label,
          positionMm: p.pos, canonicalMm: p.canonical,
          ghostMm: p.ghost, locked: p.locked,
          semitones: p.semitones, intervalGapMm: p.gap,
        })),
      'sound-holes': state.points
        .filter((p) => p.group === 'sound-holes')
        .map((p) => ({
          id: p.id, slotKey: p.slotKey, label: p.label, role: p.holeRole,
          positionMm: p.pos, canonicalMm: p.canonical,
          ghostMm: p.ghost, locked: p.locked, radiusMm: p.radius,
        })),
      'deviation-ghosts': state.points.filter((p) => p.ghost).map((p) => ({ id: p.id, label: p.label, ghostMm: p.ghost, currentMm: p.pos })),
    },
  };
}

export function downloadText(filename: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadDataUrl(filename: string, dataUrl: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** 把 SVG 标记层栅格化为透明背景 PNG（pxPerMm 控制精度） */
export async function exportPNG(state: ProjectState, opts: ExportGroupOptions, pxPerMm = 4): Promise<void> {
  const svg = buildSVG(state, opts, pxPerMm);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('SVG 栅格化失败'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D 不可用');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    downloadDataUrl(`instrument-markers-${state.instrumentId}.png`, dataUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}
