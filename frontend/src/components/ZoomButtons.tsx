type Props = { onIn: () => void; onOut: () => void; onAll: () => void }

/** 右下: 拡大・縮小・全体 */
export function ZoomButtons({ onIn, onOut, onAll }: Props) {
  return (
    <div className="zoom-buttons">
      <button type="button" onClick={onIn} aria-label="拡大">
        ＋
      </button>
      <button type="button" onClick={onOut} aria-label="縮小">
        −
      </button>
      <button type="button" onClick={onAll}>
        全体
      </button>
    </div>
  )
}
