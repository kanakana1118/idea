import { useEffect, useRef } from 'react'
import { attrRgb, type Rgb } from '../attrColor'
import type { DialDot } from '../dialDots'
import { entryDraw, entryFrame, lightened } from '../entry'
import { readColor } from '../gl/color'
import { VialView, readVialColors } from '../gl/vial'
import type { Size } from '../layout'
import { lumenOf, type Tuning } from '../tuning'
import type { Entry } from '../useIdea'

type Props = {
  entry: Entry
  tuning: Tuning
  size: Size
  /** 準備の円の点（言葉 → 画面上の位置と色。lumen の P2）。粒は、その位置から始まる。無い・その言葉の点が無いときは、口の上から落ちる。「続きから」は使わない */
  from?: Record<string, DialDot> | null
  /** 演出が終わった（網の画面へ移る）。dive が false のときは、飛ばしたので、真上から降りる動きは付けない */
  onDone: (work: NonNullable<Entry['work']>, dive: boolean) => void
}

/**
 * フラスコに入る演出（全画面の重ね。密閉の演出 SealOverlay と同じ作り）。フラスコが現れ、始まりの言葉が光の粒になって落ち、
 * 網ができたら口を抜けて暗くなる。押す・Esc・Enter で飛ばす（網ができていればすぐ、まだなら、できしだい網へ）。
 * WebGL が使えないときは、演出なしで、網ができしだい網へ。時間割は entry.ts の entryFrame
 */
export function FlaskEntry({ entry, tuning, size, from, onDone }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const skip = useRef(false)
  const latest = useRef({ entry, tuning, size, from, onDone })
  useEffect(() => {
    latest.current = { entry, tuning, size, from, onDone }
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let view: VialView | null = null
    try {
      view = new VialView(canvas)
    } catch {
      skip.current = true // 演出なし
    }
    // 粒の出発点と色: 始めの1回だけ決める（押した瞬間の円の点の位置。「続きから」は円を通らない）
    const dots = latest.current.entry.mode === 'generate' ? (latest.current.from ?? null) : null
    const dotOf = latest.current.entry.words.map((word) => dots?.[word] ?? null)
    const origins = dots ? dotOf.map((d) => (d ? { x: d.x, y: d.y, r: d.r } : null)) : undefined
    const starts = dots ? dotOf.map((d) => d?.color ?? null) : undefined
    const start = performance.now()
    let readyAt: number | null = latest.current.entry.work ? 0 : null // 続きからは、初めから網がある
    let finished = false
    let frame = 0

    const finish = (dive: boolean) => {
      const { entry: en, onDone: done } = latest.current
      if (finished || !en.work) return
      finished = true
      done(en.work, dive)
    }

    const tick = (now: number) => {
      const { entry: en, tuning: tn, size: sz } = latest.current
      const ms = now - start
      if (en.work && readyAt === null) readyAt = ms
      if (skip.current) {
        if (en.work) return finish(false) // 飛ばす: 網ができていれば、すぐ（降りる動きもなし）。まだなら、できしだい
      } else if (view) {
        const ready = readyAt !== null
        const f = entryFrame(ms, { count: en.words.length, ready, readyAt: readyAt ?? 0, entryMs: tn.first.entryMs, size: sz, settle: (lumenOf(tn)?.settle ?? 0) > 0, origins })
        const accentC = readColor('--accent', '#b9b9c6')
        const accent: Rgb = { r: accentC.r, g: accentC.g, b: accentC.b }
        const targets = en.words.map((word) => {
          const rgb = en.work ? attrRgb(en.work.nodes.find((n) => n.text === word)?.attrs, tn.attr.chroma) : null
          return rgb ? lightened(rgb, tn.vial.pieceLighten) : null
        })
        const d = entryDraw(f, readVialColors(), tn.vial, accent, targets, starts)
        view.render({ size: sz, pixelRatio: window.devicePixelRatio || 1, vials: d.vials, extra: d.extra })
        if (f.done) return finish(true)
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
      view?.dispose()
    }
  }, [])

  return (
    <div className="entry-overlay" role="status" aria-label="フラスコに入っています" onPointerDown={() => (skip.current = true)}>
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  )
}
