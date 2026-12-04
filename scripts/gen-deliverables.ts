// 离线生成正式交付物（与应用内“定稿/导出”使用同一套核心模块）：
//   deliverables/阵地伪装网布置图.svg
//   deliverables/布置方案.json
//   deliverables/植被-网面匹配结论.md
// 运行：npm run deliverables
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialState, type LayoutState } from '../src/core/state';
import { buildSimulation } from '../src/core/netModel';
import { runAnalysis } from '../src/core/analysis';
import { buildFinalLayout, buildMatchSummary, renderPlanSvg, renderMatchReport, layoutJson } from '../src/core/planDocument';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '..', 'deliverables');
mkdirSync(outDir, { recursive: true });

async function main(): Promise<void> {
  // 推演终态：HD-LD85 · H=2.50m · 水平 · P-NE 南移 0.60m 至 N2.40 · 三层加密
  const state: LayoutState = {
    ...createInitialState(),
    productId: 'HD-LD85',
    heightM: 2.5,
    tiltDeg: 0,
    tiltDirDeg: 180,
    relocated: true,
    supports: createInitialState().supports.map((s) => (s.id === 'P-NE' ? { ...s, n: 2.4 } : s)),
    layers: [
      { index: 1, enabled: true, yOffset: 0.0, phaseFracE: 0, phaseFracN: 0, sagScale: 1.0 },
      { index: 2, enabled: true, yOffset: 0.07, phaseFracE: 0.5, phaseFracN: 0.5, sagScale: 0.92 },
      { index: 3, enabled: true, yOffset: 0.14, phaseFracE: 0.25, phaseFracN: 0.75, sagScale: 0.85 },
    ],
    finalized: true,
  };

  const sim = buildSimulation(state);
  const analysis = await runAnalysis(state, sim);
  const summary = buildMatchSummary(state, analysis);
  const finalizedAt = '2026-12-05T10:30:00+08:00';
  const layout = buildFinalLayout(state, analysis, summary, finalizedAt);

  const svg = renderPlanSvg(layout, state, sim);
  const md = renderMatchReport(layout);
  const json = layoutJson(layout);

  writeFileSync(resolve(outDir, '阵地伪装网布置图.svg'), svg, 'utf8');
  writeFileSync(resolve(outDir, '植被-网面匹配结论.md'), md, 'utf8');
  writeFileSync(resolve(outDir, '布置方案.json'), json, 'utf8');

  console.log('交付物已生成到', outDir);
  console.log('  阵地伪装网布置图.svg', (svg.length / 1024).toFixed(1), 'KB');
  console.log('  植被-网面匹配结论.md', (md.length / 1024).toFixed(1), 'KB');
  console.log('  布置方案.json', (json.length / 1024).toFixed(1), 'KB');
  console.log('S04 终态:', analysis.contacts.find((c) => c.vegId === 'S04')?.kind,
    '重叠', ((analysis.contacts.find((c) => c.vegId === 'S04')?.overlapVolume ?? 0) * 1000).toFixed(1), 'L');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
