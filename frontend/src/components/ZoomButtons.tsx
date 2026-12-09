import { Fragment } from 'react'
import { AddIcon, RemoveIcon, WalkIcon } from '../icons'
import { useLumen } from '../lumen'

type Props = {
  left?: boolean // 左下に置く（省くと右下）
  onIn: () => void
  onOut: () => void
  onAll: () => void
  onText: () => void
  /** 一人称 ⇄ 三人称の切り替え（探索の網だけ。省くとボタンを出さない） */
  onToggleView?: () => void
  /** 一人称のとき true（切り替えのボタンが selected になり、「文字全部」「全体」は隠す） */
  first?: boolean
}

/** 右下（探索の網は左下）: 一人称の切り替え（探索だけ）・拡大・縮小・全体・文字が全部見える所まで縮める。lumen では、1つのガラスの板に収め、あいだに細い区切りを入れる（E7） */
export function ZoomButtons({ left, onIn, onOut, onAll, onText, onToggleView, first }: Props) {
  const lumen = useLumen()
  const items = [
    onToggleView && (
      <md-filled-tonal-icon-button
        key="view"
        toggle
        selected={!!first}
        onClick={onToggleView}
        aria-label="一人称で見る"
        ref={(el: (HTMLElement & { ariaLabelSelected?: string }) | null) => {
          if (el) el.ariaLabelSelected = '一人称で見る' // 属性名が aria-* の形でないと React が警告するので、部品の property で渡す
        }}
      >
        <md-icon>
          <WalkIcon />
        </md-icon>
        <md-icon slot="selected">
          <WalkIcon />
        </md-icon>
      </md-filled-tonal-icon-button>
    ),
    <md-filled-tonal-icon-button key="in" onClick={onIn} aria-label="拡大">
      <md-icon>
        <AddIcon />
      </md-icon>
    </md-filled-tonal-icon-button>,
    <md-filled-tonal-icon-button key="out" onClick={onOut} aria-label="縮小">
      <md-icon>
        <RemoveIcon />
      </md-icon>
    </md-filled-tonal-icon-button>,
    !first && (
      <md-filled-tonal-button key="text" onClick={onText}>
        文字全部
      </md-filled-tonal-button>
    ),
    !first && (
      <md-filled-tonal-button key="all" onClick={onAll}>
        全体
      </md-filled-tonal-button>
    ),
  ].filter(Boolean)
  return (
    <div className={`zoom-buttons${left ? ' left' : ''}`}>
      {lumen
        ? items.map((item, i) => (
            <Fragment key={i}>
              {i > 0 && <span className="zoom-sep" aria-hidden="true" />}
              {item}
            </Fragment>
          ))
        : items}
    </div>
  )
}
