import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './md'
import './index.css'
import App from './App.tsx'
import { COLOR_STYLE_ID, FILE_TUNING, stageCss } from './tuning'

// 色は tuning.json から作る（デバッグ画面で変えると、App.tsx がこの <style> の中身を書き換える）
const style = document.createElement('style')
style.id = COLOR_STYLE_ID
style.textContent = stageCss(FILE_TUNING.colors)
document.head.appendChild(style)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
