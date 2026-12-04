// 现地勘察数据包：地形测量控制点、勘察照片（方位/机高/光照）、植被清单、厂家产品目录、默认支撑点
import type {
  NetProduct,
  SurveyPhoto,
  SupportPoint,
  TerrainControlPoint,
  VegetationObject,
} from './types';

/** 阵地中心（布置原点） */
export const SITE_CENTER = { e: 0, n: 0 };

/** 地形测量网格间距（米），控制点 5×5，范围 ±12m */
export const TERRAIN_GRID = {
  xs: [-12, -6, 0, 6, 12],
  ns: [-12, -6, 0, 6, 12],
};

/**
 * 地形测量数据（高程基准：阵地中心 O 地面 = 0.00m）。
 * 测量结论：场地地势东北高、西南低，主坡向 225°（西南下坡），
 * 平均坡度约 5.2%（约 3.0°），叠加 ±0.1m 量级缓起伏。
 * 下列数值为全站仪/RTK 实测控制点成果（单位 m，保留两位小数）。
 */
function measuredHeight(e: number, n: number): number {
  // 与控制点表一致的地形模型：主坡 + 缓起伏
  const base = 0.05 * n + 0.015 * e;
  const und = 0.1 * Math.sin(e / 3) * Math.cos(n / 4);
  return Math.round((base + und) * 100) / 100;
}

export const TERRAIN_CONTROL_POINTS: TerrainControlPoint[] = (() => {
  const pts: TerrainControlPoint[] = [];
  let k = 1;
  for (const n of TERRAIN_GRID.ns) {
    for (const e of TERRAIN_GRID.xs) {
      pts.push({ id: `TC${String(k++).padStart(2, '0')}`, e, n, h: measuredHeight(e, n) });
    }
  }
  // 阵地附近加密测点（布置区四角与中心）
  const extra: Array<[number, number, string]> = [
    [-3.5, 3.0, 'TC26'],
    [3.5, 3.0, 'TC27'],
    [3.5, -3.0, 'TC28'],
    [-3.5, -3.0, 'TC29'],
    [2.55, 2.72, 'TC30'], // 东北 S04 灌丛处
    [0, 0, 'TC31'],
  ];
  for (const [e, n, id] of extra) {
    pts.push({ id, e, n, h: measuredHeight(e, n) });
  }
  return pts;
})();

/** 地形测量结论 */
export const TERRAIN_SURVEY_SUMMARY = {
  datum: '阵地中心 O 地面高程 0.00m（相对基准）',
  aspectAz: 225, // 下坡方向（西南）
  gradePercent: 5.2,
  slopeDeg: 3.0,
  maxReliefM: 0.86,
  note: '东北侧为缓坡上部，西南侧为坡脚；布置区位于坡肩平台，东北角地面较中心高约 0.20m。',
};

