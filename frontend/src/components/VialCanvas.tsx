import { useEffect, useRef, useState } from 'react'
import { VialView } from '../gl/vial'
import type { Size } from '../layout'
import { reducedMotion } from '../motion'
import type { VialScene } from '../vial'

type Props = {
  scene: VialScene
  size: Size
  animate?: boolean
  colorsKey?: string
  className?: string
}

function webglAvailable(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

/** 動く小瓶（詳細ページ用）。prefers-reduced-motion では静止（t = 0） */
export function VialCanvas({ scene, size, animate = true, colorsKey = '', className = 'vial-canvas' }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<VialView | null>(null)
  const propsRef = useRef({ scene, size, animate })
  const frameRef = useRef<number | undefined>(undefined)
  const startRef = useRef<number>(0)
  const [failed] = useState(() => !webglAvailable())

  useEffect(() => {
    propsRef.current = { scene, size, animate }
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const canvas = document.createElement('canvas')
    canvas.className = 'gl-canvas'
    let view: VialView
    try {
      view = new VialView(canvas)
    } catch {
      return
    }
    container.appendChild(canvas)
    viewRef.current = view
    startRef.current = performance.now()
    view.setScene(propsRef.current.scene)

    const tick = (now: number) => {
      frameRef.current = undefined
      const v = viewRef.current
      if (!v) return
      const { scene: s, size: sz, animate: anim } = propsRef.current
      const moving = anim && !reducedMotion() && (s.spin > 0 || s.float > 0)
      const t = moving ? (now - startRef.current) / 1000 : 0
      v.render(sz, t)
      if (moving || document.documentElement.dataset.switching !== undefined) {
        frameRef.current = requestAnimationFrame(tick)
      }
    }

    const schedule = () => {
      if (frameRef.current === undefined) frameRef.current = requestAnimationFrame(tick)
    }

    const observer = new MutationObserver(schedule)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-stage', 'data-switching', 'style'],
    })
    schedule()

    return () => {
      observer.disconnect()
      if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current)
      frameRef.current = undefined
      viewRef.current = null
      view.dispose()
      canvas.remove()
    }
  }, [])

  useEffect(() => {
    const v = viewRef.current
    if (!v) return
    v.setScene(scene)
    if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current)
    frameRef.current = requestAnimationFrame((now) => {
      frameRef.current = undefined
      const moving = animate && !reducedMotion() && (scene.spin > 0 || scene.float > 0)
      v.render(size, moving ? (now - startRef.current) / 1000 : 0)
      if (moving || document.documentElement.dataset.switching !== undefined) {
        const loop = (tNow: number) => {
          frameRef.current = undefined
          const cur = viewRef.current
          if (!cur) return
          const { scene: s, size: sz, animate: anim } = propsRef.current
          const keep = anim && !reducedMotion() && (s.spin > 0 || s.float > 0)
          cur.render(sz, keep ? (tNow - startRef.current) / 1000 : 0)
          if (keep || document.documentElement.dataset.switching !== undefined) {
            frameRef.current = requestAnimationFrame(loop)
          }
        }
        frameRef.current = requestAnimationFrame(loop)
      }
    })
  }, [scene, size, animate, colorsKey])

  return (
    <div className={className} ref={containerRef} style={{ width: size.w, height: size.h }}>
      {failed && <p className="gl-failed">この環境では小瓶を描けません（WebGL が使えません）</p>}
    </div>
  )
}
