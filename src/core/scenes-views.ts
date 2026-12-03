/**
 * 剖面 / 正立面 / 四壁 三个视图的场景构建器。
 * 剖面 S(x,z)=[x,-z]；立面 S(y,z)=[y,-z]；墙面 S(u,z)=[u,-z]（均 y 向下）。
 */
import type { DrawItem, ViewScene, LayoutModel, HitBrick, WallId } from './types';
import { DOOR } from './generate';
import {
  INK, INK_SOFT, MORTAR, BRICK_STROKE, WALL_STROKE, WALL_FILL, WALL_FILL_TOP,
  CUT_RED, JOINT_AMBER, OK_GREEN, BAD_RED, DIM_BLUE, AXIS_GRAY, ARC_TEAL,
  layerFill, line, poly, rect, circle, text, marker, dimension, makeScene, junctionBadge, worstJunctionPair,
} from './scene-util';

const SIDE_LABEL: Record<string, string> = { py: '东壁侧券砖', ny: '西壁侧券砖', px: '后壁（北）侧券砖', nx: '墓道端（南）侧券砖' };

function addBrickHits(hits: HitBrick[], id: string, no: number, pts: Array<[number, number]>, label: string): void {
  hits.push({ id, no, poly: pts, label });
}

/* ============================== 剖面图 ============================== */