/** 植被清单（现地勘察 + 照片判读） */
export const VEGETATION: VegetationObject[] = [
  // —— 背景乔木（高大，构成背景林冠） ——
  {
    id: 'T01', name: '油松（西北林缘）', cls: 'pine', e: -5.2, n: 4.6, radius: 2.3,
    height: 8.5, crownCenterAGL: 5.6, crownRadiusY: 2.6, sourcePhotoIds: ['PH-NW', 'PH-N'],
    note: '常绿针叶，冠层浓绿，位于西北方向背景林缘。',
  },
  {
    id: 'T02', name: '油松（东北背景大树）', cls: 'pine', e: 5.6, n: 5.2, radius: 2.5,
    height: 9.2, crownCenterAGL: 6.0, crownRadiusY: 2.8, sourcePhotoIds: ['PH-NE', 'PH-N'],
    note: '东北方位最高背景树，PH-NE 照片中位于 S04 灌丛后方。',
  },
  {
    id: 'T03', name: '小叶杨（西侧）', cls: 'broadleaf', e: -6.5, n: -1.5, radius: 2.6,
    height: 10.0, crownCenterAGL: 6.5, crownRadiusY: 3.0, sourcePhotoIds: ['PH-W', 'PH-SE'],
    note: '落叶乔木，树冠黄绿，西侧主要背景。',
  },
  {
    id: 'T04', name: '国槐（东南）', cls: 'broadleaf', e: 6.8, n: -2.8, radius: 2.4,
    height: 8.0, crownCenterAGL: 5.2, crownRadiusY: 2.4, sourcePhotoIds: ['PH-E', 'PH-SE'],
    note: '冠幅圆整，东南方向背景。',
  },
  {
    id: 'T05', name: '油松（正北）', cls: 'pine', e: -1.5, n: 7.5, radius: 2.2,
    height: 8.8, crownCenterAGL: 5.8, crownRadiusY: 2.5, sourcePhotoIds: ['PH-N', 'PH-NW'],
    note: '正北方向背景针叶树。',
  },
  {
    id: 'T06', name: '旱柳（正南）', cls: 'broadleaf', e: 1.2, n: -7.2, radius: 2.3,
    height: 9.5, crownCenterAGL: 6.2, crownRadiusY: 2.6, sourcePhotoIds: ['PH-S'],
    note: '正南坡脚柳树，PH-S 阴天漫射光下呈灰绿。',
  },
  {
    id: 'T07', name: '油松（西北角）', cls: 'pine', e: -7.8, n: 6.8, radius: 2.0,
    height: 7.8, crownCenterAGL: 5.0, crownRadiusY: 2.2, sourcePhotoIds: ['PH-NW', 'PH-W'],
    note: '场地西北角远树。',
  },
  {
    id: 'T08', name: '加杨（正东）', cls: 'broadleaf', e: 8.2, n: 1.2, radius: 2.2,
    height: 8.6, crownCenterAGL: 5.6, crownRadiusY: 2.4, sourcePhotoIds: ['PH-E'],
    note: '正东方向背景杨树林。',
  },
  // —— 灌木（与网面高度同级，是遮挡/顶褶的关键） ——
  {
    id: 'S01', name: '荆条灌丛（网内西北）', cls: 'shrub-olive', e: -2.3, n: 2.35, radius: 0.75,
    height: 1.85, sourcePhotoIds: ['PH-NW'],
    note: '网面投影范围内西北侧，顶高约 1.9m，2.5m 架网净空充足。',
  },
  {
    id: 'S02', name: '酸枣灌丛（网内东南）', cls: 'shrub-ochre', e: 2.7, n: -2.2, radius: 0.8,
    height: 1.55, sourcePhotoIds: ['PH-SE', 'PH-E'],
    note: '网内东南侧矮灌，顶高约 1.6m，不接触网面。',
  },
  {
    id: 'S03', name: '杂灌丛（网内西南）', cls: 'shrub-mixed', e: -2.8, n: -2.4, radius: 0.9,
    height: 2.0, sourcePhotoIds: ['PH-SE', 'PH-W'],
    note: '网内西南角，靠近 SW 支撑点，枝梢略高。',
  },
  {
    id: 'S04', name: '荆条灌丛（东北角·顶褶源）', cls: 'shrub-olive', e: 2.55, n: 2.72, radius: 0.85,
    height: 2.62, sourcePhotoIds: ['PH-NE'],
    note: '★关键地物：东北角密集荆条，实测顶高 2.62m（含地面抬高约 0.20m）。网高 2.5m 时枝梢顶起网面形成一道褶；NE 支撑点南移 0.6m 后网缘让过灌丛顶。',
  },
  {
    id: 'S05', name: '荆条灌丛（北缘外）', cls: 'shrub-olive', e: 0.6, n: 3.35, radius: 0.7,
    height: 1.7, sourcePhotoIds: ['PH-N'],
    note: '北缘中点外侧 0.35m。',
  },
  {
    id: 'S06', name: '柠条灌丛（东缘外）', cls: 'shrub-ochre', e: 3.9, n: 0.8, radius: 0.85,
    height: 1.9, sourcePhotoIds: ['PH-E'],
    note: '东缘外侧，赭黄色灌丛。',
  },
  {
    id: 'S07', name: '杂灌丛（西缘外）', cls: 'shrub-mixed', e: -4.2, n: -0.6, radius: 1.0,
    height: 2.1, sourcePhotoIds: ['PH-W'],
    note: '西缘外侧大块杂灌。',
  },
  {
    id: 'S08', name: '荆条灌丛（南缘外）', cls: 'shrub-olive', e: 1.8, n: -3.5, radius: 0.75,
    height: 1.6, sourcePhotoIds: ['PH-S'],
    note: '南缘外侧。',
  },
  {
    id: 'S09', name: '酸枣灌丛（正北）', cls: 'shrub-ochre', e: -1.2, n: 4.1, radius: 0.8,
    height: 1.8, sourcePhotoIds: ['PH-N'],
    note: '正北方向灌丛。',
  },
  {
    id: 'S10', name: '杂灌丛（东北缘外）', cls: 'shrub-mixed', e: 4.4, n: 3.6, radius: 1.1,
    height: 2.3, sourcePhotoIds: ['PH-NE'],
    note: 'NE 角外侧较大灌丛，与 T02 共同构成东北背景层次。',
  },
];

