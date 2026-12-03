import type { BlockStyle, TransitionConfig } from './types';

export const STORAGE_KEY = 'shot-subtitle-layout-project-v1';

export const DEFAULT_STYLE: BlockStyle = {
  fontSize: 36,
  lineHeight: 1.4,
  color: '#ffffff',
  fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
  bold: false,
};

export const NARRATION_STYLE: BlockStyle = {
  fontSize: 30,
  lineHeight: 1.5,
  color: '#ffe9a8',
  fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
  bold: false,
};

export const UI_HINT_STYLE: BlockStyle = {
  fontSize: 24,
  lineHeight: 1.3,
  color: '#9be7ff',
  fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
  bold: true,
};

export const DEFAULT_TRANSITION: TransitionConfig = {
  type: 'fade',
  inFrames: 8,
  outFrames: 8,
};

/** 吸附阈值(px) */
export const SNAP_THRESHOLD = 12;
/** 层间避让提示阈值(px) */
export const AVOIDANCE_THRESHOLD = 16;
/** 旁白最大行数 */
export const NARRATION_MAX_LINES = 3;
/** 时间标尺每帧像素(默认缩放) */
export const TIMELINE_PX_PER_FRAME = 4;
/** 时间标尺最小块宽(帧) */
export const MIN_BLOCK_DURATION = 2;

export const LAYER_Z: Record<string, number> = {
  subtitle: 10,
  narration: 20,
  ui: 30,
};
