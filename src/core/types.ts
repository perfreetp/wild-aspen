// 全局共享类型定义。所有视图(Konva / Three / 切面 / 导出)都以同一套网格坐标为唯一真值。

/** 二维网格, 行优先 Float32Array, j 为行(向北为上时 j 越小越靠北) */
export interface Grid {
  w: number;
  h: number;
  data: Float32Array;
}

/** 通道数据: IR 存亮温 K, VIS 存反照率 0..1 */
export interface ChannelData extends Grid {
  kind: 'IR' | 'VIS';
  name: string;
  unit: string;
  /** 像元地面采样距离 km */
  pxKm: number;
  /** 网格中心对应的地理经度/纬度(仅用于展示) */
  lon0: number;
  lat0: number;
  /** 载入时间戳(毫秒) */
  loadedAt: number;
}

/** 仿射变换: 参考网格像素坐标 (i,j) -> 目标通道像素坐标 (a,b) */
export interface Affine2 {
  // a = c0 + c1*i + c2*j ; b = d0 + d1*i + d2*j
  c0: number; c1: number; c2: number;
  d0: number; d1: number; d2: number;
}

export interface Gcp {
  /** 参考(IR)网格像素坐标 */
  ir: [number, number];
  /** 待配准(VIS)网格像素坐标(含测量噪声) */
  vis: [number, number];
}

export interface GcpResidual {
  index: number;
  dxIr: number; // 换算到 IR 网格像元的残差
  dyIr: number;
  rIr: number;
}

export interface RegResult {
  /** 用控制点最小二乘拟合出的仿射(IR->VIS) */
  affine: Affine2;
  /** 配准前(仅按投影头名义对齐)残差 RMS, 单位 IR 像元 */
  beforeRmsPx: number;
  /** 独立检查点配准后残差 RMS, 单位 IR 像元 */
  rmsPx: number;
  maxPx: number;
  /** 换算地面距离 */
  rmsKm: number;
  maxKm: number;
  /** 控制点残差明细(换算到 IR 像元) */
  gcpResiduals: GcpResidual[];
  /** 配准后 IR 梯度与 VIS 梯度的结构相关系数 */
  ncc: number;
  gcpCount: number;
  checkCount: number;
}

/** 色阶节点, t 为亮温 K, color 为 #rrggbb */
export interface ColorStop {
  id: string;
  t: number;
  color: string;
}

/** 云块(分块)结果 */
export interface CloudBlock {
  id: string;          // C01 ...
  index: number;       // 0 起
  color: string;       // 描边/图例颜色
  /** 云顶亮温极值(最低温 K) */
  minBt: number;
  /** 极值点网格坐标 */
  minPos: [number, number];
  /** 平均亮温 K */
  meanBt: number;
  /** 纹理峰值 0..1 */
  maxTex: number;
  /** 面积(像元数 / km²) */
  areaCells: number;
  areaKm2: number;
  /** 质心网格坐标 */
  centroid: [number, number];
  /** 包围盒 [x0,y0,x1,y1] 网格坐标 */
  bbox: [number, number, number, number];
  /** 平滑后的闭合轮廓环(网格坐标, 可能含多个环) */
  loops: number[][][];
  /** 原始边界线段(网格坐标 flat: x1,y1,x2,y2 ...) */
  segments: Float32Array;
  /** 该块包含的像元索引(切面联动/标签栅格用) */
  cellIndices?: number[];
  /** 贴图/几何贴合偏差 RMS 与最大(米) */
  fitRmsM: number;
  fitMaxM: number;
}

export interface EnhanceParams {
  enabled: boolean;
  /** 边缘提亮强度 0..100 */
  edge: number;
  /** 纹理密集区提亮强度 0..100 */
  tex: number;
}

export interface CompareState {
  enabled: boolean;
  /** 分割线位置 0..1(从左到右), 左=增强前 右=增强后 */
  pos: number;
}

export interface SliceState {
  /** 切面方向角(度), 0 = 东西向(沿线沿 i 方向) */
  angleDeg: number;
  /** 切面位置 0..1(沿法线方向扫过) */
  pos: number;
  /** 三维中是否用切面真实剖切 */
  clip3d: boolean;
}

export interface LayerVisibility {
  base: boolean;
  enhance: boolean;
  contours: boolean;
  labels: boolean;
  coldHighlight: boolean;
  cutLine: boolean;
}

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface EngineSnapshot {
  status: LoadStatus;
  log: string[];
  irName: string;
  visName: string;
  irRange: [number, number] | null;
  visRange: [number, number] | null;
  reg: RegResult | null;
  blocks: CloudBlock[];
  stopCount: number;
  cloudThreshold: number;
  coldThreshold: number;
  enhance: EnhanceParams;
  compare: CompareState;
  slice: SliceState;
  layers: LayerVisibility;
  selectedId: string | null;
  dataSource: string;
}
