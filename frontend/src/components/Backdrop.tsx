import { useMemo, useState } from 'react'
import {
  FRAME_GAP,
  FRAME_INSET,
  frameTicks,
  gridRings,
  gridSpokes,
  makeStars,
  starCount,
  type Area,
} from '../backdrop'
import type { Stage } from '../stage'
import type { Size } from '../layout'

type Props = {
  stage: Stage
  size: Size
  /** 準備: 絞り込みの残る語数の割合（0〜1。数えている途中は null で、前の値のまま） */
  ratio: number | null
  /** 純化: 星座を置く四角（CutView が星座を置く場所。上の欄と左右の欄を除く） */
  area: Area
  /** 経緯線の濃さ（lumen.grid。0 なら経緯線を出さない） */
  grid: number
}

/**
 * 背景（C1。lumen のときだけ。main.app の最初の子）。キャンバスは透明なので、その後ろに見える。
 * 準備＝わずかな明るさと動かない星（残る語数の割合だけ）・探索＝四隅が沈む・純化＝経緯線と目盛りつきの枠・完成＝下がわずかに暖かい
 */
export function Backdrop({ stage, size, ratio, area, grid }: Props) {
  // 数えている途中（ratio が null）は、前の値のまま
  const [last, setLast] = useState(1)
  if (ratio !== null && ratio !== last) setLast(ratio)
  const shown = ratio ?? last
  const stars = useMemo(() => makeStars(), [])
  const count = starCount(shown)

  const cx = area.x + area.w / 2
  const cy = area.y + area.h / 2
  const rings = useMemo(() => gridRings(area), [area])
  const spokes = useMemo(() => gridSpokes(), [])
  const ticks = useMemo(() => frameTicks(area), [area])
  const reach = Math.hypot(size.w, size.h)

  return (
    <div className={`backdrop backdrop-${stage}`} aria-hidden="true">
      {stage === 'prep' && (
        <svg className="backdrop-stars" width="100%" height="100%">
          {stars.map((s, i) => (
            <circle key={i} cx={`${(s.x * 100).toFixed(2)}%`} cy={`${(s.y * 100).toFixed(2)}%`} r={s.r} style={{ opacity: i < count ? s.alpha : 0 }} />
          ))}
        </svg>
      )}
      {stage === 'refine' && (
        <svg className="backdrop-chart" width="100%" height="100%">
          {grid > 0 && (
            <g className="chart-grid" style={{ opacity: Math.min(1, 0.1 * grid) }}>
              {rings.map((r) => (
                <circle key={r} cx={cx} cy={cy} r={r} />
              ))}
              {spokes.map((deg) => {
                const a = (deg * Math.PI) / 180
                const dx = Math.cos(a) * reach
                const dy = Math.sin(a) * reach
                return <line key={deg} x1={cx - dx} y1={cy - dy} x2={cx + dx} y2={cy + dy} />
              })}
            </g>
          )}
          <g className="chart-frame">
            <rect className="frame-outer" x={area.x + FRAME_INSET} y={area.y + FRAME_INSET} width={area.w - FRAME_INSET * 2} height={area.h - FRAME_INSET * 2} />
            <rect
              className="frame-inner"
              x={area.x + FRAME_INSET + FRAME_GAP}
              y={area.y + FRAME_INSET + FRAME_GAP}
              width={area.w - (FRAME_INSET + FRAME_GAP) * 2}
              height={area.h - (FRAME_INSET + FRAME_GAP) * 2}
            />
            {ticks.map((t, i) => (
              <line key={i} className="frame-tick" x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
            ))}
          </g>
        </svg>
      )}
    </div>
  )
}
