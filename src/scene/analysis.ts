import { ARTIFACTS, LAYER_RANK, MURAL_SAFE_DISTANCE, MURALS, TOMB, type ArtifactRecord } from '../data/excavation';
import { angleDiff, recordOf, store, type ArtifactState } from '../state/store';

export interface PlacedArtifact {
  record: ArtifactRecord;
  state: ArtifactState;
}

export function placedList(): PlacedArtifact[] {
  return ARTIFACTS
    .filter(r => store.state.artifacts[r.id].placed)
    .map(r => ({ record: r, state: store.state.artifacts[r.id] }));
}

/** 器物占位体在 XZ 平面的 AABB(未考虑旋转,占位体近似足够) */
function footprint(r: ArtifactRecord, s: ArtifactState) {
  const hw = r.dims.w / 2, hd = r.dims.d / 2;
  return { minX: s.x - hw, maxX: s.x + hw, minZ: s.z - hd, maxZ: s.z + hd };
}

export interface OverlapPair {
  above: PlacedArtifact;
  below: PlacedArtifact;
  area: number;
  /** 与层位记录是否一致(上层应压下层) */
  consistent: boolean;
}

/** 叠压关系:XZ 投影相交的器物对,按底面高度分上下 */
export function computeOverlaps(): OverlapPair[] {
  const list = placedList();
  const pairs: OverlapPair[] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      const fa = footprint(A.record, A.state), fb = footprint(B.record, B.state);
      const ox = Math.min(fa.maxX, fb.maxX) - Math.max(fa.minX, fb.minX);
      const oz = Math.min(fa.maxZ, fb.maxZ) - Math.max(fa.minZ, fb.minZ);
      if (ox <= 0.01 || oz <= 0.01) continue;
      const baseA = A.state.y - A.record.dims.h / 2;
      const baseB = B.state.y - B.record.dims.h / 2;
      const [above, below] = baseA >= baseB ? [A, B] : [B, A];
      // 层位记录:上层器物应压在下层之上;同层不判定
      const rankA = LAYER_RANK[above.record.layer], rankB = LAYER_RANK[below.record.layer];
      const consistent = rankA === rankB || rankA > rankB;
      pairs.push({ above, below, area: ox * oz, consistent });
    }
  }
  return pairs;
}

export interface MuralDistance {
  muralName: string;
  fragile: boolean;
  distance: number;   // 器物边缘到壁画区域的净距(米)
  tooClose: boolean;
}

/** 器物到各壁画区域的水平净距 */
export function muralDistances(p: PlacedArtifact): MuralDistance[] {
  const radius = Math.max(p.record.dims.w, p.record.dims.d) / 2;
  const halfW = TOMB.width / 2, halfL = TOMB.length / 2;
  return MURALS.map(m => {
    let dx = 0, dz = 0;
    if (m.wall === 'east') dx = halfW - p.state.x;
    else if (m.wall === 'west') dx = p.state.x + halfW;
    else dz = p.state.z + halfL;
    const along = m.wall === 'north' ? p.state.x : p.state.z;
    let dAlong = 0;
    if (along < m.along[0]) dAlong = m.along[0] - along;
    else if (along > m.along[1]) dAlong = along - m.along[1];
    const centerDist = Math.hypot(m.wall === 'north' ? dz : dx, dAlong);
    const distance = Math.max(0, centerDist - radius);
    return { muralName: m.name, fragile: m.fragile, distance, tooClose: distance < MURAL_SAFE_DISTANCE };
  });
}

export function nearestMural(p: PlacedArtifact): MuralDistance {
  return muralDistances(p).reduce((a, b) => (a.distance <= b.distance ? a : b));
}

export interface Deviation {
  record: ArtifactRecord;
  state: ArtifactState;
  posDev: number;     // 平面位置偏差(米)
  azDev: number;      // 方位角偏差(度,带符号)
}

export function deviations(): Deviation[] {
  return placedList().map(({ record, state }) => ({
    record, state,
    posDev: Math.hypot(state.x - record.recorded.x, state.z - record.recorded.z),
    azDev: angleDiff(state.azimuth, record.recordedAzimuth),
  }));
}

export function deviationOf(id: string): Deviation | null {
  const state = store.state.artifacts[id];
  if (!state?.placed) return null;
  const record = recordOf(id);
  return {
    record, state,
    posDev: Math.hypot(state.x - record.recorded.x, state.z - record.recorded.z),
    azDev: angleDiff(state.azimuth, record.recordedAzimuth),
  };
}

export function fmt(n: number, digits = 2): string {
  return n.toFixed(digits);
}

export function fmtCoord(s: ArtifactState): string {
  return `X ${fmt(s.x)}  Y ${fmt(s.y)}  Z ${fmt(s.z)}`;
}
