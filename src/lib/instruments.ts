// 同族乐器预设：二胡族 / 琵琶族 / 吉他族（示例尺寸，单位 mm，可在面板中按图纸修改）
// 坐标约定：上弦枕定位点默认在 (0,0)，y 轴沿弦向下方为正；
// 琴筒/琴杆矢量轮廓按此图纸坐标系铺底，用户可拖动两个弦枕点做标定微调。
import type { InstrumentSpec } from './types';

const pentatonic = {
  scaleId: 'pentatonic' as const,
  modeId: 'gong',
  temperament: 'equal' as const,
  labelStyle: 'degree' as const,
};

const chromatic = {
  scaleId: 'chromatic' as const,
  modeId: 'chromatic',
  temperament: 'equal' as const,
  labelStyle: 'semitone' as const,
};

export const INSTRUMENTS: InstrumentSpec[] = [
  {
    id: 'erhu-standard',
    familyId: 'erhu',
    familyName: '二胡族（拉弦）',
    name: '标准二胡',
    stringCount: 2,
    nutDefault: { x: 0, y: 0 },
    bridgeDefault: { x: 0, y: 400 },
    nutStringSpan: 10,
    bridgeStringSpan: 16,
    // 六角琴筒：琴马落在蒙皮面中心 (y≈400)
    body: { shape: 'hexagon', length: 130, width: 96, uStart: 335 },
    // 琴杆穿过千斤(y=0)向上延伸至琴头
    neck: { uTop: -300, uBottom: 345, wTop: 22, wBottom: 30, headLength: 70, headWidth: 46 },
    holes: {
      pattern: 'single',
      name: '琴筒蒙皮音窗（主孔）',
      axialRatio: 0.5,
      lateralRatio: 0,
      radiusRatio: 0.42,
      spacing: 1,
      alignMarkerKey: null,
    },
    defaultMusic: { ...pentatonic, markerCount: 12, rootMidi: 62, holePattern: 'single', holeAxialRatio: 0.5, holeLateralRatio: 0, holeRadiusRatio: 0.42, holeSpacing: 1, holeAlignMarkerKey: null },
  },
  {
    id: 'erhu-gaohu',
    familyId: 'erhu',
    familyName: '二胡族（拉弦）',
    name: '高胡（同族小号）',
    stringCount: 2,
    nutDefault: { x: 0, y: 0 },
    bridgeDefault: { x: 0, y: 340 },
    nutStringSpan: 9,
    bridgeStringSpan: 14,
    body: { shape: 'hexagon', length: 112, width: 82, uStart: 284 },
    neck: { uTop: -260, uBottom: 292, wTop: 20, wBottom: 27, headLength: 60, headWidth: 40 },
    holes: {
      pattern: 'single',
      name: '琴筒蒙皮音窗（主孔）',
      axialRatio: 0.5,
      lateralRatio: 0,
      radiusRatio: 0.42,
      spacing: 1,
      alignMarkerKey: null,
    },
    defaultMusic: { ...pentatonic, markerCount: 12, rootMidi: 69, holePattern: 'single', holeAxialRatio: 0.5, holeLateralRatio: 0, holeRadiusRatio: 0.42, holeSpacing: 1, holeAlignMarkerKey: null },
  },
  {
    id: 'pipa-standard',
    familyId: 'pipa',
    familyName: '琵琶族（弹拨）',
    name: '四弦琵琶',
    stringCount: 4,
    nutDefault: { x: 0, y: 0 },
    bridgeDefault: { x: 0, y: 560 },
    nutStringSpan: 26,
    bridgeStringSpan: 40,
    // 梨形音箱：复手(琴马)位于箱体下部约 82% 处
    body: { shape: 'pear', length: 380, width: 260, uStart: 248 },
    // 相/品所在琴杆从弦枕 y=0 向下接入梨箱上部
    neck: { uTop: 0, uBottom: 300, wTop: 34, wBottom: 60, headLength: 130, headWidth: 70 },
    holes: {
      pattern: 'sym-pair',
      name: '琵琶对称音孔',
      axialRatio: 0.55,
      lateralRatio: 0.42,
      radiusRatio: 0.055,
      spacing: 1,
      alignMarkerKey: null,
    },
    defaultMusic: { ...chromatic, markerCount: 24, rootMidi: 57, holePattern: 'sym-pair', holeAxialRatio: 0.55, holeLateralRatio: 0.42, holeRadiusRatio: 0.055, holeSpacing: 1, holeAlignMarkerKey: null },
  },
  {
    id: 'zhongruan',
    familyId: 'pipa',
    familyName: '琵琶族（弹拨）',
    name: '中阮（同族圆箱）',
    stringCount: 4,
    nutDefault: { x: 0, y: 0 },
    bridgeDefault: { x: 0, y: 520 },
    nutStringSpan: 28,
    bridgeStringSpan: 44,
    // 圆形共鸣箱，琴马近圆心
    body: { shape: 'round', length: 420, width: 420, uStart: 290 },
    neck: { uTop: 0, uBottom: 300, wTop: 36, wBottom: 58, headLength: 120, headWidth: 64 },
    holes: {
      pattern: 'three',
      name: '中阮三孔排布',
      axialRatio: 0.5,
      lateralRatio: 0.5,
      radiusRatio: 0.04,
      spacing: 1.15,
      alignMarkerKey: null,
    },
    defaultMusic: { ...chromatic, markerCount: 24, rootMidi: 55, holePattern: 'three', holeAxialRatio: 0.5, holeLateralRatio: 0.5, holeRadiusRatio: 0.04, holeSpacing: 1.15, holeAlignMarkerKey: null },
  },
  {
    id: 'guitar-classical',
    familyId: 'guitar',
    familyName: '吉他族（六弦）',
    name: '古典吉他',
    stringCount: 6,
    nutDefault: { x: 0, y: 0 },
    bridgeDefault: { x: 0, y: 650 },
    nutStringSpan: 52,
    bridgeStringSpan: 60,
    // 箱体上沿约在 12 品(y≈325) 处接入琴颈
    body: { shape: 'guitar', length: 490, width: 380, uStart: 330 },
    neck: { uTop: 0, uBottom: 345, wTop: 52, wBottom: 64, headLength: 180, headWidth: 90 },
    holes: {
      pattern: 'single',
      name: '吉他主音孔',
      axialRatio: 0.31,
      lateralRatio: 0,
      radiusRatio: 0.126,
      spacing: 1,
      alignMarkerKey: null,
    },
    defaultMusic: { ...chromatic, markerCount: 19, rootMidi: 52, holePattern: 'single', holeAxialRatio: 0.31, holeLateralRatio: 0, holeRadiusRatio: 0.126, holeSpacing: 1, holeAlignMarkerKey: null },
  },
  {
    id: 'guitar-folk',
    familyId: 'guitar',
    familyName: '吉他族（六弦）',
    name: '民谣吉他（D 型）',
    stringCount: 6,
    nutDefault: { x: 0, y: 0 },
    bridgeDefault: { x: 0, y: 645 },
    nutStringSpan: 44,
    bridgeStringSpan: 56,
    body: { shape: 'guitar', length: 505, width: 400, uStart: 340 },
    neck: { uTop: 0, uBottom: 355, wTop: 44, wBottom: 60, headLength: 185, headWidth: 96 },
    holes: {
      pattern: 'single',
      name: '吉他主音孔',
      axialRatio: 0.36,
      lateralRatio: 0,
      radiusRatio: 0.12,
      spacing: 1,
      alignMarkerKey: null,
    },
    defaultMusic: { ...chromatic, markerCount: 20, rootMidi: 52, holePattern: 'single', holeAxialRatio: 0.36, holeLateralRatio: 0, holeRadiusRatio: 0.12, holeSpacing: 1, holeAlignMarkerKey: null },
  },
];

export function getInstrument(id: string): InstrumentSpec {
  return INSTRUMENTS.find((i) => i.id === id) ?? INSTRUMENTS[0];
}

export function familyMembers(familyId: string): InstrumentSpec[] {
  return INSTRUMENTS.filter((i) => i.familyId === familyId);
}
