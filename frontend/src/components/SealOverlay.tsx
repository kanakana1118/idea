import { useEffect, useRef } from 'react'
import { prepareSeal, sealView } from '../gl/seal'
import { VialView, readVialColors } from '../gl/vial'
import type { Size } from '../layout'
import { useLumen } from '../lumen'
import type { Tuning } from '../tuning'
import type { Seal } from '../useIdea'

type Props = {
  seal: Seal
  tuning: Tuning
  size: Size
  onClosed: () => void // 栓が閉じた（画面を完成「赤」へ移す時刻）
  onEnd: () => void // 演出が終わった
}

/**
 * 密閉の演出（全画面の重ね）。フラスコから瓶へ中身を注ぎ、粒が落ち、栓が閉まる。栓が閉まった時刻（onClosed）に、
 * 画面が完成「赤」へ切り替わり、赤い飾りが付く。押す・Esc・Enter で最後まで飛ばす。時間割は vial.ts の sealFrame
 */
export function SealOverlay({ seal, tuning, size, onClosed, onEnd }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const skip = useRef(false)
  const lumen = useLumen() // lumen のときだけ、瓶の照りと封の輪（D1・D3）
  const latest = useRef({ tuning, size, onClosed, onEnd, lumen })
  useEffect(() => {
    latest.current = { tuning, size, onClosed, onEnd, lumen }
  })

  useEffect(() => {
    const canvas = canvasRef.current
    const root = rootRef.current
    if (!canvas || !root) return
    let view: VialView
    try {
      view = new VialView(canvas)
    } catch {
      // WebGL が使えない: 演出なしで進める
      latest.current.onClosed()
      latest.current.onEnd()
      return
    }
    const plan = prepareSeal(seal.items, seal.bottle, latest.current.tuning, (latest.current.lumen?.settle ?? 0) > 0)
    const start = performance.now()
    let closed = false
    let frame = 0

    const draw = (t: number): boolean => {
      const { tuning: tn, size: sz, lumen: lm } = latest.current
      const v = sealView(plan, t, sz, tn, readVialColors(), lm)
      view.render({ size: sz, pixelRatio: window.devicePixelRatio || 1, vials: v.vials, extra: v.extra })
      root.style.opacity = String(v.opacity)
      if (v.frame.red && !closed) {
        closed = true
        latest.current.onClosed()
      }
      return v.frame.done
    }

    const tick = (now: number) => {
      const t = skip.current ? 1 : Math.min(1, (now - start) / latest.current.tuning.vial.sealMs)
      if (draw(t)) {
        latest.current.onEnd()
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        skip.current = true
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKey)
      view.dispose()
    }
  }, [seal])

  return (
    <div ref={rootRef} className="seal-overlay" role="status" aria-label="密閉しています" onPointerDown={() => (skip.current = true)}>
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  )
}
