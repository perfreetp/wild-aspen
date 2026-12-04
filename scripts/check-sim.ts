// 仿真数值与 manifold 布尔的无头校验（不依赖浏览器）：
// 校验 ①图案覆盖率标定 ②2.5m 初始状态 S04 顶褶 ③南移 0.6m 后顶褶消除 ④三层补缝统计 ⑤manifold 体积
import { createInitialState } from '../src/core/state';
import { buildSimulation } from '../src/core/netModel';
import { runAnalysis } from '../src/core/analysis';
import { patternMeanCoverage } from '../src/core/pattern';
import { PRODUCT_CATALOG } from '../src/core/surveyData';
import type { LayoutState } from '../src/core/state';

function relocating(state: LayoutState): LayoutState {
  return {
    ...state,
    relocated: true,
    supports: state.supports.map((s) => (s.id === 'P-NE' ? { ...s, n: 2.4 } : s)),
    layers: state.layers.map((l) => ({ ...l, enabled: l.index <= 3 })),
  };
}

async function main(): Promise<void> {
  let failures = 0;
  const check = (name: string, cond: boolean, detail = ''): void => {
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` —— ${detail}` : ''}`);
    if (!cond) failures++;
  };

  // ① 图案覆盖率标定
  for (const p of PRODUCT_CATALOG) {
    const mean = patternMeanCoverage(p, 160);
    console.log(`  图案 ${p.model} 标称遮光 ${(p.shadeRate * 100).toFixed(0)}% / 采样平均覆盖 ${(mean * 100).toFixed(1)}%`);
    check(`覆盖率标定 ${p.model}`, Math.abs(mean - p.shadeRate) < 0.12, `mean=${mean.toFixed(3)} target=${p.shadeRate}`);
  }

  // ② 初始：H=2.5 单层，P-NE 原位
  const s0 = createInitialState();
  s0.heightM = 2.5;
  s0.tiltDeg = 0;
  s0.productId = 'HD-LD85';
  const sim0 = buildSimulation(s0);
  const a0 = await runAnalysis(s0, sim0);
  const s04a = a0.contacts.find((c) => c.vegId === 'S04')!;
  console.log('\n[初始 H=2.5 / P-NE 原位 / L1] S04:', JSON.stringify({
    kind: s04a.kind, penetration: s04a.penetration.toFixed(3), ridge: s04a.ridgeAmplitude.toFixed(3),
    overlapL: (s04a.overlapVolume * 1000).toFixed(2),
  }, null, 0));
  check('初始 S04 判定为顶起褶裥', s04a.kind === 'poke-ridge', s04a.kind);
  check('初始 S04 穿透量 0.05~0.30m', s04a.penetration > 0.05 && s04a.penetration < 0.3, s04a.penetration.toFixed(3));
  check('初始 S04 褶幅 >= 0.08m', s04a.ridgeAmplitude >= 0.08, s04a.ridgeAmplitude.toFixed(3));
  check('manifold 算出 S04 重叠体积 > 0', s04a.overlapVolume > 0, `${(s04a.overlapVolume * 1000).toFixed(2)} L`);
  check('初始存在褶线标记', sim0.ridgeMarks.some((r) => r.vegId === 'S04'), `${sim0.ridgeMarks.length} 条`);
  console.log('  接触分类:', a0.contacts.map((c) => `${c.vegId}:${c.kind}(${(c.overlapVolume * 1000).toFixed(1)}L)`).join(' '));
  console.log('  覆盖:', JSON.stringify({
    domain: a0.coverage.domainArea.toFixed(1),
    geomL1: a0.coverage.layerGeomArea[0]?.toFixed(1),
    shadeL1: a0.coverage.shadedArea[0]?.toFixed(1),
    seamFilled: a0.coverage.seamFilledArea.toFixed(2),
    gap: a0.coverage.residualGapArea.toFixed(2),
    unionL: (a0.coverage.layerUnionVolume * 1000).toFixed(1),
  }));

  // ③ 南移 + 三层
  const s1 = relocating(s0);
  const sim1 = buildSimulation(s1);
  const a1 = await runAnalysis(s1, sim1);
  const s04b = a1.contacts.find((c) => c.vegId === 'S04')!;
  console.log('\n[南移 0.6m / 三层] S04:', JSON.stringify({
    kind: s04b.kind, penetration: s04b.penetration.toFixed(3), ridge: s04b.ridgeAmplitude.toFixed(3),
    overlapL: (s04b.overlapVolume * 1000).toFixed(2),
  }));
  check('南移后 S04 不再是顶褶', s04b.kind !== 'poke-ridge', s04b.kind);
  check('南移后 S04 残余褶幅 < 0.08m', s04b.ridgeAmplitude < 0.08, s04b.ridgeAmplitude.toFixed(3));
  check('南移后 S04 仍有边缘/压实接触（遮挡关系保留）', s04b.kind === 'compact-contact' || s04b.kind === 'edge-near', s04b.kind);
  check('南移后无 S04 褶线', !sim1.ridgeMarks.some((r) => r.vegId === 'S04'));
  console.log('  覆盖:', JSON.stringify({
    geom: a1.coverage.layerGeomArea.map((x) => x.toFixed(1)),
    shade: a1.coverage.shadedArea.map((x) => x.toFixed(1)),
    seamFilled: a1.coverage.seamFilledArea.toFixed(2),
    gap: a1.coverage.residualGapArea.toFixed(2),
    overlapL: (a1.coverage.layerOverlapVolume * 1000).toFixed(1),
    unionL: (a1.coverage.layerUnionVolume * 1000).toFixed(1),
  }));
  check('三层拼缝补住面积 > 1 m²', a1.coverage.seamFilledArea > 1, a1.coverage.seamFilledArea.toFixed(2));
  check('三层累计遮光达标面积 > L1', (a1.coverage.shadedArea[2] ?? 0) > (a0.coverage.shadedArea[0] ?? 0),
    `${(a1.coverage.shadedArea[2] ?? 0).toFixed(1)} vs ${(a0.coverage.shadedArea[0] ?? 0).toFixed(1)}`);
  check('manifold 多层并集体积 > 0', a1.coverage.layerUnionVolume > 0, `${(a1.coverage.layerUnionVolume * 1000).toFixed(1)} L`);
  check('manifold 层间叠压体积 > 0', a1.coverage.layerOverlapVolume > 0, `${(a1.coverage.layerOverlapVolume * 1000).toFixed(1)} L`);

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
