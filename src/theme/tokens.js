/**
 * 主题变量唯一来源（Single Source of Truth）
 * - BRANDS：两套学校品牌色（明德蓝 / 树人红）
 * - MODES ：亮 / 暗两套中性色与语义色
 * ThemeProvider 把这里的色值写入 documentElement 的 CSS 自定义属性，
 * 全局自定义样式一律使用 var(--...)；AntD ConfigProvider 的 token 也取自这里。
 * 切换时只改变量值，不改动布局属性，因此页面不闪不跳。
 */

export const BRANDS = {
  azure: {
    key: 'azure',
    name: '明德蓝',
    school: '明德实验学校',
    schoolEn: 'MINGDE EXPERIMENTAL SCHOOL',
    primary: '#2E5BFF',
    primaryHover: '#557BFF',
    primaryActive: '#1E47D6',
    primarySoft: 'rgba(46, 91, 255, 0.10)',
    primarySoftStrong: 'rgba(46, 91, 255, 0.16)',
    primaryContrast: '#FFFFFF',
    gradient: 'linear-gradient(135deg, #2E5BFF 0%, #6A92FF 100%)',
    gradientSoft: 'linear-gradient(135deg, rgba(46,91,255,.12), rgba(106,146,255,.06))',
    ring: 'rgba(46, 91, 255, 0.28)',
    swatch: '#2E5BFF',
  },
  crimson: {
    key: 'crimson',
    name: '树人红',
    school: '树人学校',
    schoolEn: 'SHUREN SCHOOL',
    primary: '#C2402F',
    primaryHover: '#D45746',
    primaryActive: '#9E2F23',
    primarySoft: 'rgba(194, 64, 47, 0.10)',
    primarySoftStrong: 'rgba(194, 64, 47, 0.16)',
    primaryContrast: '#FFFFFF',
    gradient: 'linear-gradient(135deg, #C2402F 0%, #E07A5F 100%)',
    gradientSoft: 'linear-gradient(135deg, rgba(194,64,47,.12), rgba(224,122,95,.06))',
    ring: 'rgba(194, 64, 47, 0.28)',
    swatch: '#C2402F',
  },
}

export const MODES = {
  light: {
    key: 'light',
    colorScheme: 'light',
    bg: '#F3F5FA',
    bgElevated: '#FFFFFF',
    bgSurface2: '#F6F8FC',
    bgSurface3: '#EEF2F9',
    border: '#E4E9F2',
    borderStrong: '#D2D9E8',
    text: '#1A2336',
    text2: '#525E78',
    text3: '#93A0B8',
    shadowCard: '0 1px 2px rgba(20, 32, 64, 0.04), 0 10px 30px -16px rgba(20, 32, 64, 0.18)',
    shadowPop: '0 16px 48px -12px rgba(20, 32, 64, 0.28)',
    shadowPrimary: '0 10px 24px -10px var(--brand-primary)',
    scrim: 'rgba(15, 23, 42, 0.45)',
  },
  dark: {
    key: 'dark',
    colorScheme: 'dark',
    bg: '#0D1220',
    bgElevated: '#151C2E',
    bgSurface2: '#1B2338',
    bgSurface3: '#232C45',
    border: '#28324E',
    borderStrong: '#3A4668',
    text: '#E9EEFA',
    text2: '#A7B1C9',
    text3: '#71809E',
    shadowCard: '0 1px 2px rgba(0, 0, 0, 0.35), 0 14px 34px -18px rgba(0, 0, 0, 0.7)',
    shadowPop: '0 20px 56px -12px rgba(0, 0, 0, 0.75)',
    shadowPrimary: '0 10px 26px -10px rgba(0, 0, 0, 0.8)',
    scrim: 'rgba(4, 8, 18, 0.62)',
  },
}

export const SEMANTIC = {
  success: '#16A34A',
  successSoft: 'rgba(22, 163, 74, 0.12)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  danger: '#DC2626',
  dangerHover: '#EF4444',
  dangerSoft: 'rgba(220, 38, 38, 0.12)',
  info: '#2563EB',
  infoSoft: 'rgba(37, 99, 235, 0.10)',
  gold: '#B7791F',
}

/** 供 AntD ConfigProvider 使用的 token（与 CSS 变量同源同值） */
export function antdThemeTokens(mode, brandKey) {
  const m = MODES[mode]
  const b = BRANDS[brandKey]
  return {
    colorPrimary: b.primary,
    colorInfo: b.primary,
    colorSuccess: SEMANTIC.success,
    colorWarning: SEMANTIC.warning,
    colorError: SEMANTIC.danger,
    colorBgBase: m.bgElevated,
    colorBgContainer: m.bgElevated,
    colorBgElevated: m.bgElevated,
    colorBgLayout: m.bg,
    colorBorder: m.border,
    colorBorderSecondary: m.border,
    colorText: m.text,
    colorTextSecondary: m.text2,
    colorTextTertiary: m.text3,
    borderRadius: 10,
    borderRadiusLG: 14,
    fontSize: 14,
    fontFamily:
      '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Segoe UI", system-ui, -apple-system, sans-serif',
    wireframe: false,
    boxShadow: m.shadowCard,
    boxShadowSecondary: m.shadowPop,
    controlHeight: 36,
  }
}

/** 把主题写入 CSS 变量（挂在 <html> 上） */
export function applyCssVariables(mode, brandKey) {
  const m = MODES[mode]
  const b = BRANDS[brandKey]
  const root = document.documentElement
  const vars = {
    '--brand-primary': b.primary,
    '--brand-primary-hover': b.primaryHover,
    '--brand-primary-active': b.primaryActive,
    '--brand-primary-soft': b.primarySoft,
    '--brand-primary-soft-strong': b.primarySoftStrong,
    '--brand-primary-contrast': b.primaryContrast,
    '--brand-gradient': b.gradient,
    '--brand-gradient-soft': b.gradientSoft,
    '--brand-ring': b.ring,
    '--school-name': `"${b.school}"`,
    '--bg-page': m.bg,
    '--bg-surface': m.bgElevated,
    '--bg-surface-2': m.bgSurface2,
    '--bg-surface-3': m.bgSurface3,
    '--border-color': m.border,
    '--border-strong': m.borderStrong,
    '--text-1': m.text,
    '--text-2': m.text2,
    '--text-3': m.text3,
    '--shadow-card': m.shadowCard,
    '--shadow-pop': m.shadowPop,
    '--shadow-primary': m.shadowPrimary,
    '--scrim': m.scrim,
    '--success': SEMANTIC.success,
    '--success-soft': SEMANTIC.successSoft,
    '--warning': SEMANTIC.warning,
    '--warning-soft': SEMANTIC.warningSoft,
    '--danger': SEMANTIC.danger,
    '--danger-hover': SEMANTIC.dangerHover,
    '--danger-soft': SEMANTIC.dangerSoft,
    '--info': SEMANTIC.info,
    '--info-soft': SEMANTIC.infoSoft,
    '--gold': SEMANTIC.gold,
  }
  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v))
  root.setAttribute('data-theme', mode)
  root.setAttribute('data-brand', brandKey)
  root.style.colorScheme = m.colorScheme
  // 同步根节点画布底色（与 index.html 引导脚本一致），避免切换后露出旧主题底色
  root.style.background = m.bg
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', b.primary)
}

export const THEME_STORAGE_KEY = 'edufit-theme'
export const BRAND_STORAGE_KEY = 'edufit-brand'
export const USER_STORAGE_KEY = 'edufit-user'
