import type { FragmentSpec, GoodsSpec, SurveySpec } from '../types';

/**
 * 全站仪测量成果(示例数据,单位米)。
 * 真实项目中此文件由测绘交底 JSON 替换;所有下游几何均由本参数驱动。
 */
export const survey: SurveySpec = {
  chamber: {
    xMin: -2.2,
    xMax: 2.2,
    zMin: 0,
    zMax: 6,
    floorY: 0,
    springY: 2.6,
    innerR: 2.2,
    wallThickness: 0.5,
    domeInnerR: 2.2,
    domeShellThickness: 0.45,
    domeCenterZ: 3.0,
  },
  passage: {
    zStart: -10,
    zEnd: 0,
    halfWidth: 1.1,
    floorStartY: -1.6,
    floorEndY: 0,
    groundY: 3.4,
    liningThickness: 0.35,
  },
  pit: {
    margin: 0.9,
    topY: 1.2,
  },
  plasterThickness: 0.03,
  fragmentThickness: 0.04,
};

/**
 * 修复师揭取登记。编号即揭取块号;u/v 为壁面定位(米),
 * initialNudge 为登记时发现的归位偏差(第 37 块左臂错缝)。
 */
export const fragments: FragmentSpec[] = [
  // 西壁 M001..M012(4 列 × 3 排)
  ...buildWallSeries('west-wall', 4, 3, 1, {
    uMin: -1.8,
    uMax: 1.8,
    vMin: 0.4,
    vMax: 2.2,
    w: 0.85,
    h: 0.55,
  }),
  // 东壁 M013..M024
  ...buildWallSeries('east-wall', 4, 3, 13, {
    uMin: -1.8,
    uMax: 1.8,
    vMin: 0.4,
    vMax: 2.2,
    w: 0.85,
    h: 0.55,
  }),
  // 后壁 M025..M030(3 列 × 2 排)
  ...buildWallSeries('rear-wall', 3, 2, 25, {
    uMin: -1.6,
    uMax: 1.6,
    vMin: 0.5,
    vMax: 2.1,
    w: 0.95,
    h: 0.7,
  }),
  // 前壁门洞两侧 M031..M034
  ...buildWallSeries('front-wall', 2, 2, 31, {
    uMin: -1.9,
    uMax: 1.9,
    vMin: 0.6,
    vMax: 2.0,
    w: 0.7,
    h: 0.6,
  }),
  // 穹窿顶 M035..M040(球面环带两排,37 号登记在西壁,穹顶跳过)
  ...buildDomeSeries(),
  {
    id: 'M037',
    number: 37,
    surface: 'west-wall',
    u: 0.6,
    v: 1.65,
    width: 0.85,
    height: 0.55,
    damageZones: [
      {
        id: 'M037-d1',
        kind: 'crack',
        label: '左臂拼缝裂隙(宽 3mm)',
        polygon: [
          [0.12, 0.2],
          [0.3, 0.45],
          [0.26, 0.52],
          [0.1, 0.28],
        ],
      },
      {
        id: 'M037-d2',
        kind: 'loss',
        label: '肘部地仗脱落',
        polygon: [
          [0.55, 0.6],
          [0.78, 0.62],
          [0.74, 0.85],
          [0.52, 0.82],
        ],
      },
      {
        id: 'M037-d3',
        kind: 'flaking',
        label: '肩部起甲',
        polygon: [
          [0.35, 0.05],
          [0.6, 0.08],
          [0.55, 0.22],
          [0.32, 0.2],
        ],
      },
    ],
    // 修复登记:左臂残段相对相邻块偏下、偏后,拼缝对不上
    initialNudge: { du: 0.0, dv: -0.09, dn: 0.05 },
    note: '左臂残段与 M038 错缝,待归位核对',
  },
];

function buildWallSeries(
  surface: FragmentSpec['surface'],
  cols: number,
  rows: number,
  startNo: number,
  range: { uMin: number; uMax: number; vMin: number; vMax: number; w: number; h: number },
): FragmentSpec[] {
  const out: FragmentSpec[] = [];
  let no = startNo;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = range.uMin + ((range.uMax - range.uMin) * (c + 0.5)) / cols;
      const v = range.vMin + ((range.vMax - range.vMin) * (r + 0.5)) / rows;
      out.push({
        id: `M${String(no).padStart(3, '0')}`,
        number: no,
        surface,
        u,
        v,
        width: range.w,
        height: range.h,
        damageZones: makeDamage(no),
      });
      no++;
    }
  }
  return out;
}

