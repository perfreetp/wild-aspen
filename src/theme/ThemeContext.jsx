import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { ConfigProvider, theme as antdTheme } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import {
  applyCssVariables, antdThemeTokens, BRANDS, MODES,
  THEME_STORAGE_KEY, BRAND_STORAGE_KEY,
} from './tokens'

const ThemeContext = createContext(null)

function readStored(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback
  } catch {
    return fallback
  }
}

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState(() => {
    const boot = window.__EDUFIT_BOOT__?.theme
    return boot === 'dark' || boot === 'light' ? boot : readStored(THEME_STORAGE_KEY, 'light')
  })
  const [brandKey, setBrandKey] = useState(() => {
    const boot = window.__EDUFIT_BOOT__?.brand
    return boot === 'red' || boot === 'blue' ? (boot === 'red' ? 'crimson' : 'azure')
      : readStored(BRAND_STORAGE_KEY, 'azure') === 'red' ? 'crimson' : 'azure'
  })

  // 首次挂载与每次切换：同步 CSS 变量 + data 属性（变量瞬时切换，无布局跳动）
  useEffect(() => {
    applyCssVariables(mode, brandKey)
  }, [mode, brandKey])

  const toggleMode = useCallback(() => {
    setMode((m) => {
      const next = m === 'light' ? 'dark' : 'light'
      try { localStorage.setItem(THEME_STORAGE_KEY, next) } catch { /* ignore */ }
      return next
    })
  }, [])

  const changeBrand = useCallback((key) => {
    setBrandKey(key)
    try { localStorage.setItem(BRAND_STORAGE_KEY, key === 'crimson' ? 'red' : 'blue') } catch { /* ignore */ }
  }, [])

  const value = useMemo(() => ({
    mode, brandKey, brand: BRANDS[brandKey], modeMeta: MODES[mode],
    toggleMode, changeBrand,
  }), [mode, brandKey, toggleMode, changeBrand])

  const antdConfig = useMemo(() => ({
    locale: zhCN,
    theme: {
      algorithm: mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
      token: antdThemeTokens(mode, brandKey),
      components: {
        Card: { paddingLG: 20 },
        Table: { headerBg: MODES[mode].bgSurface2, headerColor: MODES[mode].text2 },
        Modal: { contentBg: MODES[mode].bgElevated, headerBg: MODES[mode].bgElevated },
        Drawer: { colorBgElevated: MODES[mode].bgElevated },
        Menu: { itemBorderRadius: 10 },
        Tag: { borderRadiusSM: 999 },
      },
    },
  }), [mode, brandKey])

  return (
    <ThemeContext.Provider value={value}>
      <ConfigProvider {...antdConfig}>{children}</ConfigProvider>
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
