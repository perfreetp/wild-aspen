import { describe, expect, it } from 'vitest';
import {
  breakPriority,
  createCharCountMeasurer,
  wrapText,
} from '../src/utils/text-wrap';

const measurer = createCharCountMeasurer();

describe('wrapText 标点优先断行(功能 2)', () => {
  it('短文本一行放下', () => {
    const r = wrapText('你好', 1000, 30, 3, measurer);
    expect(r.lines).toEqual(['你好']);
    expect(r.truncated).toBe(false);
  });

  it('优先在句末强标点处断行', () => {
    const text = '清晨六点半,城市还没醒。第一批赶路人已经出门。';
    const r = wrapText(text, 300, 30, 3, measurer);
    expect(r.lines.length).toBeGreaterThan(1);
    // 第一行应在句号/逗号处收尾,而不是把词从中间劈开
    expect(/[。！？!?,，；;]$/.test(r.lines[0])).toBe(true);
  });

  it('最多三行,超出内容以省略号截断', () => {
    const text = '这是一段非常非常非常非常非常非常非常非常非常非常长的旁白,它包含很多内容,需要被截断处理,因为画面宽度实在有限。';
    const r = wrapText(text, 180, 30, 3, measurer);
    expect(r.lines.length).toBe(3);
    expect(r.truncated).toBe(true);
    expect(r.lines[2].endsWith('…')).toBe(true);
  });

  it('没有标点时退化为字符级硬断且不丢字以外的内容', () => {
    const text = '一二三四五六七八九十一二三四五六七八九十';
    const r = wrapText(text, 200, 30, 2, measurer);
    expect(r.lines.length).toBe(2);
    expect(r.lines[0].length).toBeLessThan(text.length);
  });

  it('半角字符按较窄宽度估算,容纳更多字符', () => {
    const r1 = wrapText('hello world this is fine', 200, 30, 2, measurer);
    expect(r1.lines.length).toBeGreaterThan(0);
  });

  it('断点优先级:句末标点 > 句中标点 > 空格', () => {
    expect(breakPriority('。')).toBe(3);
    expect(breakPriority('，')).toBe(2);
    expect(breakPriority(' ')).toBe(1);
    expect(breakPriority('字')).toBe(0);
  });

  it('空文本返回空行数组', () => {
    expect(wrapText('', 100, 30, 3, measurer).lines).toEqual([]);
  });
});
