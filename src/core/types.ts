// 阵地伪装网布置系统 —— 核心领域类型
// 坐标约定：map 平面坐标 (e, n)，单位米；e = 东向，n = 北向（阵地中心 O=(0,0)）。
// three.js 世界坐标转换：world = (e, y, -n)（three 的 +Z 对应地理南向）。

/** 地理方位角（度，0=正北，顺时针，90=正东） */
export type Azimuth = number;

export interface Vec2 {
  e: number;
  n: number;
}

/** 地形测量控制点（地形测量数据） */
export interface TerrainControlPoint {
  e: number;
  n: number;
  /** 高程（米，以阵地中心 O 的地面高程为 0.00 基准） */
  h: number;
  /** 测量点编号 */
  id: string;
}

/** 植被类型类别（决定半透明块颜色与形态） */
export type VegetationClassId =
  | 'pine' // 常绿乔木·油松
  | 'broadleaf' // 落叶乔木·杨/槐
  | 'shrub-olive' // 灌木·荆条（橄榄绿）
  | 'shrub-ochre' // 灌木·酸枣/柠条（赭黄）
  | 'shrub-mixed'; // 杂灌丛（灰绿）

export interface VegetationObject {
  id: string;
  name: string;
  cls: VegetationClassId;
  /** 平面位置（米） */
  e: number;
  n: number;
  /** 冠幅/占地半径（米） */
  radius: number;
  /** 植被高度（地面以上，米）；灌木即顶高，乔木为树高 */
  height: number;
  /** 乔木树冠中心距地高度（灌木为 0，体积块从地面起） */
  crownCenterAGL?: number;
  /** 树冠垂直半径（乔木用） */
  crownRadiusY?: number;
  /** 数据来源照片 id */
  sourcePhotoIds: string[];
  /** 勘察备注 */
  note: string;
}

/** 勘察照片的拍摄光照条件 */
export interface PhotoLighting {
  weather: '晴' | '多云' | '阴';
  time: string; // 拍摄时刻
  /** 太阳方位角（度） */
  sunAz: number;
  /** 太阳高度角（度） */
  sunEl: number;
  /** 环境照度描述 */
  illuminance: string;
}

/** 照片上的标注点（由照片绘制器投影生成，归一化 0..1） */
export interface PhotoMarker {
  id: string;
  label: string;
  x: number;
  y: number;
  /** 对应植被/地物 id */
  refId?: string;
  kind: 'veg' | 'station' | 'terrain' | 'reticle';
}

/** 现地勘察照片记录（含拍摄方位、机高、光照） */
export interface SurveyPhoto {
  id: string;
  title: string;
  /** 镜头朝向方位角（度，0=北） */
  bearing: Azimuth;
  /** 拍摄站位平面坐标 */
  camE: number;
  camN: number;
  /** 相机离地高度（米） */
  camHeightAGL: number;
  /** 相机视场角（度，水平） */
  fov: number;
  lighting: PhotoLighting;
  /** 照片内容描述 */
  summary: string;
  /** 该照片重点核对的地物 id */
  focusIds: string[];
  /** 绘制好的勘察照片画布（运行时生成） */
  canvas?: HTMLCanvasElement;
  /** 画布上的标注点（归一化坐标） */
  markers: PhotoMarker[];
}

/** 厂家产品目录中的伪装网产品 */
export type PatternKind = 'digital-woodland' | 'blotch-jungle' | 'desert' | 'dense-forest';

export interface NetProduct {
  id: string;
  brand: string;
  model: string;
  name: string;
  /** 图案类型 */
  patternKind: PatternKind;
  /** 图案配色（canvas 绘制用） */
  palette: {
    base: string;
    patches: string[];
    print: string[];
  };
  /** 标称遮光率 0..1（随产品带入） */
  shadeRate: number;
  /** 标准幅面（米） */
  panelW: number;
  panelH: number;
  /** 拼缝间距（米，模块拼缝） */
  seamPitch: number;
  /** 图案纹理一个重复 tile 对应的实地尺寸（米） */
  tileMeters: number;
  /** 网孔边长（毫米） */
  meshHoleMm: number;
  /** 建议加密层数 */
  recommendedLayers: number;
  /** 单位面积质量 g/m² */
  massGsm: number;
  /** 产品说明 */
  spec: string;
}

