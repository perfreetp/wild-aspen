/** 全局数据模型 —— 镜头 / 字幕块 / 转场 */

export type BlockKind = 'subtitle' | 'narration' | 'ui-hint';

/** 画面内分层:字幕在最下、旁白居中、UI 提示在最上 */
export type LayerName = 'subtitle' | 'narration' | 'ui';

export type TransitionType = 'none' | 'fade' | 'fade-up' | 'fade-down' | 'zoom';
export type CameraMove = 'static' | 'push-in' | 'pull-out' | 'pan-left' | 'pan-right';

export interface TransitionConfig {
  type: TransitionType;
  /** 淡入持续帧数(相对块起始) */
  inFrames: number;
  /** 淡出持续帧数(相对块结束) */
  outFrames: number;
}

export interface Shot {
  id: string;
  /** 镜头编号,如 SC-01 */
  code: string;
  name: string;
  /** 全局起始帧 */
  startFrame: number;
  /** 全局结束帧(不含) */
  endFrame: number;
  /** 画面设计尺寸(px) */
  width: number;
  height: number;
  /** 字幕安全框内边距(px) */
  safeMarginX: number;
  safeMarginY: number;
  camera: CameraMove;
  /** 镜头运动量 0~1,相对画面宽/高的比例 */
  cameraAmount: number;
  transition: TransitionConfig;
}

export interface BlockStyle {
  fontSize: number;
  /** 行距倍数 */
  lineHeight: number;
  color: string;
  fontFamily: string;
  bold: boolean;
}

export interface SubtitleBlock {
  id: string;
  shotId: string;
  kind: BlockKind;
  /** 说话角色(字幕块用,同镜头同角色样式联动) */
  character?: string;
  text: string;
  /** 时间轴:全局帧区间 */
  startFrame: number;
  endFrame: number;
  /** 画面坐标:相对镜头画面左上角(px),x/y 为块左上角 */
  x: number;
  y: number;
  width: number;
  style: BlockStyle;
  /** 口型对齐:整体前后偏移帧数 */
  offsetFrames: number;
  locked: boolean;
  /** 断行上限,旁白固定 3 行 */
  maxLines: number;
  /** 块级转场覆盖;不填则跟随镜头转场 */
  transition?: TransitionConfig;
}

export interface ProjectData {
  name: string;
  fps: number;
  shots: Shot[];
  blocks: SubtitleBlock[];
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CameraState {
  scale: number;
  x: number;
  y: number;
}

export const KIND_TO_LAYER: Record<BlockKind, LayerName> = {
  subtitle: 'subtitle',
  narration: 'narration',
  'ui-hint': 'ui',
};

export const LAYER_ORDER: LayerName[] = ['subtitle', 'narration', 'ui'];

export const LAYER_LABEL: Record<LayerName, string> = {
  subtitle: '字幕层',
  narration: '旁白层',
  ui: 'UI 提示层',
};

export const BLOCK_KIND_LABEL: Record<BlockKind, string> = {
  subtitle: '字幕',
  narration: '旁白',
  'ui-hint': 'UI 提示',
};

export const TRANSITION_LABEL: Record<TransitionType, string> = {
  none: '无',
  fade: '淡入淡出',
  'fade-up': '上移淡入',
  'fade-down': '下移淡入',
  zoom: '缩放淡入',
};

export const CAMERA_LABEL: Record<CameraMove, string> = {
  static: '固定',
  'push-in': '推镜',
  'pull-out': '拉镜',
  'pan-left': '左摇',
  'pan-right': '右摇',
};
