import { describe, expect, it } from 'vitest';
import { frameToTimecode, parseFrameInput, timecodeToFrame } from '../src/utils/time';

describe('帧与时间码换算', () => {
  it('帧转时间码(25fps)', () => {
    expect(frameToTimecode(0, 25)).toBe('00:00:00:00');
    expect(frameToTimecode(25, 25)).toBe('00:00:01:00');
    expect(frameToTimecode(3661, 25)).toBe('00:02:26:11');
  });

  it('时间码转帧', () => {
    expect(timecodeToFrame('00:00:01:00', 25)).toBe(25);
    expect(timecodeToFrame('00:02:26:11', 25)).toBe(3661);
    expect(timecodeToFrame('bad', 25)).toBeNull();
  });

  it('parseFrameInput 同时接受纯帧号和时间码', () => {
    expect(parseFrameInput('120', 25)).toBe(120);
    expect(parseFrameInput('00:00:01:00', 25)).toBe(25);
    expect(parseFrameInput('nonsense', 25)).toBeNull();
  });

  it('负帧号带负号输出(口型偏移可能产生负区间)', () => {
    expect(frameToTimecode(-5, 25)).toBe('-00:00:00:05');
    expect(frameToTimecode(-30, 25)).toBe('-00:00:01:05');
  });
});
