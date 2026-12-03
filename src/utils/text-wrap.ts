/**
 * 旁白长句按画面宽度断行(功能 2)
 * - 断点优先落在标点处
 * - 最多 maxLines 行,超出的内容并入最后一行(加省略号)
 *
 * 宽度测量通过 TextMeasurer 注入,保证算法本身是纯函数、可单测。
 */

export interface TextMeasurer {
  /** 返回给定文本在指定字号下的宽度(px) */
  measure(text: string, fontSize: number): number;
}

/** 浏览器 canvas 实现 */
export class CanvasTextMeasurer implements TextMeasurer {
  private ctx: CanvasRenderingContext2D;
  private lastFont = '';
  private lastFamily = '';

  constructor(private fontFamily: string) {
    const canvas = document.createElement('canvas');
    this.ctx = canvas.getContext('2d')!;
  }

  measure(text: string, fontSize: number): number {
    const font = `${fontSize}px ${this.fontFamily}`;
    if (font !== this.lastFont || this.fontFamily !== this.lastFamily) {
      this.ctx.font = font;
      this.lastFont = font;
      this.lastFamily = this.fontFamily;
    }
    return this.ctx.measureText(text).width;
  }
}

/** 单元测试用:按字符数估算宽度(中文 1 字宽 ≈ fontSize) */
export function createCharCountMeasurer(): TextMeasurer {
  return {
    measure(text: string, fontSize: number): number {
      let w = 0;
      for (const ch of text) {
        // 半角字符按 0.55 字宽估算
        w += /[\x00-\xff]/.test(ch) ? fontSize * 0.55 : fontSize;
      }
      return w;
    },
  };
}

/**
 * 断点优先级:
 * 3 —— 句末强标点(。!?!… 等),断行后阅读停顿最自然
 * 2 —— 句中标点(,、;:,等)
 * 1 —— 空格
 * 0 —— 不可断
 */
export function breakPriority(ch: string): number {
  if (/[。！？!?…；;]/.test(ch)) return 3;
  if (/[，、,：:—–·）)】」』》]/.test(ch)) return 2;
  if (/\s/.test(ch)) return 1;
  return 0;
}

export interface WrapResult {
  lines: string[];
  /** 是否因 maxLines 截断并追加了省略号 */
  truncated: boolean;
}

/**
 * 贪心断行:
 * 1. 在"放得下"的候选断点里,选优先级最高、且最靠后的位置
 * 2. 没有标点候选时,退回字符级硬断
 * 3. 最后一行超量时以省略号收尾
 */
export function wrapText(
  text: string,
  maxWidth: number,
  fontSize: number,
  maxLines: number,
  measurer: TextMeasurer,
): WrapResult {
  const source = text.replace(/\s*\n\s*/g, ' ').trim();
  if (!source) return { lines: [], truncated: false };

  // 整句放得下:一行
  if (measurer.measure(source, fontSize) <= maxWidth) {
    return { lines: [source], truncated: false };
  }

  const lines: string[] = [];
  let remaining = source;

  while (remaining.length > 0 && lines.length < maxLines) {
    const isLastSlot = lines.length === maxLines - 1;

    // 最后一行:剩余内容放得下就直接收尾,放不下做省略号截断
    if (isLastSlot) {
      if (measurer.measure(remaining, fontSize) <= maxWidth) {
        lines.push(remaining);
        return { lines, truncated: false };
      }
      lines.push(truncateWithEllipsis(remaining, maxWidth, fontSize, measurer));
      return { lines, truncated: true };
    }

    if (measurer.measure(remaining, fontSize) <= maxWidth) {
      lines.push(remaining);
      return { lines, truncated: false };
    }

    const cut = findBestBreak(remaining, maxWidth, fontSize, measurer);
    if (cut <= 0) {
      // 理论上不会发生(硬断兜底),防御性处理
      lines.push(remaining);
      return { lines, truncated: false };
    }
    lines.push(remaining.slice(0, cut).trimEnd());
    remaining = remaining.slice(cut).trimStart();
  }

  return { lines, truncated: false };
}

/** 在可容纳范围内找最佳断点下标(断点字符本身留在上一行末尾) */
function findBestBreak(
  text: string,
  maxWidth: number,
  fontSize: number,
  measurer: TextMeasurer,
): number {
  let bestIndex = -1;
  let bestPriority = -1;
  let lastFitIndex = -1;

  for (let i = 1; i < text.length; i++) {
    const candidate = text.slice(0, i);
    if (measurer.measure(candidate, fontSize) > maxWidth) break;
    lastFitIndex = i;
    const p = breakPriority(text[i - 1]);
    // 同优先级取更靠后的断点(行填充更饱满)
    if (p >= bestPriority && p > 0) {
      bestPriority = p;
      bestIndex = i;
    }
  }

  if (bestIndex > 0) return bestIndex;
  // 无标点候选:在最后一个放得下的位置硬断
  return lastFitIndex > 0 ? lastFitIndex : 1;
}

function truncateWithEllipsis(
  text: string,
  maxWidth: number,
  fontSize: number,
  measurer: TextMeasurer,
): string {
  const ellipsis = '…';
  const ellipsisWidth = measurer.measure(ellipsis, fontSize);
  let result = '';
  for (let i = 1; i <= text.length; i++) {
    const candidate = text.slice(0, i);
    if (measurer.measure(candidate, fontSize) + ellipsisWidth > maxWidth) break;
    result = candidate;
  }
  return (result || text.slice(0, 1)) + ellipsis;
}
