export const CATEGORY_META = {
  tent: { key: 'tent', label: '帐篷', glyph: 'tent', colorVar: '--cat-tent', softVar: '--cat-tent-soft' },
  sleep: { key: 'sleep', label: '睡袋', glyph: 'sleep', colorVar: '--cat-sleep', softVar: '--cat-sleep-soft' },
  tarp: { key: 'tarp', label: '天幕', glyph: 'tarp', colorVar: '--cat-tarp', softVar: '--cat-tarp-soft' },
  stove: { key: 'stove', label: '炉具', glyph: 'stove', colorVar: '--cat-stove', softVar: '--cat-stove-soft' },
};

export const SEASON_OPTIONS = [
  { value: '3', label: '三季（春·夏·秋）', temp: '0℃ 以上' },
  { value: '4', label: '四季（含初冬）', temp: '-10℃ 左右' },
  { value: 'winter', label: '严寒季（冬季/高海拔）', temp: '-15℃ 以下' },
];

export const STATUS_META = {
  draft: { label: '草稿', type: 'info', tone: 'info' },
  pending: { label: '待审核', type: 'warning', tone: 'warning' },
  approved: { label: '已通过', type: 'success', tone: 'success' },
  returned: { label: '已退回·待改版', type: 'danger', tone: 'danger' },
};

export function categoryLabel(cat) {
  return CATEGORY_META[cat]?.label || cat;
}

export function seasonLabel(v) {
  return SEASON_OPTIONS.find((s) => s.value === String(v))?.label || String(v);
}

export function fmtG(g) {
  const n = Number(g) || 0;
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 2)} kg`;
  return `${n} g`;
}

export function fmtGPrecise(g) {
  return `${(Number(g) || 0).toLocaleString('zh-CN')} g`;
}

export function fmtMoney(n) {
  return `¥${(Number(n) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function fmtMoneyCompact(n) {
  const v = Number(n) || 0;
  if (v >= 10000) return `¥${(v / 10000).toFixed(1)}万`;
  return fmtMoney(v);
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function timeAgo(iso) {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 1) return `${Math.max(1, Math.floor(diff / 60000))} 分钟前`;
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  return `${d} 天前`;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}
