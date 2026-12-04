/** 全局类型定义。坐标系:米制,X=横向(东+),Y=竖直(上+),Z=墓道方向(墓室+)。 */

export type Vec3 = [number, number, number];

/** 独立图层:各层实体互不合并,可单独显隐 */
export type LayerId = 'pit' | 'brick' | 'plaster' | 'fragments' | 'goods';

export type CutMode = 'none' | 'longitudinal' | 'transverse' | 'both';

/** 断口保留侧 */
export type KeepSide = 'positive' | 'negative';

/** 壁画残损分区(残片局部归一化坐标 0..1) */
export interface DamageZone {
  id: string;
  kind: 'crack' | 'loss' | 'flaking' | 'stain';
  label: string;
  polygon: Array<[number, number]>;
}

export type WallSurface =
  | 'west-wall'
  | 'east-wall'
  | 'front-wall'
  | 'rear-wall'
  | 'vault'
  | 'dome';

export interface FragmentSpec {
  /** 揭取块编号,如 M037 */
  id: string;
  number: number;
  surface: WallSurface;
  /** 壁面二维定位(米),vault/dome 上解释为角度参数 */
  u: number;
  v: number;
  width: number;
  height: number;
  damageZones: DamageZone[];
  /** 修复师登记的初始归位偏移;第 37 块故意带登记偏差 */
  initialNudge?: { du: number; dv: number; dn: number };
  note?: string;
}

export type GoodsKind = 'pottery' | 'lamp' | 'figurine' | 'bronze' | 'stone';

export interface GoodsSpec {
  id: string;
  /** 随葬品编号 */
  number: number;
  /** 原位图编号(为空表示原位图未收录、已揭取) */
  planId: string | null;
  kind: GoodsKind;
  position: Vec3;
  rotationY: number;
  scale: number;
  label: string;
}

/** 全站仪测量 + 顶面曲率参数(米)。替换此对象即可接入真实测绘数据。 */
export interface SurveySpec {
  chamber: {
    xMin: number;
    xMax: number;
    zMin: number;
    zMax: number;
    floorY: number;
    springY: number;
    innerR: number;
    wallThickness: number;
    domeInnerR: number;
    domeShellThickness: number;
    domeCenterZ: number;
  };
  passage: {
    zStart: number;
    zEnd: number;
    halfWidth: number;
    floorStartY: number;
    floorEndY: number;
    groundY: number;
    liningThickness: number;
  };
  pit: {
    margin: number;
    topY: number;
  };
  plasterThickness: number;
  fragmentThickness: number;
}

export interface CutState {
  mode: CutMode;
  /** 纵剖面 x = longitudinalX,沿墓道中线(x=0)推进 */
  longitudinalX: number;
  longitudinalKeep: KeepSide;
  /** 横剖面 z = transverseZ,在墓室内平移 */
  transverseZ: number;
  transverseKeep: KeepSide;
}

export interface ViewPreset {
  id: string;
  name: string;
  camera: { position: Vec3; target: Vec3 };
  cut: Omit<CutState, 'mode'> & { mode: CutMode };
}

export interface LayerVisibility {
  pit: boolean;
  brick: boolean;
  plaster: boolean;
  fragments: boolean;
  goods: boolean;
}

export type GoodsDisplay = 'all' | 'plan-only' | 'hidden';

/** 可送入 manifold 的三角网格 */
export interface MeshData {
  vertices: Float32Array;
  triangles: Uint32Array;
}

export interface BuiltLayer {
  layer: LayerId;
  /** 该层所有实体(各自独立,不做跨层合并) */
  meshes: Array<{ id: string; label: string; mesh: MeshData }>;
}

export interface TombBuildResult {
  layers: Record<LayerId, BuiltLayer>;
  fragments: FragmentSpec[];
  goods: GoodsSpec[];
  survey: SurveySpec;
  bounds: { min: Vec3; max: Vec3 };
}

/** 剖切结果:断面封盖三角片与原表面三角片分组返回 */
export interface CutMeshResult {
  vertices: Float32Array;
  /** 原表面三角(每 3 个索引一片) */
  surfaceTriangles: Uint32Array;
  /** 断口封盖三角 */
  capTriangles: Uint32Array;
  /** 封盖对应的剖切轴,用于取合适的叠砌纹理投影 */
  capAxis: 'x' | 'z' | 'both';
  empty: boolean;
}

export interface CutRequest {
  meshId: string;
  mesh: MeshData;
  cut: CutState;
  /** 模型整体包围盒,用于构造半空间裁切块 */
  bounds: { min: Vec3; max: Vec3 };
}

export interface CutResponse {
  meshId: string;
  requestSeq: number;
  result: CutMeshResult;
  elapsedMs: number;
}

/* ------------------------------------------------------------------ */
/* manifold-3d 运行时最小类型声明                                      */
/* ------------------------------------------------------------------ */

export interface ManifoldInstance {
  setup: () => void;
  Manifold: {
    cube: (size: Readonly<Vec3> | number, center?: boolean) => ManifoldObj;
    cylinder: (
      height: number,
      radiusLow: number,
      radiusHigh?: number,
      circularSegments?: number,
      center?: boolean,
    ) => ManifoldObj;
    sphere: (radius: number, circularSegments?: number) => ManifoldObj;
    extrude: (
      polygons: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>,
      height: number,
      nDivisions?: number,
      twistDegrees?: number,
      scaleTop?: Readonly<[number, number]>,
      center?: boolean,
    ) => ManifoldObj;
    ofMesh: (mesh: ManifoldMeshInput) => ManifoldObj;
  };
}

export interface ManifoldMeshInput {
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

export interface ManifoldObj {
  add: (other: ManifoldObj) => ManifoldObj;
  subtract: (other: ManifoldObj) => ManifoldObj;
  intersect: (other: ManifoldObj) => ManifoldObj;
  difference: (other: ManifoldObj) => ManifoldObj;
  translate: (v: Readonly<Vec3>) => ManifoldObj;
  transform: (mat: ReadonlyArray<number>) => ManifoldObj;
  getMesh: () => ManifoldMeshInput;
  numTri: () => number;
  status: () => string;
}
