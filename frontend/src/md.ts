// Material Web（Google の @material/web。Apache-2.0）の部品のうち、使うものだけを読み込む（016。docs/material-design.md）。
// 読み込むと、<md-text-button> などのタグが使えるようになる（Lit のウェブコンポーネント）
import '@material/web/button/filled-button.js'
import '@material/web/button/filled-tonal-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/button/text-button.js'
import '@material/web/chips/assist-chip.js'
import '@material/web/chips/chip-set.js'
import '@material/web/chips/filter-chip.js'
import '@material/web/chips/suggestion-chip.js'
import '@material/web/dialog/dialog.js'
import '@material/web/focus/md-focus-ring.js'
import '@material/web/icon/icon.js'
import '@material/web/iconbutton/filled-tonal-icon-button.js'
import '@material/web/iconbutton/icon-button.js'
import '@material/web/radio/radio.js'
import '@material/web/ripple/ripple.js'
import '@material/web/slider/slider.js'
import '@material/web/tabs/secondary-tab.js'
import '@material/web/tabs/tabs.js'
import '@material/web/textfield/outlined-text-field.js'

// 部品の中の button は、ブラウザの既定で字間が normal に切られる（影の DOM の中には index.css が届かない）。
// 文字の出る部品の見た目の定義に1行足して、外の字間（--tracking）を引き継がせる。部品が画面に出る前（読み込んだ直後）に足す
const inheritSpacing = new CSSStyleSheet()
inheritSpacing.replaceSync('button { letter-spacing: inherit; }')
for (const tag of [
  'md-filled-button',
  'md-filled-tonal-button',
  'md-outlined-button',
  'md-text-button',
  'md-assist-chip',
  'md-filter-chip',
  'md-suggestion-chip',
  'md-secondary-tab',
]) {
  const part = customElements.get(tag) as unknown as { elementStyles: unknown[] }
  part.elementStyles = [...part.elementStyles, inheritSpacing]
}
