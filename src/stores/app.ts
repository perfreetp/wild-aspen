import { writable } from 'svelte/store';
import type {
  CutState,
  GoodsDisplay,
  LayerVisibility,
} from '../types';

export const cutState = writable<CutState>({
  mode: 'longitudinal',
  longitudinalX: 0,
  longitudinalKeep: 'positive',
  transverseZ: 2.2,
  transverseKeep: 'positive',
});

export const layerVisibility = writable<LayerVisibility>({
  pit: false,
  brick: true,
  plaster: true,
  fragments: true,
  goods: true,
});

export const goodsDisplay = writable<GoodsDisplay>('all');

/** 当前选中的残片(用于调归位与影像面板)。 */
export const selectedFragment = writable<string | null>('M037');

/** 归位微调量(米);M037 初始带登记偏差,调回 0 即归位。 */
export const fragmentNudge = writable<Record<string, { du: number; dv: number; dn: number }>>({
  M037: { du: 0, dv: -0.09, dn: 0.05 },
});

export const activePreset = writable<string>('mouth');

/** Worker 剖切耗时(毫秒),用于流畅度自检显示。 */
export const cutPerf = writable<{ elapsed: number; meshCount: number }>({ elapsed: 0, meshCount: 0 });
