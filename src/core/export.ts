/**
 * 线图底图导出：
 *  - SVG：与 Pixi 同一份 ViewScene items，纯矢量线图（默认 lineOnly，供描图）；
 *  - DXF：转成 CAD 可打开的 LINE/TEXT 实体（y 翻转到测量坐标习惯）；
 *  - PNG：由 Pixi 渲染器抓取（见 pixi-stage）。
 */
import type { ViewScene, DrawItem, LayoutModel } from './types';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function num(v: number): string {
  return (Math.round(v * 10000) / 10000).toString();
}

/** 场景 -> SVG 字符串（lineOnly=true 时所有砖面只描边，形成线图底图） */
export function sceneToSVG(scene: ViewScene, model: LayoutModel, lineOnly = true): string {
  const b = scene.bounds;
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const m = Math.max(0.35, Math.hypot(w, h) * 0.03);
  const vx = b.minX - m;
  const vy = b.minY - m;
  const vw = w + 2 * m;
  const vh = h + 2 * m;

  const out: string[] = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(vx)} ${num(vy)} ${num(vw)} ${num(vh)}" ` +
      `width="1600" height="${num(Math.round((1600 * vh) / vw))}" font-family="Microsoft YaHei, PingFang SC, Noto Sans CJK SC, SimSun, sans-serif">`,
  );
  out.push(`<rect x="${num(vx)}" y="${num(vy)}" width="${num(vw)}" height="${num(vh)}" fill="#ffffff"/>`);
  out.push(`<title>${esc(scene.title)} — 穹窿顶券砖砌筑排布图</title>`);

  const strokeAttrs = (it: { color?: string; width?: number; dash?: number[]; opacity?: number; fill?: string }): string => {
    const color = it.color ?? '#26303f';
    const width = it.width ?? 0.006;
    const dash = it.dash && it.dash.length ? ` stroke-dasharray="${it.dash.map(num).join(' ')}"` : '';
    const op = it.opacity !== undefined ? ` opacity="${it.opacity}"` : '';
    const fill = lineOnly ? 'none' : it.fill ?? 'none';
    return `stroke="${color}" stroke-width="${num(width)}"${dash}${op} fill="${fill}" stroke-linecap="round" stroke-linejoin="round"`;
  };

  for (const it of scene.items) {
    switch (it.kind) {
      case 'line':
        out.push(
          `<line x1="${num(it.x1)}" y1="${num(it.y1)}" x2="${num(it.x2)}" y2="${num(it.y2)}" ${strokeAttrs(it)}/>`,
        );
        break;
      case 'polyline': {
        const pts = it.points.map(([x, y]) => `${num(x)},${num(y)}`).join(' ');
        const close = it.close ? ' Z' : '';
        out.push(`<polyline points="${pts}"${close ? ` fill="${lineOnly ? 'none' : it.fill ?? 'none'}"` : ''} ${strokeAttrs(it)}/>`);
        break;
      }
      case 'rect':
        out.push(
          `<rect x="${num(it.x)}" y="${num(it.y)}" width="${num(it.w)}" height="${num(it.h)}"${it.rx ? ` rx="${num(it.rx)}"` : ''} ${strokeAttrs(it)}/>`,
        );
        break;
      case 'circle':
        out.push(`<circle cx="${num(it.x)}" cy="${num(it.y)}" r="${num(it.r)}" ${strokeAttrs(it)}/>`);
        break;
      case 'marker': {
        const r = it.r;
        const color = it.color ?? '#d97706';
        const common = `stroke="${color}" stroke-width="${num(it.width ?? 0.01)}" fill="${lineOnly ? 'none' : color}"`;
        if (it.shape === 'dot') {
          out.push(`<circle cx="${num(it.x)}" cy="${num(it.y)}" r="${num(r)}" ${common}/>`);
        } else if (it.shape === 'square') {
          out.push(`<rect x="${num(it.x - r)}" y="${num(it.y - r)}" width="${num(2 * r)}" height="${num(2 * r)}" ${common}/>`);
        } else if (it.shape === 'triangle') {
          out.push(`<polygon points="${num(it.x)},${num(it.y - r)} ${num(it.x + r * 0.9)},${num(it.y + r * 0.7)} ${num(it.x - r * 0.9)},${num(it.y + r * 0.7)}" ${common}/>`);
        } else {
          out.push(
            `<polygon points="${num(it.x)},${num(it.y - r)} ${num(it.x + r)},${num(it.y)} ${num(it.x)},${num(it.y + r)} ${num(it.x - r)},${num(it.y)}" ${common}/>`,
          );
        }
        break;
      }
      case 'text': {
        const anchor = it.anchor ?? 'middle';
        const baseline = it.baseline ?? 'middle';
        const ta = anchor === 'start' ? 'start' : anchor === 'end' ? 'end' : 'middle';
        const dy = baseline === 'top' ? '0.35em' : baseline === 'bottom' ? '-0.2em' : '0.35em';
        const rot = it.rotate ? ` transform="rotate(${num(it.rotate)} ${num(it.x)} ${num(it.y)})"` : '';
        const weight = it.weight ? ` font-weight="${it.weight}"` : '';
        out.push(
          `<text x="${num(it.x)}" y="${num(it.y)}" font-size="${num(it.size ?? 0.12)}" fill="${it.color ?? '#111827'}" text-anchor="${ta}" dominant-baseline="${baseline === 'middle' ? 'central' : baseline}"${weight}${rot}>${esc(it.text)}</text>`,
        );
        void dy;
        break;
      }
    }
  }

  // —— 图签 / 标题栏（线图底图交付信息） ——
  const p = model.params;
  const tbY = b.maxY + m * 0.55;
  const tbX = b.minX;
  const tbW = vw - 2 * m;
  const tbH = 0.95;
  out.push(`<rect x="${num(tbX)}" y="${num(tbY)}" width="${num(tbW)}" height="${num(tbH)}" fill="none" stroke="#26303f" stroke-width="0.012"/>`);
  out.push(`<line x1="${num(tbX + tbW * 0.62)}" y1="${num(tbY)}" x2="${num(tbX + tbW * 0.62)}" y2="${num(tbY + tbH)}" stroke="#26303f" stroke-width="0.008"/>`);
  out.push(`<line x1="${num(tbX + tbW * 0.62)}" y1="${num(tbY + tbH * 0.5)}" x2="${num(tbX + tbW)}" y2="${num(tbY + tbH * 0.5)}" stroke="#26303f" stroke-width="0.006"/>`);
  out.push(`<text x="${num(tbX + 0.18)}" y="${num(tbY + 0.34)}" font-size="0.2" font-weight="700" fill="#111827">${esc(scene.title)}</text>`);
  out.push(`<text x="${num(tbX + 0.18)}" y="${num(tbY + 0.68)}" font-size="0.115" fill="#475569">${esc(scene.subtitle)}</text>`);
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const info1 = `参数：R=${p.domeRadius.toFixed(2)}m  h0=${p.springHeight.toFixed(2)}m  L=${p.chamberLength.toFixed(2)}m  W=${p.chamberWidth.toFixed(2)}m  层数=${model.stats.layerCount}`;
  const info2 = `砖=${(p.brickLen * 1000).toFixed(0)}×${(p.brickWid * 1000).toFixed(0)}×${(p.brickThick * 1000).toFixed(0)}mm  灰缝=${(p.mortar * 1000).toFixed(0)}mm  缝向相位=${(p.jointPhase * 100).toFixed(0)}%  偏角=${p.jointSkewDeg.toFixed(0)}°  剖切y=${p.cutY.toFixed(2)}m`;
  out.push(`<text x="${num(tbX + tbW * 0.62 + 0.15)}" y="${num(tbY + 0.28)}" font-size="0.105" fill="#111827">${esc(info1)}</text>`);
  out.push(`<text x="${num(tbX + tbW * 0.62 + 0.15)}" y="${num(tbY + 0.72)}" font-size="0.105" fill="#111827">${esc(info2)}</text>`);
  out.push(`<text x="${num(tbX + tbW - 0.15)}" y="${num(tbY + 0.28)}" font-size="0.1" fill="#475569" text-anchor="end">生成日期 ${dateStr}</text>`);
  out.push(`<text x="${num(tbX + tbW - 0.15)}" y="${num(tbY + 0.72)}" font-size="0.1" fill="#475569" text-anchor="end">穹窿券砖排布系统 · 线图底图（供描图）</text>`);

  out.push(`</svg>`);
  return out.join('\n');
}