function buildDomeSeries(): FragmentSpec[] {
  const out: FragmentSpec[] = [];
  let no = 35;
  const bands: Array<{ phi: number; count: number }> = [
    { phi: 0.45, count: 3 },
    { phi: 0.95, count: 3 },
  ];
  for (const band of bands) {
    for (let i = 0; i < band.count; i++) {
      // 37 号残片登记在西壁(左臂错缝件),穹顶编号让开
      if (no === 37) no++;
      const theta = (i / band.count) * Math.PI * 2 + 0.3;
      out.push({
        id: `M${String(no).padStart(3, '0')}`,
        number: no,
        surface: 'dome',
        u: theta,
        v: band.phi,
        width: 0.7,
        height: 0.55,
        damageZones: makeDamage(no),
      });
      no++;
    }
  }
  return out;
}

/** 由编号确定性生成残损分区,保证每次加载一致。 */
function makeDamage(no: number): FragmentSpec['damageZones'] {
  const seed = no * 9301 + 49297;
  const rand = (i: number) => {
    const x = Math.sin(seed + i * 7.13) * 43758.5453;
    return x - Math.floor(x);
  };
  const kinds: FragmentSpec['damageZones'][number]['kind'][] = [
    'crack',
    'loss',
    'flaking',
    'stain',
  ];
  const labels: Record<string, string> = {
    crack: '裂隙',
    loss: '地仗脱落',
    flaking: '起甲',
    stain: '水渍',
  };
  const count = 1 + Math.floor(rand(1) * 2);
  const zones = [];
  for (let i = 0; i < count; i++) {
    const kind = kinds[Math.floor(rand(2 + i) * 4)];
    const cx = 0.15 + rand(3 + i) * 0.6;
    const cy = 0.15 + rand(6 + i) * 0.6;
    const w = 0.1 + rand(9 + i) * 0.16;
    const h = 0.08 + rand(12 + i) * 0.14;
    zones.push({
      id: `M${String(no).padStart(3, '0')}-d${i + 1}`,
      kind,
      label: `${labels[kind]} ${i + 1} 号`,
      polygon: [
        [cx, cy],
        [cx + w, cy + h * 0.2],
        [cx + w * 0.85, cy + h],
        [cx - w * 0.1, cy + h * 0.8],
      ] as Array<[number, number]>,
    });
  }
  return zones;
}

/** 随葬品登记;planId 对应原位图编号,空表示已揭取、原位图无号。 */
export const goods: GoodsSpec[] = [
  { id: 'G01', number: 1, planId: 'YW-01', kind: 'pottery', position: [-1.4, 0, 1.0], rotationY: 0.4, scale: 1, label: '陶罐 甲' },
  { id: 'G02', number: 2, planId: 'YW-02', kind: 'pottery', position: [-0.7, 0, 0.8], rotationY: -0.2, scale: 0.8, label: '陶仓' },
  { id: 'G03', number: 3, planId: null, kind: 'figurine', position: [0.9, 0, 1.2], rotationY: 2.4, scale: 0.9, label: '人物俑(已揭取)' },
  { id: 'G04', number: 4, planId: 'YW-04', kind: 'lamp', position: [1.5, 0, 2.4], rotationY: 0, scale: 0.7, label: '陶灯' },
  { id: 'G05', number: 5, planId: 'YW-05', kind: 'bronze', position: [0.2, 0, 4.6], rotationY: 1.1, scale: 0.85, label: '铜镜' },
  { id: 'G06', number: 6, planId: null, kind: 'pottery', position: [-1.5, 0, 4.8], rotationY: 0.9, scale: 1.1, label: '陶壶(已揭取)' },
  { id: 'G07', number: 7, planId: 'YW-07', kind: 'figurine', position: [1.4, 0, 4.2], rotationY: -1.6, scale: 0.75, label: '动物俑' },
  { id: 'G08', number: 8, planId: 'YW-08', kind: 'stone', position: [0, 0, 2.0], rotationY: 0, scale: 1.2, label: '石案' },
  { id: 'G09', number: 9, planId: 'YW-09', kind: 'lamp', position: [-1.6, 0, 2.6], rotationY: 0.5, scale: 0.65, label: '陶灯 乙' },
  { id: 'G10', number: 10, planId: null, kind: 'bronze', position: [0.8, 0, 5.2], rotationY: 2.0, scale: 0.6, label: '铜带钩(已揭取)' },
];
