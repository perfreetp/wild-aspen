/**
 * 发掘记录数据 —— 全站仪实测墓室尺寸 / 顶面曲率,以及发掘日记中的随葬品
 * 编号、出土坐标(米,墓室中心为原点,X 向东、Z 向南、Y 向上)与方位角
 * (度,北为 0,顺时针)。换真实项目时只需替换本文件。
 */

export interface TombSpec {
  /** 墓室内净尺寸 */
  width: number;   // X,东西
  length: number;  // Z,南北
  wallHeight: number;
  /** 穹窿顶矢高(全站仪拟合为抛物线) */
  vaultRise: number;
  wallThickness: number;
  /** 墓道(南侧) */
  passage: { width: number; length: number; rise: number };
  /** 墓圹开口外扩 */
  pitMargin: number;
}

export const TOMB: TombSpec = {
  width: 3.40,
  length: 4.60,
  wallHeight: 1.90,
  vaultRise: 0.95,
  wallThickness: 0.24,
  passage: { width: 1.20, length: 3.00, rise: 1.20 },
  pitMargin: 0.50,
};

export type Layer = '上层' | '下层';

export interface ArtifactRecord {
  id: string;        // 器物编号,如 M1:037
  shortId: string;   // 列表显示用短号,如 037
  name: string;
  material: '陶' | '漆' | '铜';
  shape: 'jar' | 'box' | 'flat' | 'figure';
  /** 占位体尺寸(米):x 宽、y 高、z 深 */
  dims: { w: number; h: number; d: number };
  /** 发掘日记记录的出土坐标(占位体中心) */
  recorded: { x: number; y: number; z: number };
  /** 发掘日记记录的方位角(度) */
  recordedAzimuth: number;
  layer: Layer;
  note?: string;
}

export const ARTIFACTS: ArtifactRecord[] = [
  { id: 'M1:001', shortId: '001', name: '漆案',   material: '漆', shape: 'box',    dims: { w: 0.80, h: 0.25, d: 0.45 }, recorded: { x:  1.02, y: 0.125, z: -0.55 }, recordedAzimuth:  95, layer: '下层' },
  { id: 'M1:002', shortId: '002', name: '陶罐',   material: '陶', shape: 'jar',    dims: { w: 0.30, h: 0.36, d: 0.30 }, recorded: { x:  0.30, y: 0.180, z: -1.20 }, recordedAzimuth:  80, layer: '下层' },
  { id: 'M1:003', shortId: '003', name: '陶俑',   material: '陶', shape: 'figure', dims: { w: 0.22, h: 0.60, d: 0.22 }, recorded: { x: -0.90, y: 0.300, z:  0.40 }, recordedAzimuth: 180, layer: '下层' },
  { id: 'M1:004', shortId: '004', name: '铜镜',   material: '铜', shape: 'flat',   dims: { w: 0.22, h: 0.03, d: 0.22 }, recorded: { x: -0.35, y: 0.015, z: -0.90 }, recordedAzimuth:   0, layer: '下层' },
  { id: 'M1:005', shortId: '005', name: '陶鼎',   material: '陶', shape: 'jar',    dims: { w: 0.42, h: 0.50, d: 0.42 }, recorded: { x: -1.05, y: 0.250, z: -1.50 }, recordedAzimuth: 270, layer: '下层' },
  { id: 'M1:006', shortId: '006', name: '漆盒',   material: '漆', shape: 'box',    dims: { w: 0.30, h: 0.12, d: 0.20 }, recorded: { x:  0.75, y: 0.310, z: -0.45 }, recordedAzimuth: 100, layer: '上层', note: '置于漆案上' },
  { id: 'M1:007', shortId: '007', name: '陶仓',   material: '陶', shape: 'jar',    dims: { w: 0.36, h: 0.70, d: 0.36 }, recorded: { x: -0.60, y: 0.350, z:  1.10 }, recordedAzimuth:  10, layer: '下层' },
  { id: 'M1:008', shortId: '008', name: '铜弩机', material: '铜', shape: 'box',    dims: { w: 0.18, h: 0.10, d: 0.12 }, recorded: { x:  0.20, y: 0.050, z:  0.85 }, recordedAzimuth: 205, layer: '下层' },
  { id: 'M1:009', shortId: '009', name: '陶井',   material: '陶', shape: 'jar',    dims: { w: 0.34, h: 0.60, d: 0.34 }, recorded: { x: -1.20, y: 0.300, z:  1.60 }, recordedAzimuth:   0, layer: '下层' },
  { id: 'M1:010', shortId: '010', name: '陶壶',   material: '陶', shape: 'jar',    dims: { w: 0.28, h: 0.42, d: 0.28 }, recorded: { x:  0.85, y: 0.210, z:  1.30 }, recordedAzimuth: 160, layer: '下层' },
  { id: 'M1:011', shortId: '011', name: '五铢钱串', material: '铜', shape: 'flat', dims: { w: 0.26, h: 0.06, d: 0.10 }, recorded: { x:  0.45, y: 0.030, z:  0.10 }, recordedAzimuth:  75, layer: '上层' },
  // 037 号陶壶:落位时方位角比日记(140°)偏了约 15°,留给第二屏校正
  { id: 'M1:037', shortId: '037', name: '陶壶',   material: '陶', shape: 'jar',    dims: { w: 0.28, h: 0.42, d: 0.28 }, recorded: { x:  1.10, y: 0.460, z: -0.50 }, recordedAzimuth: 140, layer: '上层', note: '压于漆案之上,日记特别记录朝向' },
];

/** 初始落位与日记的偏差(演示用):037 方位角偏 -15° */
export const INITIAL_AZIMUTH_OFFSET: Record<string, number> = { 'M1:037': -15 };

export interface MuralRegion {
  name: string;
  wall: 'east' | 'west' | 'north';
  /** 墙面上的区域:沿墙方向起止 + 高度起止(米) */
  along: [number, number];   // east/west 墙为 z 范围,north 墙为 x 范围
  height: [number, number];
  color: number;
  fragile: boolean;          // 起甲区等需要保持间距的区域
}

export const MURALS: MuralRegion[] = [
  { name: '东壁起甲区', wall: 'east',  along: [-1.20, 0.20], height: [0.30, 1.50], color: 0xc0392b, fragile: true },
  { name: '西壁壁画',   wall: 'west',  along: [-1.80, -0.20], height: [0.30, 1.50], color: 0x2980b9, fragile: false },
  { name: '北壁壁画',   wall: 'north', along: [-1.00, 1.00], height: [0.30, 1.50], color: 0x27ae60, fragile: false },
];

/** 器物与壁画(尤其起甲区)的最小安全间距(米) */
export const MURAL_SAFE_DISTANCE = 0.25;

export const LAYER_RANK: Record<Layer, number> = { '下层': 0, '上层': 1 };
