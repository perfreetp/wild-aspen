/**
 * 核心引擎冒烟测试（esbuild 打包后用 Node 运行，不依赖浏览器）：
 * 跑任务书演示序列并校验模型 / 交圈 / 剖切 / 四视图场景 / SVG+DXF 导出。
 */
import { DEFAULTS } from '../src/core/geometry';
import { generateLayout, solvePhaseForWall } from '../src/core/generate';
import { buildSceneFor } from '../src/core/scenes-index';
import { buildPlanScene } from '../src/core/scenes-plan';
import { sceneToSVG, sceneToDXF } from '../src/core/export';
import type { LayoutParams } from '../src/core/types';

let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) {
    console.log(`  ok  - ${msg}`);
  } else {
    failures++;
    console.error(`  FAIL- ${msg}`);
  }
}

let p: LayoutParams = { ...DEFAULTS };
let m = generateLayout(p);
console.log(`[默认] 层数=${m.stats.layerCount} 穹窿砖=${m.stats.domeBrickCount} 壁砖=${m.stats.wallBrickCount} 灰缝≈${m.stats.mortarTotalLengthM}m`);
assert(m.stats.layerCount >= 10, '默认层数合理');
assert(m.stats.domeBrickCount > 400, `穹窿砖数量充足（${m.stats.domeBrickCount}）`);
assert(m.stats.wallBrickCount > 1500, `四壁砖数量充足（${m.stats.wallBrickCount}）`);
assert(m.junctions.east.aligned, `默认东壁交圈合格（Δ${m.junctions.east.maxDeviationMm}mm）`);
assert(m.junctions.west.aligned, '默认西壁交圈合格');
assert(m.junctions.south.aligned, '默认南壁交圈合格');
assert(m.junctions.north.aligned, '默认北壁交圈合格');

// 步骤1：起券 +20cm -> 层数变化
const nBefore = m.stats.layerCount;
p = { ...p, springHeight: 2.5, layerCount: 0 };
m = generateLayout(p);
console.log(`[h0=2.50] 层数=${m.stats.layerCount}（原 ${nBefore}）东壁Δ=${m.junctions.east.maxDeviationMm}mm`);
assert(m.stats.layerCount > nBefore, `抬高起券后层数增加（${nBefore} -> ${m.stats.layerCount}）`);
assert(!m.junctions.east.aligned && m.junctions.east.maxDeviationMm >= 100, `东壁交圈出现半砖错缝（Δ=${m.junctions.east.maxDeviationMm}mm，预期约125）`);

// 步骤2：切到东壁
p = { ...p, cutY: p.chamberWidth / 2, activeWall: 'east' };
m = generateLayout(p);
assert(m.section.atEastWall, 'cutY=+W/2 判定为东壁切口');
assert(m.section.cutBricks.length >= 15, `剖面截砖/灰缝条目（${m.section.cutBricks.length}，东壁精确切口以底圈整排为主）`);
assert(m.section.designArcXZ.length > 50, '设计券弧采样完整');

// 步骤3：自动对缝
const sol = solvePhaseForWall(m.params, m.rings, 'east');
console.log(`[求解] 东壁最优 jointPhase=${sol.phase.toFixed(3)} 残余Δ=${sol.maxDevMm}mm`);
assert(Math.abs(sol.phase - 0.5) < 0.02, `求解相位≈0.5（实际 ${sol.phase}）`);
p = { ...p, jointPhase: Math.round(sol.phase * 100) / 100 };
m = generateLayout(p);
assert(m.junctions.east.aligned, `施加补偿后东壁交圈合格（Δ=${m.junctions.east.maxDeviationMm}mm）`);

// 灰缝偏角改变剖面缝位（不报错且有截砖）
p = { ...p, jointSkewDeg: 8, cutY: 0.6 };
m = generateLayout(p);
assert(m.section.cutBricks.length > 10, `偏角+非中脊切口仍有截砖（${m.section.cutBricks.length}）`);

// 砖模数调整 -> 重排且数量变化
p = { ...DEFAULTS, brickLen: 0.28, brickWid: 0.14, mortar: 0.015 };
m = generateLayout(p);
const m2 = generateLayout({ ...DEFAULTS });
assert(m.stats.domeBrickCount !== m2.stats.domeBrickCount || m.stats.layerCount !== m2.stats.layerCount,
  '砖长/砖宽/灰缝变化后整顶重排（砖数或层数改变）');

// 四视图场景 + 导出
p = { ...DEFAULTS, springHeight: 2.5, jointPhase: 0.5, cutY: 1.8 };
m = generateLayout(p);
for (const v of ['plan', 'section', 'elevation', 'walls'] as const) {
  const scene = buildSceneFor(v, m, null);
  assert(scene.items.length > 60, `${v} 场景图元数 ${scene.items.length}`);
  assert(Number.isFinite(scene.bounds.minX) && Number.isFinite(scene.bounds.maxY), `${v} 包围盒有限`);
  const svg = sceneToSVG(scene, m, true);
  assert(svg.startsWith('<?xml') && svg.includes('<svg') && svg.includes('</svg>'), `${v} SVG 导出（${svg.length} 字符）`);
  const dxf = sceneToDXF(scene);
  assert(dxf.includes('ENTITIES') && dxf.includes('LINE') && dxf.trimEnd().endsWith('EOF'), `${v} DXF 导出（${dxf.length} 字符）`);
}
const plan = buildPlanScene(m, null);
assert(!!plan.cutHandle, '平面场景含可拖动切口手柄');
assert(plan.hits.length > 400, `平面命中砖数 ${plan.hits.length}`);

// 编号开启后文本图元增加
const mNum = generateLayout({ ...DEFAULTS, showNumbers: true });
const sceneNum = buildSceneFor('plan', mNum, null);
const textCount = sceneNum.items.filter((i) => i.kind === 'text').length;
assert(textCount > mNum.stats.domeBrickCount * 0.8, `编号文本图元充足（${textCount}）`);

if (failures > 0) {
  console.error(`\nSMOKE FAILED: ${failures} assertion(s)`);
  process.exit(1);
}
console.log('\nALL SMOKE CHECKS PASSED');
