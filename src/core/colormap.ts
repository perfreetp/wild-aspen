// 分段色阶: 节点可拖动(改温度位置), 段内 smoothstep 平滑过渡, 低亮温(云顶)用冷色突出。
import type { ColorStop } from './types';
import { clamp, smoothstep } from './rng';

export const DEFAULT_STOPS: ColorStop[] = [
  { id: 's1', t: 190, color: '#0a1240' }, // 极冷云顶: 深藏蓝
  { id: 's2', t: 202, color: '#103a8c' },
  { id: 's3', t: 214, color: '#1565c0' },
  { id: 's4', t: 224, color: '#1e9fe0' },
  { id: 's5', t: 232, color: '#22d3ee' }, // 青(冷云顶主体, 最突出)
  { id: 's6', t: 240, color: '#2dd4bf' }, // 青绿
  { id: 's7', t: 248, color: '#a3e635' }, // 黄绿(云缘)
  { id: 's8', t: 256, color: '#facc15' }, // 黄
  { id: 's9', t: 266, color: '#fb923c' }, // 橙
  { id: 's10', t: 278, color: '#dc2626' }, // 红(偏暖云/暖区)
  { id: 's11', t: 290, color: '#7f1d1d' }, // 暖地表: 暗红
  { id: 's12', t: 302, color: '#2a0a0a' }, // 高温背景: 近黑褐, 让冷色云体跳出来
];

export const COLORMAP_PRESETS: { id: string; name: string; stops: ColorStop[] }[] = [
  { id: 'cold', name: '冷色突出(默认)', stops: DEFAULT_STOPS },
  {
    id: 'thermal', name: '热力红蓝', stops: [
      { id: 't1', t: 190, color: '#1e3a8a' },
      { id: 't2', t: 215, color: '#2563eb' },
      { id: 't3', t: 235, color: '#06b6d4' },
      { id: 't4', t: 255, color: '#fde047' },
      { id: 't5', t: 275, color: '#f97316' },
      { id: 't6', t: 288, color: '#b91c1c' },
      { id: 't7', t: 302, color: '#2b0a0a' },
    ],
  },
  {
    id: 'irclass', name: '红外增强(冷白)', stops: [
      { id: 'i1', t: 190, color: '#111827' },
      { id: 'i2', t: 205, color: '#1d4ed8' },
      { id: 'i3', t: 220, color: '#0ea5e9' },
      { id: 'i4', t: 232, color: '#e0f2fe' },
      { id: 'i5', t: 244, color: '#ffffff' },
      { id: 'i6', t: 260, color: '#fca5a5' },
      { id: 'i7', t: 280, color: '#dc2626' },
      { id: 'i8', t: 302, color: '#450a0a' },
    ],
  },
];

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** 节点排序后的温度范围 */
export function stopRange(stops: ColorStop[]): [number, number] {
  const ts = stops.map((s) => s.t);
  return [Math.min(...ts), Math.max(...ts)];
}

/**
 * 温度 -> RGB。段内用 smoothstep 做缓动, 使分段边界两侧斜率连续、过渡平滑。
 * 节点外按端点色钳制。
 */
export function mapTempToColor(t: number, stops: ColorStop[], out?: [number, number, number]): [number, number, number] {
  const sorted = [...stops].sort((a, b) => a.t - b.t);
  const first = sorted[0], last = sorted[sorted.length - 1];
  const result: [number, number, number] = out || [0, 0, 0];
  if (t <= first.t) {
    const c = hexToRgb(first.color); result[0] = c[0]; result[1] = c[1]; result[2] = c[2]; return result;
  }
  if (t >= last.t) {
    const c = hexToRgb(last.color); result[0] = c[0]; result[1] = c[1]; result[2] = c[2]; return result;
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i], b = sorted[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = smoothstep(a.t, b.t, t);
      const ca = hexToRgb(a.color), cb = hexToRgb(b.color);
      result[0] = ca[0] + (cb[0] - ca[0]) * f;
      result[1] = ca[1] + (cb[1] - ca[1]) * f;
      result[2] = ca[2] + (cb[2] - ca[2]) * f;
      return result;
    }
  }
  const c = hexToRgb(last.color); result[0] = c[0]; result[1] = c[1]; result[2] = c[2];
  return result;
}

/** 构建 1024 级 LUT(RGBA) */
export function buildLut(stops: ColorStop[], lutSize = 1024): Uint8ClampedArray {
  const [tMin, tMax] = stopRange(stops);
  const lut = new Uint8ClampedArray(lutSize * 4);
  const rgb: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < lutSize; i++) {
    const t = tMin + (i / (lutSize - 1)) * (tMax - tMin);
    mapTempToColor(t, stops, rgb);
    lut[i * 4] = rgb[0];
    lut[i * 4 + 1] = rgb[1];
    lut[i * 4 + 2] = rgb[2];
    lut[i * 4 + 3] = 255;
  }
  return lut;
}

/** 把亮温网格渲染成伪彩画布(原始网格分辨率) */
export function renderPseudoCanvas(bt: Float32Array, w: number, h: number, stops: ColorStop[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const lut = buildLut(stops);
  const [tMin, tMax] = stopRange(stops);
  const span = tMax - tMin || 1;
  for (let i = 0; i < bt.length; i++) {
    let li = Math.round(((bt[i] - tMin) / span) * 1023);
    li = li < 0 ? 0 : li > 1023 ? 1023 : li;
    img.data[i * 4] = lut[li * 4];
    img.data[i * 4 + 1] = lut[li * 4 + 1];
    img.data[i * 4 + 2] = lut[li * 4 + 2];
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** 生成色阶条 CSS 渐变(供编辑器/图例使用, 节点位置按温度比例) */
export function gradientCss(stops: ColorStop[], height = 18): string {
  const sorted = [...stops].sort((a, b) => a.t - b.t);
  const [tMin, tMax] = stopRange(stops);
  const span = tMax - tMin || 1;
  // 用足够密的采样点模拟 smoothstep 过渡, 避免 CSS 线性插值与画布不一致
  const parts: string[] = [];
  const N = 64;
  for (let i = 0; i <= N; i++) {
    const t = tMin + (i / N) * span;
    const [r, g, b] = mapTempToColor(t, sorted);
    parts.push(`${rgbToHex(r, g, b)} ${((i / N) * 100).toFixed(2)}%`);
  }
  return `linear-gradient(90deg, ${parts.join(',')})`;
}
