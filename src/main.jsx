import React from 'react'
import ReactDOM from 'react-dom/client'
import { App as AntApp } from 'antd'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { ThemeProvider } from './theme/ThemeContext'
import { DataProvider } from './store/AppDataContext'
import './styles/global.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <AntApp>
        <DataProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </DataProvider>
      </AntApp>
    </ThemeProvider>
  </React.StrictMode>,
)

// 挂载后移除首屏引导动画（React 提交时也会替换，这里兜底）
requestAnimationFrame(() => {
  const splash = document.getElementById('boot-splash')
  if (splash && splash.parentElement) splash.remove()
})
