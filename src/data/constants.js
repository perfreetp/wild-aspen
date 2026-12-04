/**
 * 业务字典：模块、课程、年级分级、摆放位置、状态文案与颜色。
 * 课程 × 年级决定配置表单的分级布局（模块顺序、推荐器材、默认数量）。
 */

export const MODULES = [
  { key: 'desk', name: '桌椅', icon: 'TableOutlined', tier: 1, desc: '课桌椅、讲桌、机位家具' },
  { key: 'media', name: '多媒体', icon: 'VideoCameraOutlined', tier: 2, desc: '智慧黑板、投影、音响、录播' },
  { key: 'lab', name: '实验台 / 实训', icon: 'ExperimentOutlined', tier: 3, desc: '实验台、水槽、计算机终端' },
  { key: 'storage', name: '收纳柜', icon: 'ContainerOutlined', tier: 4, desc: '书柜、储物柜、器材架' },
  { key: 'safety', name: '安全防护', icon: 'SafetyCertificateOutlined', tier: 5, desc: '急救、消防、洗眼器' },
]

export const MODULE_MAP = Object.fromEntries(MODULES.map((m) => [m.key, m]))

export const ROOM_TYPES = [
  { key: 'standard', name: '普通教室', icon: 'BankOutlined', defaultW: 8.4, defaultD: 7.2, defaultAisle: 1.2 },
  { key: 'lab', name: '实验室', icon: 'ExperimentOutlined', defaultW: 9.6, defaultD: 8.4, defaultAisle: 1.5 },
  { key: 'multimedia', name: '多媒体教室', icon: 'PlayCircleOutlined', defaultW: 9.0, defaultD: 7.6, defaultAisle: 1.2 },
]

export const ROOM_TYPE_MAP = Object.fromEntries(ROOM_TYPES.map((t) => [t.key, t]))

export const GRADE_BANDS = [
  { key: 'g1-2', name: '低年级', grades: ['一年级', '二年级'], sizeHint: '建议选用 600×450mm 低年级升降桌，排距适当放宽' },
  { key: 'g3-4', name: '中年级', grades: ['三年级', '四年级'], sizeHint: '标准单人桌 650×450mm，主通道净宽不小于 1.2m' },
  { key: 'g5-6', name: '高年级', grades: ['五年级', '六年级'], sizeHint: '标准单人桌或双人桌，实验/机位按分组排布' },
  { key: 'g7-9', name: '初中', grades: ['七年级', '八年级', '九年级'], sizeHint: '实验课程按分组实验台配置，通道不小于 1.5m' },
]

export const GRADE_OPTIONS = GRADE_BANDS.flatMap((b) =>
  b.grades.map((g) => ({ value: g, label: `${g}（${b.name}）`, band: b.key })),
)

export function bandOfGrade(grade) {
  return GRADE_BANDS.find((b) => b.grades.includes(grade))?.key || 'g3-4'
}

export const COURSES = [
  { key: 'chinese', name: '语文', icon: 'ReadOutlined', modules: ['desk', 'media', 'storage', 'safety'],
    tip: '语文教室强调阅读角与图书收纳，低年级优先升降桌椅' },
  { key: 'math', name: '数学', icon: 'CalculatorOutlined', modules: ['desk', 'media', 'safety'],
    tip: '数学教室以整齐阵列桌椅 + 大屏讲授为主' },
  { key: 'science', name: '科学', icon: 'ScienceOutlined', modules: ['desk', 'media', 'lab', 'storage', 'safety'],
    tip: '科学课需分组实验台、水槽与安全设施，按 2 人/组配置' },
  { key: 'it', name: '信息技术', icon: 'LaptopOutlined', modules: ['desk', 'lab', 'media', 'storage', 'safety'],
    tip: '信息技术教室按机位配置计算机桌与终端，注意走线与散热' },
  { key: 'physics', name: '物理', icon: 'ThunderboltOutlined', modules: ['lab', 'media', 'safety', 'storage', 'desk'],
    tip: '物理实验室以四人/双人中央台为核心，强化水电与安全' },
  { key: 'chemistry', name: '化学', icon: 'ExperimentOutlined', modules: ['lab', 'safety', 'media', 'storage'],
    tip: '化学实验室必须配置通风橱、洗眼器与消防器材' },
  { key: 'music', name: '音乐', icon: 'CustomerServiceOutlined', modules: ['media', 'desk', 'storage'],
    tip: '音乐教室侧重音响、电钢琴与合唱坐位排布' },
  { key: 'art', name: '美术', icon: 'BgColorsOutlined', modules: ['storage', 'desk', 'media', 'safety'],
    tip: '美术教室需画架位与器材晾干收纳空间' },
]

export const COURSE_MAP = Object.fromEntries(COURSES.map((c) => [c.key, c]))

export const PLACEMENTS = [
  { key: 'front', name: '教室前部' },
  { key: 'front_wall', name: '前墙（壁挂）' },
  { key: 'back_wall', name: '后墙' },
  { key: 'center', name: '中部阵列' },
  { key: 'lab_center', name: '实验区阵列' },
  { key: 'side_wall', name: '侧墙沿排' },
  { key: 'window', name: '靠窗一侧' },
  { key: 'door', name: '门口' },
  { key: 'ceiling', name: '吊顶' },
  { key: 'desk', name: '工位' },
]
export const PLACEMENT_MAP = Object.fromEntries(PLACEMENTS.map((p) => [p.key, p.name]))

