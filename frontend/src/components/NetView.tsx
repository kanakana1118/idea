import { memo, useEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import { cameraTransform, labelStep, showsLabel, type PlacedNode, type Point } from '../layout'
import type { Size, useIdea } from '../useIdea'

type Idea = ReturnType<typeof useIdea>

const WHEEL_SPEED = 0.0015
const WHEEL_SPEED_PINCH = 0.01 // トラックパッドのピンチ（ctrl つきのホイール）

/** 線。太さは、画面の上で同じになるよう、CSS の --inv（拡大率の逆数）をかける */
const Lines = memo(function Lines({ lines }: { lines: Idea['lines'] }) {
  return (
    <svg className="lines" width="1" height="1" aria-hidden="true">
      {lines.map((l) => (
        <line
          key={l.key}
          className="edge"
          x1={l.x1}
          y1={l.y1}
          x2={l.x2}
          y2={l.y2}
          style={{ '--w': l.width } as CSSProperties}
        />
      ))}
    </svg>
  )
})

/** 言葉。step 個に1個だけ文字を出し、残りは小さな点。大きさは、画面の上で同じ（--inv） */
const Words = memo(function Words({ placed, step }: { placed: PlacedNode[]; step: number }) {
  return (
    <>
      {placed.map((p) => {
        const style = {
          transform: `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(var(--inv))`,
        }
        if (!showsLabel(p, step)) return <span key={p.text} className="node dot" style={style} />
        return (
          <span key={p.text} className={p.start ? 'node origin' : 'node word'} style={style}>
            {p.text}
          </span>
        )
      })}
    </>
  )
})

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** 網。ドラッグで移動、ホイールとピンチで拡大縮小。言葉を押しても、003 では何も起きない */
export function NetView({ idea, size }: { idea: Idea; size: Size }) {
  const { camera, animating, placed, lines, pan, zoom } = idea
  const ref = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())

  useEffect(() => {
    // ホイールは、ページのスクロールやブラウザの拡大を止めるため、passive にしない
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const speed = e.ctrlKey ? WHEEL_SPEED_PINCH : WHEEL_SPEED
      zoom(Math.exp(-e.deltaY * speed), { x: e.clientX, y: e.clientY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom])

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    const now = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, now)
    if (pointers.current.size === 1) {
      pan(now.x - prev.x, now.y - prev.y)
    } else if (pointers.current.size === 2) {
      // 指2本: 真ん中の動きで移動し、間の長さの比で拡大縮小する
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1]
      if (!other) return
      const before = dist(prev, other)
      pan(((now.x - prev.x) / 2), ((now.y - prev.y) / 2))
      if (before > 0) {
        zoom(dist(now, other) / before, { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 })
      }
    }
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
  }

  const style = {
    transform: cameraTransform(camera, size),
    '--inv': 1 / camera.scale,
  } as CSSProperties

  return (
    <div
      ref={ref}
      className="net"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div className={animating ? 'camera animating' : 'camera'} style={style}>
        <Lines lines={lines} />
        <Words placed={placed} step={labelStep(camera.scale)} />
      </div>
    </div>
  )
}
