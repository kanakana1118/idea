import { useEffect, useRef, type PointerEvent } from 'react'
import {
  DOT_RADIUS,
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
type Scene = Pick<Idea, 'camera' | 'markers' | 'lines' | 'relatedLines' | 'trailLines' | 'nearLines' | 'labelMode'>

type Rect = { x: number; y: number; w: number; h: number }
const LABEL_CELL_W = 90 // 重なりを調べるマス目（画面の px）
const LABEL_CELL_H = 30
const DOT_HIT = 8 // 点を押せる半径（画面の px）
const CLICK_MOVE = 5 // これより動かさずに離したら、押したことにする（画面の px）

/** 画面に描いた言葉（押したときの当たり判定に使う） */
type Hit = { text: string; x: number; y: number; w: number; h: number }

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

/** 網を Canvas に描く。線は見える分だけを濃さ・太さごとに1本の道にまとめ、言葉は画面の上で同じ大きさにする。
 * 画面に描いた言葉の一覧を返す */
function draw(canvas: HTMLCanvasElement, scene: Scene, size: Size): Hit[] {
  const dpr = window.devicePixelRatio || 1
  const width = Math.round(size.w * dpr)
  const height = Math.round(size.h * dpr)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return []
  const { camera, markers, lines, relatedLines, trailLines, nearLines, labelMode } = scene
  const s = camera.scale
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)

  // 線: 世界の座標のまま、カメラの変換をかける。太さは画面の px にするため 1/s をかける
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (size.w / 2 - camera.cx * s), dpr * (size.h / 2 - camera.cy * s))
  const x0 = camera.cx - size.w / 2 / s
  const x1 = camera.cx + size.w / 2 / s
  const y0 = camera.cy - size.h / 2 / s
  const y1 = camera.cy + size.h / 2 / s
  const outside = (ax: number, ay: number, bx: number, by: number) =>
    (ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)
  ctx.strokeStyle = cssVar('--line', 'rgba(233, 230, 255, 0.35)')
  ctx.lineCap = 'round'
  for (const group of lines) {
    const c = group.coords
    ctx.globalAlpha = group.alpha
    ctx.beginPath()
    for (let i = 0; i < c.length; i += 4) {
      if (outside(c[i], c[i + 1], c[i + 2], c[i + 3])) continue
      ctx.moveTo(c[i], c[i + 1])
      ctx.lineTo(c[i + 2], c[i + 3])
    }
    ctx.lineWidth = group.width / s
    ctx.stroke()
  }
  // 始まりの言葉への線（一定以上に近い言葉から、その始まりの言葉へ。戻りやすくする）
  ctx.strokeStyle = cssVar('--accent', '#9ad1ff')
  for (const l of nearLines) {
    if (outside(l.x1, l.y1, l.x2, l.y2)) continue
    ctx.globalAlpha = l.alpha
    ctx.lineWidth = l.width / s
    ctx.beginPath()
    ctx.moveTo(l.x1, l.y1)
    ctx.lineTo(l.x2, l.y2)
    ctx.stroke()
  }
  // 関連の線（関連する始まりの言葉の真ん中から、その言葉へ）
  ctx.strokeStyle = cssVar('--related', '#f4e0d0')
  for (const l of relatedLines) {
    if (outside(l.x1, l.y1, l.x2, l.y2)) continue
    ctx.globalAlpha = l.alpha
    ctx.lineWidth = l.width / s
    ctx.beginPath()
    ctx.moveTo(l.x1, l.y1)
    ctx.lineTo(l.x2, l.y2)
    ctx.stroke()
  }
  // 辿った線（辿った順に、言葉どうしをつなぐ）
  ctx.strokeStyle = cssVar('--accent', '#9ad1ff')
  for (const l of trailLines) {
    if (outside(l.x1, l.y1, l.x2, l.y2)) continue
    ctx.globalAlpha = l.alpha
    ctx.lineWidth = l.width / s
    ctx.beginPath()
    ctx.moveTo(l.x1, l.y1)
    ctx.lineTo(l.x2, l.y2)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // 言葉: 画面の座標で描く（文字と点は、拡大率によらず同じ大きさ）
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const step = labelStep(s)
  const fontFamily = 'system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const colors = {
    accent: cssVar('--accent', '#9ad1ff'),
    text: cssVar('--text', '#e9e6ff'),
    related: cssVar('--related', '#f4e0d0'),
    word: cssVar('--word', '#ffd9a0'),
  }
  const taken = new Map<number, Rect[]>()
  const hits: Hit[] = []
  const dots: { sx: number; sy: number; alpha: number }[] = []
  const labels: { m: (typeof markers)[number]; sx: number; sy: number }[] = []
  for (const m of markers) {
    const sx = (m.x - camera.cx) * s + size.w / 2
    const sy = (m.y - camera.cy) * s + size.h / 2
    if (sx < -100 || sx > size.w + 100 || sy < -30 || sy > size.h + 30) continue
    // 文字を出すか: 現在地・始まりの言葉・関連する言葉は、重なっていてもなるべく出す。
    // 「N個に1個」は番号で決める。「重ならないものだけ」は、場所を取る順（markers の順）に、重ならなければ出す
    const box = wordSize(m.text, m.font)
    const always = m.current || m.start || m.related
    const show =
      labelMode === 'free'
        ? claim(taken, { x: sx, y: sy, w: box.w, h: box.h }) || m.current
        : always || showsLabel(m, step)
    if (show) {
      labels.push({ m, sx, sy })
      hits.push({ text: m.text, x: sx, y: sy, w: box.w, h: box.h })
    } else {
      dots.push({ sx, sy, alpha: m.alpha })
      hits.push({ text: m.text, x: sx, y: sy, w: DOT_HIT * 2, h: DOT_HIT * 2 })
    }
  }
  ctx.fillStyle = cssVar('--trail', '#6b6f8a')
  for (const alpha of new Set(dots.map((d) => d.alpha))) {
    ctx.globalAlpha = alpha
    ctx.beginPath()
    for (const d of dots) {
      if (d.alpha !== alpha) continue
      ctx.moveTo(d.sx + DOT_RADIUS, d.sy)
      ctx.arc(d.sx, d.sy, DOT_RADIUS, 0, Math.PI * 2)
    }
    ctx.fill()
  }
  // 文字は、場所を取る順の逆（弱い言葉を先に）に描いて、強い言葉を上にする
  for (let i = labels.length - 1; i >= 0; i--) {
    const { m, sx, sy } = labels[i]
    ctx.globalAlpha = m.alpha
    ctx.font = `${m.bold ? '700 ' : ''}${m.font}px ${fontFamily}`
    ctx.fillStyle = colors[m.color]
    ctx.fillText(m.text, sx, sy)
  }
  ctx.globalAlpha = 1
  return hits
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** 網。ドラッグで移動、ホイールとピンチで拡大縮小。言葉を押しても、003 では何も起きない */
export function NetView({ idea, size }: { idea: Idea; size: Size }) {
  const { camera, markers, lines, relatedLines, trailLines, nearLines, labelMode, pan, zoom, pickWord } = idea
  const ref = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const travel = useRef(new Map<number, number>()) // ポインターごとの動いた距離（押したのか、動かしたのかを分ける）
  const hits = useRef<Hit[]>([])

  // カメラ・網・画面の大きさが変わったら、次の描画の時に1回だけ描く
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const canvas = canvasRef.current
      if (canvas) hits.current = draw(
          canvas,
          { camera, markers, lines, relatedLines, trailLines, nearLines, labelMode },
          size,
        )
    })
    return () => cancelAnimationFrame(frame)
  }, [camera, markers, lines, relatedLines, trailLines, nearLines, labelMode, size])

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
    // 押した: いちばん近い言葉（四角か、点の当たり判定の中）を現在地にする
    let best: Hit | null = null
    let bestDist = Infinity
    for (const h of hits.current) {
      if (Math.abs(e.clientX - h.x) > h.w / 2 || Math.abs(e.clientY - h.y) > h.h / 2) continue
      const d = Math.hypot(e.clientX - h.x, e.clientY - h.y)
      if (d < bestDist) {
        best = h
        bestDist = d
      }
    }
    if (best) pickWord(best.text)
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