export const VERSION_STATUS = {
  draft: { label: '草稿', color: 'default', cls: 'is-draft' },
  submitted: { label: '待审核', color: 'processing', cls: 'is-submitted' },
  approved: { label: '已通过', color: 'success', cls: 'is-approved' },
  rejected: { label: '已退回', color: 'error', cls: 'is-rejected' },
}

export const ROLE_LABELS = {
  leader: '教研组长',
  supplier: '供应商',
  director: '总务主任',
}

/**
 * 课程 × 年级 × 教室类型 推荐模板：返回 config lines（数量按人数/座位推算）。
 * 编辑器中“载入课程推荐配置”调用。
 */
export function buildPresetLines(courseKey, grade, studentCount, roomType, catalog) {
  const band = bandOfGrade(grade)
  const n = Math.max(1, Number(studentCount) || 40)
  const byId = Object.fromEntries(catalog.map((c) => [c.id, c]))
  const lines = []
  const add = (itemId, qty, placement, note = '') => {
    if (byId[itemId] && qty > 0) lines.push({ itemId, qty: Math.round(qty), placement, note })
  }

  const isLabRoom = roomType === 'lab'
  const isIt = courseKey === 'it' || (roomType === 'multimedia' && courseKey === 'it')

  if (courseKey === 'chemistry') {
    add('cat_lab_bench_four', Math.ceil(n / 4), 'lab_center', '四人中央台，约 4 人/台')
    add('cat_lab_demo', 1, 'front')
    add('cat_lab_fume', 2, 'side_wall')
    add('cat_lab_sink', 3, 'side_wall')
    add('cat_lab_cabinet', 5, 'back_wall')
    add('cat_media_board', 1, 'front_wall')
    add('cat_safety_eyewash', 1, 'side_wall')
    add('cat_safety_extinguisher', 2, 'door')
    add('cat_safety_firstaid', 1, 'front')
    return lines
  }

  if (courseKey === 'physics') {
    add('cat_lab_bench_double', Math.ceil(n / 2), 'lab_center', '双人实验台，2 人/组')
    add('cat_lab_demo', 1, 'front')
    add('cat_lab_sink', 3, 'side_wall')
    add('cat_lab_cabinet', 5, 'back_wall')
    add('cat_media_board', 1, 'front_wall')
    add('cat_safety_eyewash', 1, 'side_wall')
    add('cat_safety_extinguisher', 2, 'door')
    add('cat_safety_firstaid', 1, 'front')
    return lines
  }

  if (courseKey === 'science' && isLabRoom) {
    add('cat_lab_bench_double', Math.ceil(n / 2), 'lab_center', '双人实验台，2 人/组')
    add('cat_lab_demo', 1, 'front')
    add('cat_lab_sink', 3, 'side_wall')
    add('cat_lab_cabinet', 5, 'back_wall')
    add('cat_media_board', 1, 'front_wall')
    add('cat_safety_eyewash', 1, 'side_wall')
    add('cat_safety_extinguisher', 2, 'door')
    add('cat_safety_firstaid', 1, 'front')
    return lines
  }

  if (isIt) {
    add('cat_computer_desk', n, 'lab_center', '一人一机一位')
    add('cat_it_pc', n, 'desk', '与机位一一对应')
    add('cat_media_board', 1, 'front_wall')
    add('cat_media_sound', 1, 'front_wall')
    add('cat_storage_rack', 2, 'side_wall')
    add('cat_safety_extinguisher', 2, 'door')
    add('cat_safety_firstaid', 1, 'front')
    return lines
  }

  if (courseKey === 'music') {
    add('cat_desk_single', Math.min(n, 40), 'center', '合唱/乐理坐位')
    add('cat_music_piano', 1, 'front')
    add('cat_media_sound', 1, 'front_wall')
    add('cat_media_mic', 1, 'front')
    add('cat_storage_locker', 2, 'back_wall')
    add('cat_safety_firstaid', 1, 'front')
    return lines
  }

  if (courseKey === 'art') {
    add('cat_art_easel', Math.ceil(n / 2), 'center', '2 人共用画架')
    add('cat_storage_art', 4, 'back_wall')
    add('cat_storage_bookcase', 2, 'side_wall')
    add('cat_media_board', 1, 'front_wall')
    add('cat_safety_firstaid', 1, 'front')
    return lines
  }

  // 普通教室类（语文 / 数学 / 通用）
  const deskId = band === 'g1-2' ? 'cat_desk_low' : 'cat_desk_single'
  add(deskId, n, 'center', band === 'g1-2' ? '低年级升降桌，按人数 1 人 1 套' : '标准单人桌，1 人 1 套')
  add('cat_teacher_desk', 1, 'front')
  add('cat_media_board', 1, 'front_wall')
  add('cat_media_sound', 1, 'front_wall')
  if (courseKey === 'chinese') {
    add('cat_storage_bookcase', 2, 'back_wall', '图书角')
    add('cat_storage_locker', 1, 'back_wall')
  }
  add('cat_safety_firstaid', 1, 'front')
  add('cat_safety_extinguisher', 2, 'door')
  return lines
}

/** 模块内器材按课程相关性排序：推荐课程命中优先 */
export function sortCatalogForCourse(catalog, moduleKey, courseKey) {
  return catalog
    .filter((c) => c.module === moduleKey)
    .sort((a, b) => {
      const ra = a.tags?.includes(courseKey) ? 0 : 1
      const rb = b.tags?.includes(courseKey) ? 0 : 1
      if (ra !== rb) return ra - rb
      return a.sort - b.sort
    })
}

export function formatMoney(n) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return `¥${Number(n).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
}

export function formatTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return iso
  const pad = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return iso
  const pad = (x) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
