// 布局引擎：按弦长/音阶重算自动点，并与用户手工锁定点合并（锁定点不被覆盖）
import type { MarkerPoint, ProjectState, Vec } from './types';
import { buildScaleSteps, markerLabel, positionDistance } from './music';
import { add, dist, scale, sub, unit } from './geometry';

export interface Descriptor {
  id: string;
  slotKey: string;
  group: MarkerPoint['group'];
  label: string;
  canonical: Vec;
  semitones?: number;
  gap?: number;
  holeRole?: string;
  radius?: number;
}

export interface AxisInfo {
  nut: Vec;
  bridge: Vec;
  axis: Vec; // 单位向量，nut -> bridge
  perp: Vec; // 法向
  length: number;
}

export function axisInfo(state: ProjectState): AxisInfo {
  const axis = unit(sub(state.bridge, state.nut));
  return {
    nut: state.nut,
    bridge: state.bridge,
    axis,
    perp: { x: -axis.y, y: axis.x },
    length: dist(state.nut, state.bridge),
  };
}

/** 弦位/音位标记的自动计算结果（沿两个弦枕定位点定义的弦轴） */
export function stringDescriptors(state: ProjectState): Descriptor[] {
  const ax = axisInfo(state);
  const steps = buildScaleSteps(state.music);
  const descs: Descriptor[] = [];
  let prev = ax.nut;
  steps.forEach((step, i) => {
    const d = positionDistance(step.semitones, ax.length, state.music.temperament);
    const canonical = add(ax.nut, scale(ax.axis, d));
    descs.push({
      id: `pos-${i + 1}`,
      slotKey: `pos-${i + 1}`,
      group: 'string-positions',
      label: markerLabel(step, state.music, i),
      canonical,
      semitones: step.semitones,
      gap: dist(canonical, prev),
    });
    prev = canonical;
  });
  return descs;
}

/** 音孔自动排布：按共鸣箱比例 + 可调相对间距，可选对齐到某音阶标记 */
export function holeDescriptors(state: ProjectState, stringDescs: Descriptor[]): Descriptor[] {
  const spec = state.spec;
  const m = state.music;
  const body = spec.body;
  const yAxial = body.uStart + m.holeAxialRatio * body.length;
  const spread = Math.max(1, m.holeLateralRatio * (body.width / 2));
  const sp = Math.max(0.2, m.holeSpacing);
  const radius = Math.max(2, m.holeRadiusRatio * body.width);

  // 音阶关系：锚点纵向位置取所对齐音位的标准位置（图纸纵轴投影）
  let anchorY = yAxial;
  let alignLabel: string | null = null;
  if (m.holeAlignMarkerKey) {
    const aligned = stringDescs.find((d) => d.slotKey === m.holeAlignMarkerKey);
    if (aligned) {
      anchorY = aligned.canonical.y;
      alignLabel = aligned.label;
    }
  }
  const anchor: Vec = { x: 0, y: anchorY };
  const mk = (idx: number, label: string, pos: Vec, role: string): Descriptor => ({
    id: `hole-${idx}`,
    slotKey: `hole-${idx}`,
    group: 'sound-holes',
    label,
    canonical: pos,
    radius,
    holeRole: role + (alignLabel ? `·对齐${alignLabel}` : ''),
  });

  switch (m.holePattern) {
    case 'single':
      return [mk(0, '音孔', anchor, '主孔')];
    case 'sym-pair':
      return [
        mk(0, '音孔 L', { x: anchor.x - spread * sp, y: anchor.y }, '左孔'),
        mk(1, '音孔 R', { x: anchor.x + spread * sp, y: anchor.y }, '右孔'),
      ];
    case 'three':
      return [
        mk(0, '音孔 左', { x: anchor.x - spread * sp, y: anchor.y }, '侧孔左'),
        mk(1, '音孔 中', { x: anchor.x, y: anchor.y - spread * 0.28 * sp }, '中孔'),
        mk(2, '音孔 右', { x: anchor.x + spread * sp, y: anchor.y }, '侧孔右'),
      ];
    case 'five':
      return [
        mk(0, '主音孔', anchor, '主孔'),
        mk(1, '音孔 左上', { x: anchor.x - spread * sp, y: anchor.y - spread * 0.8 * sp }, '围孔'),
        mk(2, '音孔 右上', { x: anchor.x + spread * sp, y: anchor.y - spread * 0.8 * sp }, '围孔'),
        mk(3, '音孔 左下', { x: anchor.x - spread * sp, y: anchor.y + spread * 0.8 * sp }, '围孔'),
        mk(4, '音孔 右下', { x: anchor.x + spread * sp, y: anchor.y + spread * 0.8 * sp }, '围孔'),
      ];
  }
}

