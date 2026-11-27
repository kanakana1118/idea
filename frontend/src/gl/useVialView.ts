import { useCallback, useEffect, useRef, useState } from 'react'
import type { Size } from '../layout'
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
 * 部品の中に小瓶の描画（VialView）を作って、描くときだけ draw を呼ぶ（useGlView と同じ要領）。
 * - draw には、入れ物の大きさ（CSS の px）と、今の時刻（performance.now）を渡す
 * - draw が true を返したら（動きの途中）、次の描画の時にも続けて描く
 * - 返す redraw を呼ぶと、次の描画の時に1回だけ描く（値が変わったときに呼ぶ）。入れ物の大きさ・画面モードの色が変わったときも描き直す
 * - WebGL が使えないときは failed が true になる（画面は止めない）
 */
export function useVialView(draw: (view: VialView, size: Size, now: number) => boolean | void) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<VialView | null>(null)
  const sizeRef = useRef<Size>({ w: 0, h: 0 })
  const drawRef = useRef(draw)
  const frameRef = useRef<number | undefined>(undefined)
  const [failed] = useState(() => !webglAvailable())

  useEffect(() => {
    drawRef.current = draw
  })

  const redraw = useCallback(() => {
    if (frameRef.current !== undefined) return
    const tick = (now: number) => {
      frameRef.current = undefined
      const view = viewRef.current
      const size = sizeRef.current
      if (!view || size.w < 1 || size.h < 1) return
      const more = drawRef.current(view, size, now)
      if (more === true || document.documentElement.dataset.switching !== undefined) {
        frameRef.current = requestAnimationFrame(tick)
      }
    }
    frameRef.current = requestAnimationFrame(tick)
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const canvas = document.createElement('canvas')
    canvas.className = 'vial-canvas'
    let view: VialView
    try {
      view = new VialView(canvas)
    } catch {
      return // WebGL が使えない（failed で、その旨を出している）
    }
    container.appendChild(canvas)
    viewRef.current = view
    const measure = () => {
      sizeRef.current = { w: container.clientWidth, h: container.clientHeight }
      redraw()
    }
    const resize = new ResizeObserver(measure)
    resize.observe(container)
    measure()
    // 画面モードが変わったら（色の変数が変わるので）描き直す
    const observer = new MutationObserver(redraw)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-stage', 'data-switching', 'style'],
    })
    return () => {
      resize.disconnect()
      observer.disconnect()
      if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current)
      frameRef.current = undefined
      viewRef.current = null
      view.dispose()
      canvas.remove()
    }
  }, [redraw])

  return { containerRef, redraw, failed }
}
