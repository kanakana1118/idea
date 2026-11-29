import { SellFillIcon, SellIcon } from '../icons'

type Props = {
  word: string
  on: boolean // お気に入りに入っているか
  onToggle: (word: string) => void
  className?: string
}

const TAG_PATH = 'M5 2h6l2.5 3.5v9h-11v-9Z M8 4.3a1.3 1.3 0 1 0 0 2.6a1.3 1.3 0 1 0 0-2.6Z'

/** 013 の荷札の形（外れている＝線だけ・入っている＝塗りつぶし） */
function TagArt({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 16 16" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path fillRule="evenodd" d={TAG_PATH} />
    </svg>
  )
}

/**
 * お気に入りに足す ⇄ 外すボタン（Material Web の切り替えアイコンボタン。確認は出さない）。
 * 印の形は、デバッグ画面の「お気に入りの印」で、013 の荷札（tag）か Material Symbols の sell（symbol）。<html data-tag> で CSS が片方だけを見せる
 */
export function FavoriteButton({ word, on, onToggle, className }: Props) {
  return (
    <md-icon-button
      toggle
      selected={on}
      className={`fav-btn${on ? ' fav-on' : ''}${className ? ` ${className}` : ''}`}
      aria-label={`「${word}」をお気に入りに足す`}
      ref={(el: (HTMLElement & { ariaLabelSelected?: string }) | null) => {
        if (el) el.ariaLabelSelected = `「${word}」をお気に入りから外す` // 属性名が aria-* の形でないと React が警告するので、部品の property で渡す
      }}
      onClick={(e) => {
        e.stopPropagation()
        onToggle(word)
      }}
    >
      <md-icon className="art-tag">
        <TagArt filled={false} />
      </md-icon>
      <md-icon className="art-sell">
        <SellIcon />
      </md-icon>
      <md-icon slot="selected" className="art-tag">
        <TagArt filled />
      </md-icon>
      <md-icon slot="selected" className="art-sell">
        <SellFillIcon />
      </md-icon>
    </md-icon-button>
  )
}
