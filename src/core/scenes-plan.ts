/**
 * 平面排布图场景（俯视 XY）：
 * 屏幕坐标映射 S(wx,wy) = [wy, -wx]（东壁 +Y 在右，墓道 -X 端在下）。
 * 这是最终交付的“券砖砌筑排布图”主图。
 */
import type { DrawItem, ViewScene, LayoutModel, HitBrick, WallId } from './types';
import {
  INK, INK_SOFT, MORTAR, BRICK_STROKE, WALL_STROKE, WALL_FILL, WALL_FILL_TOP,
  CUT_RED, JOINT_AMBER, OK_GREEN, BAD_RED, DIM_BLUE, AXIS_GRAY, ARC_TEAL,
  layerFill, line, poly, rect, circle, text, marker, dimension, makeScene, junctionBadge,
} from './scene-util';

type P2 = [number, number];
/** 世界 XY -> 平面设计坐标（y 向下） */
export function planS(wx: number, wy: number): P2 {
  return [wy, -wx];
}

const SIDE_NAME: Record<string, string> = { py: '东壁侧', ny: '西壁侧', px: '后壁（北）侧', nx: '墓道端（南）侧' };
const WALL_OF_SIDE: Record<string, WallId> = { py: 'east', ny: 'west', px: 'south', nx: 'north' };