export function buildSectionScene(model: LayoutModel, selectedId: string | null): ViewScene {
  const p = model.params;
  const sec = model.section;
  const items: DrawItem[] = [];
  const hits: HitBrick[] = [];
  const L = p.chamberLength;
  const h0 = p.springHeight;
  const R = p.domeRadius;
  const cz = model.profile.centerZX;
  const zTop = h0 + model.profile.riseX;
  const xExt = L / 2 + p.wallThickness + 1.0;

  // 地坪
  line(items, -xExt, 0, xExt, 0, { color: INK, width: 0.014 });
  for (let x = -xExt; x < xExt; x += 0.22) {
    line(items, x, 0, x - 0.12, 0.14, { color: AXIS_GRAY, width: 0.004 });
  }
  // 起券线（墙顶）
  line(items, -L / 2 - p.wallThickness, -h0, -L / 2, -h0, { color: WALL_STROKE, width: 0.012 });
  line(items, L / 2, -h0, L / 2 + p.wallThickness, -h0, { color: WALL_STROKE, width: 0.012 });
  text(items, -L / 2 - p.wallThickness - 0.05, -h0 - 0.12, '起券线', { size: 0.1, color: WALL_STROKE, anchor: 'end' });

  // 设计券弧（全站仪曲率 R）
  poly(items, sec.designArcXZ.map(([x, z]) => [x, -z] as [number, number]), {
    color: ARC_TEAL, width: 0.012,
  });
  // 圆心与半径标注
  circle(items, 0, -cz, 0.055, { fill: ARC_TEAL, color: ARC_TEAL });
  line(items, -0.12, -cz, 0.12, -cz, { color: ARC_TEAL, width: 0.005 });
  line(items, 0, -cz - 0.12, 0, -cz + 0.12, { color: ARC_TEAL, width: 0.005 });
  const phiR = 0.6;
  const rp: [number, number] = [R * Math.sin(phiR), cz + R * Math.cos(phiR)];
  line(items, 0, -cz, rp[0], -rp[1], { color: ARC_TEAL, width: 0.007, dash: [0.09, 0.07] });
  text(items, rp[0] / 2 + 0.12, -(cz + rp[1]) / 2 - 0.1, `R=${R.toFixed(2)} m`, { size: 0.12, color: ARC_TEAL, weight: 700, anchor: 'start' });

  // 切面截砖
  for (const cb of sec.cutBricks) {
    const pts = cb.polyXZ.map(([x, z]) => [x, -z] as [number, number]);
    const selected = cb.brickId === selectedId;
    poly(items, pts, {
      close: true,
      fill: cb.kind === 'joint' ? '#b8bec8' : layerFill(cb.layer),
      color: selected ? '#b45309' : cb.kind === 'joint' ? '#6b7280' : BRICK_STROKE,
      width: selected ? 0.016 : 0.0065,
    });
    for (const seg of cb.jointSegments) {
      line(items, seg.x1, -seg.z1, seg.x2, -seg.z2, { color: MORTAR, width: 0.0045 });
    }
    if (p.showNumbers && cb.no > 0) {
      text(items, cb.x, -cb.z, String(cb.no), { size: 0.08, color: '#5b4632', weight: 600 });
    }
    addBrickHits(hits, cb.brickId, cb.no, pts,
      `${SIDE_LABEL[cb.side]} · 第 ${cb.layer + 1} 层 · ${cb.kind === 'joint' ? '切口正对灰缝' : '切面截砖'}`);
  }

  // 切到东/西壁时，叠加该壁整面砌法与交圈对位
  let wallBadge: ViewScene['badges'] = [];
  if (sec.atEastWall || sec.atWestWall) {
    const wid: WallId = sec.atEastWall ? 'east' : 'west';
    const wall = model.walls[wid];
    const j = model.junctions[wid];
    for (const wb of wall.bricks) {
      const [uA, z0, uB, z1] = wb.rect;
      const sx = -L / 2 + uA;
      rect(items, sx, -z1, uB - uA, z1 - z0, {
        fill: wb.topCourse ? WALL_FILL_TOP : WALL_FILL,
        color: WALL_STROKE,
        width: wb.topCourse ? 0.011 : 0.0045,
      });
      const pts: Array<[number, number]> = [[sx, -z1], [sx + (uB - uA), -z1], [sx + (uB - uA), -z0], [sx, -z0]];
      addBrickHits(hits, wb.id, 0, pts, `${wall.name} 第 ${wb.course + 1} 皮 · 第 ${wb.indexInCourse + 1} 块`);
    }
    // 交圈缝位对比（墙顶蓝 / 穹窿底圈琥珀）+ 最大偏差标注
    const lane = -h0 - 0.46;
    for (const wx of j.wallJointUs) {
      line(items, wx, -h0 + 0.06, wx, -h0 - 0.16, { color: DIM_BLUE, width: 0.008 });
    }
    for (const wx of j.domeJointUs) {
      line(items, wx, -h0 - 0.06, wx, -h0 - 0.26, { color: JOINT_AMBER, width: 0.008 });
    }
    if (j.maxDeviationMm > 12) {
      // 最严重的一组“墙顶缝—最近穹窿缝”配对（与报告偏差同口径）
      const worst = worstJunctionPair(j);
      const worstW = worst.wj;
      const worstD = worst.dj;
      dimension(items, [worstW, lane], [worstD, lane], 0, `交圈错缝 Δ${j.maxDeviationMm} mm`, { color: BAD_RED, textSize: 0.12 });
      line(items, worstW, -h0 - 0.16, worstW, lane + 0.08, { color: BAD_RED, width: 0.004, dash: [0.05, 0.05] });
      line(items, worstD, -h0 - 0.26, worstD, lane + 0.08, { color: BAD_RED, width: 0.004, dash: [0.05, 0.05] });
    } else {
      text(items, 0, lane, `${j.name}交圈对缝合格 Δ${j.maxDeviationMm} mm`, { size: 0.13, color: OK_GREEN, weight: 700 });
    }
    // 交圈状态已由详图尺寸标注与底部状态栏徽标表达，此处不再叠加顶部大徽标（避免与切口标签撞位）
    wallBadge = [];
  }

  // 切口状态文字
  const cutTag = sec.atEastWall ? '切至东壁交圈' : sec.atWestWall ? '切至西壁交圈' : '中腹剖切';
  text(items, -xExt + 0.15, -zTop - 0.3, `剖切 y = ${p.cutY >= 0 ? '+' : ''}${p.cutY.toFixed(2)} m　${cutTag}`, {
    size: 0.15, color: CUT_RED, weight: 800, anchor: 'start',
  });
  text(items, -xExt + 0.15, 0.42,
    `剖面 X–Z（沿墓道方向）· ${model.stats.layerCount} 层 · 切面截砖/缝 ${sec.cutBricks.length} 处 · 拖动平面视图红线或下方滑块改变切口`,
    { size: 0.115, color: INK_SOFT, anchor: 'start' });

  if (p.showDims) {
    dimension(items, [-xExt + 0.25, 0], [-xExt + 0.25, -h0], 0, `起券高度 h₀=${h0.toFixed(2)} m`);
    dimension(items, [xExt - 0.25, -h0], [xExt - 0.25, -zTop], 0, `矢高 f=${model.profile.riseX.toFixed(2)} m`);
  }

  return makeScene('section', '剖切图 · 沿墓道方向', `切口 y=${p.cutY.toFixed(2)} m，截砖与灰缝随切口实时计算`, items, hits, { badges: wallBadge });
}

