// 引导推演脚本：把任务书规定的完整作业链路排成可一键播放的节拍。
// 每一步都通过 engine 命令改变真实状态，场景与 manifold 分析实时响应；可随时停止。
import { engine } from './engine';
import { RELOCATION } from './surveyData';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const DRILL_STEPS = [
  { step: 1, title: '现地勘察复原' },
  { step: 2, title: '厂家选型入网' },
  { step: 3, title: '按支撑点挂网' },
  { step: 4, title: '2.5m 顶褶校核' },
  { step: 5, title: '照片方位核对' },
  { step: 6, title: '支撑点南移 0.6m' },
  { step: 7, title: '加密层补缝' },
  { step: 8, title: '定稿交付' },
] as const;

export async function runDrill(): Promise<void> {
  const token = ++engine.drillToken;
  const alive = () => engine.drillToken === token && engine.state.drillRunning;
  engine.setDrillRunning(true);
  engine.clearLog();
  engine.setDrillStep(0);

  const log = (step: number, text: string, kind: 'info' | 'action' | 'finding' | 'ok' | 'warn' = 'info') =>
    engine.addLog(step, text, kind);
  const sleep = async (ms: number) => {
    await wait(ms);
    return alive();
  };

  try {
    // —— 0. 复位到干净起点 ——
    engine.resetLayout();
    engine.drillToken = token; // resetLayout 会使 token+1，重新接管
    engine.setDrillRunning(true);
    await wait(300);

    // —— 1. 勘察复原（左侧勘察栏常驻；照片模态与 3D 方位对照承担核对） ——
    engine.setTab('catalog');
    engine.setView('perspective');
    log(1, '载入现地勘察数据包：6 张带拍摄方位/机高/光照的照片、31 个 RTK 地形控制点、18 个植被对象。', 'info');
    if (!(await sleep(900))) return;
    log(1, '地形按测量数据立起：东北高、西南低，坡向 225°、坡度 5.2%；树冠/灌木以五色半透明块区分（油松、杨槐、荆条、酸枣、杂灌）。', 'ok');
    engine.openPhoto('PH-NE');
    if (!(await sleep(1600))) return;
    engine.openPhoto(null);
    log(1, 'PH-NE（方位 045°、机高 1.7m、晴 09:42、太阳方位 134°）确立东北校核基线，场景光照同步该照片条件。', 'info');
    if (!(await sleep(900))) return;

    // —— 2. 选型 ——
    engine.setTab('catalog');
    engine.setProduct('HD-LD85');
    log(2, '从厂家目录选定【衡盾 HD-LD85 林地数码迷彩伪装网】：数码林地四色，标称遮光率 85%，6×6m 幅面、2m 拼缝、网孔 12mm。', 'action');
    if (!(await sleep(1200))) return;
    log(2, '产品图案 tile（0.9m）与遮光率作为材质参数随产品带入 three.js 网面，分析采样使用同一图案模型。', 'info');
    if (!(await sleep(900))) return;

    // —— 3. 挂网 ——
    engine.setTab('rig');
    engine.setLayerCount(1);
    engine.setTilt(0);
    engine.setHeight(2.0);
    log(3, '按 6 个支撑点（4 角杆 + 南北缘中点杆）挂设 L1 主网，网面随支撑锚点生成悬垂与 Coons 面片。', 'action');
    if (!(await sleep(900))) return;

    // —— 4. 高度拖到 2.5m，发现顶褶 ——
    engine.setHeight(2.2);
    if (!(await sleep(500))) return;
    engine.setHeight(2.5);
    log(4, '架设高度拖至 H = 2.50m（可继续拖高 1.4–4.2m、调倾斜 0–12°）。', 'action');
    await wait(1500);
    if (!alive()) return;
    const s04 = engine.state.analysis?.contacts.find((c) => c.vegId === 'S04');
    if (s04 && s04.kind === 'poke-ridge') {
      log(4, `发现问题：东北角 S04 荆条灌丛实测顶高 2.62m（地面抬高约 0.20m），高出 2.50m 网面 ${s04.penetration.toFixed(2)}m，枝梢把网面顶起一道褶，褶幅约 ${s04.ridgeAmplitude.toFixed(2)}m。`, 'finding');
    } else {
      log(4, 'H=2.50m 校核：东北角 S04 处出现网面-灌丛接触异常，详见分析面板。', 'finding');
    }
    log(4, 'manifold-3d 正在对变形网面薄实体与植被块做布尔交：重叠处压实、网孔/离缝处透空，遮挡关系在场景中实时可见。', 'info');
    if (!(await sleep(1800))) return;
    engine.selectVeg('S04');

    // —— 5. 翻照片方位核对 ——
    engine.setTab('rig');
    engine.openPhoto('PH-NE');
    engine.setView('photo', 'PH-NE');
    log(5, '翻到 PH-NE 那张照片按方位核对：相机位于阵地西南（E-10.5/N-10.5）、镜头朝 045°、机高 1.7m；画面中心正是 S04 荆条，后方 T02 油松。', 'action');
    if (!(await sleep(2600))) return;
    log(5, '3D 场景切换到同一拍摄机位与视场：照片标注点（S04 顶高 2.62m）与场景中半透明灌木块、顶褶位置重合，方位判断一致。', 'ok');
    if (!(await sleep(2200))) return;
    engine.openPhoto(null);

    // —— 6. 南移支撑点 0.6m ——
    engine.setTab('rig');
    engine.applyRelocation();
    log(6, `按核对结果执行：${RELOCATION.supportId}（东北支撑点 B）沿南北轴向南挪 0.60m，至 E3.50 / N2.40，使东北缘绳从 S04 冠顶北侧让过。`, 'action');
    await wait(1600);
    if (!alive()) return;
    const s04b = engine.state.analysis?.contacts.find((c) => c.vegId === 'S04');
    if (s04b && s04b.kind !== 'poke-ridge') {
      log(6, `复核通过：S04 冠顶移出网面投影，顶褶消除（残余褶幅 ${s04b.ridgeAmplitude.toFixed(2)}m）；网缘压于灌丛南侧枝梢，转为${s04b.kind === 'compact-contact' ? '压实贴合' : '边缘邻近'}，布尔重叠 ${(s04b.overlapVolume * 1000).toFixed(1)} L。`, 'ok');
    } else {
      log(6, '南移后重新校核 S04 接触状态，请在场景中确认褶裥变化。', 'warn');
    }
    engine.setView('perspective');
    engine.selectVeg(null);
    if (!(await sleep(1200))) return;

    // —— 7. 加加密层 ——
    engine.setTab('layers');
    engine.setLayerCount(2);
    log(7, '叠上第二层加密网（同产品，拼缝相位错开 0.5 模数 = 1.0m）：L1 的 2.0m 拼缝被 L2 面板盖住，错缝补住约 ' +
      `${(engine.state.analysis?.coverage.seamFilledArea ?? 0).toFixed(1)} m² 缝区。`, 'action');
    await wait(1500);
    if (!alive()) return;
    engine.setLayerCount(3);
    log(7, '再叠第三层（相位 0.25/0.75 模数）：三层独立遮光相乘，累计遮光率由 85% 升至约 99.7%；残留透空 ' +
      `${(engine.state.analysis?.coverage.residualGapArea ?? 0).toFixed(2)} m²，主要在域边。`, 'action');
    await wait(1600);
    if (!alive()) return;
    engine.toggleFlag('showHeatmap');
    log(7, '开启透空/补缝热力：红点为残留透空采样，黄点为 L1 拼缝被后续层补住的位置；可逐层开关观察第二层、第三层如何补缝。', 'info');
    if (!(await sleep(2200))) return;
    engine.toggleFlag('showHeatmap');

    // —— 8. 定稿 ——
    engine.setTab('deliver');
    engine.finalize();
    engine.setDrillStep(8);
    log(8, '定稿参数：朝向主边 090°（东西）/ 纵向 000°，架设高度 2.50m（水平），加密 3 层，6 个支撑点（P-NE 位于 E3.50/N2.40）。', 'ok');
    log(8, '已生成《阵地伪装网布置图》SVG（含坐标、高度、支撑点表、层数、南移记录、校核量化与图例）及植被-网面匹配结论，可导出交阵地伪装组照图架设、交厂家选型改进。', 'ok');
    engine.setDrillRunning(false);
    engine.toast('推演完成：布置图与匹配结论已在“交付”页生成');
  } catch (err) {
    console.error('[drill] 推演异常', err);
    engine.addLog(0, `推演中断：${(err as Error).message}`, 'warn');
    engine.setDrillRunning(false);
  }
}

export function stopDrill(): void {
  engine.drillToken++;
  engine.setDrillRunning(false);
  engine.addLog(0, '推演已停止，当前布置状态保留，可手动调整或重新推演。', 'warn');
}