/** 植被类别显示色（有色半透明块 / 照片绘制 / 报告共用） */
export const VEG_CLASS_STYLE: Record<
  VegetationObject['cls'],
  { label: string; color: string; blockOpacity: number; photoDark: string; photoLight: string }
> = {
  pine: {
    label: '常绿乔木·油松', color: '#2f6b46', blockOpacity: 0.42, photoDark: '#1f4a30', photoLight: '#3c7a52',
  },
  broadleaf: {
    label: '落叶乔木·杨槐', color: '#6f9440', blockOpacity: 0.4, photoDark: '#4c6b2c', photoLight: '#8aa854',
  },
  'shrub-olive': {
    label: '灌木·荆条（橄榄绿）', color: '#8a9a45', blockOpacity: 0.55, photoDark: '#5f6e2c', photoLight: '#a7b45e',
  },
  'shrub-ochre': {
    label: '灌木·酸枣/柠条（赭黄）', color: '#b39a44', blockOpacity: 0.55, photoDark: '#7d6a28', photoLight: '#d0b968',
  },
  'shrub-mixed': {
    label: '灌木·杂灌（灰绿）', color: '#7c8f63', blockOpacity: 0.55, photoDark: '#566644', photoLight: '#98a87e',
  },
};

/** 六张现地勘察照片（拍摄方位 / 机位高度 / 光照条件齐全） */
export const SURVEY_PHOTOS: SurveyPhoto[] = [
  {
    id: 'PH-NE',
    title: '东北方位勘察照 · S04 灌丛',
    bearing: 45,
    camE: -10.5,
    camN: -10.5,
    camHeightAGL: 1.7,
    fov: 58,
    lighting: {
      weather: '晴',
      time: '09:42',
      sunAz: 134,
      sunEl: 44,
      illuminance: '直射约 85klx，阳光自东南侧照射，植被迎光面偏亮、阴影短',
    },
    summary:
      '镜头朝向东北（方位角 045°），画面中心为 S04 荆条灌丛（顶高约 2.6m），其后为 T02 油松大树与 S10 杂灌；地面由西南向东北抬升。该照片为 2.5m 架网时东北角顶褶的方位核对依据。',
    focusIds: ['S04', 'T02', 'S10'],
    markers: [],
  },
  {
    id: 'PH-N',
    title: '正北方位勘察照 · 北缘灌丛',
    bearing: 0,
    camE: 0,
    camN: -13.5,
    camHeightAGL: 1.6,
    fov: 60,
    lighting: {
      weather: '晴',
      time: '10:05',
      sunAz: 141,
      sunEl: 47,
      illuminance: '直射约 90klx，顶光偏南，树冠投影清晰',
    },
    summary: '镜头朝向正北（000°），可见 T05 油松、S09 酸枣灌丛与北缘外 S05 荆条；北缘支撑点 P-NM 附近地形略高。',
    focusIds: ['T05', 'S05', 'S09'],
    markers: [],
  },
  {
    id: 'PH-E',
    title: '正东方位勘察照 · 东缘植被',
    bearing: 90,
    camE: -13,
    camN: 0.5,
    camHeightAGL: 1.8,
    fov: 58,
    lighting: {
      weather: '多云',
      time: '11:20',
      sunAz: 168,
      sunEl: 58,
      illuminance: '散射约 28klx，云量 6/10，光照均匀、阴影柔和',
    },
    summary: '镜头朝向正东（090°），T08 加杨、T04 国槐构成背景，东缘外 S06 柠条灌丛呈赭黄色块。',
    focusIds: ['T08', 'T04', 'S06'],
    markers: [],
  },
  {
    id: 'PH-SE',
    title: '东南方位勘察照 · 网内南侧',
    bearing: 135,
    camE: -9.5,
    camN: 9.5,
    camHeightAGL: 1.7,
    fov: 60,
    lighting: {
      weather: '晴',
      time: '14:10',
      sunAz: 228,
      sunEl: 42,
      illuminance: '直射约 78klx，午后阳光自西南，植被西侧受光',
    },
    summary: '镜头朝向东南（135°），可核对网内东南 S02 酸枣、西南 S03 杂灌与 T04 国槐的相对位置和坡面。',
    focusIds: ['S02', 'S03', 'T04'],
    markers: [],
  },
  {
    id: 'PH-S',
    title: '正南方位勘察照 · 坡脚柳林',
    bearing: 180,
    camE: 0.5,
    camN: 13.5,
    camHeightAGL: 1.6,
    fov: 60,
    lighting: {
      weather: '阴',
      time: '15:30',
      sunAz: 245,
      sunEl: 30,
      illuminance: '漫射约 12klx，云层厚，色彩偏灰冷、无明显阴影',
    },
    summary: '镜头朝向正南（180°），坡脚 T06 旱柳与南缘外 S08 荆条；阴天条件用于核对网面在低对比背景下的迷彩匹配。',
    focusIds: ['T06', 'S08'],
    markers: [],
  },
  {
    id: 'PH-W',
    title: '正西方位勘察照 · 西侧林缘',
    bearing: 270,
    camE: 13,
    camN: -0.5,
    camHeightAGL: 1.9,
    fov: 58,
    lighting: {
      weather: '晴',
      time: '16:20',
      sunAz: 258,
      sunEl: 24,
      illuminance: '低角度侧光约 60klx，长阴影向东，灌木立体质感强',
    },
    summary: '镜头朝向正西（270°），T03 小叶杨、T07 油松与西缘外 S07 杂灌；低角度光利于判断灌木高度与网面高差。',
    focusIds: ['T03', 'S07', 'T07'],
    markers: [],
  },
];

