import type { SubtitleBlock } from './types';
import { CanvasTextMeasurer, type TextMeasurer, wrapText, type WrapResult } from './utils/text-wrap';

export const BLOCK_PADDING = 12;

const measurerCache = new Map<string, TextMeasurer>();

export function getMeasurer(fontFamily: string): TextMeasurer {
  let m = measurerCache.get(fontFamily);
  if (!m) {
    m = new CanvasTextMeasurer(fontFamily);
    measurerCache.set(fontFamily, m);
  }
  return m;
}

export interface BlockLayout {
  wrap: WrapResult;
  height: number;
  width: number;
}

/** 计算块的断行结果与实际高度(画布渲染与避让检测共用) */
export function layoutBlock(block: SubtitleBlock): BlockLayout {
  const measurer = getMeasurer(block.style.fontFamily);
  const innerWidth = Math.max(40, block.width - BLOCK_PADDING * 2);
  const wrap = wrapText(
    block.text,
    innerWidth,
    block.style.fontSize,
    block.maxLines,
    measurer,
  );
  const lineCount = Math.max(1, wrap.lines.length);
  const height =
    lineCount * block.style.fontSize * block.style.lineHeight + BLOCK_PADDING * 2;
  return { wrap, height, width: block.width };
}