/* ============================== 正立面 ============================== */

export function buildElevationScene(model: LayoutModel, selectedId: string | null): ViewScene {
  const p = model.params;
  const items: DrawItem[] = [];
  const hits: HitBrick[] = [];
  const W = p.chamberWidth;
  const h0 = p.springHeight;
  const zTop = h0 + model.profile.riseY;
  const xExt = W / 2 + p.wallThickness + 0.9;

  // 地坪
  line(items, -xExt, 0, xExt, 0, { color: INK, width: 0.014 });

  // 南壁（墓道端正立面）整面砌砖（含门洞）
  const wall = model.walls.south;
  const courseH = h0 / wall.courseCount;
  for (const wb of wall.bricks) {
    const [uA, z0, uB, z1] = wb.rect;
    const sx = -W / 2 + uA;
    rect(items, sx, -z1, uB - uA, z1 - z0, {
      fill: wb.topCourse ? WALL_FILL_TOP : WALL_FILL,
      color: WALL_STROKE, width: wb.topCourse ? 0.01 : 0.0045,
    });
    addBrickHits(hits, wb.id, 0,
      [[sx, -z1], [sx + uB - uA, -z1], [sx + uB - uA, -z0], [sx, -z0]],
      `南壁（墓道端）第 ${wb.course + 1} 皮`);
  }
  // 门洞边框
  const dU0 = W / 2 - DOOR.width / 2; // south 局部 u 中心 = W/2
  const dx0 = -W / 2 + dU0;
  rect(items, dx0, -DOOR.height, DOOR.width, DOOR.height, { color: INK, width: 0.016, fill: 'rgba(30,41,59,0.12)' });
  line(items, dx0 + DOOR.width / 2, 0, dx0 + DOOR.width / 2, -DOOR.height, { color: INK_SOFT, width: 0.006, dash: [0.08, 0.06] });
  text(items, dx0 + DOOR.width / 2, -DOOR.height - 0.18, '墓道门洞', { size: 0.12, color: INK, weight: 700 });

  // 穹窿分层券弧包络（取各层环在 Y 向的边点 (±hy_k, z_k)，与砖层投影严格一致）
  const envRight: Array<[number, number]> = model.rings.map((r): [number, number] => [r.hy, -r.z]);
  const envLeft: Array<[number, number]> = model.rings.map((r): [number, number] => [-r.hy, -r.z]).reverse();
  const crownZ = p.springHeight + model.profile.riseX;
  poly(items, [...envRight, [0, -crownZ], ...envLeft], { color: ARC_TEAL, width: 0.01, dash: [0.16, 0.1], opacity: 0.9 });
  text(items, W / 2 + 0.15, -h0 - model.profile.riseY * 0.55, `券弧包络 · 曲率半径 R=${p.domeRadius.toFixed(2)} m（全站仪拟合）`, {
    size: 0.11, color: ARC_TEAL, anchor: 'start',
  });

  // 穹窿各层砖的立面投影（按层行绘制，错缝相位来自模型）
  const layerStep: number[] = model.rings.map((r, k) => {
    if (k < model.rings.length - 1) return Math.abs(r.z - model.rings[k + 1].z);
    return model.rings[k].z - h0 + model.profile.riseX / model.rings.length;
  });
  for (const b of model.domeBricks) {
    const ys = b.poly.map((pt) => pt[1]);
    const yMin = Math.min(...ys);
    const yMax = Math.max(...ys);
    const ch = Math.max(0.03, layerStep[b.layer] - p.mortar);
    const sy = -b.cz - ch / 2;
    const selected = b.id === selectedId;
    rect(items, yMin, sy, Math.max(0.03, yMax - yMin), ch, {
      fill: selected ? '#fbbf24' : layerFill(b.layer),
      color: selected ? '#b45309' : BRICK_STROKE,
      width: selected ? 0.014 : 0.005,
    });
    if (p.showNumbers && b.no > 0) {
      text(items, (yMin + yMax) / 2, -b.cz, String(b.no), { size: 0.075, color: '#5b4632', weight: 600 });
    }
    addBrickHits(hits, b.id, b.no,
      [[yMin, sy], [yMax, sy], [yMax, sy + ch], [yMin, sy + ch]],
      `穹窿 ${b.no} 号 · 第 ${b.layer + 1} 层（正立面投影）`);
  }

  // 交圈线
  line(items, -W / 2, -h0, W / 2, -h0, { color: JOINT_AMBER, width: 0.016, dash: [0.16, 0.09] });
  marker(items, -W / 2, -h0, 0.1, { color: JOINT_AMBER });
  marker(items, W / 2, -h0, 0.1, { color: JOINT_AMBER });
  text(items, 0, -h0 - 0.22, '交圈线：穹窿起券圈与四壁墙顶接茬', { size: 0.13, color: JOINT_AMBER, weight: 800 });

  if (p.showDims) {
    dimension(items, [-W / 2, 0.55], [W / 2, 0.55], 0, `墓室净宽 W=${W.toFixed(2)} m（东西）`);
    dimension(items, [-xExt + 0.2, 0], [-xExt + 0.2, -h0], 0, `起券高度 h₀=${h0.toFixed(2)} m`);
  }
  text(items, -xExt + 0.2, -zTop - 0.35,
    `正立面（自墓道方向回望）· 确认券砖错缝排布顺直 · ${model.stats.layerCount} 层`,
    { size: 0.14, color: INK, weight: 700, anchor: 'start' });

  return makeScene('elevation', '正立面 · 券砖排布确认', '墓道端正立面：南壁门洞 + 穹窿分层投影 + 交圈线', items, hits);
}

