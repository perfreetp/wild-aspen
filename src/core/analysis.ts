// manifold-3d (WASM) 布尔几何分析：
//  - 把参数化网面（带褶皱变形）建成闭合薄实体；
//  - 与每株植被的有色块实体做 intersection，得到真实重叠体积（压实量）；
//  - 多层网面 union 得到叠层实体体积、相邻层 intersection 得到叠压体积。
// 所有布尔调用均有 try/catch 回退，WASM 不可用时不阻断界面。
import ManifoldFactory from 'manifold-3d';
import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import { VEGETATION } from './surveyData';
import { vegetationBlockBounds, type PanelGeom, type SimResult } from './netModel';
import type { AnalysisResult, ContactResult } from './types';
import type { LayoutState } from './state';

let M: ManifoldToplevel | null = null;
let initPromise: Promise<ManifoldToplevel> | null = null;

export function initManifold(): Promise<ManifoldToplevel> {
  if (M) return Promise.resolve(M);
  if (!initPromise) {
    initPromise = (async () => {
      const mod = (await ManifoldFactory()) as unknown as ManifoldToplevel;
      // manifold-3d 的高层 API（Manifold.cube / Mesh 等）在 setup() 后才挂载
      mod.setup();
      // 自检：两个立方体布尔并，确认 WASM 绑定可用
      const a = mod.Manifold.cube([1, 1, 1], true);
      const b = mod.Manifold.cube([1, 1, 1], true).translate([0.5, 0, 0]);
      const u = mod.Manifold.union([a, b]);
      if (!(u.volume() > 1.4 && u.volume() < 2.0)) {
        throw new Error(`manifold 自检体积异常: ${u.volume()}`);
      }
      M = mod;
      return mod;
    })();
  }
  return initPromise;
}

export function isManifoldReady(): boolean {
  return M !== null;
}

/** 由一块带网格的网面面板构造闭合薄实体（顶网格 + 底偏移 + 四边侧壁）。
 *  segU/segV 为面板网格分段数（节点数 = (segU+1)*(segV+1)）。 */
function panelSlabGrid(
  mod: ManifoldToplevel,
  panel: PanelGeom,
  segU: number,
  segV: number,
  thickness: number,
  yShift = 0,
): Manifold {
  const src = panel.positions;
  const nV = src.length / 3;
  const row = segU + 1;
  const verts = new Float32Array(nV * 2 * 3);
  for (let k = 0; k < nV; k++) {
    const x = src[k * 3];
    const y = src[k * 3 + 1] + yShift;
    const z = src[k * 3 + 2];
    verts[k * 3] = x;
    verts[k * 3 + 1] = y;
    verts[k * 3 + 2] = z;
    const b = (nV + k) * 3;
    verts[b] = x;
    verts[b + 1] = y - thickness;
    verts[b + 2] = z;
  }

  const srcTri = panel.indices;
  const nTri = srcTri.length / 3;
  const totalTri = nTri * 2 + (segU * 2 + segV * 2) * 2;
  const tris = new Uint32Array(totalTri * 3);
  let w = 0;
  // 顶面（反向）
  for (let t = 0; t < nTri; t++) {
    const a = srcTri[t * 3];
    const b = srcTri[t * 3 + 1];
    const c = srcTri[t * 3 + 2];
    tris[w++] = a; tris[w++] = c; tris[w++] = b;
  }
  // 底面
  for (let t = 0; t < nTri; t++) {
    const a = srcTri[t * 3];
    const b = srcTri[t * 3 + 1];
    const c = srcTri[t * 3 + 2];
    tris[w++] = nV + a; tris[w++] = nV + b; tris[w++] = nV + c;
  }
  // 侧壁：边界环边 (p,q)
  const boundaryEdges: Array<[number, number]> = [];
  for (let i = 0; i < segU; i++) boundaryEdges.push([i, i + 1]); // 南行 j=0
  for (let j = 0; j < segV; j++) boundaryEdges.push([j * row + segU, (j + 1) * row + segU]); // 东列
  for (let i = segU; i > 0; i--) boundaryEdges.push([segV * row + i, segV * row + i - 1]); // 北行
  for (let j = segV; j > 0; j--) boundaryEdges.push([j * row, (j - 1) * row]); // 西列
  for (const [p, q] of boundaryEdges) {
    // 侧壁绕序与顶面边界方向相反，保证闭合实体朝外一致
    tris[w++] = q; tris[w++] = p; tris[w++] = nV + p;
    tris[w++] = q; tris[w++] = nV + p; tris[w++] = nV + q;
  }

  const mesh = new mod.Mesh({ numProp: 3, vertProperties: verts, triVerts: tris });
  return new mod.Manifold(mesh);
}