/** 合并旧点与新自动描述：锁定点保留当前 pos（含虚影），未锁定点回到新计算值 */
function mergePoints(existing: MarkerPoint[], desired: Descriptor[]): MarkerPoint[] {
  const byId = new Map(existing.map((p) => [p.id, p]));
  const kept = new Set<string>();
  const out: MarkerPoint[] = [];

  for (const d of desired) {
    const old = byId.get(d.id);
    if (old) {
      kept.add(d.id);
      if (old.locked) {
        // 手工锁定：位置不被重算覆盖；仅刷新语义/标准值
        out.push({
          ...old,
          label: d.label,
          canonical: d.canonical,
          semitones: d.semitones,
          gap: d.gap ?? old.gap,
          holeRole: d.holeRole ?? old.holeRole,
          radius: d.radius ?? old.radius,
          group: d.group,
          slotKey: d.slotKey,
        });
      } else {
        out.push({
          ...old,
          label: d.label,
          pos: d.canonical,
          canonical: d.canonical,
          ghost: null,
          locked: false,
          semitones: d.semitones,
          gap: d.gap,
          holeRole: d.holeRole,
          radius: d.radius,
          group: d.group,
          slotKey: d.slotKey,
        });
      }
    } else {
      out.push({
        id: d.id,
        slotKey: d.slotKey,
        group: d.group,
        label: d.label,
        pos: d.canonical,
        canonical: d.canonical,
        ghost: null,
        locked: false,
        draggable: true,
        semitones: d.semitones,
        gap: d.gap,
        holeRole: d.holeRole,
        radius: d.radius,
      });
    }
  }

  // 布局槽位消失后，仅保留仍被手工锁定的孤立点（用户校正成果）
  for (const p of existing) {
    if (!kept.has(p.id) && p.locked) out.push(p);
  }
  return out;
}

/** 全量重算排布点（弦位 + 音孔一次性合并，锁定点保留当前 pos/虚影） */
export function recomputePoints(state: ProjectState): MarkerPoint[] {
  const strDescs = stringDescriptors(state);
  const holeDescs = holeDescriptors(state, strDescs);
  // 两类描述符 id 前缀不同（pos-* / hole-*），一次性合并避免互相裁剪
  return mergePoints(state.points, [...strDescs, ...holeDescs]);
}

export interface GapRow {
  key: string;
  label: string;
  /** 与上一个音位（或弦枕）当前实际位置的间距 mm */
  gapMm: number;
  /** 自动标准间距 mm */
  canonicalGapMm: number;
  /** 相对最大间距的比例（柱状图） */
  ratio: number;
}

/** 均匀性检查：按弦位序号计算相邻标记当前位置间距 */
export function positionGapRows(state: ProjectState): GapRow[] {
  const ax = axisInfo(state);
  const posPoints = state.points
    .filter((p) => p.group === 'string-positions' && /^pos-\d+$/.test(p.slotKey))
    .sort((a, b) => Number(a.slotKey.split('-')[1]) - Number(b.slotKey.split('-')[1]));
  const rows: GapRow[] = [];
  let prevActual = ax.nut;
  let prevCanonical = ax.nut;
  const raw: { gap: number; cgap: number; p: MarkerPoint }[] = [];
  for (const p of posPoints) {
    const gap = dist(p.pos, prevActual);
    const cgap = dist(p.canonical, prevCanonical);
    raw.push({ gap, cgap, p });
    prevActual = p.pos;
    prevCanonical = p.canonical;
  }
  const maxGap = Math.max(1, ...raw.map((r) => r.gap));
  for (const r of raw) {
    rows.push({
      key: r.p.id,
      label: r.p.label,
      gapMm: r.gap,
      canonicalGapMm: r.cgap,
      ratio: r.gap / maxGap,
    });
  }
  return rows;
}

/** 锁定点数量统计 */
export function lockedCount(state: ProjectState): number {
  return state.points.filter((p) => p.locked).length;
}
