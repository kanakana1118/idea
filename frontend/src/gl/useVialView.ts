import { useCallback, useEffect, useRef, useState } from 'react'
import { VialView } from './vial'

/** WebGL が使えるか */
function webglAvailable(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

/**
 * 部品の中に、小瓶の描画（VialView）を作って、描くときだけ draw を呼ぶ（useGlView の小瓶版）。
 * - 返す redraw を呼ぶと、次の描画の時に1回だけ draw する
 * - 画面モードの色が変わる間は、毎回描く。draw が true を返したら（動きの途中）、続けて描く
 * - WebGL が使えないときは failed が true になる（画面は止めない）
 */
export function useVialView(draw: (view: VialView) => boolean | void) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<VialView | null>(null)
  const drawRef = useRef(draw)
  const frameRef = useRef<number | undefined>(undefined)
  const [failed] = useState(() => !webglAvailable())

  useEffect(() => {
    drawRef.current = draw
  })

  const redraw = useCallback(() => {
    if (frameRef.current !== undefined) return
    const tick = () => {
      frameRef.current = undefined
      const view = viewRef.current
      if (!view) return
      const more = drawRef.current(view)
      if (more === true || document.documentElement.dataset.switching !== undefined) {
        frameRef.current = requestAnimationFrame(tick)
      }
    }
    frameRef.current = requestAnimationFrame(tick)
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let view: VialView
    try {
      view = new VialView()
    } catch {
      return // WebGL が使えない（failed で、その旨を出している）
    }
    view.canvas.className = 'gl-canvas vial-canvas'
    container.appendChild(view.canvas)
    viewRef.current = view
    const observer = new MutationObserver(redraw)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-stage', 'data-switching', 'style'],
    })
    redraw()
    return () => {
      observer.disconnect()
      if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current)
      frameRef.current = undefined
      viewRef.current = null
      view.dispose()
      view.canvas.remove()
    }
  }, [redraw])

  return { containerRef, redraw, failed }
}
