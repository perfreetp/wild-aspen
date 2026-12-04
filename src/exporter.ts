import type { VaultModel, Vec3 } from './types';
import { MM_PER_M, type WallSide } from './types';
import type { CutBrick, SectionOutline } from './section';
import { cutLabel } from './section';

/**
 * SVG 线图导出：生成可在浏览器/矢量软件打开的纯线条底图，
 * 供绘图人员描摹结构示意与剖切图。全部用真实毫米尺寸标注。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const STROKE = '#222';
const CUT_STROKE = '#b45309';
const DIM = '#666';
const WARN = '#dc2626';

interface SvgCtx {
  parts: string[];
  scale: number; // px per meter
  ox: number; // 世界 x=0 的屏幕 x
  oy: number; // 世界 z=0 的屏幕 y（z 向上翻转）
}

/**
 * 建立自适应坐标：世界范围 (worldW × worldH) 居中放入 (width × height)，
 * 假设世界坐标以 0 为中心（x∈[−worldW/2, worldW/2]，z∈[0, worldH]）。
 */
function makeCtx(width: number, height: number, worldW: number, worldH: number, margin = 40): SvgCtx {
  const scale = Math.min((width - margin * 2) / worldW, (height - margin * 2) / worldH);
  const ox = width / 2; // 世界 x=0 居中
  const drawnH = worldH * scale;
  const oy = margin + drawnH; // 世界 z=0（地坪）距底部留 margin
  return { parts: [], scale, ox, oy };
}

/** 平面图专用：世界 x、y 均以 0 为中心，整体在画布正中对称布局 */
function makePlanCtx(width: number, height: number, worldSpan: number, margin = 70): SvgCtx {
  const scale = Math.min(width - margin * 2, height - margin * 2) / worldSpan;
  return { parts: [], scale, ox: width / 2, oy: height / 2 };
}

/** 世界 (x, z) → SVG 坐标（z 向上翻转） */
function pt(ctx: SvgCtx, x: number, z: number): string {
  return `${(ctx.ox + x * ctx.scale).toFixed(2)},${(ctx.oy - z * ctx.scale).toFixed(2)}`;
}

function line(ctx: SvgCtx, x1: number, z1: number, x2: number, z2: number, color = STROKE, w = 1): void {
  ctx.parts.push(
    `<line x1="${(ctx.ox + x1 * ctx.scale).toFixed(2)}" y1="${(ctx.oy - z1 * ctx.scale).toFixed(2)}" x2="${(ctx.ox + x2 * ctx.scale).toFixed(2)}" y2="${(ctx.oy - z2 * ctx.scale).toFixed(2)}" stroke="${color}" stroke-width="${w}" fill="none"/>`
  );
}

function poly(ctx: SvgCtx, pts: Vec3[], color = STROKE, w = 1, closed = false): void {
  const p = pts.map((q) => pt(ctx, q.x, q.z)).join(' ');
  ctx.parts.push(`<polyline points="${p}" stroke="${color}" stroke-width="${w}" fill="none"${closed ? ' stroke-linejoin="round"' : ''}/>`);
}

function text(ctx: SvgCtx, x: number, z: number, str: string, size = 11, color = STROKE, anchor: 'start' | 'middle' | 'end' = 'middle'): void {
  ctx.parts.push(
    `<text x="${(ctx.ox + x * ctx.scale).toFixed(2)}" y="${(ctx.oy - z * ctx.scale).toFixed(2)}" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="${size}" fill="${color}" text-anchor="${anchor}">${escapeXml(str)}</text>`
  );
}

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c] as string);
}

function frame(title: string, body: string, w: number, h: number): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="${SVG_NS}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>
  <pattern id="hatch45" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
    <line x1="0" y1="0" x2="0" y2="7" stroke="${CUT_STROKE}" stroke-width="0.7" opacity="0.55"/>
  </pattern>