/** 从 PanelGeom 直接取网格分段数 */
function segs(panel: PanelGeom): [number, number] {
  return [panel.segU, panel.segV];
}

function vegetationSolid(mod: ManifoldToplevel, vegId: string): Manifold | null {
  const veg = VEGETATION.find((v) => v.id === vegId);
  if (!veg) return null;
  const b = vegetationBlockBounds(veg);
  const sx = b.max[0] - b.min[0];
  const sy = b.max[1] - b.min[1];
  const sz = b.max[2] - b.min[2];
  const cx = (b.min[0] + b.max[0]) / 2;
  const cy = (b.min[1] + b.max[1]) / 2;
  const cz = (b.min[2] + b.max[2]) / 2;
  return mod.Manifold.cube([sx, sy, sz], true).translate([cx, cy, cz]);
}

/** 运行完整 manifold 分析，返回带布尔体积的结果 */
export async function runAnalysis(state: LayoutState, sim: SimResult): Promise<AnalysisResult> {
  const mod = await initManifold();
  const contacts: ContactResult[] = sim.contacts.map((c) => ({ ...c }));
  const coverage = { ...sim.coverage };

  try {
    // —— L1 主网薄实体（所有拼幅并集） ——
    const l1Panels = sim.panels.filter((p) => p.layerIndex === 1);
    const l1Slabs = l1Panels.map((p) => {
      const [su, sv] = segs(p);
      return panelSlabGrid(mod, p, su, sv, 0.05, 0);
    });
    const netL1 = l1Slabs.length === 1 ? l1Slabs[0] : mod.Manifold.union(l1Slabs);

    // —— 网面 ∩ 每株植被块 ——
    for (const c of contacts) {
      const vegSolid = vegetationSolid(mod, c.vegId);
      if (!vegSolid) continue;
      try {
        const inter = netL1.intersect(vegSolid);
        const vol = inter.volume();
        c.overlapVolume = Math.max(0, vol);
        if (c.kind !== 'poke-ridge' && vol > 0.004) {
          c.kind = 'compact-contact';
        }
        if (c.overlapVolume > 0.0005) {
          const liters = (c.overlapVolume * 1000).toFixed(1);
          c.conclusion += ` manifold 布尔交集体积约 ${liters} L（网面薄实体与植被块重叠）。`;
        }
      } catch (err) {
        console.warn('[manifold] 接触布尔失败', c.vegId, err);
      }
    }

    // —— 全部启用层的叠层实体并集体积 ——
    const allSlabs = sim.panels.map((p) => {
      const [su, sv] = segs(p);
      return panelSlabGrid(mod, p, su, sv, 0.03, 0);
    });
    if (allSlabs.length > 0) {
      const unionAll = allSlabs.length === 1 ? allSlabs[0] : mod.Manifold.union(allSlabs);
      coverage.layerUnionVolume = Math.max(0, unionAll.volume());
    }

    // —— 相邻层紧密叠压交集体积（分析用紧密叠放，渲染偏移不参与） ——
    const enabled = state.layers.filter((l) => l.enabled);
    if (enabled.length >= 2) {
      const l2Panels = sim.panels.filter((p) => p.layerIndex === 2);
      if (l2Panels.length > 0) {
        const tight1 = l1Panels.map((p) => {
          const [su, sv] = segs(p);
          return panelSlabGrid(mod, p, su, sv, 0.06, 0);
        });
        const tight2 = l2Panels.map((p) => {
          const [su, sv] = segs(p);
          // 渲染时 L2 有 yOffset；这里还原到共同基面后上移 0.05 紧密叠压
          return panelSlabGrid(mod, p, su, sv, 0.06, -state.layers.find((l) => l.index === 2)!.yOffset + 0.05);
        });
        const stack1 = tight1.length === 1 ? tight1[0] : mod.Manifold.union(tight1);
        const stack2 = tight2.length === 1 ? tight2[0] : mod.Manifold.union(tight2);
        try {
          const overlap = stack1.intersect(stack2);
          coverage.layerOverlapVolume = Math.max(0, overlap.volume());
        } catch (err) {
          console.warn('[manifold] 层间叠压布尔失败', err);
        }
      }
    }
  } catch (err) {
    console.error('[manifold] 分析流水线失败，回退几何结果', err);
  }

  return { contacts, coverage, computedAt: new Date().toISOString() };
}
