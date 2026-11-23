import type { LabelMode } from '../layout'

const LABEL_MODES: [LabelMode, string][] = [
  ['step', 'N個に1個'],
  ['free', '重ならないものだけ'],
]

type Props = {
  onIn: () => void
  onOut: () => void
  onAll: () => void
  onText: () => void
  labelMode?: LabelMode // 渡したときだけ、文字の間引きの切り替えを上に出す
  onLabelMode?: (mode: LabelMode) => void
}

/** 右下: 文字の間引きの切り替え（網のとき）・拡大・縮小・全体・文字が全部見える所まで縮める */
export function ZoomButtons({ onIn, onOut, onAll, onText, labelMode, onLabelMode }: Props) {
  return (
    <div className="zoom-buttons">
      {labelMode !== undefined && onLabelMode && (
        <div className="layout-switch">
          <span>文字</span>
          {LABEL_MODES.map(([mode, label]) => (
            <button key={mode} type="button" className={labelMode === mode ? 'on' : undefined} onClick={() => onLabelMode(mode)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <button type="button" onClick={onIn} aria-label="拡大">
        ＋
      </button>
      <button type="button" onClick={onOut} aria-label="縮小">
        −
      </button>
      <button type="button" onClick={onText}>
        文字全部
      </button>
      <button type="button" onClick={onAll}>
        全体
      </button>
    </div>
  )
}