</defs>
<rect width="${w}" height="${h}" fill="#fff"/>
<text x="${w / 2}" y="24" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="16" fill="${STROKE}" text-anchor="middle" font-weight="bold">${escapeXml(title)}</text>
${body}
</svg>`;
}

/** 剖切图 SVG */
export function exportSectionSvg(model: VaultModel, cuts: CutBrick[], outline: SectionOutline | null): string {
  const p = model.params;
  const W = 900;
  const H = 680;
  const halfX = p.roomLengthX / 2;
  const ctx = makeCtx(W, H - 40, p.roomLengthX * 1.25, model.crownZ * 1.15);

  // 地坪
  line(ctx, -halfX * 1.1, 0, halfX * 1.1, 0, DIM, 1.5);
  // 起券线
  line(ctx, -halfX, p.springHeight, halfX, p.springHeight, DIM, 0.8);
  // 墙体
  line(ctx, -halfX, 0, -halfX, p.springHeight, STROKE, 2);
  line(ctx, halfX, 0, halfX, p.springHeight, STROKE, 2);

  // 穹顶轮廓
  if (outline) {
    poly(ctx, outline.left, STROKE, 1.5);
    poly(ctx, outline.right, STROKE, 1.5);
  }

  // 截断砖：实心剖面多边形 + 45° 剖面线（clipPath 裁剪）+ 灰缝走向 + 编号
  cuts.forEach((c, idx) => {
    const screenPts = c.polygon.map((q) => pt(ctx, q.x, q.z)).join(' ');
    const clipId = `cutclip-${idx}`;
    ctx.parts.push(
      `<clipPath id="${clipId}"><polygon points="${screenPts}"/></clipPath>`,
      `<polygon points="${screenPts}" fill="url(#hatch45)" stroke="${CUT_STROKE}" stroke-width="1" clip-path="url(#${clipId})"/>`
    );
    if (p.showJointDirection) {
      const len = p.brickWidth * 0.9;
      const d = c.jointDirXZ;
      line(
        ctx,
        c.anchor.x - (d.x * len) / 2,
        c.anchor.z - (d.z * len) / 2,
        c.anchor.x + (d.x * len) / 2,
        c.anchor.z + (d.z * len) / 2,
        '#0e7490',
        0.8
      );
    }
    if (p.showNumbers) text(ctx, c.anchor.x, c.anchor.z, c.brick.label, 8);
  });

  // 交圈标记
  for (const m of model.mismatches) {
    if (m.side !== 'east' && m.side !== 'west') continue;
    const wx = m.side === 'east' ? halfX : -halfX;
    const sx = ctx.ox + wx * ctx.scale;
    const sy = ctx.oy - m.z * ctx.scale;
    ctx.parts.push(`<circle cx="${sx.toFixed(2)}" cy="${sy.toFixed(2)}" r="4" fill="${WARN}"/>`);
    text(ctx, wx, m.z + 0.06, `${m.deviationMm}mm`, 8, WARN, wx > 0 ? 'start' : 'end');
  }

  // 尺寸标注
  if (p.showDimensions) {
    line(ctx, -halfX, 0, -halfX, p.springHeight, DIM, 0.6);
    text(ctx, -halfX - 0.12, p.springHeight / 2, `起券高 ${(p.springHeight * MM_PER_M).toFixed(0)}`, 10, DIM, 'middle');
    text(ctx, 0, model.crownZ + 0.08, `总高 ${(model.crownZ * MM_PER_M).toFixed(0)}`, 10, DIM);
    text(ctx, 0, -0.12, `净跨 ${(p.roomLengthX * MM_PER_M).toFixed(0)}`, 10, DIM);
  }

  return frame(`穹窿顶剖切图 — ${cutLabel(p.cutPosition)}（单位 mm）`, ctx.parts.join('\n'), W, H);
}

/** 平面图 SVG（俯视环层与剖切迹线） */
export function exportPlanSvg(model: VaultModel): string {
  const p = model.params;
  const W = 960;
  const H = 1040;
  const span = Math.max(p.roomLengthX, p.roomWidthY) * 1.25;
  const ctx = makePlanCtx(W, H, span, 90);
  // 平面用 (x, y)，借助 z 通道：把 y 当作 z 传入并取负以保持上北下南
  const pp = (x: number, y: number) => pt(ctx, x, -y);
  const lineP = (x1: number, y1: number, x2: number, y2: number, color = STROKE, w = 1) =>
    line(ctx, x1, -y1, x2, -y2, color, w);

  // 墓室轮廓
  const hx = p.roomLengthX / 2;
  const hy = p.roomWidthY / 2;
  ctx.parts.push(`<rect x="${pp(-hx, -hy).split(',')[0]}" y="${pp(-hx, hy).split(',')[1]}" width="${(p.roomLengthX * ctx.scale).toFixed(2)}" height="${(p.roomWidthY * ctx.scale).toFixed(2)}" stroke="${STROKE}" stroke-width="1.4" fill="none"/>`);

  // 环层与子午缝
  for (const course of model.courses) {
    const ring = Array.from({ length: 97 }, (_, i) => {
      const th = (Math.PI * 2 * i) / 96;
      return pp(course.rho * Math.cos(th), course.rho * Math.sin(th));
    }).join(' ');
    ctx.parts.push(`<polyline points="${ring}" stroke="#0e7490" stroke-width="0.8" fill="none"/>`);
    for (let j = 0; j < course.brickCount; j++) {
      const th = course.startAngle + j * course.angularPitch;
      const rOut = p.radius * Math.sin(course.alphaOuter);
      const rIn = p.radius * Math.sin(course.alphaInner);
      lineP(rOut * Math.cos(th), rOut * Math.sin(th), rIn * Math.cos(th), rIn * Math.sin(th), STROKE, 0.5);
    }
  }

  // 剖切迹线
  lineP(-hx * 1.08, p.cutPosition, hx * 1.08, p.cutPosition, WARN, 1.8);
  text(ctx, 0, -(p.cutPosition + 0.1), `切口 y=${(p.cutPosition * MM_PER_M).toFixed(0)}`, 10, WARN);

  text(ctx, 0, hy * 1.12, '北', 12, DIM);
  text(ctx, hx * 1.15, 0, '东（墓道）', 10, DIM, 'start');

  return frame('穹窿顶券砖排布平面图（单位 mm）', ctx.parts.join('\n'), W, H);
}

/** 四壁砌法 SVG */
export function exportWallSvg(model: VaultModel): string {
  const p = model.params;
  const W = 980;
  const H = 780;
  const sides: WallSide[] = ['north', 'south', 'east', 'west'];
  const parts: string[] = [];
  const cellW = W / 2;
  const cellH = (H - 40) / 2;

  sides.forEach((side, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const wallLength = side === 'north' || side === 'south' ? p.roomLengthX : p.roomWidthY;
    const scale = Math.min((cellW - 150) / wallLength, (cellH - 130) / p.springHeight);
    const ox = col * cellW + 60;
    const oy = row * cellH + cellH - 56;
    const X = (u: number) => ox + u * scale;
    const Y = (v: number) => oy - v * scale;

    parts.push(`<rect x="${X(0).toFixed(2)}" y="${Y(p.springHeight).toFixed(2)}" width="${(wallLength * scale).toFixed(2)}" height="${(p.springHeight * scale).toFixed(2)}" stroke="${STROKE}" stroke-width="1.2" fill="none"/>`);
    for (const b of model.walls[side]) {
      parts.push(`<rect x="${X(b.u).toFixed(2)}" y="${Y(b.v + b.h).toFixed(2)}" width="${(b.w * scale).toFixed(2)}" height="${(b.h * scale).toFixed(2)}" stroke="${STROKE}" stroke-width="0.5" fill="none"/>`);
    }
    parts.push(`<line x1="${X(0)}" y1="${Y(p.springHeight)}" x2="${X(wallLength)}" y2="${Y(p.springHeight)}" stroke="#0e7490" stroke-width="1.6"/>`);
    for (const m of model.mismatches.filter((m) => m.side === side)) {
      parts.push(`<circle cx="${X(m.u).toFixed(2)}" cy="${Y(p.springHeight).toFixed(2)}" r="3.5" fill="${WARN}"/>`);
    }
    const name = { north: '北壁', south: '南壁', east: '东壁（墓道）', west: '西壁' }[side];
    parts.push(`<text x="${X(0)}" y="${Y(p.springHeight) - 12}" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="13" fill="${STROKE}">${name}</text>`);
  });

  return frame('四壁砌法与交圈图（单位 mm）', parts.join('\n'), W, H);
}

/** 触发浏览器下载 */
export function downloadSvg(filename: string, svg: string): void {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
