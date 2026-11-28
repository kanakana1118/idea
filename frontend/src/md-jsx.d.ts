// Material Web のタグを、React の JSX で使うための型（016）。
// React 19 は、タグに渡した値が部品の持つ property と同じ名前なら property に、そうでなければ attribute に入れる。
// イベントは「on」の後ろをそのままイベント名にする（`close` は `onclose`、`cancel` は `oncancel`。`onClose` では効かない）。
// 押したときの `onClick` は、今までどおり使える
import type { DetailedHTMLProps, HTMLAttributes } from 'react'

type Base = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>

type MdButton = Base & {
  disabled?: boolean
  type?: 'button' | 'submit' | 'reset'
  href?: string
  target?: string
}

type MdDialog = Base & {
  open?: boolean
  type?: 'alert'
  quick?: boolean
  onclose?: (e: Event) => void
  onclosed?: (e: Event) => void
  oncancel?: (e: Event) => void
}

type MdTabs = Base & {
  activeTabIndex?: number
  onchange?: (e: Event) => void
}

type MdTab = Base & {
  active?: boolean
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'md-filled-button': MdButton
      'md-filled-tonal-button': MdButton
      'md-outlined-button': MdButton
      'md-text-button': MdButton
      'md-dialog': MdDialog
      'md-focus-ring': Base
      'md-icon': Base
      'md-ripple': Base & { disabled?: boolean }
      'md-secondary-tab': MdTab
      'md-tabs': MdTabs
    }
  }
}
