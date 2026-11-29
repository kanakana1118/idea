import { AddIcon, RemoveIcon } from '../icons'

type Props = {
  left?: boolean // 左下に置く（省くと右下）
  onIn: () => void
  onOut: () => void
  onAll: () => void
  onText: () => void
}

/** 右下（探索の網は左下）: 拡大・縮小・全体・文字が全部見える所まで縮める */
export function ZoomButtons({ left, onIn, onOut, onAll, onText }: Props) {
  return (
    <div className={`zoom-buttons${left ? ' left' : ''}`}>
      <md-filled-tonal-icon-button onClick={onIn} aria-label="拡大">
        <md-icon>
          <AddIcon />
        </md-icon>
      </md-filled-tonal-icon-button>
      <md-filled-tonal-icon-button onClick={onOut} aria-label="縮小">
        <md-icon>
          <RemoveIcon />
        </md-icon>
      </md-filled-tonal-icon-button>
      <md-filled-tonal-button onClick={onText}>文字全部</md-filled-tonal-button>
      <md-filled-tonal-button onClick={onAll}>全体</md-filled-tonal-button>
    </div>
  )
}
