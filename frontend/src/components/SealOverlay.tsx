import { useEffect, useMemo, useRef } from 'react'
import type { Vessel, Work } from '../api'
import { parseColor, type Rgba } from '../gl/color'
import { VialView } from '../gl/vial'
import type { Size } from '../layout'
import type { Tuning } from '../tuning'
import { sealTimeline, vialScene } from '../vial'

type Props = {
  work: Work
  vessel: Vessel
  tuning: Tuning
  size: Size
  onTurnRed: () => void
  onDone: () => void
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const lerpRgba = (a: Rgba, b: Rgba, k: number): Rgba => ({
  r: lerp(a.r, b.r, k),
  g: lerp(a.g, b.g, k),
  b: lerp(a.b, b.b, k),
  a: lerp(a.a, b.a, k),
})
const toCssRgb = (c: Rgba) =>
  `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${c.a})`

/**
 * 密閉の演出: フラスコから小瓶へ注ぎ、立体が落ちて栓が閉まる。
 * 注ぎながら、背景色を純化（黄・白地）から完成（赤・暗背景）へ徐々に移す。クリックまたはキーで飛ばせる。
 */
export function SealOverlay({ work, vessel, tuning, size, onTurnRed, onDone }: Props) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const canvasBoxRef = useRef<HTMLDivElement>(null)
  const skipRef = useRef<HTMLParagraphElement>(null)
  const onTurnRedRef = useRef(onTurnRed)
  const onDoneRef = useRef(onDone)
  const sealMsRef = useRef(tuning.vial.sealMs)

  useEffect(() => {
    onTurnRedRef.current = onTurnRed
    onDoneRef.current = onDone
    sealMsRef.current = tuning.vial.sealMs
  })

  const scene = useMemo(() => {
    const attrsByWord = new Map(work.nodes.map((n) => [n.text, n.attrs]))
    return vialScene({
      vessel,
      startWords: work.start_words,
      words: work.result?.words ?? [],
      attrsByWord,
      tuning: tuning.vial,
      chroma: tuning.attr.chroma,
      threshold: tuning.effect.threshold,
    })
  }, [work, vessel, tuning.vial, tuning.attr.chroma, tuning.effect.threshold])

  const palette = useMemo(() => {
    const refSt = tuning.colors.stages.refine
    const doneSt = tuning.colors.stages.done
    return {
      refBg: parseColor(refSt.bg ?? '#fbfaf5') ?? { r: 0.98, g: 0.98, b: 0.96, a: 1 },
      doneBg: parseColor(doneSt.bg ?? '#0e0b0d') ?? { r: 0.05, g: 0.04, b: 0.05, a: 1 },
      refText: parseColor(refSt.text ?? '#1d1c19') ?? { r: 0.11, g: 0.11, b: 0.1, a: 1 },
      doneText: parseColor(doneSt.text ?? '#ece6e6') ?? { r: 0.93, g: 0.9, b: 0.9, a: 1 },
      doneAccent: parseColor(doneSt.accent ?? '#d6cfcf') ?? { r: 0.84, g: 0.81, b: 0.81, a: 1 },
      red: parseColor(tuning.colors.red) ?? { r: 0.85, g: 0.27, b: 0.23, a: 1 },
    }
  }, [tuning.colors])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        onDoneRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const box = canvasBoxRef.current
    if (!box) return
    const canvas = document.createElement('canvas')
    canvas.className = 'gl-canvas'
    let view: VialView
    try {
      view = new VialView(canvas)
    } catch {
      onTurnRedRef.current()
      const timer = window.setTimeout(() => onDoneRef.current(), 300)
      return () => window.clearTimeout(timer)
    }
    box.appendChild(canvas)
    view.setScene(scene)

    const started = performance.now()
    let turned = false
    let rafId: number | undefined
    const drawW = Math.min(480, Math.max(280, size.w - 48))
    const drawH = Math.min(580, Math.max(340, size.h - 110))

    const tick = (now: number) => {
      const elapsed = now - started
      const seal = sealTimeline(elapsed, sealMsRef.current, scene.solids.length)
      const bg = lerpRgba(palette.refBg, palette.doneBg, seal.bgMix)
      const glowAlpha = 0.16 * Math.sin(Math.PI * seal.bgMix)
      if (overlayRef.current) {
        const redGlow = `rgba(${Math.round(palette.red.r * 255)}, ${Math.round(palette.red.g * 255)}, ${Math.round(palette.red.b * 255)}, ${glowAlpha.toFixed(3)})`
        const solidBg = toCssRgb({ ...bg, a: 1 })
        overlayRef.current.style.background = `radial-gradient(circle at 50% 52%, ${redGlow} 0%, rgba(0, 0, 0, 0) 62%), ${solidBg}`
      }
      if (skipRef.current) {
        skipRef.current.style.color = toCssRgb(lerpRgba(palette.refText, palette.doneText, seal.bgMix))
        skipRef.current.style.opacity = '0.72'
      }

      view.render({ w: drawW, h: drawH }, elapsed / 1000, seal, {
        outline: lerpRgba(palette.refText, palette.doneAccent, seal.bgMix),
        text: lerpRgba(palette.refText, palette.doneText, seal.bgMix),
        red: palette.red,
      })

      if (seal.turnedRed && !turned) {
        turned = true
        onTurnRedRef.current()
      }
      if (seal.done) {
        onDoneRef.current()
        return
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    return () => {
      if (rafId !== undefined) cancelAnimationFrame(rafId)
      view.dispose()
      canvas.remove()
    }
  }, [scene, size.w, size.h, palette])

  return (
    <div
      ref={overlayRef}
      className="seal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="小瓶に密閉しています"
      onClick={onDone}
    >
      <div ref={canvasBoxRef} className="seal-canvas" />
      <p ref={skipRef} className="seal-skip">
        クリックまたは Esc でスキップ
      </p>
    </div>
  )
}
