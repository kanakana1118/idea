import { useEffect, useMemo, useRef, type PointerEvent } from 'react'
import { hitTest, planLabels, segmentGroups, type Hit, type Point } from '../layout'
import type { LineBatch } from '../gl/lines'
import { useGlView } from '../gl/useGlView'
import type { Size, useIdea } from '../useIdea'

type Idea = ReturnType<typeof useIdea>

const WHEEL_SPEED = 0.0015
const WHEEL_SPEED_PINCH = 0.01 // トラックパッドのピンチ（ctrl つきのホイール）
const CLICK_MOVE = 5 // これより動かさずに離したら、押したことにする（画面の px）

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** 網。Three.js で描く。ドラッグで移動、ホイールとピンチで拡大縮小。言葉を押すと、ピックになる */
export function NetView({ idea, size }: { idea: Idea; size: Size }) {
  const { camera, markers, lines, trailLines, nearLines, labelMode, pan, zoom, pickWord } = idea
  const pointers = useRef(new Map<number, Point>())
  const travel = useRef(new Map<number, number>()) // ポインターごとの動いた距離（押したのか、動かしたのかを分ける）
  const hits = useRef<Hit[]>([])

  // 線: 網の線（--line）・始まりの言葉への線と辿った線（--accent）。太い線を上にするため、この順に重ねる
  const batches = useMemo<LineBatch[]>(
    () => [
      ...lines.map((g) => ({ ...g, color: 'line' as const })),
      ...segmentGroups(nearLines).map((g) => ({ ...g, color: 'accent' as const })),
      ...segmentGroups(trailLines).map((g) => ({ ...g, color: 'accent' as const })),
    ],
    [lines, nearLines, trailLines],
  )

  const { containerRef, redraw, failed } = useGlView((view) => {
    view.setLines(batches)
    const plan = planLabels(markers, camera, size, labelMode)
    hits.current = plan.hits
    view.render({ size, camera, labels: plan.labels, dots: plan.dots })
  })

  // カメラ・網・画面の大きさが変わったら、次の描画の時に1回だけ描く
  useEffect(() => redraw(), [redraw, camera, markers, batches, labelMode, size])

  useEffect(() => {
    // ホイールは、ページのスクロールやブラウザの拡大を止めるため、passive にしない
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const speed = e.ctrlKey ? WHEEL_SPEED_PINCH : WHEEL_SPEED
      zoom(Math.exp(-e.deltaY * speed), { x: e.clientX, y: e.clientY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom, containerRef])

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    travel.current.set(e.pointerId, 0)
    if (pointers.current.size > 1) for (const id of travel.current.keys()) travel.current.set(id, Infinity) // 指2本は、押したことにしない
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    const now = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, now)
    travel.current.set(e.pointerId, (travel.current.get(e.pointerId) ?? 0) + dist(prev, now))
    if (pointers.current.size === 1) {
      pan(now.x - prev.x, now.y - prev.y)
    } else if (pointers.current.size === 2) {
      // 指2本: 真ん中の動きで移動し、間の長さの比で拡大縮小する
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1]
      if (!other) return
      const before = dist(prev, other)
      pan((now.x - prev.x) / 2, (now.y - prev.y) / 2)
      if (before > 0) {
        zoom(dist(now, other) / before, { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 })
      }
    }
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const moved = travel.current.get(e.pointerId) ?? Infinity
    pointers.current.delete(e.pointerId)
    travel.current.delete(e.pointerId)
    if (e.type === 'pointercancel' || moved >= CLICK_MOVE) return
    // 押した: いちばん近い言葉（四角か、点の当たり判定の中）をピックにする
    const word = hitTest(hits.current, { x: e.clientX, y: e.clientY })
    if (word !== null) pickWord(word)
  }

  return (
    <div
      ref={containerRef}
      className="net"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {failed && <p className="gl-failed">この環境では網を描けません（WebGL が使えません）</p>}
    </div>
  )
}
