import { useCallback, useEffect, useRef, useState } from 'react'
import { GlView } from './view'

/** WebGL が使えるか */
function webglAvailable(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

/**
 * 部品の中に Three.js の描画（GlView）を作って、描くときだけ draw を呼ぶ。
 * - 返す redraw を呼ぶと、次の描画の時に1回だけ draw する（値が変わったときに呼ぶ）
 * - 画面モードの色が変わる間（<html> の data-switching がある間）は、色の移り変わりを描くため、毎回描く
 * - draw が true を返したら（動きの途中）、次の描画の時にも続けて描く
 * - WebGL が使えないときは failed が true になる（画面は止めない）
 */
export function useGlView(draw: (view: GlView) => boolean | void) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<GlView | null>(null)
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
    const canvas = document.createElement('canvas')
    canvas.className = 'gl-canvas'
    let view: GlView
    try {
      view = new GlView(canvas)
    } catch {
      return // WebGL が使えない（failed で、その旨を出している）
    }
    container.appendChild(canvas)
    viewRef.current = view
    // 画面モードが変わったら（色の変数が変わるので）描き直す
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
      canvas.remove()
    }
  }, [redraw])

  return { containerRef, redraw, failed }
}