/** 支撑点（立杆/三脚架位置） */
export interface SupportPoint {
  id: string;
  label: string;
  /** 平面坐标（米） */
  e: number;
  n: number;
  /** 杆顶相对当地地面的高度（米）；全局架设高度默认值写入 */
  heightAGL: number;
  /** 是否角点（构成网面四边形） */
  corner: boolean;
  /** 角色说明 */
  role: string;
}

/** 一层网的运行时配置 */
export interface NetLayerConfig {
  index: number; // 1..3
  enabled: boolean;
  /** 垂直叠层渲染偏移（米，仅用于场景分层显示） */
  yOffset: number;
  /** 拼缝/图案相位，相对产品 seamPitch 的分数（0..1），用于错缝补缝 */
  phaseFracE: number;
  phaseFracN: number;
  /** 垂度系数 */
  sagScale: number;
}

/** 植被与网面的接触分析结果 */
export interface ContactResult {
  vegId: string;
  vegName: string;
  cls: VegetationClassId;
  /** 接触类型 */
  kind: 'poke-ridge' | 'compact-contact' | 'edge-near' | 'clear';
  /** 最大穿透/顶起量（米） */
  penetration: number;
  /** 网面被顶起的褶裥幅度（米） */
  ridgeAmplitude: number;
  /** manifold 布尔交集体积（m³，网面薄实体 ∩ 植被体积） */
  overlapVolume: number;
  /** 接触区中心（map 坐标） */
  contactE: number;
  contactN: number;
  /** 文字结论 */
  conclusion: string;
}

/** 多层覆盖/补缝统计 */
export interface CoverageStats {
  /** 网面域总面积 m² */
  domainArea: number;
  /** 第 k 层几何覆盖（不含拼缝空隙）面积 */
  layerGeomArea: number[];
  /** 累计光学遮光达标面积（有效遮光率 >= 0.6） */
  shadedArea: number[];
  /** 拼缝被后续层补住的面积 m² */
  seamFilledArea: number;
  /** 残留透空面积（累计遮光 < 阈值）m² */
  residualGapArea: number;
  /** 层间叠压（manifold 交集体积）m³ */
  layerOverlapVolume: number;
  /** 三层并集实体体积 m³（manifold） */
  layerUnionVolume: number;
  /** 网格采样得到的透空点坐标（用于高亮） */
  gapPoints: Vec2[];
  seamPoints: Vec2[];
}

/** 完整分析结果 */
export interface AnalysisResult {
  contacts: ContactResult[];
  coverage: CoverageStats;
  /** 场景重建与分析时间戳（由调用方注入，避免模块内 Date 限制） */
  computedAt?: string;
}

/** 定稿的布置方案（交给伪装组） */
export interface FinalLayout {
  productId: string;
  productName: string;
  /** 网面朝向：网面法向/主边方位（度） */
  orientationAz: number;
  /** 主网架设高度（米，杆顶离地） */
  heightM: number;
  /** 倾斜角（度）与倾斜方向方位 */
  tiltDeg: number;
  tiltDirDeg: number;
  /** 加密层数 */
  layers: number;
  supports: SupportPoint[];
  /** 南移记录 */
  relocationLog: { supportId: string; from: Vec2; to: Vec2; delta: Vec2; reason: string }[];
  contacts: ContactResult[];
  coverage: CoverageStats;
  /** 匹配结论摘要 */
  matchSummary: string[];
  finalizedAt: string;
  author: string;
}
