import { useEffect } from 'react'
import { useVialView } from '../gl/useVialView'
import { reducedMotion } from '../motion'
import type { VialScene } from '../vial'

type Props = {
  scene: VialScene
  label: string // 読み上げの名前
}

/** 動く小瓶（詳細ページの右の欄）。立体がゆっくり回り、少し上下に漂う。「動きを減らす」設定では止める */
export function VialCanvas({ scene, label }: Props) {
  const { containerRef, redraw, failed } = useVialView((view, size, now) => {
    const still = reducedMotion()
    view.render(scene, { size, t: still ? 0 : now / 1000 })
    return !still && (scene.tuning.spin > 0 || scene.tuning.float > 0)
  })
  useEffect(() => redraw(), [redraw, scene])

  return (
    <div className="vial-view" role="img" aria-label={label} ref={containerRef}>
      {failed && <p className="gl-failed">この環境では小瓶を描けません（WebGL が使えません）</p>}
    </div>
  )
}
