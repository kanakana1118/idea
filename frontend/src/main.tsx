import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './md'
import './index.css'
import './design/base.css'
import './design/prep.css'
import './design/explore.css'
import './design/refine.css'
import './design/done.css'
import './design/blend.css'
import './design/wipe.css'
import App from './App.tsx'
import { COLOR_STYLE_ID, FILE_TUNING, stageCss, trackingCss } from './tuning'

// 色は tuning.json から作る（デバッグ画面で変えると、App.tsx がこの <style> の中身を書き換える）
const style = document.createElement('style')
style.id = COLOR_STYLE_ID
style.textContent = stageCss(FILE_TUNING.colors)
document.head.appendChild(style)
// 画面の文字の字間（最初の描画の前に入れる。変わるたびは App.tsx）
document.documentElement.style.setProperty('--tracking', trackingCss(FILE_TUNING.text.uiSpacing))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
