// 会商岗导出报告: 1680×1180 合成图 = 标题区 + 高分辨率地图面板(伪彩+冷区+
// 分块轮廓+编号+比例尺/指北针) + 三维缩略图 + 色阶说明 + 分块清单 + 配准参数。
// 地图面板直接用内核画布与块轮廓重绘, 不依赖当前视图状态(对比分割/切面手柄不进报告)。
import type { ColorStop, CloudBlock, RegResult, EnhanceParams } from './types';
import type { SegmentParams } from './segment';
import { hexToRgb } from './colormap';
import { PX_KM } from './synth';

export interface ReportInput {
  generatedAt: Date;
  dataSource: string;
  region: string;
  gridW: number;
  gridH: number;
  pxKm: number;
  stops: ColorStop[];
  blocks: CloudBlock[];
  reg: RegResult | null;
  segment: SegmentParams;
  enhance: EnhanceParams;
  coldThreshold: number;
  baseCanvas: HTMLCanvasElement;
  coldCanvas: HTMLCanvasElement | null;
  threeCanvas: HTMLCanvasElement | null;
}

const W = 1680;
const H = 1180;
const FONT = '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
const MONO = 'Consolas,"SF Mono",monospace';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
  const ir = img.width / img.height;
  const br = w / h;
  let dw = w, dh = h;
  if (ir > br) { dh = h; dw = h * ir; } else { dw = w; dh = w / ir; }
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawLegendGradient(ctx: CanvasRenderingContext2D, stops: ColorStop[], x: number, y: number, w: number, barH: number) {
  const sorted = [...stops].sort((a, b) => a.t - b.t);
  const tMin = sorted[0].t, tMax = sorted[sorted.length - 1].t, span = tMax - tMin || 1;
  const steps = 240;
  for (let i = 0; i < steps; i++) {
    const t = tMin + (i / (steps - 1)) * span;
    let col: [number, number, number] = hexToRgb(sorted[0].color);
    for (let k = 0; k < sorted.length - 1; k++) {
      if (t >= sorted[k].t && t <= sorted[k + 1].t) {
        const f0 = (t - sorted[k].t) / (sorted[k + 1].t - sorted[k].t || 1);
        const f = f0 * f0 * (3 - 2 * f0);
        const ca = hexToRgb(sorted[k].color), cb = hexToRgb(sorted[k + 1].color);
        col = [ca[0] + (cb[0] - ca[0]) * f, ca[1] + (cb[1] - ca[1]) * f, ca[2] + (cb[2] - ca[2]) * f];
        break;
      }
    }
    ctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
    ctx.fillRect(x + (i / steps) * w, y, w / steps + 1, barH);
  }
  ctx.strokeStyle = 'rgba(15,23,42,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, barH - 1);
  ctx.font = `11px ${FONT}`;
  ctx.textAlign = 'center';
  for (const s of sorted) {
    const nx = x + ((s.t - tMin) / span) * w;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(nx, y + barH); ctx.lineTo(nx, y + barH + 6); ctx.stroke();
    const label = `${s.t.toFixed(0)}`;
    const tw = ctx.measureText(label).width;
    const lx = Math.max(x + tw / 2, Math.min(x + w - tw / 2, nx));
    ctx.fillStyle = '#334155';
    ctx.fillText(label, lx, y + barH + 20);
  }
  ctx.textAlign = 'left';
}

