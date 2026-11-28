import { useLayoutEffect, useRef } from 'react'
import { formatDate } from '../api'
import { THUMB_H, THUMB_W } from '../layout'
import { tooltipPlace, type Rect } from '../shelf'

type Props = {
  anchor: Rect // 対象（瓶と、その下の板）の、画面の中の四角
  viewport: { w: number; h: number }
  startWords: string[]
  date: string
  star: string | undefined // 簡単な星座の絵（data URL）。まだ描けていないときは undefined
}

/**
 * 棚の瓶のポップアップ（M3 の rich tooltip。Material Web には無いので自分で作る。docs/material-design.md）。
 * 小見出し＝始まりの言葉・簡単な星座・日付。対象の下の真ん中（はみ出すときは 8px 刻みでずらし、下に入らなければ上）。押せる部品は入れない
 */
export function ShelfTooltip({ anchor, viewport, startWords, date, star }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const at = tooltipPlace(anchor, { w: width, h: height }, viewport)
    el.style.left = `${at.x}px`
    el.style.top = `${at.y}px`
    el.style.visibility = 'visible'
  })
  return (
    <div ref={ref} id="shelf-tip" role="tooltip" className="shelf-tooltip">
      <p className="tip-title">{startWords.join('・')}</p>
      {star ? <img src={star} width={THUMB_W} height={THUMB_H} alt="" /> : <span className="tip-blank" style={{ width: THUMB_W, height: THUMB_H }} />}
      <p className="tip-date">{formatDate(date)}</p>
    </div>
  )
}
