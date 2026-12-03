import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ConfigProvider, theme as antdThemeAlgo, App as AntApp } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import App from './App.jsx'
import { AppProvider, useApp } from './store.jsx'
import { antdTheme } from './theme.js'
import './styles.css'

function Themed() {
  const { theme } = useApp()
  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        ...antdTheme(theme),
        algorithm: theme.mode === 'dark' ? antdThemeAlgo.darkAlgorithm : antdThemeAlgo.defaultAlgorithm,
      }}
    >
      <AntApp>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AntApp>
    </ConfigProvider>
  )
}

createRoot(document.getElementById('root')).render(
  <AppProvider>
    <Themed />
  </AppProvider>
)