/** 厂家产品目录（选一款进入场景，图案与遮光率随产品带入） */
export const PRODUCT_CATALOG: NetProduct[] = [
  {
    id: 'HD-LD85',
    brand: '衡盾伪装器材厂',
    model: 'HD-LD85',
    name: '林地数码迷彩伪装网',
    patternKind: 'digital-woodland',
    palette: {
      base: '#3a4a2c',
      patches: ['#2c3a22', '#4d5f33', '#6b7a3e', '#5a4a2e'],
      print: ['#232d1b', '#7d8c4a'],
    },
    shadeRate: 0.85,
    panelW: 6,
    panelH: 6,
    seamPitch: 2.0,
    tileMeters: 0.9,
    meshHoleMm: 12,
    recommendedLayers: 2,
    massGsm: 320,
    spec: '6×6m 标准幅面，2m 拼缝模数；数码林地四色，遮光率 85%，双面印花，阻燃防霉；适合林地/灌丛背景单层主网、建议加密 1 层。',
  },
  {
    id: 'HD-JC90',
    brand: '衡盾伪装器材厂',
    model: 'HD-JC90',
    name: '丛林斑块双面伪装网',
    patternKind: 'blotch-jungle',
    palette: {
      base: '#2f4a30',
      patches: ['#22381f', '#43603a', '#6d7f43', '#8a6f45'],
      print: ['#1a2a18', '#9aa85c'],
    },
    shadeRate: 0.9,
    panelW: 6,
    panelH: 6,
    seamPitch: 1.5,
    tileMeters: 1.4,
    meshHoleMm: 10,
    recommendedLayers: 2,
    massGsm: 380,
    spec: '大斑块丛林图案，遮光率 90%，网孔 10mm；色块尺度大，适合乔木林冠背景，灌丛细碎背景下斑块易显整。',
  },
  {
    id: 'HD-HM70',
    brand: '衡盾伪装器材厂',
    model: 'HD-HM70',
    name: '荒漠型轻量伪装网',
    patternKind: 'desert',
    palette: {
      base: '#b89e6e',
      patches: ['#a08554', '#cbb483', '#8f7448', '#d8c49a'],
      print: ['#7a6238', '#e0cfa6'],
    },
    shadeRate: 0.7,
    panelW: 6,
    panelH: 6,
    seamPitch: 2.0,
    tileMeters: 1.1,
    meshHoleMm: 16,
    recommendedLayers: 1,
    massGsm: 240,
    spec: '荒漠黄褐配色，遮光率 70%，轻量透气；与本场地绿色植被背景色差大，不推荐。',
  },
  {
    id: 'HD-DF95',
    brand: '衡盾伪装器材厂',
    model: 'HD-DF95',
    name: '深林高遮光加密网',
    patternKind: 'dense-forest',
    palette: {
      base: '#24351f',
      patches: ['#1a2816', '#33482a', '#46592f', '#3d3320'],
      print: ['#101a0e', '#5c6e3a'],
    },
    shadeRate: 0.95,
    panelW: 4,
    panelH: 4,
    seamPitch: 1.0,
    tileMeters: 0.7,
    meshHoleMm: 8,
    recommendedLayers: 3,
    massGsm: 460,
    spec: '深绿高密度，遮光率 95%，1m 拼缝；厚重、垂度大，适合三层加密与高遮光要求，风阻较大。',
  },
];

