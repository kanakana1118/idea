import { useEffect, useMemo, useRef } from 'react'
import { useVialView } from '../gl/useVialView'
import type { VialFlask, VialPlace } from '../gl/vial'
import type { Size } from '../layout'
import type { VialInput } from '../vial'

type Props = {
  input: VialInput // 注ぐ演出用（flask: true）
  durationMs: number // 演出の長さ（tuning.vial.sealMs）
  spin: number
  float: number
  size: Size // 画面の大きさ
  onSealed: () => void // 栓をして画面が赤になる
  onDone: () => void // 終わった（か、飛ばした）
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
/** 区間 [a, b] の中の進み（0〜1） */
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a))
const HOLD_MS = 500 // 終わったあと、密閉した小瓶を見せておく時間

/**
 * フラスコから小瓶へ注いで、栓をする演出。全体の進み p（0〜1）で、
 * 0〜0.2 フラスコが傾く → 0.15〜0.7 色の層が細い流れで注がれ、立体が落ちて入る（フラスコは空になっていく）→
 * 0.7〜0.85 栓が降りる → 0.85 画面が赤へ・赤の飾りが付く → 終わり。押すと飛ばす
 */
export function SealOverlay({ input, durationMs, spin, float, size, onSealed, onDone }: Props) {
  const stage = useMemo<Size>(() => ({ w: Math.min(520, size.w - 32), h: Math.min(640, size.h - 96) }), [size])
  const start = useRef(0) // 演出を始めた時刻（effect で入れる）
  const doneRef = useRef(onDone)
  const sealedRef = useRef(onSealed)
  useEffect(() => {
    doneRef.current = onDone
    sealedRef.current = onSealed
  })

  useEffect(() => {
    start.current = performance.now()
    const sealTimer = window.setTimeout(() => sealedRef.current(), durationMs * 0.85)
    const doneTimer = window.setTimeout(() => doneRef.current(), durationMs + HOLD_MS)
    return () => {
      window.clearTimeout(sealTimer)
      window.clearTimeout(doneTimer)
    }
  }, [durationMs])

  const { containerRef, redraw, failed } = useVialView((view) => {
    if (!view.has(input)) view.setVial(input)
    const ms = performance.now() - start.current
    const p = clamp01(ms / durationMs)
    const w = stage.w
    const h = stage.h
    // 瓶は下に、フラスコは上の左に。フラスコは、口が瓶の口の上に来るように傾く
    const scale = Math.min(w * 0.3, h * 0.26)
    const place: VialPlace = { cx: w * 0.62, bottom: h - 16, scale }
    const tilt = -1.1 * easeInOut(span(p, 0, 0.2))
    const flask: VialFlask = {
      cx: w * 0.3,
      cy: h * 0.2,
      scale: scale * 0.8,
      tilt,
      level: 1 - span(p, 0.2, 0.7),
      stream: span(p, 0.15, 0.25) * (1 - span(p, 0.68, 0.74)),
    }
    view.render({
      size: stage,
      t: ms / 1000,
      spin,
      float,
      place,
      flask,
      level: span(p, 0.2, 0.7),
      solidsProgress: span(p, 0.25, 0.7),
      capLift: 0.9 * (1 - easeOut(span(p, 0.7, 0.85))),
      accent: span(p, 0.85, 0.95),
    })
    return ms < durationMs + HOLD_MS
  })
  useEffect(() => redraw(), [redraw, input, stage])

  return (
    <div className="seal-overlay" role="status" aria-label="瓶に詰めて、栓をしています" onClick={onDone}>
      <div className="seal-stage" ref={containerRef} style={{ width: stage.w, height: stage.h }}>
        {failed && <p className="hint">この環境では演出を描けません（WebGL が使えません）</p>}
      </div>
      <button type="button" className="seal-skip" onClick={onDone}>
        飛ばす
      </button>
    </div>
  )
}

const easeInOut = (t: number) => t * t * (3 - 2 * t)
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)
