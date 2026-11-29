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

type MdIconButton = Base & {
  disabled?: boolean
  href?: string
  target?: string
  toggle?: boolean
  selected?: boolean
}

type MdChip = Base & {
  label?: string
  disabled?: boolean
  elevated?: boolean
  selected?: boolean
}

type MdTextField = Base & {
  label?: string
  value?: string
  type?: 'text' | 'textarea'
  rows?: number
  maxLength?: number
  placeholder?: string
  disabled?: boolean
  supportingText?: string
  oninput?: (e: Event) => void
  onchange?: (e: Event) => void
}

type MdSlider = Base & {
  min?: number
  max?: number
  step?: number
  value?: number
  labeled?: boolean
  ticks?: boolean
  disabled?: boolean
  oninput?: (e: Event) => void
  onchange?: (e: Event) => void
}

type MdRadio = Base & {
  name?: string
  value?: string
  checked?: boolean
  disabled?: boolean
  onchange?: (e: Event) => void
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'md-filled-button': MdButton
      'md-filled-tonal-button': MdButton
      'md-outlined-button': MdButton
      'md-text-button': MdButton
      'md-dialog': MdDialog
      'md-assist-chip': MdChip
      'md-chip-set': Base
      'md-filled-tonal-icon-button': MdIconButton
      'md-filter-chip': MdChip
      'md-focus-ring': Base
      'md-icon': Base
      'md-icon-button': MdIconButton
      'md-outlined-text-field': MdTextField
      'md-radio': MdRadio
      'md-ripple': Base & { disabled?: boolean }
      'md-secondary-tab': MdTab
      'md-slider': MdSlider
      'md-suggestion-chip': MdChip
      'md-tabs': MdTabs
    }
  }
}
