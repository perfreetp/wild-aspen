// 应用运行时状态（UI 与 3D 场景共享的唯一状态树）
import type { AnalysisResult, NetLayerConfig, SupportPoint } from './types';
import { createDefaultSupports } from './surveyData';

export type ViewMode = 'perspective' | 'top' | 'photo';
export type PanelTab = 'survey' | 'catalog' | 'rig' | 'layers' | 'analysis' | 'deliver';

export interface DrillLogEntry {
  id: number;
  step: number;
  text: string;
  kind: 'info' | 'action' | 'finding' | 'ok' | 'warn';
  at: string;
}

export interface LayoutState {
  /** manifold-3d WASM 初始化状态 */
  manifoldStatus: 'loading' | 'ready' | 'error';
  /** 选中的厂家产品 id */
  productId: string;
  /** 主网架设高度（杆顶相对当地地面的基准高度，米） */
  heightM: number;
  /** 网面倾斜角（度）与倾斜方向（下坡方位角，度） */
  tiltDeg: number;
  tiltDirDeg: number;
  /** 支撑点（6 个，可拖拽/数值编辑） */
  supports: SupportPoint[];
  /** 加密层配置（1 主网 + 最多 2 加密层） */
  layers: NetLayerConfig[];
  /** 勘察照片（null=查看器关闭；选中卡片高亮不自动弹窗） */
  selectedPhotoId: string | null;
  view: ViewMode;
  photoViewId: string | null;
  /** 图层显隐 */
  showVegetation: boolean;
  showLabels: boolean;
  showAnalysis: boolean;
  showTerrainGrid: boolean;
  showHeatmap: boolean;
  showPhotoMarkers: boolean;
  /** 选中对象 */
  selectedSupportId: string | null;
  selectedVegId: string | null;
  /** manifold 分析结果 */
  analysis: AnalysisResult | null;
  /** 推演进度 0=未开始 1..7 步骤 8=完成 */
  drillStep: number;
  drillRunning: boolean;
  drillLog: DrillLogEntry[];
  /** P-NE 是否已南移 0.6m */
  relocated: boolean;
  /** 方案是否已定稿 */
  finalized: boolean;
  activeTab: PanelTab;
  /** 全局提示 */
  toast: string | null;
  /** 地形/场景光照跟随哪张照片的光照（null = 默认正午） */
  lightingPhotoId: string | null;
}

export function createInitialState(): LayoutState {
  return {
    manifoldStatus: 'loading',
    productId: 'HD-LD85',
    heightM: 2.5,
    tiltDeg: 0,
    tiltDirDeg: 180,
    supports: createDefaultSupports(),
    layers: [
      { index: 1, enabled: true, yOffset: 0.0, phaseFracE: 0, phaseFracN: 0, sagScale: 1.0 },
      { index: 2, enabled: false, yOffset: 0.07, phaseFracE: 0.5, phaseFracN: 0.5, sagScale: 0.92 },
      { index: 3, enabled: false, yOffset: 0.14, phaseFracE: 0.25, phaseFracN: 0.75, sagScale: 0.85 },
    ],
    selectedPhotoId: null,
    view: 'perspective',
    photoViewId: null,
    showVegetation: true,
    showLabels: true,
    showAnalysis: true,
    showTerrainGrid: true,
    showHeatmap: false,
    showPhotoMarkers: false,
    selectedSupportId: null,
    selectedVegId: null,
    analysis: null,
    drillStep: 0,
    drillRunning: false,
    drillLog: [],
    relocated: false,
    finalized: false,
    activeTab: 'catalog',
    toast: null,
    lightingPhotoId: 'PH-NE',
  };
}

export type EngineEvent = 'state' | 'geometry' | 'analysis' | 'manifold';