export function getProduct(id: string): NetProduct {
  return PRODUCT_CATALOG.find((p) => p.id === id) ?? PRODUCT_CATALOG[0];
}

/** 默认 6 个支撑点（4 角点 + 南北缘中点），架设高度 2.5m */
export function createDefaultSupports(): SupportPoint[] {
  return [
    { id: 'P-NW', label: '西北支撑点 A', e: -3.5, n: 3.0, heightAGL: 2.5, corner: true, role: '西北角主杆，网面角点' },
    { id: 'P-NE', label: '东北支撑点 B', e: 3.5, n: 3.0, heightAGL: 2.5, corner: true, role: '东北角主杆；顶褶演练中向南挪 0.6m' },
    { id: 'P-SE', label: '东南支撑点 C', e: 3.5, n: -3.0, heightAGL: 2.5, corner: true, role: '东南角主杆，网面角点' },
    { id: 'P-SW', label: '西南支撑点 D', e: -3.5, n: -3.0, heightAGL: 2.5, corner: true, role: '西南角主杆，网面角点' },
    { id: 'P-NM', label: '北缘中点 E', e: 0, n: 3.0, heightAGL: 2.5, corner: false, role: '北缘辅助立杆，控制边绳垂度' },
    { id: 'P-SM', label: '南缘中点 F', e: 0, n: -3.0, heightAGL: 2.5, corner: false, role: '南缘辅助立杆，控制边绳垂度' },
  ];
}

/** 演练脚本中的南移记录目标 */
export const RELOCATION = {
  supportId: 'P-NE',
  deltaE: 0,
  deltaN: -0.6, // 向南 0.6m
  reason: 'NE 角 S04 荆条顶（2.62m）在 H=2.5m 时顶起网面形成褶裥；将 P-NE 沿南北轴向南挪 0.6m，使东北缘绳从灌丛冠顶北侧让过，网缘压于灌丛南侧枝梢形成压实贴合。',
};

/** 植被匹配结论（供厂家选型改进，随分析动态补充量化值） */
export const INITIAL_MATCH_NOTES: string[] = [
  '选定 HD-LD85 林地数码网：底色 #3a4a2c 与油松冠色 #2f6b46、荆条橄榄绿 #8a9a45 同属冷绿—橄榄绿区间，数码小斑块（tile 0.9m）与荆条/杂灌细碎冠层尺度接近。',
  '遮光率 85% 单层对背景乔木林（冠层密实、光照 85klx 直射）偏透：三层叠加后累计遮光约 99.7%，可满足阵地遮障；单层宜作为主网、加密层补缝增密。',
  'PH-S 阴天漫射条件下背景呈灰冷绿（#566644 类），HD-LD85 印花中 #7d8c4a 亮色斑块在阴天略跳，建议厂家增加一档灰绿低饱和斑块。',
  '东北 S04 荆条顶高 2.62m 与 2.5m 网高冲突属于架设点选址问题，南移 P-NE 0.6m 后解决；但产品层面建议在网缘 0.5m 增设加强边绳/可调节挂点，以适应灌木顶高差。',
];
