// 核心数据模型 —— 全部几何单位均为毫米(mm)，坐标系：
// x = 横向(左右)，y = 纵向(沿琴杆/弦方向，向下为正)。
// 乐器规格以“上弦枕默认点 (0,0)”为原点，默认弦轴沿 +y。

export interface Vec {
  x: number;
  y: number;
}

export type LayerId =
  | 'images'
  | 'outline'
  | 'strings'
  | 'positions'
  | 'holes'
  | 'ghosts'
  | 'labels';

export type ToolId = 'select' | 'image' | 'calibrate';

export type ImageKind = 'photo' | 'drawing';

export interface ImageLayer {
  id: string;
  name: string;
  kind: ImageKind;
  dataUrl: string;
  naturalW: number;
  naturalH: number;
  visible: boolean;
  opacity: number; // 0..1
  /** 图片左上角在 mm 世界坐标中的位置（旋转绕左上角） */
  x: number;
  y: number;
  /** 每像素对应多少毫米 */
  mmPerPx: number;
  rotation: number; // 弧度
}

export type BodyShape = 'hexagon' | 'pear' | 'round' | 'guitar';

export interface BodySpec {
  shape: BodyShape;
  /** 共鸣箱沿弦方向长度 mm */
  length: number;
  /** 共鸣箱最大宽度 mm（横向） */
  width: number;
  /** 箱体顶端相对于上弦枕(原点)的纵向坐标 y */
  uStart: number;
}

export interface NeckSpec {
  /** 琴杆顶端(琴头方向) y */
  uTop: number;
  /** 琴杆与琴筒交接处 y */
  uBottom: number;
  /** 上端(弦枕处)杆宽 */
  wTop: number;
  /** 下端(接箱处)杆宽 */
  wBottom: number;
  /** 琴头长度（0 表示无独立琴头） */
  headLength: number;
  headWidth: number;
}

export type HolePattern = 'single' | 'sym-pair' | 'three' | 'five';

export interface HoleTemplate {
  pattern: HolePattern;
  name: string;
  /** 主孔纵向位置：占箱体长度比例(自 uStart 起) */
  axialRatio: number;
  /** 副孔横向偏移：占箱体半宽比例 */
  lateralRatio: number;
  /** 孔半径：占箱体宽度比例 */
  radiusRatio: number;
  /** 孔间相对间距系数（可调相对关系） */
  spacing: number;
  /** 纵向对齐到哪个音位标记的语义 id（null = 按箱体比例） */
  alignMarkerKey: string | null;
}

export interface InstrumentSpec {
  id: string;
  familyId: string;
  familyName: string;
  name: string;
  stringCount: number;
  /** 上弦枕定位点默认坐标 */
  nutDefault: Vec;
  /** 下弦枕/琴马定位点默认坐标 */
  bridgeDefault: Vec;
  /** 弦在弦枕处的总跨度 mm */
  nutStringSpan: number;
  /** 弦在琴马处的总跨度 mm */
  bridgeStringSpan: number;
  body: BodySpec;
  neck: NeckSpec;
  holes: HoleTemplate;
  /** 建议的音阶/调式初始设置（切换同族乐器时保留用户当前设置，此值仅用于首次） */
  defaultMusic: MusicConfig;
}

export type ScaleId = 'chromatic' | 'pentatonic' | 'heptatonic';
export type TemperamentId = 'equal' | 'just' | 'pythagorean';
export type LabelStyle = 'degree' | 'semitone' | 'note';

export interface MusicConfig {
  scaleId: ScaleId;
  /** 调式 id，见 music.ts 中 SCALES */
  modeId: string;
  temperament: TemperamentId;
  /** 铺出的标记数量（自上弦枕向下第 1..N 个音位） */
  markerCount: number;
  labelStyle: LabelStyle;
  /** 基准音 MIDI（用于音名标签），默认 62 = D4（二胡内弦常用 D） */
  rootMidi: number;
  /** 音孔排布参数（随乐器规格初始化，用户可调） */
  holePattern: HolePattern;
  holeAxialRatio: number;
  holeLateralRatio: number;
  holeRadiusRatio: number;
  holeSpacing: number;
  holeAlignMarkerKey: string | null;
}

export type PointGroup = 'string-positions' | 'sound-holes' | 'reference';

export interface MarkerPoint {
  id: string;
  /** 布局槽位 key，如 pos-3 / hole-1 / nut / bridge */
  slotKey: string;
  group: PointGroup;
  label: string;
  /** 当前位置（可被拖动）mm */
  pos: Vec;
  /** 最近一次自动计算的标准位置 mm */
  canonical: Vec;
  /** 首次手工拖走时冻结的原位置虚影 mm */
  ghost: Vec | null;
  /** 手工校正锁定：重算不覆盖 pos */
  locked: boolean;
  /** 是否可拖动 */
  draggable: boolean;
  /** 该标记对应的半音偏移（相对空弦） */
  semitones?: number;
  /** 与上一标记的间距 mm（均匀性检查用） */
  gap?: number;
  /** 音孔序号/角色 */
  holeRole?: string;
  /** 音孔半径 mm（仅音孔点） */
  radius?: number;
}

export interface LayerState {
  visible: boolean;
  opacity: number;
}

export interface UiState {
  tool: ToolId;
  selectedImageId: string | null;
  selectedPointId: string | null;
  zoom: number;
  cursorMm: Vec | null;
  showGapLabels: boolean;
  showDimensions: boolean;
  /** 标定流程：已点击的第一个点（mm 世界坐标 + 对应图像像素坐标） */
  calibration: {
    imageId: string;
    p1World: Vec;
    p1Pixel: Vec;
  } | null;
  exportOpen: boolean;
  toast: string | null;
}

export interface ProjectState {
  version: number;
  instrumentId: string;
  /** 当前乐器的图纸规格（可在面板中按图纸尺寸编辑） */
  spec: InstrumentSpec;
  music: MusicConfig;
  imagesByInstrument: Record<string, ImageLayer[]>;
  nut: Vec;
  bridge: Vec;
  points: MarkerPoint[];
  layers: Record<LayerId, LayerState>;
  ui: UiState;
  /** 工程格式版本 */
  version: number;
}
