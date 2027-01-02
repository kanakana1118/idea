import { useEffect, useRef } from 'react'
import { prepareSeal, sealView } from '../gl/seal'
import { VialView, readVialColors } from '../gl/vial'
import type { Size } from '../layout'
import { useLumen } from '../lumen'
import type { Tuning } from '../tuning'
import type { Seal } from '../useIdea'
import { SEAL_AT } from '../vial'

type Props = {
  seal: Seal
  tuning: Tuning
  size: Size
  ready: boolean // 下の棚に、作った瓶の絵ができた（022）
  onClosed: () => void // 栓が閉じた（画面を完成「赤」へ移す時刻）
  onEnd: () => void // 演出が終わった
}

const HOLD_MS = 1500 // 消える段の前で、棚の瓶の絵を待つ長さの上限（022）

/**
 * 密閉の演出（全画面の重ね）。フラスコから瓶へ中身を注ぎ、粒が落ち、栓が閉まる。栓が閉まった時刻（onClosed）に、
 * 画面が完成「赤」の棚へ切り替わり、赤い飾りが付く。消える段（SEAL_AT.leave）の前で、棚に瓶の絵ができるのを待つ（最大 HOLD_MS）。
 * 押す・Esc・Enter で最後まで飛ばす（このときも、瓶の絵は待つ）。時間割は vial.ts の sealFrame
 */
export function SealOverlay({ seal, tuning, size, ready, onClosed, onEnd }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const skip = useRef(false)
  const lumen = useLumen() // 瓶の照りと封の輪（D1・D3）
  const latest = useRef({ tuning, size, ready, onClosed, onEnd, lumen })
  useEffect(() => {
    latest.current = { tuning, size, ready, onClosed, onEnd, lumen }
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
    const plan = prepareSeal(seal.items, seal.bottle, latest.current.tuning, latest.current.lumen.settle > 0)
    const start = performance.now()
    let closed = false
    let frame = 0

    // ringT は封の輪の時刻（待つ間は絵を止めるが、輪は広がりきって消える）
    const draw = (t: number, ringT = t): boolean => {
      const { tuning: tn, size: sz, lumen: lm } = latest.current
      const v = sealView(plan, t, sz, tn, readVialColors(), lm, ringT)
      view.render({ size: sz, pixelRatio: window.devicePixelRatio || 1, vials: v.vials, extra: v.extra })
      root.style.opacity = String(v.opacity)
      if (v.frame.red && !closed) {
        closed = true
        latest.current.onClosed()
      }
      return v.frame.done
    }

    const leaveAt = SEAL_AT.leave[0]
    let holdFrom: number | null = null // 消える段の前に着いた時刻
    let leaveFrom: number | null = null // 消える段に入る時刻（待たなければ、時間割どおり）
    const tick = (now: number) => {
      const ms = latest.current.tuning.vial.sealMs
      const raw = skip.current ? 1 : Math.min(1, (now - start) / ms)
      let t = raw
      if (raw >= leaveAt) {
        if (leaveFrom === null) {
          holdFrom ??= now
          if (!latest.current.ready && now - holdFrom < HOLD_MS) {
            draw(leaveAt, skip.current ? 1 : Math.min(1, (now - start) / ms))
            frame = requestAnimationFrame(tick)
            return
          }
          leaveFrom = holdFrom === now ? start + leaveAt * ms : now
        }
        t = skip.current ? 1 : Math.min(1, leaveAt + (now - leaveFrom) / ms)
      }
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