/** 报告主地图: 伪彩底图 + 冷区 + 块轮廓/编号 + 比例尺 + 指北针 */
function drawReportMap(ctx: CanvasRenderingContext2D, input: ReportInput, x: number, y: number, w: number, h: number) {
  const { gridW, gridH } = input;
  ctx.save();
  roundRect(ctx, x, y, w, h, 10);
  ctx.clip();
  // 底图(网格 4:3 与面板一致)
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(input.baseCanvas, x, y, w, h);
  if (input.coldCanvas) ctx.drawImage(input.coldCanvas, x, y, w, h);

  const mx = (gx: number) => x + (gx / (gridW - 1)) * w;
  const my = (gy: number) => y + (gy / (gridH - 1)) * h;

  // 轮廓: 先黑色光晕再块色主线
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const b of input.blocks) {
    for (const loop of b.loops) {
      if (loop.length < 3) continue;
      const path = new Path2D();
      loop.forEach(([gx, gy], i) => {
        const px = mx(gx), py = my(gy);
        if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
      });
      path.closePath();
      ctx.strokeStyle = 'rgba(2,6,16,0.6)';
      ctx.lineWidth = 6;
      ctx.stroke(path);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.6;
      ctx.stroke(path);
    }
  }

  // 编号徽章
  ctx.textBaseline = 'middle';
  for (const b of input.blocks) {
    const text = `${b.id} ${b.minBt.toFixed(0)}K`;
    ctx.font = `bold 15px ${FONT}`;
    const tw = ctx.measureText(text).width;
    const bw = tw + 26, bh = 24;
    let bx = mx(b.centroid[0]) - bw / 2;
    let by = my(b.centroid[1]) - bh / 2 - 12;
    bx = Math.max(x + 6, Math.min(x + w - bw - 6, bx));
    by = Math.max(y + 6, Math.min(y + h - bh - 6, by));
    ctx.fillStyle = 'rgba(6,12,28,0.86)';
    roundRect(ctx, bx, by, bw, bh, 6); ctx.fill();
    ctx.strokeStyle = b.color; ctx.lineWidth = 1.6;
    roundRect(ctx, bx, by, bw, bh, 6); ctx.stroke();
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(bx + 12, by + bh / 2, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText(text, bx + 21, by + bh / 2 + 0.5);
  }

  // 比例尺(200 km)
  const barKm = 200;
  const barW = (barKm / PX_KM) / (gridW - 1) * w;
  const barX = x + 22, barY = y + h - 30;
  ctx.fillStyle = 'rgba(6,12,28,0.7)';
  roundRect(ctx, barX - 10, barY - 22, barW + 24, 40, 6); ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(barX, barY, barW / 2, 6);
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(barX + barW / 2, barY, barW / 2, 6);
  ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 1.5;
  ctx.strokeRect(barX, barY, barW, 6);
  ctx.font = `12px ${MONO}`; ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'center';
  ctx.fillText('0', barX, barY - 8);
  ctx.fillText(`${barKm} km`, barX + barW, barY - 8);

  // 指北针
  const nx = x + w - 40, ny = y + 42;
  ctx.fillStyle = 'rgba(6,12,28,0.7)';
  ctx.beginPath(); ctx.arc(nx, ny, 22, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(224,242,254,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath(); ctx.moveTo(nx, ny - 15); ctx.lineTo(nx + 6, ny + 4); ctx.lineTo(nx, ny); ctx.lineTo(nx - 6, ny + 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e0f2fe'; ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('N', nx, ny - 26);

  ctx.restore();
  // 边框
  roundRect(ctx, x, y, w, h, 10);
  ctx.strokeStyle = 'rgba(15,23,42,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

export function buildReportCanvas(input: ReportInput): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#eef2f9');
  bg.addColorStop(1, '#dde5f2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 标题带
  const headerH = 108;
  const hg = ctx.createLinearGradient(0, 0, W, 0);
  hg.addColorStop(0, '#0b1f3a');
  hg.addColorStop(0.6, '#123a6b');
  hg.addColorStop(1, '#0e2a4d');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(0, headerH - 4, W, 4);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 34px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('卫星云图亮温伪彩与云体分块形态图', 44, 52);
  ctx.font = `15px ${FONT}`;
  ctx.fillStyle = '#bdd7ee';
  const ts = input.generatedAt;
  const pad = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${ts.getFullYear()}-${pad(ts.getMonth() + 1)}-${pad(ts.getDate())} ${pad(ts.getHours())}:${pad(ts.getMinutes())}`;
  ctx.fillText(`会商岗专用 · 生成时间 ${timeStr} · ${input.region}`, 46, 82);
  ctx.textAlign = 'right';
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillStyle = '#e0f2fe';
  ctx.fillText('SAT-CLOUD ANALYSIS', W - 44, 50);
  ctx.font = `13px ${FONT}`;
  ctx.fillStyle = '#93c5fd';
  ctx.fillText(`网格 ${input.gridW}×${input.gridH} · 采样 ${input.pxKm}km · 分块 ${input.blocks.length} 个`, W - 44, 78);
  ctx.textAlign = 'left';

  // 左侧主地图(4:3)
  const mapX = 40, mapY = 132, mapW = 1080, mapH = 810;
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.25)';
  ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  roundRect(ctx, mapX, mapY, mapW, mapH, 10);
  ctx.fillStyle = '#0b1220';
  ctx.fill();
  ctx.restore();
  drawReportMap(ctx, input, mapX, mapY, mapW, mapH);
  ctx.fillStyle = '#1e293b';
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillText('图1  亮温伪彩底图 · 云块分块轮廓与编号(颜色与右侧清单、三维描边、切面联动一致)', mapX + 2, mapY + mapH + 28);

  // 左下三维缩略图
  const tX = 40, tY = 992, tW = 300, tH = 158;
  if (input.threeCanvas) {
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.2)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
    roundRect(ctx, tX, tY, tW, tH, 8); ctx.fillStyle = '#0a1020'; ctx.fill();
    ctx.restore();
    ctx.save();
    roundRect(ctx, tX, tY, tW, tH, 8); ctx.clip();
    drawCover(ctx, input.threeCanvas, tX, tY, tW, tH);
    ctx.restore();
    roundRect(ctx, tX, tY, tW, tH, 8); ctx.strokeStyle = 'rgba(15,23,42,0.4)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(6,12,28,0.72)';
    roundRect(ctx, tX + 8, tY + tH - 28, 190, 22, 5); ctx.fill();
    ctx.fillStyle = '#e0f2fe'; ctx.font = `12px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText('图2 三维贴图云体(冷值高亮)', tX + 16, tY + tH - 13);
  }

  // 底部说明
  const noteX = 360, noteY = 996;
  ctx.fillStyle = '#475569';
  ctx.font = `13.5px ${FONT}`;
  const notes = [
    '色阶按通道亮温(K)分段映射, 低值冷云顶以深蓝-青冷色突出, 节点可拖动, 段间 smoothstep 平滑过渡。',
    `分块由亮温阈值 ${input.segment.btTh.toFixed(0)}K 与纹理特征阈值 ${input.segment.texTh.toFixed(2)} 联合圈定, 经连通域与冷核分水岭拆分。`,
    `纹理增强: 边缘提亮 ${input.enhance.edge} / 纹理密集提亮 ${input.enhance.tex}; 三维冷值区高亮阈值 ${input.coldThreshold.toFixed(0)}K。`,
    input.reg
      ? `投影配准: 控制点 ${input.reg.gcpCount} 个、检查点 ${input.reg.checkCount} 个, 残差 RMS ${input.reg.rmsPx.toFixed(2)}px(${input.reg.rmsKm.toFixed(2)}km), 最大 ${input.reg.maxKm.toFixed(2)}km, 梯度相关 NCC=${input.reg.ncc.toFixed(3)}。`
      : '投影配准: 按投影头信息同网格直接对齐。',
    '本图由卫星云图亮温伪彩与三维云体贴图合成系统导出, 供会商研判使用。',
  ];
  notes.forEach((n, i) => ctx.fillText(n, noteX, noteY + 16 + i * 27, W - noteX - 40));

  // 右侧信息卡
  const rX = 1144, rW = 496;
  let rY = 132;
  const card = (h: number) => {
    ctx.save();
    ctx.shadowColor = 'rgba(15,23,42,0.18)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
    roundRect(ctx, rX, rY, rW, h, 10); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();
    roundRect(ctx, rX, rY, rW, h, 10); ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1; ctx.stroke();
  };
  const cardTitle = (text: string) => {
    ctx.fillStyle = '#0b1f3a';
    ctx.font = `bold 17px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, rX + 18, rY + 30);
  };
  card(118);
  cardTitle('色阶说明(亮温 K → 伪彩)');
  drawLegendGradient(ctx, input.stops, rX + 20, rY + 52, rW - 40, 16);
  ctx.fillStyle = '#0369a1'; ctx.font = `12px ${FONT}`;
  ctx.fillText('◀ 低值(冷云顶)冷色突出        高值(暖地表)暗色 ▶', rX + 20, rY + 104);
  rY += 136;

  const regH = 124;
  card(regH);
  cardTitle('配准残差与处理参数');
  ctx.font = `13px ${FONT}`; ctx.fillStyle = '#334155';
  const regLines = input.reg ? [
    `配准残差 RMS: ${input.reg.rmsKm.toFixed(2)} km (${input.reg.rmsPx.toFixed(2)} px)`,
    `最大残差: ${input.reg.maxKm.toFixed(2)} km · 配准前 RMS: ${input.reg.beforeRmsPx.toFixed(1)} px`,
    `结构相关 NCC: ${input.reg.ncc.toFixed(3)} · 控制点 ${input.reg.gcpCount} / 检查点 ${input.reg.checkCount}`,
  ] : ['未提供控制点, 按投影头对齐'];
  regLines.forEach((l, i) => ctx.fillText(l, rX + 18, rY + 58 + i * 22));
  rY += regH + 16;

  // 分块清单卡
  const tableTop = rY;
  const rowH = 36;
  const shown = Math.min(input.blocks.length, 12);
  const moreCount = input.blocks.length - shown;
  const tableH = 88 + shown * rowH + (moreCount > 0 ? 26 : 0);
  card(tableH);
  cardTitle(`云体分块清单(${input.blocks.length})`);
  const colId = rX + 22, colT = rX + 96, colArea = rX + 238, colFit = rX + 356;
  ctx.fillStyle = '#64748b'; ctx.font = `bold 12px ${FONT}`;
  ctx.fillText('编号', colId, tableTop + 62);
  ctx.fillText('云顶最低温', colT, tableTop + 62);
  ctx.fillText('面积', colArea, tableTop + 62);
  ctx.fillText('贴合偏差', colFit, tableTop + 62);
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath(); ctx.moveTo(rX + 16, tableTop + 72); ctx.lineTo(rX + rW - 16, tableTop + 72); ctx.stroke();
  ctx.font = `13px ${FONT}`;
  input.blocks.slice(0, 12).forEach((b, i) => {
    const ry = tableTop + 102 + i * rowH;
    if (i % 2 === 1) { ctx.fillStyle = '#f1f5f9'; ctx.fillRect(rX + 8, ry - 18, rW - 16, rowH); }
    ctx.fillStyle = b.color;
    roundRect(ctx, colId - 2, ry - 13, 14, 14, 3); ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold 13px ${MONO}`;
    ctx.fillText(b.id, colId + 22, ry);
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`${b.minBt.toFixed(1)}K`, colT, ry);
    ctx.fillStyle = '#475569';
    ctx.fillText(`${(b.areaKm2 / 1000).toFixed(1)}×10³km²`, colArea, ry);
    ctx.fillText(`${(b.fitRmsM / 1000).toFixed(2)}km`, colFit, ry);
  });
  if (input.blocks.length > 12) {
    ctx.fillStyle = '#64748b'; ctx.font = `12px ${FONT}`;
    ctx.fillText(`其余 ${moreCount} 块见系统界面分块列表`, rX + 18, tableTop + tableH - 10);
  }

  // 页脚
  ctx.fillStyle = '#64748b';
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('卫星云图亮温伪彩与三维云体贴图合成系统 · 导出图含分块轮廓与色阶说明 · 供会商研判使用', W / 2, H - 14);
  ctx.textAlign = 'left';

  return canvas;
}
