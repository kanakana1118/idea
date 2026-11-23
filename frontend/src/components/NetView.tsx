import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  easeOut,
  hitTest,
  partSegment,
  planLabels,
  segmentGroups,
  toolAnchor,
  type Point,
} from '../layout'
import type { LineBatch } from '../gl/lines'
import { useGlView } from '../gl/useGlView'
import { GROW_MS, HOVER_LEAVE_MS, reducedMotion } from '../motion'
import type { Size, useIdea } from '../useIdea'
import { Ripples, type Ripple } from './Ripples'
import { WordTools } from './WordTools'

type Idea = ReturnType<typeof useIdea>

const WHEEL_SPEED = 0.0015
const WHEEL_SPEED_PINCH = 0.01 // トラックパッドのピンチ（ctrl つきのホイール）
const CLICK_MOVE = 5 // これより動かさずに離したら、押したことにする（画面の px）
const MAX_RIPPLES = 8

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * 網。Three.js で描く。ドラッグで移動、ホイールとピンチで拡大縮小。言葉を押すと、ピックになる（波紋が出る）。
 * 網の画面（screen が net）では、マウスを乗せた言葉（無ければ現在地）のそばに虫眼鏡を出し、ピックで辿った線が伸びる
 */
export function NetView({ idea, size, colorsKey }: { idea: Idea; size: Size; colorsKey: string }) {
  const { camera, markers, lines, trailLines, nearLines, labelMode, current, grow, endGrow, pan, zoom, pickWord } = idea
  const { favoriteSet, toggleFavorite, attrTuning } = idea
  const explore = idea.screen === 'net' // 完成品のページは、読むだけ（虫眼鏡・波紋・伸びは無し）
  const pointers = useRef(new Map<number, Point>())
  const travel = useRef(new Map<number, number>()) // ポインターごとの動いた距離（押したのか、動かしたのかを分ける）
  const [hover, setHover] = useState<string | null>(null) // マウスを乗せている言葉
  const leaveTimer = useRef<number | undefined>(undefined)
  const [ripples, setRipples] = useState<Ripple[]>([])
  const rippleId = useRef(0)

  // 文字にする言葉・点にする言葉・押せる範囲（描くときも、押したときも、同じものを使う）
  const plan = useMemo(() => planLabels(markers, camera, size, labelMode, favoriteSet), [markers, camera, size, labelMode, favoriteSet])

  // 伸びている間は、辿った線の最後の1本を、本体の線から外す（伸びる線の層で描く）
  const growing = explore ? grow : null
  const trail = useMemo(() => (growing ? trailLines.slice(0, -1) : trailLines), [growing, trailLines])

  // 線: 網の線・始まりの言葉への補助線（--line。控えめ）・辿った線（--accent）。太い線を上にするため、この順に重ねる
  const batches = useMemo<LineBatch[]>(
    () => [
      ...lines.map((g) => ({ ...g, color: 'line' as const })),
      ...segmentGroups(nearLines).map((g) => ({ ...g, color: 'line' as const })),
      ...segmentGroups(trail).map((g) => ({ ...g, color: 'accent' as const })),
    ],
    [lines, nearLines, trail],
  )

  const { containerRef, redraw, failed } = useGlView((view) => {
    view.setLines(batches)
    let more = false
    if (growing) {
      const t = Math.min(1, (performance.now() - growing.start) / GROW_MS)
      const [g] = segmentGroups([partSegment(growing.seg, easeOut(t))])
      view.setGrowLine({ ...g, color: 'accent' })
      if (t < 1) more = true
      else endGrow() // 伸び終わったら、本体の線に戻す（同じ線なので、見た目は変わらない）
    } else {
      view.setGrowLine(null)
    }
    view.render({ size, camera, labels: plan.labels, dots: plan.dots, tags: plan.tags, attr: attrTuning })
    return more
  })

  // カメラ・網・画面の大きさ・伸びる線・色が変わったら、次の描画の時に1回だけ描く
  useEffect(() => redraw(), [redraw, camera, plan, batches, size, growing, colorsKey, attrTuning])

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

  // ---- 言葉に乗せたマウス（虫眼鏡を出す言葉） ----
  const cancelLeave = useCallback(() => {
    window.clearTimeout(leaveTimer.current)
    leaveTimer.current = undefined
  }, [])
  const scheduleLeave = useCallback(() => {
    if (leaveTimer.current !== undefined) return
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = undefined
      setHover(null)
    }, HOVER_LEAVE_MS) // すぐ消すと、言葉から虫眼鏡へ動かす間に消えてしまう
  }, [])
  useEffect(() => cancelLeave, [cancelLeave])

  const hoverAt = (at: Point) => {
    const word = hitTest(plan.hits, at)
    if (word !== null) {
      cancelLeave()
      setHover(word)
    } else {
      scheduleLeave()
    }
  }

  // 虫眼鏡を出す言葉: 乗せている言葉（画面に出ているとき）、無ければ現在地
  // 完成品のページ（当時の網）には現在地が無いので、マウスを乗せたときだけ出す
  const hoverShown = hover !== null && plan.hits.some((h) => h.text === hover)
  const toolWord = hoverShown ? hover : explore ? current : null
  const anchor = toolAnchor(plan.hits, toolWord)

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    travel.current.set(e.pointerId, 0)
    if (pointers.current.size > 1) for (const id of travel.current.keys()) travel.current.set(id, Infinity) // 指2本は、押したことにしない
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) {
      if (e.pointerType === 'mouse') hoverAt({ x: e.clientX, y: e.clientY }) // 押していない（ただ動かしている）
      return
    }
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
    const word = hitTest(plan.hits, { x: e.clientX, y: e.clientY })
    if (word === null) return
    const m = markers.find((x) => x.text === word)
    if (explore && m && !reducedMotion()) {
      setRipples((cur) => [...cur.slice(1 - MAX_RIPPLES), { id: rippleId.current++, x: m.x, y: m.y }]) // 波紋（現在地を押したときも）
    }
    pickWord(word)
  }
  const dropRipple = useCallback((id: number) => setRipples((cur) => cur.filter((r) => r.id !== id)), [])

  return (
    <>
      <div
        ref={containerRef}
        className={hover !== null && explore ? 'net on-word' : 'net'}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={(e) => e.pointerType === 'mouse' && scheduleLeave()}
      >
        {failed && <p className="gl-failed">この環境では網を描けません（WebGL が使えません）</p>}
      </div>
      {explore && <Ripples ripples={ripples} camera={camera} size={size} onDone={dropRipple} />}
      <WordTools
        word={toolWord}
        anchor={anchor}
        favorite={toolWord !== null && favoriteSet.has(toolWord)}
        onFavorite={toggleFavorite}
        onEnter={cancelLeave}
        onLeave={scheduleLeave}
      />
    </>
  )
}