/* ============================== 四壁砌法 ============================== */

export function buildWallsScene(model: LayoutModel, selectedId: string | null): ViewScene {
  const p = model.params;
  const wid = p.activeWall;
  const wall = model.walls[wid];
  const j = model.junctions[wid];
  const items: DrawItem[] = [];
  const hits: HitBrick[] = [];
  const Lw = wall.length;
  const H = wall.height;

  // —— 顶部：四壁交圈展开条（四块面板） ——
  const stripY = -H - 1.55;
  const panelGap = 0.35;
  const totalLen = (Object.values(model.walls) as Array<{ length: number }>).reduce((s, w) => s + w.length, 0);
  const stripScale = 11.5 / totalLen; // 条带总宽约 11.5m 设计坐标
  let cursor = -5.75;
  const stripBadges: ViewScene['badges'] = [];
  (Object.keys(model.walls) as WallId[]).forEach((id) => {
    const w = model.walls[id];
    const pw = w.length * stripScale;
    const ph = 0.5;
    const x0 = cursor;
    const y0 = stripY;
    // 面板底
    rect(items, x0, y0, pw, ph, { fill: id === wid ? '#fdf3e0' : '#eef2f6', color: WALL_STROKE, width: 0.008 });
    // 顶皮砖缝 tick
    const jj = model.junctions[id];
    const axisMin = id === 'east' || id === 'west' ? -p.chamberLength / 2 : -p.chamberWidth / 2;
    for (const wj of jj.wallJointUs) {
      const u = wj - axisMin;
      const tx = x0 + (u / w.length) * pw;
      line(items, tx, y0 + 0.06, tx, y0 + ph - 0.06, { color: DIM_BLUE, width: 0.006 });
    }
    // 交圈状态点
    circle(items, x0 + pw / 2, y0 - 0.16, 0.09, { fill: jj.aligned ? OK_GREEN : BAD_RED, color: '#fff', width: 0.012 });
    text(items, x0 + pw / 2, y0 - 0.36, `${w.name.replace('（墓道端）', '')} ${jj.aligned ? '✓' : '✗'}Δ${jj.maxDeviationMm}`, {
      size: 0.105, color: jj.aligned ? OK_GREEN : BAD_RED, weight: 700,
    });
    text(items, x0 + 0.05, y0 + ph + 0.16, w.name, { size: 0.11, color: INK, weight: 700, anchor: 'start' });
    stripBadges.push({ x: x0 + pw / 2, y: y0 - 0.16, text: `${w.name} Δ${jj.maxDeviationMm}mm`, tone: jj.aligned ? 'ok' : 'bad' });
    cursor += pw + panelGap;
  });
  text(items, -5.75, stripY - 0.72, '四壁交圈展开（墙顶皮缝位 vs 穹窿底圈缝位）', { size: 0.13, color: INK, weight: 800, anchor: 'start' });

  // —— 主图：当前选中墙面整面砌法 ——
  const originY = 0.35; // 地坪屏幕 y
  for (const wb of wall.bricks) {
    const [uA, z0, uB, z1] = wb.rect;
    const x = uA;
    const y = originY - z1;
    const h = z1 - z0;
    const selected = wb.id === selectedId;
    rect(items, x, y, uB - uA, h, {
      fill: selected ? '#fbbf24' : wb.topCourse ? WALL_FILL_TOP : WALL_FILL,
      color: selected ? '#b45309' : wb.topCourse ? JOINT_AMBER : WALL_STROKE,
      width: selected ? 0.014 : wb.topCourse ? 0.009 : 0.0045,
    });
    if (p.showNumbers && wb.topCourse) {
      text(items, (uA + uB) / 2, originY - (z0 + z1) / 2, String(wb.indexInCourse + 1), { size: 0.08, color: '#7c5a1e', weight: 700 });
    }
    addBrickHits(hits, wb.id, wb.indexInCourse + 1,
      [[x, y], [x + uB - uA, y], [x + uB - uA, y + h], [x, y + h]],
      `${wall.name} 第 ${wb.course + 1} 皮 · 第 ${wb.indexInCourse + 1} 块`);
  }
  // 地坪与墙顶交圈线
  line(items, -0.2, originY, Lw + 0.2, originY, { color: INK, width: 0.014 });
  const topScreenY = originY - H;
  line(items, -0.2, topScreenY, Lw + 0.2, topScreenY, { color: JOINT_AMBER, width: 0.016, dash: [0.16, 0.09] });
  text(items, Lw + 0.25, topScreenY, '墙顶 = 起券线 / 交圈', { size: 0.12, color: JOINT_AMBER, weight: 800, anchor: 'start' });

  // 门洞（南壁）
  if (wid === 'south') {
    const dU0 = Lw / 2 - DOOR.width / 2;
    rect(items, dU0, originY - DOOR.height, DOOR.width, DOOR.height, { color: INK, width: 0.016, fill: 'rgba(30,41,59,0.10)' });
    text(items, Lw / 2, originY - DOOR.height - 0.16, '墓道门洞 1.70×2.05 m', { size: 0.12, color: INK, weight: 700 });
  }

  // —— 交圈对位详图（墙顶缝 vs 穹窿底圈缝） ——
  const detailLaneY = topScreenY - 0.5;
  const axisMin = wid === 'east' || wid === 'west' ? -p.chamberLength / 2 : -p.chamberWidth / 2;
  // 把世界轴坐标转回墙局部 u 绘制
  for (const wj of j.wallJointUs) {
    const u = wj - axisMin;
    line(items, u, topScreenY + 0.02, u, topScreenY - 0.18, { color: DIM_BLUE, width: 0.009 });
  }
  for (const dj of j.domeJointUs) {
    const u = dj - axisMin;
    line(items, u, topScreenY - 0.08, u, topScreenY - 0.3, { color: JOINT_AMBER, width: 0.009 });
  }
  if (!j.aligned) {
    const worst = worstJunctionPair(j);
    dimension(items, [worst.wj - axisMin, detailLaneY], [worst.dj - axisMin, detailLaneY], 0,
      `交圈错缝 Δ${j.maxDeviationMm} mm —— 调灰缝走向相位`, { color: BAD_RED, textSize: 0.13 });
  } else {
    text(items, Lw / 2, detailLaneY, `交圈对缝合格：最大偏差 ${j.maxDeviationMm} mm（阈值 12 mm）`, {
      size: 0.14, color: OK_GREEN, weight: 800,
    });
  }

  if (p.showDims) {
    dimension(items, [0, originY + 0.5], [Lw, originY + 0.5], 0, `${wall.name}长 ${Lw.toFixed(2)} m`);
    dimension(items, [-0.45, originY], [-0.45, topScreenY], 0, `起券高度 h₀=${H.toFixed(2)} m · ${wall.courseCount} 皮`);
  }
  text(items, 0, stripY - 1.15, `${wall.name}砌法（独立排砖）· 砖 ${(p.brickLen * 1000).toFixed(0)}×${(p.brickWid * 1000).toFixed(0)}×${(p.brickThick * 1000).toFixed(0)} mm · 灰缝 ${(p.mortar * 1000).toFixed(0)} mm`,
    { size: 0.12, color: INK_SOFT, anchor: 'start' });

  const badge = junctionBadge(model, wid);
  return makeScene('walls', `四壁砌法 · ${wall.name}`, `${wall.courseCount} 皮 · ${wall.bricks.length} 块 · ${badge.text}`, items, hits, {
    badges: [{ x: Lw / 2, y: stripY - 0.72, text: badge.text, tone: badge.tone }, ...stripBadges],
  });
}
