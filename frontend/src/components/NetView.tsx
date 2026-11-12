import { useEffect, useRef, type PointerEvent } from 'react'
import {
  DOT_RADIUS,
  START_FONT,
  WORD_FONT,
  labelStep,
  showsLabel,
  wordSize,
  type Point,
} from '../layout'
import type { Size, useIdea } from '../useIdea'

type Idea = ReturnType<typeof useIdea>

const WHEEL_SPEED = 0.0015
const WHEEL_SPEED_PINCH = 0.01 // トラックパッドのピンチ（ctrl つきのホイール）

const cssVar = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback

/** 網を Canvas に描く。線は見える分だけを太さごとに1本の道にまとめ、言葉は画面の上で同じ大きさにする */
type Scene = Pick<Idea, 'camera' | 'placed' | 'lines' | 'labelMode'>

type Rect = { x: number; y: number; w: number; h: number }
const LABEL_CELL_W = 90 // 重なりを調べるマス目（画面の px）
const LABEL_CELL_H = 30

/** 文字の四角を、すでに出した文字と重ならないときだけ登録して true を返す */
function claim(grid: Map<number, Rect[]>, r: Rect): boolean {
  const x0 = Math.floor((r.x - r.w / 2) / LABEL_CELL_W)
  const x1 = Math.floor((r.x + r.w / 2) / LABEL_CELL_W)
  const y0 = Math.floor((r.y - r.h / 2) / LABEL_CELL_H)
  const y1 = Math.floor((r.y + r.h / 2) / LABEL_CELL_H)
  for (let gx = x0; gx <= x1; gx++) {
    for (let gy = y0; gy <= y1; gy++) {
      for (const o of grid.get(gx * 100003 + gy) ?? []) {
        if (Math.abs(r.x - o.x) < (r.w + o.w) / 2 && Math.abs(r.y - o.y) < (r.h + o.h) / 2) return false
      }
    }
  }
  for (let gx = x0; gx <= x1; gx++) {
    for (let gy = y0; gy <= y1; gy++) {
      const key = gx * 100003 + gy
      const cell = grid.get(key)
      if (cell) cell.push(r)
      else grid.set(key, [r])
    }
  }
  return true
}

function draw(canvas: HTMLCanvasElement, scene: Scene, size: Size): void {
  const dpr = window.devicePixelRatio || 1
  const width = Math.round(size.w * dpr)
  const height = Math.round(size.h * dpr)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { camera, placed, lines, labelMode } = scene
  const s = camera.scale
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)

  // 線: 世界の座標のまま、カメラの変換をかける。太さは画面の px にするため 1/s をかける
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (size.w / 2 - camera.cx * s), dpr * (size.h / 2 - camera.cy * s))
  const x0 = camera.cx - size.w / 2 / s
  const x1 = camera.cx + size.w / 2 / s
  const y0 = camera.cy - size.h / 2 / s
  const y1 = camera.cy + size.h / 2 / s
  ctx.strokeStyle = cssVar('--line', 'rgba(233, 230, 255, 0.35)')
  ctx.lineCap = 'round'
  for (const group of lines) {
    const c = group.coords
    ctx.beginPath()
    for (let i = 0; i < c.length; i += 4) {
      const ax = c[i]
      const ay = c[i + 1]
      const bx = c[i + 2]
      const by = c[i + 3]
      if (
        (ax < x0 && bx < x0) ||
        (ax > x1 && bx > x1) ||
        (ay < y0 && by < y0) ||
        (ay > y1 && by > y1)
      )
        continue
      ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
    }
    ctx.lineWidth = group.width / s
    ctx.stroke()
  }

  // 言葉: 画面の座標で描く（文字と点は、拡大率によらず同じ大きさ）
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const step = labelStep(s)
  const fontFamily = 'system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const wordColor = cssVar('--word', '#ffd9a0')
  const startColor = cssVar('--text', '#e9e6ff')
  ctx.fillStyle = cssVar('--trail', '#6b6f8a')
  ctx.beginPath()
  const labels = []
  const taken = new Map<number, Rect[]>()
  for (const p of placed) {
    const sx = (p.x - camera.cx) * s + size.w / 2
    const sy = (p.y - camera.cy) * s + size.h / 2
    if (sx < -100 || sx > size.w + 100 || sy < -30 || sy > size.h + 30) continue
    // 文字を出すか: 「N個に1個」は番号で決める。「重ならないものだけ」は、nodes の順（始まりの言葉が先）に、重ならなければ出す
    const box = wordSize(p.text, p.start ? START_FONT : WORD_FONT)
    const show =
      labelMode === 'free' ? claim(taken, { x: sx, y: sy, w: box.w, h: box.h }) : showsLabel(p, step)
    if (show) {
      labels.push({ p, sx, sy })
    } else {
      ctx.moveTo(sx + DOT_RADIUS, sy)
      ctx.arc(sx, sy, DOT_RADIUS, 0, Math.PI * 2)
    }
  }
  ctx.fill()
  ctx.font = `${WORD_FONT}px ${fontFamily}`
  ctx.fillStyle = wordColor
  for (const { p, sx, sy } of labels) if (!p.start) ctx.fillText(p.text, sx, sy)
  ctx.font = `700 ${START_FONT}px ${fontFamily}`
  ctx.fillStyle = startColor
  for (const { p, sx, sy } of labels) if (p.start) ctx.fillText(p.text, sx, sy)
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** 網。ドラッグで移動、ホイールとピンチで拡大縮小。言葉を押しても、003 では何も起きない */
export function NetView({ idea, size }: { idea: Idea; size: Size }) {
  const { camera, placed, lines, labelMode, pan, zoom } = idea
  const ref = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())

  // カメラ・網・画面の大きさが変わったら、次の描画の時に1回だけ描く
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const canvas = canvasRef.current
      if (canvas) draw(canvas, { camera, placed, lines, labelMode }, size)
    })
    return () => cancelAnimationFrame(frame)
  }, [camera, placed, lines, labelMode, size])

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
      pan((now.x - prev.x) / 2, (now.y - prev.y) / 2)
      if (before > 0) {
        zoom(dist(now, other) / before, { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 })
      }
    }
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
  }

  return (
    <div
      ref={ref}
      className="net"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <canvas ref={canvasRef} className="net-canvas" style={{ width: size.w, height: size.h }} />
    </div>
  )
}