/** 场景 -> DXF（R12 兼容，LINE/TEXT；设计 y 向下翻为测量 y 向上） */
export function sceneToDXF(scene: ViewScene): string {
  const L: string[] = [];
  const yf = (y: number) => -y;
  const layerOf = (color?: string): string => {
    switch (color) {
      case '#dc2626': return 'CUT';
      case '#d97706': return 'JUNCTION';
      case '#1d4ed8': return 'DIM';
      case '#0f766e': return 'ARC';
      case '#94a3b8': return 'AXIS';
      case '#8a7355': return 'JOINT';
      case '#334155': return 'WALL';
      default: return 'BRICK';
    }
  };
  const aciOf = (color?: string): number => {
    switch (color) {
      case '#dc2626': return 1;
      case '#d97706': return 30;
      case '#1d4ed8': return 5;
      case '#0f766e': return 4;
      case '#94a3b8': return 8;
      case '#8a7355': return 41;
      case '#334155': return 7;
      default: return 7;
    }
  };
  const lineEnt = (x1: number, y1: number, x2: number, y2: number, color?: string) => {
    L.push('0', 'LINE', '8', layerOf(color), '62', String(aciOf(color)),
      '10', num(x1), '20', num(yf(y1)), '30', '0',
      '11', num(x2), '21', num(yf(y2)), '31', '0');
  };
  const textEnt = (x: number, y: number, t: string, size: number, color?: string, rot = 0) => {
    L.push('0', 'TEXT', '8', layerOf(color), '62', String(aciOf(color)),
      '10', num(x), '20', num(yf(y)), '30', '0',
      '40', num(Math.max(0.05, size)), '1', esc(t), '50', num(-rot));
  };

  L.push('0', 'SECTION', '2', 'HEADER', '0', 'ENDSEC');
  L.push('0', 'SECTION', '2', 'TABLES');
  L.push('0', 'TABLE', '2', 'LAYER', '70', '9');
  const layers = ['BRICK', 'WALL', 'JOINT', 'DIM', 'CUT', 'ARC', 'AXIS', 'JUNCTION', 'ANNOT'];
  layers.forEach((name, i) => {
    L.push('0', 'LAYER', '2', name, '70', '0', '62', String([7, 7, 41, 5, 1, 4, 8, 30, 2][i]), '6', 'CONTINUOUS');
  });
  L.push('0', 'ENDTAB', '0', 'ENDSEC');
  L.push('0', 'SECTION', '2', 'ENTITIES');

  for (const it of scene.items) {
    switch (it.kind) {
      case 'line':
        lineEnt(it.x1, it.y1, it.x2, it.y2, it.color);
        break;
      case 'polyline':
        for (let i = 0; i < it.points.length - 1; i++) {
          lineEnt(it.points[i][0], it.points[i][1], it.points[i + 1][0], it.points[i + 1][1], it.color);
        }
        if (it.close && it.points.length > 2) {
          const a = it.points[it.points.length - 1];
          const b = it.points[0];
          lineEnt(a[0], a[1], b[0], b[1], it.color);
        }
        break;
      case 'rect':
        lineEnt(it.x, it.y, it.x + it.w, it.y, it.color);
        lineEnt(it.x + it.w, it.y, it.x + it.w, it.y + it.h, it.color);
        lineEnt(it.x + it.w, it.y + it.h, it.x, it.y + it.h, it.color);
        lineEnt(it.x, it.y + it.h, it.x, it.y, it.color);
        break;
      case 'circle':
        L.push('0', 'CIRCLE', '8', layerOf(it.color), '62', String(aciOf(it.color)),
          '10', num(it.x), '20', num(yf(it.y)), '30', '0', '40', num(it.r));
        break;
      case 'marker': {
        const r = it.r;
        const pts: Array<[number, number]> = it.shape === 'dot'
          ? Array.from({ length: 12 }, (_, i) => [it.x + Math.cos((i / 12) * Math.PI * 2) * r, it.y + Math.sin((i / 12) * Math.PI * 2) * r] as [number, number])
          : [[it.x, it.y - r], [it.x + r, it.y], [it.x, it.y + r], [it.x - r, it.y]];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          lineEnt(a[0], a[1], b[0], b[1], it.color);
        }
        break;
      }
      case 'text':
        textEnt(it.x, it.y, it.text, it.size ?? 0.12, it.color, it.rotate ?? 0);
        break;
    }
  }
  L.push('0', 'ENDSEC', '0', 'EOF');
  return L.join('\r\n');
}

/** 触发浏览器下载 */
export function downloadFile(filename: string, content: string | Blob, mime: string): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function fileBaseName(model: LayoutModel, view: string): string {
  const p = model.params;
  const tag = `h${(p.springHeight * 100).toFixed(0)}_R${(p.domeRadius * 100).toFixed(0)}_n${model.stats.layerCount}_y${(p.cutY * 100).toFixed(0)}_ph${(p.jointPhase * 100).toFixed(0)}`;
  return `穹窿券砖排布_${view}_${tag}`;
}