export function buildPlanScene(model: LayoutModel, selectedId: string | null): ViewScene {
  const p = model.params;
  const items: DrawItem[] = [];
  const hits: HitBrick[] = [];
  const L = p.chamberLength;
  const W = p.chamberWidth;
  const wt = p.wallThickness;
  const ox = L / 2 + wt;
  const oy = W / 2 + wt;

  // —— 坐标轴 / 墓道方向 ——
  if (p.showAxes) {
    const axLen = ox + 0.9;
    line(items, planS(-axLen, 0)[0], planS(-axLen, 0)[1], planS(axLen, 0)[0], planS(axLen, 0)[1], {
      color: AXIS_GRAY, width: 0.005, dash: [0.12, 0.09],
    });
    line(items, planS(0, -oy - 0.7)[0], planS(0, -oy - 0.7)[1], planS(0, oy + 0.7)[0], planS(0, oy + 0.7)[1], {
      color: AXIS_GRAY, width: 0.005, dash: [0.12, 0.09],
    });
    text(items, 0, -ox - 0.55, 'X 沿墓道方向 →', { size: 0.11, color: INK_SOFT, anchor: 'middle' });
    text(items, oy + 0.55, 0.12, 'Y 东（+）', { size: 0.11, color: INK_SOFT, anchor: 'start' });
    text(items, -oy - 0.55, 0.12, '西（−）', { size: 0.11, color: INK_SOFT, anchor: 'end' });
  }

  // —— 墓道（自南壁 -X 向外）示意 ——
  const pasW = 0.95;
  const pasOut = L / 2 + wt + 2.6;
  const pasIn = L / 2 + wt - 0.02;
  const pw1 = planS(-pasIn, -pasW);
  const pw2 = planS(-pasOut, -pasW);
  const pw3 = planS(-pasOut, pasW);
  const pw4 = planS(-pasIn, pasW);
  poly(items, [pw1, pw2, pw3, pw4], { color: WALL_STROKE, width: 0.008, fill: '#eef2f6', close: true, opacity: 0.9 });
  // 墓道方向箭头（指向墓室 +X => 屏幕向上）
  const ay = planS(-(pasOut + 0.15), 0);
  const by = planS(-(pasIn + 0.5), 0);
  line(items, ay[0], ay[1], by[0], by[1], { color: ARC_TEAL, width: 0.012 });
  const ang = Math.atan2(by[1] - ay[1], by[0] - ay[0]);
  line(items, by[0], by[1], by[0] - Math.cos(ang - 0.4) * 0.16, by[1] - Math.sin(ang - 0.4) * 0.16, { color: ARC_TEAL, width: 0.012 });
  line(items, by[0], by[1], by[0] - Math.cos(ang + 0.4) * 0.16, by[1] - Math.sin(ang + 0.4) * 0.16, { color: ARC_TEAL, width: 0.012 });
  text(items, planS(-(pasOut - 0.5), 0)[0] + 0.0, planS(-(pasOut - 0.5), 0)[1] + 0.28, '墓道', { size: 0.15, color: ARC_TEAL, weight: 700 });

  // —— 四壁（墙带） ——
  const wallRect = (wx0: number, wy0: number, wx1: number, wy1: number, fill: string, stroke = WALL_STROKE, width = 0.008) => {
    const a = planS(wx0, wy0);
    const b = planS(wx1, wy1);
    const x = Math.min(a[0], b[0]);
    const y = Math.min(a[1], b[1]);
    rect(items, x, y, Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { fill, color: stroke, width });
  };
  // 东/西墙（沿 X，两端包角）
  wallRect(-ox, W / 2, ox, oy, WALL_FILL);
  wallRect(-ox, -oy, ox, -W / 2, WALL_FILL);
  // 南/北墙（沿 Y）
  wallRect(-L / 2, -oy, -L / 2 - wt, oy, WALL_FILL);
  wallRect(L / 2, -oy, L / 2 + wt, oy, WALL_FILL);
  // 墙内皮线（交圈基准）
  poly(items, [planS(-L / 2, -W / 2), planS(L / 2, -W / 2), planS(L / 2, W / 2), planS(-L / 2, W / 2)], {
    color: INK, width: 0.01, close: true,
  });
  text(items, planS(L / 2 + wt / 2, 0)[0], planS(L / 2 + wt / 2, 0)[1] - 0.02, '北壁', { size: 0.1, color: WALL_STROKE });
  text(items, planS(-L / 2 - wt / 2, 0)[0], planS(-L / 2 - wt / 2, 0)[1] + 0.02, '南壁·墓道端', { size: 0.1, color: WALL_STROKE });
  text(items, planS(0, W / 2 + wt / 2)[0] + 0.02, planS(0, W / 2 + wt / 2)[1], '东壁', { size: 0.1, color: WALL_STROKE, anchor: 'start' });
  text(items, planS(0, -W / 2 - wt / 2)[0] - 0.02, planS(0, -W / 2 - wt / 2)[1], '西壁', { size: 0.1, color: WALL_STROKE, anchor: 'end' });

  // —— 穹窿环砖 ——
  for (const b of model.domeBricks) {
    const pts = b.poly.map(([wx, wy]) => planS(wx, wy));
    const selected = b.id === selectedId;
    poly(items, pts, {
      close: true,
      fill: selected ? '#fbbf24' : layerFill(b.layer),
      color: selected ? '#b45309' : BRICK_STROKE,
      width: selected ? 0.014 : 0.0055,
      opacity: 1,
    });
    if (p.showJoints) {
      // 灰缝走向短线：在砖中心沿 jointAngle 画缝向示踪（跨砖宽方向）
      const c = planS(b.cx, b.cy);
      // 世界缝向角 -> 平面设计坐标角度（S 含 x/y 交换与 y 翻转）
      const ja = b.jointAngle;
      const dx = Math.cos(ja);
      const dy = Math.sin(ja);
      const sdx = dy; // S: screenX = worldY
      const sdy = -dx; // screenY = -worldX
      const jl = Math.max(0.05, b.wid * 0.9);
      line(items, c[0] - (sdx * jl) / 2, c[1] - (sdy * jl) / 2, c[0] + (sdx * jl) / 2, c[1] + (sdy * jl) / 2, {
        color: MORTAR, width: 0.0035, opacity: 0.8,
      });
    }
    if (p.showNumbers && b.no > 0) {
      const c = planS(b.cx, b.cy);
      text(items, c[0], c[1], String(b.no), { size: 0.085, color: '#5b4632', weight: 600 });
    }
    hits.push({
      id: b.id,
      no: b.no,
      poly: pts,
      label: `穹窿 ${b.no} 号 · 第 ${b.layer + 1} 层 · ${SIDE_NAME[b.side]}${b.corner ? ' · 角砖' : ''}`,
    });
  }

  // —— 交圈环 + 四壁对位徽标 ——
  const jRect = [planS(-L / 2, -W / 2), planS(L / 2, -W / 2), planS(L / 2, W / 2), planS(-L / 2, W / 2)];
  poly(items, jRect, { color: JOINT_AMBER, width: 0.014, dash: [0.14, 0.08], close: true, opacity: 0.95 });
  text(items, W / 2 + 0.12, -L / 2 - 0.16, '交圈环：穹窿起券圈与四壁墙顶接茬', {
    size: 0.125, color: JOINT_AMBER, weight: 800, anchor: 'start',
  });
  const sideMid: Record<WallId, P2> = {
    east: planS(0, W / 2),
    west: planS(0, -W / 2),
    south: planS(-L / 2, 0),
    north: planS(L / 2, 0),
  };
  const badges: ViewScene['badges'] = [];
  (Object.keys(sideMid) as WallId[]).forEach((wid) => {
    const j = model.junctions[wid];
    const [x, y] = sideMid[wid];
    marker(items, x, y, 0.11, { color: j.aligned ? OK_GREEN : BAD_RED, shape: 'diamond', width: 0.01 });
    const out: P2 =
      wid === 'east' ? [x + 0.72, y - 0.42]
      : wid === 'west' ? [x - 0.72, y - 0.42]
      : wid === 'south' ? [x, y + 0.5]
      : [x, y - 0.5];
    const badge = junctionBadge(model, wid);
    text(items, out[0], out[1], `${j.name} ${j.aligned ? '✓' : '✗'} Δ${j.maxDeviationMm}mm`, {
      size: 0.115,
      color: j.aligned ? OK_GREEN : BAD_RED,
      weight: 700,
      anchor: wid === 'east' ? 'start' : wid === 'west' ? 'end' : 'middle',
    });
    badges.push({ x: out[0], y: out[1], text: badge.text, tone: badge.tone });
  });

  // 东壁交圈缝位 tick 对比（右边缘）
  drawJunctionTicksPlan(items, model, 'east');

  // —— 剖切位置线（可拖动） ——
  let cutHandle: ViewScene['cutHandle'];
  if (p.showCutPlane) {
    const cy0 = -ox - 0.5;
    const cy1 = ox + 0.5;
    const hx = p.cutY;
    line(items, hx, cy0, hx, cy1, { color: CUT_RED, width: 0.014, dash: [0.18, 0.1], opacity: 0.95 });
    // 端部短线
    line(items, hx - 0.18, cy0, hx + 0.18, cy0, { color: CUT_RED, width: 0.012 });
    line(items, hx - 0.18, cy1, hx + 0.18, cy1, { color: CUT_RED, width: 0.012 });
    const hy = 0; // 手柄在 X=0 处（屏幕 y=0）
    circle(items, hx, hy, 0.13, { fill: CUT_RED, color: '#fff', width: 0.02 });
    circle(items, hx, hy, 0.05, { fill: '#fff', color: CUT_RED, width: 0.006 });
    text(items, hx + 0.22, hy - 0.28, `剖切 y=${p.cutY >= 0 ? '+' : ''}${p.cutY.toFixed(2)}m（沿墓道方向，可拖动）`, {
      size: 0.12, color: CUT_RED, weight: 700, anchor: 'start',
    });
    cutHandle = { x: hx, y: hy, r: 0.22 };
  }

  // —— 尺寸标注 ——
  if (p.showDims) {
    // 墓室净宽 W（屏幕水平，下方）
    dimension(items, [ -W / 2, ox + 0.55 ], [ W / 2, ox + 0.55 ], 0.0, `墓室净宽 W = ${W.toFixed(2)} m（东西向）`);
    // 墓室净长 L（屏幕竖直，左侧）
    dimension(items, [ -oy - 0.6, -L / 2 ], [ -oy - 0.6, L / 2 ], 0.0, `墓室净长 L = ${L.toFixed(2)} m（沿墓道）`);
    // 砖模数小注
    text(items, -oy - 0.6, -ox - 0.55,
      `砖 ${(p.brickLen * 1000).toFixed(0)}×${(p.brickWid * 1000).toFixed(0)}×${(p.brickThick * 1000).toFixed(0)} mm　灰缝 ${(p.mortar * 1000).toFixed(0)} mm　R=${p.domeRadius.toFixed(2)} m　${model.stats.layerCount} 层`,
      { size: 0.115, color: INK_SOFT, anchor: 'start', weight: 600 });
  }

  const subtitle = `平面排布图 · ${model.stats.domeBrickCount} 块穹窿券砖 / ${model.stats.layerCount} 层 · 剖切 y=${p.cutY.toFixed(2)} m`;
  return makeScene('plan', '穹窿顶券砖砌筑排布图（平面）', subtitle, items, hits, { cutHandle, badges });
}

/** 平面上东壁交圈处墙顶缝（蓝）与底圈缝（琥珀）对位 tick */
function drawJunctionTicksPlan(items: DrawItem[], model: LayoutModel, wid: WallId): void {
  const j = model.junctions[wid];
  const p = model.params;
  if (wid !== 'east') return;
  const yEdge = p.chamberWidth / 2;
  // 墙顶缝（世界 x）-> 屏幕点 [yEdge 外侧? , -x]；画在东壁墙带内
  for (const wx of j.wallJointUs) {
    const s = planS(wx, yEdge + p.wallThickness * 0.5);
    line(items, s[0] - 0.05, s[1] - 0.12, s[0] + 0.05, s[1] + 0.12, { color: DIM_BLUE, width: 0.008 });
  }
  for (const wx of j.domeJointUs) {
    const s = planS(wx, yEdge - 0.02);
    line(items, s[0] - 0.04, s[1] - 0.1, s[0] + 0.04, s[1] + 0.1, { color: JOINT_AMBER, width: 0.008 });
  }
}
