import { ARTIFACTS, INITIAL_AZIMUTH_OFFSET, type ArtifactRecord } from '../data/excavation';

export type ScreenId = 'place' | 'orient' | 'section' | 'plate';

export const SCREENS: { id: ScreenId; label: string; hint: string }[] = [
  { id: 'place',   label: '① 空间基准与落位', hint: '点击左侧编号落位;拖动占位体微调;留意叠压关系' },
  { id: 'orient',  label: '② 朝向校正',       hint: '绕竖轴旋转到记录方位角;同层可成组联动;注意与壁画间距' },
  { id: 'section', label: '③ 剖切核对',       hint: '移动剖切面核对前后/叠压关系;剖切中仍可选中改位置' },
  { id: 'plate',   label: '④ 图版与交接',     hint: '核对偏差表,导出原位布置图版,保存记录' },
];

export interface ArtifactState {
  placed: boolean;
  x: number; y: number; z: number;
  azimuth: number;
}

export interface SectionState {
  enabled: boolean;
  axis: 'x' | 'z';
  /** 剖切面沿轴位置(米) */
  pos: number;
}

export interface AppState {
  screen: ScreenId;
  selectedId: string | null;
  artifacts: Record<string, ArtifactState>;
  snapStep: 1 | 0.5;
  groupByLayer: boolean;
  section: SectionState;
  checklist: Record<string, boolean>;
  savedAt: string | null;
}

const STORAGE_KEY = 'm1-tomb-restoration-v1';

export function recordOf(id: string): ArtifactRecord {
  const r = ARTIFACTS.find(a => a.id === id);
  if (!r) throw new Error(`unknown artifact ${id}`);
  return r;
}

function defaultArtifacts(): Record<string, ArtifactState> {
  const out: Record<string, ArtifactState> = {};
  for (const r of ARTIFACTS) {
    out[r.id] = {
      placed: false,
      x: r.recorded.x, y: r.recorded.y, z: r.recorded.z,
      azimuth: r.recordedAzimuth + (INITIAL_AZIMUTH_OFFSET[r.id] ?? 0),
    };
  }
  return out;
}

function defaultState(): AppState {
  return {
    screen: 'place',
    selectedId: null,
    artifacts: defaultArtifacts(),
    snapStep: 1,
    groupByLayer: true,
    section: { enabled: false, axis: 'x', pos: 0 },
    checklist: {},
    savedAt: null,
  };
}

type Listener = () => void;

class Store {
  state: AppState = defaultState();
  private listeners = new Set<Listener>();

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() { for (const fn of this.listeners) fn(); }

  setScreen(screen: ScreenId) {
    this.state.screen = screen;
    // 剖切只在第三屏启用
    this.state.section.enabled = screen === 'section';
    this.emit();
  }

  select(id: string | null) { this.state.selectedId = id; this.emit(); }

  place(id: string) {
    const a = this.state.artifacts[id];
    if (!a.placed) {
      const r = recordOf(id);
      a.placed = true;
      a.x = r.recorded.x; a.y = r.recorded.y; a.z = r.recorded.z;
      a.azimuth = r.recordedAzimuth + (INITIAL_AZIMUTH_OFFSET[id] ?? 0);
    }
    this.state.selectedId = id;
    this.emit();
  }

  unplace(id: string) {
    this.state.artifacts[id].placed = false;
    if (this.state.selectedId === id) this.state.selectedId = null;
    this.emit();
  }

  /** 落位后拖动/旋转时调用 */
  moveTo(id: string, x: number, z: number) {
    const a = this.state.artifacts[id];
    a.x = x; a.z = z;
    this.emit();
  }

  setAzimuth(id: string, azimuth: number, propagate = true) {
    const a = this.state.artifacts[id];
    const delta = azimuth - a.azimuth;
    a.azimuth = norm360(azimuth);
    if (propagate && this.state.groupByLayer && delta !== 0) {
      const layer = recordOf(id).layer;
      for (const r of ARTIFACTS) {
        if (r.id === id || r.layer !== layer) continue;
        const s = this.state.artifacts[r.id];
        if (s.placed) s.azimuth = norm360(s.azimuth + delta);
      }
    }
    this.emit();
  }

  resetArtifact(id: string) {
    const r = recordOf(id);
    this.state.artifacts[id] = {
      placed: this.state.artifacts[id].placed,
      x: r.recorded.x, y: r.recorded.y, z: r.recorded.z,
      azimuth: r.recordedAzimuth,
    };
    this.emit();
  }

  resetAll() {
    const placed = new Set(Object.entries(this.state.artifacts).filter(([, a]) => a.placed).map(([id]) => id));
    this.state.artifacts = defaultArtifacts();
    for (const id of placed) this.state.artifacts[id].placed = true;
    this.emit();
  }

  save() {
    const payload = {
      artifacts: this.state.artifacts,
      checklist: this.state.checklist,
      savedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      this.state.savedAt = payload.savedAt;
    } catch { /* 隐私模式等场景下静默失败 */ }
    this.emit();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const payload = JSON.parse(raw);
      if (payload.artifacts) {
        for (const id of Object.keys(this.state.artifacts)) {
          if (payload.artifacts[id]) Object.assign(this.state.artifacts[id], payload.artifacts[id]);
        }
      }
      if (payload.checklist) this.state.checklist = payload.checklist;
      this.state.savedAt = payload.savedAt ?? null;
    } catch { /* 数据损坏则忽略 */ }
  }

  toggleCheck(key: string) {
    this.state.checklist[key] = !this.state.checklist[key];
    this.emit();
  }
}

export function norm360(v: number): number {
  return ((v % 360) + 360) % 360;
}

/** 两方位角的最小差,范围 [-180, 180] */
export function angleDiff(a: number, b: number): number {
  let d = norm360(a) - norm360(b);
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

export const store = new Store();
