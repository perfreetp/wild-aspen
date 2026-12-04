// 音阶 / 调式 / 律制 / 弦长比例计算
import type { LabelStyle, MusicConfig, TemperamentId } from './types';

export interface ModeDef {
  id: string;
  name: string;
  /** 相对调式主音的半音程序列（一个八度内，不含八度终点） */
  intervals: number[];
  /** 每个音级的中文名 */
  degreeNames: string[];
}

export interface ScaleDef {
  id: MusicConfig['scaleId'];
  name: string;
  modes: ModeDef[];
}

// 中国五声 / 七声调式与十二平均律半音品位
export const SCALES: ScaleDef[] = [
  {
    id: 'chromatic',
    name: '十二半音（品位）',
    modes: [
      {
        id: 'chromatic',
        name: '半音序列',
        intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        degreeNames: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'],
      },
    ],
  },
  {
    id: 'pentatonic',
    name: '五声音阶',
    modes: [
      { id: 'gong', name: '宫调式（大调五声）', intervals: [0, 2, 4, 7, 9], degreeNames: ['宫', '商', '角', '徵', '羽'] },
      { id: 'shang', name: '商调式', intervals: [0, 2, 5, 7, 10], degreeNames: ['商', '角', '徵', '羽', '宫'] },
      { id: 'jiao', name: '角调式', intervals: [0, 3, 5, 8, 10], degreeNames: ['角', '徵', '羽', '宫', '商'] },
      { id: 'zhi', name: '徵调式', intervals: [0, 2, 5, 7, 9], degreeNames: ['徵', '羽', '宫', '商', '角'] },
      { id: 'yu', name: '羽调式（小调五声）', intervals: [0, 3, 5, 7, 10], degreeNames: ['羽', '宫', '商', '角', '徵'] },
    ],
  },
  {
    id: 'heptatonic',
    name: '七声音阶',
    modes: [
      { id: 'major', name: '自然大调', intervals: [0, 2, 4, 5, 7, 9, 11], degreeNames: ['1', '2', '3', '4', '5', '6', '7'] },
      { id: 'minor', name: '自然小调', intervals: [0, 2, 3, 5, 7, 8, 10], degreeNames: ['1', '2', '3', '4', '5', '6', '7'] },
      { id: 'dorian', name: '多利亚', intervals: [0, 2, 3, 5, 7, 9, 10], degreeNames: ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'] },
      { id: 'mixolydian', name: '混合利底亚', intervals: [0, 2, 4, 5, 7, 9, 10], degreeNames: ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'] },
      { id: 'qingyue', name: '清乐（宫七声）', intervals: [0, 2, 4, 5, 7, 9, 11], degreeNames: ['宫', '商', '角', '清角', '徵', '羽', '变宫'] },
      { id: 'yayue', name: '雅乐（宫七声）', intervals: [0, 2, 4, 6, 7, 9, 11], degreeNames: ['宫', '商', '角', '变徵', '徵', '羽', '变宫'] },
      { id: 'yanyue', name: '燕乐（宫七声）', intervals: [0, 2, 4, 5, 7, 8, 10], degreeNames: ['宫', '商', '角', '清角', '徵', '羽', '闰'] },
    ],
  },
];

export const TEMPERAMENTS: { id: TemperamentId; name: string; hint: string }[] = [
  { id: 'equal', name: '十二平均律', hint: 'f = 2^(k/12)，品位等比收缩' },
  { id: 'just', name: '纯律', hint: '大三度 5/4 等纯音程比' },
  { id: 'pythagorean', name: '五度相生律', hint: '以 3/2 五度堆叠生律' },
];

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** 第 k 个半音（k 可为任意非负整数，跨八度自动翻倍）相对空弦的频率比 */
export function frequencyRatio(k: number, temp: TemperamentId): number {
  const oct = Math.floor(k / 12);
  const s = ((k % 12) + 12) % 12;
  let r: number;
  if (temp === 'equal') {
    r = Math.pow(2, s / 12);
  } else if (temp === 'just') {
    // 纯律半音表（常用变体）
    const table = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8];
    r = table[s];
  } else {
    // 五度相生律半音表
    const table = [1, 256 / 243, 9 / 8, 32 / 27, 81 / 64, 4 / 3, 1024 / 729, 3 / 2, 128 / 81, 27 / 16, 16 / 9, 243 / 128];
    r = table[s];
  }
  return r * Math.pow(2, oct);
}

/**
 * 有效弦长 L（上弦枕→下弦枕）下，第 k 个半音音位距上弦枕的距离 mm。
 * 发音段为 音位→下弦枕，长度 = L / 频率比，故 x = L * (1 - 1/r)。
 */
export function positionDistance(k: number, scaleLength: number, temp: TemperamentId): number {
  const r = frequencyRatio(k, temp);
  return scaleLength * (1 - 1 / r);
}

export interface ScaleStep {
  /** 全局半音偏移（跨八度累加） */
  semitones: number;
  /** 调式内音级序号（0 起） */
  degreeIndex: number;
  /** 八度序号（0 = 主音所在八度） */
  octave: number;
  degreeName: string;
  noteName: string;
}

/**
 * 按音阶/调式展开出有序音位序列（从空弦之后第一个音开始）。
 * 返回前 count 个音位；chromatic 模式下第 i 个即第 i 品（半音数 = i）。
 */
export function buildScaleSteps(music: MusicConfig): ScaleStep[] {
  const scale = SCALES.find((s) => s.id === music.scaleId) ?? SCALES[0];
  const mode = scale.modes.find((m) => m.id === music.modeId) ?? scale.modes[0];
  const steps: ScaleStep[] = [];
  // 跨八度顺序展开音级，直到凑够 markerCount 个标记
  for (let oct = 0; oct < 16 && steps.length < music.markerCount; oct++) {
    for (let d = 0; d < mode.intervals.length; d++) {
      const semis = oct * 12 + mode.intervals[d];
      if (semis === 0 && oct === 0) continue; // 跳过空弦主音（弦枕点本身）
      const midi = music.rootMidi + semis;
      steps.push({
        semitones: semis,
        degreeIndex: d,
        octave: oct,
        degreeName: mode.degreeNames[d] ?? `${d + 1}`,
        noteName: NOTE_NAMES[((midi % 12) + 12) % 12],
      });
      if (steps.length >= music.markerCount) break;
    }
  }
  return steps;
}

/** 生成标记显示标签 */
export function markerLabel(step: ScaleStep, music: MusicConfig, index: number): string {
  if (music.labelStyle === 'semitone' || music.scaleId === 'chromatic') {
    return music.scaleId === 'chromatic' ? String(step.semitones) : `${step.semitones}`;
  }
  if (music.labelStyle === 'note') return step.noteName;
  // degree：音级名 + 跨八度上标
  const base = step.degreeName;
  return step.octave > 0 ? `${base}${step.octave === 1 ? '¹' : step.octave === 2 ? '²' : step.octave === 3 ? '³' : `+${step.octave}`}` : base;
}

export function getMode(music: MusicConfig): ModeDef {
  const scale = SCALES.find((s) => s.id === music.scaleId) ?? SCALES[0];
  return scale.modes.find((m) => m.id === music.modeId) ?? scale.modes[0];
}
