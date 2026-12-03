// 主题:亮暗模式 + 战队品牌色,统一走 CSS 变量,切换时同步 antd token
export const BRANDS = {
  azure:   { name: '苍穹蓝', color: '#2f6bff', team: '苍穹战队' },
  crimson: { name: '赤霄红', color: '#e13a5e', team: '赤霄军' },
  violet:  { name: '凌云紫', color: '#7c4dff', team: '凌云阁' },
  emerald: { name: '沧浪绿', color: '#0d9e75', team: '听潮坞' },
}

const STORE_KEY = 'lobby-theme'

export function loadTheme() {
  try {
    const t = JSON.parse(localStorage.getItem(STORE_KEY) || '{}')
    return {
      mode: t.mode || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
      brand: t.brand || 'azure',
    }
  } catch {
    return { mode: 'light', brand: 'azure' }
  }
}

export function applyTheme({ mode, brand }) {
  document.documentElement.dataset.theme = mode
  document.documentElement.dataset.brand = brand
  localStorage.setItem(STORE_KEY, JSON.stringify({ mode, brand }))
}

export function antdTheme({ mode, brand }) {
  const b = BRANDS[brand] || BRANDS.azure
  return {
    token: {
      colorPrimary: b.color,
      colorInfo: b.color,
      borderRadius: 10,
      fontFamily: `-apple-system, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif`,
    },
    cssVar: false,
  }
}
