import { ARTIFACTS, MURALS, TOMB } from '../data/excavation';
import { store } from '../state/store';

/**
 * 生成原位布置图版(SVG 平面图):墓室平面 + 墓道 + 器物 footprint(按方位角旋转)
 * + 编号标注 + 北向箭头 + 比例尺。北朝上。
 */
export function buildPlateSvg(): string {
  const s = store.state;
  const { width: W, length: L, wallThickness: T, passage: P, pitMargin: M } = TOMB;
  const hw = W / 2, hl = L / 2;
  const scale = 110;                       // px / m
  const margin = 70;
  const svgW = (W + 2 * T + 2 * M) * scale + margin * 2 + 220;  // 右侧留标注栏
  const svgH = (L + 2 * T + 2 * M + P.length) * scale + margin * 2;

  // 世界 → 图面:X 向右(东),Z 向下(南),北朝上
  const X = (x: number) => margin + (x + hw + T + M) * scale;
  const Y = (z: number) => margin + (z + hl + T + M) * scale;

  const parts: string[] = [];
  parts.push(`<rect width="100%" height="100%" fill="#faf8f2"/>`);

  // 墓圹开口线
  parts.push(`<rect x="${X(-hw - T - M)}" y="${Y(-hl - T - M)}" width="${(W + 2 * T + 2 * M) * scale}" height="${(L + 2 * T + 2 * M) * scale}" fill="none" stroke="#8a6d3b" stroke-width="1.5" stroke-dasharray="7 5"/>`);
  parts.push(`<text x="${X(-hw - T - M) + 4}" y="${Y(-hl - T - M) + 14}" font-size="11" fill="#8a6d3b">墓圹开口线</text>`);

  // 墓道
  parts.push(`<rect x="${X(-P.width / 2)}" y="${Y(hl)}" width="${P.width * scale}" height="${P.length * scale}" fill="#e8e0d0" stroke="#5a5148" stroke-width="1.5"/>`);
  parts.push(`<text x="${X(0)}" y="${Y(hl + P.length / 2)}" font-size="11" fill="#5a5148" text-anchor="middle" transform="rotate(90 ${X(0)} ${Y(hl + P.length / 2)})">墓 道</text>`);

  // 墓室(壁厚以实心填充表示)
  parts.push(`<rect x="${X(-hw - T)}" y="${Y(-hl - T)}" width="${(W + 2 * T) * scale}" height="${(L + 2 * T) * scale}" fill="#c9bfae" stroke="#4a4238" stroke-width="2"/>`);
  parts.push(`<rect x="${X(-hw)}" y="${Y(-hl)}" width="${W * scale}" height="${L * scale}" fill="#f2ede2" stroke="#4a4238" stroke-width="1"/>`);
  // 墓道开口处打通南壁
  parts.push(`<rect x="${X(-P.width / 2)}" y="${Y(hl)}" width="${P.width * scale}" height="${T * scale}" fill="#f2ede2" stroke="none"/>`);

  // 穹窿顶范围(虚线)
  parts.push(`<rect x="${X(-hw)}" y="${Y(-hl)}" width="${W * scale}" height="${L * scale}" fill="none" stroke="#9b8f7a" stroke-width="1" stroke-dasharray="3 4"/>`);
  parts.push(`<text x="${X(-hw) + 4}" y="${Y(-hl) + 13}" font-size="10" fill="#9b8f7a">穹窿顶投影(矢高 ${TOMB.vaultRise} m)</text>`);

  // 壁画区域
  for (const m of MURALS) {
    const y0 = Y(m.wall === 'north' ? -hl : m.along[0]);
    const y1 = Y(m.wall === 'north' ? -hl : m.along[1]);
    let rect = '';
    if (m.wall === 'east') rect = `<rect x="${X(hw) - 6}" y="${y0}" width="6" height="${y1 - y0}"/>`;
    else if (m.wall === 'west') rect = `<rect x="${X(-hw)}" y="${y0}" width="6" height="${y1 - y0}"/>`;
    else rect = `<rect x="${X(m.along[0])}" y="${Y(-hl)}" width="${(m.along[1] - m.along[0]) * scale}" height="6"/>`;
    const color = `#${m.color.toString(16).padStart(6, '0')}`;
    parts.push(`<g fill="${color}" fill-opacity="0.7">${rect}</g>`);
  }

  // 器物 footprint(绕中心按方位角旋转;图上北为 0°,顺时针)
  const placed = ARTIFACTS.filter(r => s.artifacts[r.id].placed);
  for (const r of placed) {
    const a = s.artifacts[r.id];
    const cx = X(a.x), cy = Y(a.z);
    const wpx = r.dims.w * scale, dpx = r.dims.d * scale;
    parts.push(`<g transform="translate(${cx} ${cy}) rotate(${a.azimuth})">`
      + `<rect x="${-wpx / 2}" y="${-dpx / 2}" width="${wpx}" height="${dpx}" fill="#7a5c3e" fill-opacity="0.75" stroke="#3d2f1f" stroke-width="1.2"/>`
      + `<line x1="0" y1="0" x2="0" y2="${-dpx / 2 - 6}" stroke="#b03030" stroke-width="1.4"/>`  // 朝向针
      + `</g>`);
    // 编号标注(引出线)
    const lx = cx + 16, ly = cy - 12;
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${lx}" y2="${ly}" stroke="#666" stroke-width="0.7"/>`);
    parts.push(`<text x="${lx + 2}" y="${ly}" font-size="11" font-weight="bold" fill="#222">${r.shortId}</text>`);
  }

  // 北向箭头
  const nx = svgW - 180, ny = margin + 10;
  parts.push(`<g transform="translate(${nx} ${ny})"><line x1="0" y1="34" x2="0" y2="6" stroke="#222" stroke-width="2"/><polygon points="0,0 -5,10 5,10" fill="#222"/><text x="0" y="48" font-size="12" text-anchor="middle" fill="#222">北</text></g>`);

  // 比例尺(1 m)
  const sy = svgH - margin + 24;
  parts.push(`<g transform="translate(${margin} ${sy})"><rect x="0" y="-6" width="${scale}" height="6" fill="#222"/><rect x="${scale / 2}" y="-6" width="${scale / 2}" height="6" fill="#faf8f2" stroke="#222" stroke-width="0.5"/><text x="0" y="14" font-size="10" fill="#222">0</text><text x="${scale}" y="14" font-size="10" text-anchor="end" fill="#222">1 m</text></g>`);

  // 标题与坐标标注栏
  parts.push(`<text x="${margin}" y="${margin - 30}" font-size="17" font-weight="bold" fill="#222">M1 墓室随葬品原位布置图</text>`);
  parts.push(`<text x="${margin}" y="${margin - 12}" font-size="11" fill="#555">墓室净尺寸 ${TOMB.width.toFixed(2)} × ${TOMB.length.toFixed(2)} m,壁高 ${TOMB.wallHeight.toFixed(2)} m,穹窿顶矢高 ${TOMB.vaultRise.toFixed(2)} m(抛物线拟合);坐标原点为墓室中心,X 向东,Z 向南</text>`);

  const tx = svgW - 200;
  let ty = margin + 60;
  parts.push(`<text x="${tx}" y="${ty - 16}" font-size="12" font-weight="bold" fill="#222">出土坐标 / 方位角</text>`);
  for (const r of placed) {
    const a = s.artifacts[r.id];
    parts.push(`<text x="${tx}" y="${ty}" font-size="10.5" fill="#333">${r.shortId} ${r.name}  X ${a.x.toFixed(2)}  Z ${a.z.toFixed(2)}  ${a.azimuth.toFixed(1)}°</text>`);
    ty += 15;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" font-family="sans-serif">${parts.join('')}</svg>`;
}

export function downloadPlate() {
  const svg = buildPlateSvg();
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'M1-原位布置图版.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
