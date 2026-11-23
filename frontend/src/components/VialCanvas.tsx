import { useEffect, useRef } from 'react'
import type { Size } from '../layout'
import { reducedMotion } from '../motion'
import { useVialView } from '../gl/useVialView'
import type { VialInput, VialTuning } from '../vial'

type Props = {
  input: VialInput
  size: Size // 絵の大きさ（CSS の px）
  tuning: Pick<VialTuning, 'spin' | 'float'>
  colorsKey: string // 色を変えたら変わる値（変わったら描き直す）
  label: string
}

/** 動く小瓶（完成品のページ）。内容物がゆっくり回り、少し上下に漂う。「動きを減らす」設定では止める */
export function VialCanvas({ input, size, tuning, colorsKey, label }: Props) {
  const start = useRef(0) // 描き始めた時刻（最初に描くときに入れる）
  const { containerRef, redraw, failed } = useVialView((view) => {
    if (!view.has(input)) view.setVial(input)
    const still = reducedMotion()
    if (start.current === 0) start.current = performance.now()
    view.render({ size, t: still ? 0 : (performance.now() - start.current) / 1000, spin: tuning.spin, float: tuning.float })
    return !still
  })
  useEffect(() => redraw(), [redraw, input, size, tuning, colorsKey])
  return (
    <div className="vial-box" role="img" aria-label={label} ref={containerRef} style={{ width: size.w, height: size.h }}>
      {failed && <p className="hint">この環境では小瓶を描けません（WebGL が使えません）</p>}
    </div>
  )
}
