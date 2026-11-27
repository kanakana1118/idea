import { useEffect, useRef } from 'react'
import { useVialView } from '../gl/useVialView'
import { sealTimeline, type VialScene } from '../vial'

type Props = {
  scene: VialScene // 選んだ瓶に詰めた小瓶
  sealMs: number // 演出の長さ（ms）
  onCap: () => void // 栓をした（画面モードを完成（赤）にする）
  onDone: () => void // 終わった・飛ばした（完成品のページへ）
}

/**
 * 密閉の演出（全面）。上の丸いフラスコが傾き、色の層が細い流れになって小瓶へ注がれ、立体が順に落ちて入る → 栓が降りる → 赤の飾りが付く。
 * 押すと飛ばせる。「動きを減らす」設定のときは、この部品を出さない（useIdea.chooseVessel）
 */
export function SealOverlay({ scene, sealMs, onCap, onDone }: Props) {
  const started = useRef<number | null>(null)
  const capped = useRef(false)
  const finished = useRef(false)
  const capRef = useRef(onCap)
  const doneRef = useRef(onDone)
  useEffect(() => {
    capRef.current = onCap
    doneRef.current = onDone
  })

  const cap = () => {
    if (capped.current) return
    capped.current = true
    capRef.current()
  }
  const finish = () => {
    if (finished.current) return
    finished.current = true
    cap()
    doneRef.current()
  }

  const { containerRef, redraw, failed } = useVialView((view, size, now) => {
    started.current ??= now
    const frame = sealTimeline(now - started.current, sealMs)
    view.render(scene, { size, t: now / 1000, seal: frame, frame: 'seal' })
    if (frame.capped) cap()
    if (frame.done) {
      finish()
      return false
    }
    return true
  })
  useEffect(() => redraw(), [redraw, scene])

  // 描けない（WebGL が使えない）ときと、描画が止まったとき（タブを隠したなど）でも、時間が来たら先へ進む
  useEffect(() => {
    if (failed) {
      finish()
      return
    }
    const timer = window.setTimeout(finish, sealMs + 1000)
    return () => window.clearTimeout(timer)
    // finish は ref だけを使うので、依存に入れない
  }, [failed, sealMs])

  return (
    <div className="seal-overlay" role="button" tabIndex={0} aria-label="小瓶に詰めて栓をする（押すと飛ばせます）" onClick={finish} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') && finish()}>
      <div className="seal-view" ref={containerRef} />
    </div>
  )
}
