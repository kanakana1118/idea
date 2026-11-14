// 網の配置・線の太さ・カメラの計算。画面の部品から分けた、純粋な関数だけを置く（状態も DOM も触らない）。
// 座標は「世界の座標」（ピクセル単位の x, y）。カメラの cx, cy は、画面の真ん中に来る世界の点。
import type { Work, WorkEdge } from './api'

export type Point = { x: number; y: number }
export type Size = { w: number; h: number }
export type Camera = { cx: number; cy: number; scale: number }

// ---- 数の定数 ----
export const START_FONT = 20 // 始まりの言葉の文字の大きさ（px）
export const WORD_FONT = 14 // ほかの言葉
export const DOT_RADIUS = 2.5 // 間引いた言葉の点（px）
const START_RING = 120 // 始まりの言葉が2語以上のときの、円の半径
const FIRST_STEP = 120 // 始まりの言葉から、1段目までの幅
const RING_STEP = 220 // 2段目から先、段ごとに外へ広げる幅
const RING_GAP = 26 // 1つの段を何本かの輪に分けるときの、輪と輪の幅
const WORD_GAP = 16 // 言葉の四角どうしの余白（円周に並べるときの見積もり）
const RELAX_ROUNDS = 30
const RELAX_ROUNDS_BIG = 100 // 言葉が多い網では、押し離しの回数を減らす
const BIG_NET = 800
const GRID_W = 120 // 押し離しで、近くの言葉だけ比べるためのマス目の大きさ（世界の座標）
const GRID_H = 48
const MAP_AREA_RATIO = 2 // 地図: 言葉の四角の面積の合計に対する、広がりの面積の倍率
export const MIN_SCALE = 0.001 // 1.9万語の全体が入る大きさ
export const MAX_SCALE = 2
export const SHOW_ALL_SCALE = 1 // この拡大率以上なら、全部の文字を出す（配置は拡大率 1 で重ならないようにしてある）
export const LEVELS = 10 // 線の太さの段の数
export const WIDTH_MIN = 1 // 段 0 の太さ（px）
export const WIDTH_MAX = 8 // 段 9 の太さ（px）
const TOP_RATIO = 0.1 // 'rank' で、太くする線の割合

/** 線の太さの決め方。'rank' は点数の順位（上位1割を9段、残りは一番細い）、'minmax' は最小〜最大を10段に広げる */
export type WidthMethod = 'rank' | 'minmax'
export const WIDTH_METHOD: WidthMethod = 'minmax'

// ---- 言葉の四角 ----

/** 言葉の四角の大きさ（幅 ≒ 文字数 × 文字の大きさ、高さ ≒ 文字の大きさ × 1.4。余白を少し足す） */
export function wordSize(text: string, font: number): { w: number; h: number } {
  return { w: [...text].length * font + 12, h: font * 1.4 }
}

type Box = { w: number; h: number }

/** a と b の四角が重なっていたら、重なりの小さい軸の向きに a を share の割合だけ動かす（both なら b も逆向きに） */
function push(a: Point, ab: Box, b: Point, bb: Box, share: number, both: boolean): boolean {
  const ox = (ab.w + bb.w) / 2 - Math.abs(a.x - b.x)
  const oy = (ab.h + bb.h) / 2 - Math.abs(a.y - b.y)
  if (ox <= 0 || oy <= 0) return false
  // ぴったり同じ位置のときは、向きが決まらないので、a.x の側へずらす
  if (ox < oy) {
    const dir = a.x >= b.x ? 1 : -1
    const d = ox * share + 0.5
    a.x += dir * d
    if (both) b.x -= dir * d
  } else {
    const dir = a.y >= b.y ? 1 : -1
    const d = oy * share + 0.5
    a.y += dir * d
    if (both) b.y -= dir * d
  }
  return true
}

/** 重なった四角を、少しずつ押し離す。fixed の数だけ先頭の言葉は動かさない。完璧でなくてよい。
 * 言葉が多いので、マス目に分けて、同じマスにある言葉どうしだけ比べる */
function relax(points: Point[], boxes: Box[], fixed: number): void {
  const rounds = points.length > BIG_NET ? RELAX_ROUNDS_BIG : RELAX_ROUNDS
  for (let round = 0; round < rounds; round++) {
    const grid = new Map<number, number[]>()
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      const hw = boxes[i].w / 2
      const hh = boxes[i].h / 2
      const x0 = Math.floor((p.x - hw) / GRID_W)
      const x1 = Math.floor((p.x + hw) / GRID_W)
      const y0 = Math.floor((p.y - hh) / GRID_H)
      const y1 = Math.floor((p.y + hh) / GRID_H)
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const key = gx * 100003 + gy
          const cell = grid.get(key)
          if (cell) cell.push(i)
          else grid.set(key, [i])
        }
      }
    }
    let moved = false
    for (const cell of grid.values()) {
      for (let a = 0; a < cell.length; a++) {
        for (let b = a + 1; b < cell.length; b++) {
          const i = Math.min(cell[a], cell[b])
          const j = Math.max(cell[a], cell[b])
          if (i < fixed && j < fixed) continue
          if (i < fixed) moved = push(points[j], boxes[j], points[i], boxes[i], 1, false) || moved
          else moved = push(points[i], boxes[i], points[j], boxes[j], 0.5, true) || moved
        }
      }
    }
    if (!moved) break
  }
}

// ---- 網の配置 ----

export type PlacedNode = Point & { text: string; start: boolean; index: number }

/**
 * 網を放射状に置く。同じ入力なら、いつも同じ配置。
 * 始まりの言葉は、1語なら真ん中、2語以上は小さな円。子は、親の扇の中に、段ごとに外へ置く。
 */
export function placeNet(work: Pick<Work, 'nodes' | 'start_words'>): PlacedNode[] {
  const nodes = work.nodes
  const n = work.start_words.length
  const children = new Map<string, string[]>()
  for (const node of nodes) {
    if (node.parent === null) continue
    const list = children.get(node.parent)
    if (list) list.push(node.text)
    else children.set(node.parent, [node.text])
  }
  // 子の下にある言葉の数（自分を含む）。扇を分ける重み
  const weight = new Map<string, number>()
  const weigh = (text: string): number => {
    const w = 1 + (children.get(text) ?? []).reduce((sum, c) => sum + weigh(c), 0)
    weight.set(text, w)
    return w
  }
  work.start_words.forEach((s) => weigh(s))

  // 角度: 親の扇を、子の下にある言葉の数に比べて分ける
  const angleOf = new Map<string, number>()
  const place = (text: string, from: number, to: number) => {
    angleOf.set(text, (from + to) / 2)
    const kids = children.get(text) ?? []
    const total = kids.reduce((sum, k) => sum + (weight.get(k) ?? 1), 0)
    let start = from
    for (const k of kids) {
      const span = ((to - from) * (weight.get(k) ?? 1)) / total
      place(k, start, start + span)
      start += span
    }
  }
  const slice = (2 * Math.PI) / n
  work.start_words.forEach((s, k) => {
    const center = -Math.PI / 2 + slice * k
    place(s, center - slice / 2, center + slice / 2)
  })

  // 半径: 段ごとに、前の段の外側 ＋ RING_STEP から始める。言葉が円周に入りきらない段は、
  // 輪を k 本に分け（RING_GAP ずつ外へ）、角度の順に1語ずつ別の輪へ振り分ける（千鳥）
  const byDepth = new Map<number, string[]>()
  const widthByDepth = new Map<number, number>()
  for (const nd of nodes) {
    const list = byDepth.get(nd.depth)
    if (list) list.push(nd.text)
    else byDepth.set(nd.depth, [nd.text])
    const w = wordSize(nd.text, nd.depth === 0 ? START_FONT : WORD_FONT).w + WORD_GAP
    widthByDepth.set(nd.depth, (widthByDepth.get(nd.depth) ?? 0) + w)
  }
  const maxDepth = nodes.reduce((m, nd) => Math.max(m, nd.depth), 0)
  const radiusOf = new Map<string, number>()
  let outer = n === 1 ? 0 : START_RING
  for (const text of byDepth.get(0) ?? []) radiusOf.set(text, outer)
  for (let d = 1; d <= maxDepth; d++) {
    const base = outer + (d === 1 ? FIRST_STEP : RING_STEP)
    const texts = (byDepth.get(d) ?? []).sort((a, b) => (angleOf.get(a) ?? 0) - (angleOf.get(b) ?? 0))
    const rings = Math.max(1, Math.ceil((widthByDepth.get(d) ?? 0) / (2 * Math.PI * base)))
    texts.forEach((text, i) => radiusOf.set(text, base + (i % rings) * RING_GAP))
    outer = base + (rings - 1) * RING_GAP
  }
  const pos = new Map<string, Point>()
  for (const nd of nodes) {
    const angle = angleOf.get(nd.text) ?? 0
    const r = radiusOf.get(nd.text) ?? 0
    pos.set(nd.text, { x: Math.cos(angle) * r, y: Math.sin(angle) * r })
  }

  const placed: PlacedNode[] = nodes.map((nd, index) => ({
    text: nd.text,
    start: nd.depth === 0,
    index,
    ...(pos.get(nd.text) ?? { x: 0, y: 0 }),
  }))
  relax(
    placed,
    placed.map((p) => wordSize(p.text, p.start ? START_FONT : WORD_FONT)),
    n,
  )
  return placed
}

/** 地図の配置。バックエンドの座標を、言葉の四角が収まる広さに広げ、重なりを押し離す。始まりの言葉は動かさない */
export function placeMap(
  work: Pick<Work, 'nodes' | 'start_words'>,
  layout = 'umap',
): PlacedNode[] | null {
  const nodes = work.nodes
  if (nodes.length === 0 || nodes.some((nd) => !nd.maps[layout])) return null
  const raw = nodes.map((nd) => nd.maps[layout])
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [x, y] of raw) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  const boxes = nodes.map((nd) => wordSize(nd.text, nd.depth === 0 ? START_FONT : WORD_FONT))
  const area = boxes.reduce((sum, b) => sum + b.w * b.h, 0) * MAP_AREA_RATIO
  const spanX = Math.max(maxX - minX, 1e-6)
  const spanY = Math.max(maxY - minY, 1e-6)
  const k = Math.sqrt(area / (spanX * spanY))
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const placed: PlacedNode[] = nodes.map((nd, index) => ({
    text: nd.text,
    start: nd.depth === 0,
    index,
    x: (raw[index][0] - cx) * k,
    y: (raw[index][1] - cy) * k,
  }))
  relax(placed, boxes, work.start_words.length)
  return placed
}

// ---- 辿りながら広げる配置（現在地） ----

export const FIRST_LENGTH = 130 // 1段目の線の長さ。辿っていっても、この長さを保つ（画面の外では世界の座標）
/** 網の線の最大の長さ。これより長い線（別々に置いた言葉どうしの線）は描かない */
export const MAX_EDGE = FIRST_LENGTH * 2.2
const DISPLAY_START_RING = 300 // 始まりの言葉が2語以上のときの、円の半径
const FAN_HALF = Math.PI * 0.75 // 子を広げる扇の、片側の最大の角度
const FAN_PER_CHILD = 0.35 // 子が少ないとき、1語あたりに使う扇の角度（片側は、語数 × この角度）
const LOCAL_RING_GAP = 26 // 子が多くて1本の輪に入りきらないとき、輪と輪の間
const WORD_W = 70 // 子の言葉の幅の見積もり（輪に入る数を決めるため）
const RELATED_FAN = 0.6 // 組の間の言葉どうしの、向きの差（ラジアン）

/**
 * 始まりの言葉の置き場所。放射状は、1語なら真ん中、2語以上は円（上から等間隔）。
 * 地図は、地図の座標の相対的な位置のまま、言葉どうしが離れるように大きさを合わせる。地図が無ければ null
 */
export function startPositions(
  work: Pick<Work, 'nodes' | 'start_words'>,
  kind: 'radial' | 'map',
  mapName = 'umap',
): PlacedNode[] | null {
  const n = work.start_words.length
  const make = (pts: Point[]): PlacedNode[] =>
    pts.map((p, index) => ({ ...p, text: work.start_words[index], start: true, index }))
  if (n === 1) return make([{ x: 0, y: 0 }])
  if (kind === 'radial') {
    return make(
      Array.from({ length: n }, (_, k) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * k) / n
        return { x: Math.cos(angle) * DISPLAY_START_RING, y: Math.sin(angle) * DISPLAY_START_RING }
      }),
    )
  }
  const raw = work.nodes.slice(0, n).map((nd) => nd.maps[mapName])
  if (raw.some((r) => !r)) return null
  const dists: number[] = []
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) dists.push(Math.hypot(raw[a][0] - raw[b][0], raw[a][1] - raw[b][1]))
  }
  dists.sort((x, y) => x - y)
  const median = dists[Math.floor(dists.length / 2)]
  const k = median > 1e-9 ? (2 * DISPLAY_START_RING) / median : 1
  const cx = raw.reduce((sum, r) => sum + r[0], 0) / n
  const cy = raw.reduce((sum, r) => sum + r[1], 0) / n
  return make(raw.map((r) => ({ x: (r[0] - cx) * k, y: (r[1] - cy) * k })))
}

/**
 * 出ている言葉の座標。始まりの言葉（startPositions）から始め、始まりの言葉それぞれの隣（木の線でつながる言葉）と、
 * 始まりの言葉の組の間の言葉と、辿った言葉（trail の順）それぞれの隣を、そのつど、
 * 長さ FIRST_LENGTH くらいの線で置く。同じ入力なら同じ座標。辿るほど、出ている言葉は増える（消えない）
 */
export function revealLayout(
  nodes: Work['nodes'],
  starts: (Point & { text: string })[],
  trail: string[],
): Map<string, Point> {
  const adj = new Map<string, string[]>()
  const link = (a: string, b: string) => {
    const list = adj.get(a)
    if (list) list.push(b)
    else adj.set(a, [b])
  }
  for (const nd of nodes) {
    if (nd.parent === null) continue
    link(nd.parent, nd.text)
    link(nd.text, nd.parent)
  }
  const pos = new Map<string, Point>(starts.map((p) => [p.text, { x: p.x, y: p.y }]))
  const gx = starts.reduce((sum, p) => sum + p.x, 0) / Math.max(1, starts.length)
  const gy = starts.reduce((sum, p) => sum + p.y, 0) / Math.max(1, starts.length)

  // 始まりの言葉の組の間の言葉: 組の中点から、中心から離れる向き（2語のときは、2語の線に垂直）へ、扇のように並べる
  const pairs = new Map<string, string[]>()
  for (const nd of nodes) {
    if (nd.related.length !== 2) continue
    const key = nd.related.join('\u0000')
    const list = pairs.get(key)
    if (list) list.push(nd.text)
    else pairs.set(key, [nd.text])
  }
  for (const [key, words] of pairs) {
    const [a, b] = key.split('\u0000')
    const pa = pos.get(a)
    const pb = pos.get(b)
    if (!pa || !pb) continue
    const mx = (pa.x + pb.x) / 2
    const my = (pa.y + pb.y) / 2
    const out =
      Math.hypot(mx - gx, my - gy) < 1
        ? Math.atan2(pb.y - pa.y, pb.x - pa.x) - Math.PI / 2
        : Math.atan2(my - gy, mx - gx)
    words.forEach((w, k) => {
      const angle = out + (k - (words.length - 1) / 2) * RELATED_FAN
      if (!pos.has(w)) pos.set(w, { x: mx + Math.cos(angle) * FIRST_LENGTH, y: my + Math.sin(angle) * FIRST_LENGTH })
    })
  }

  /** word の、まだ出ていない隣を、word のまわりに置く（すでに出ている隣＝親と反対の向きへ扇に広げる） */
  const expand = (word: string) => {
    const p = pos.get(word)
    if (!p) return
    const neighbors = adj.get(word) ?? []
    const fresh = neighbors.filter((t) => !pos.has(t))
    if (fresh.length === 0) return
    const known = neighbors.find((t) => pos.has(t))
    let out: number | null = null
    if (known) {
      const q = pos.get(known)
      if (q) out = Math.atan2(p.y - q.y, p.x - q.x)
    } else if (starts.length > 1) {
      out = Math.atan2(p.y - gy, p.x - gx)
    }
    const n = fresh.length
    const half = out === null ? Math.PI : Math.min(FAN_HALF, n * FAN_PER_CHILD)
    const rings = Math.max(1, Math.ceil((n * WORD_W) / ((out === null ? 2 * Math.PI : 2 * half) * FIRST_LENGTH)))
    // 真ん中の枠から先に使う（近い言葉が、扇の真ん中に来る）
    const slots = Array.from({ length: n }, (_, i) => i).sort(
      (a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2) || a - b,
    )
    fresh.forEach((t, c) => {
      const i = slots[c]
      const angle =
        out === null ? -Math.PI / 2 + (2 * Math.PI * i) / n : out - half + (2 * half * (i + 0.5)) / n
      const r = FIRST_LENGTH + (i % rings) * LOCAL_RING_GAP
      pos.set(t, { x: p.x + Math.cos(angle) * r, y: p.y + Math.sin(angle) * r })
    })
  }
  for (const p of starts) expand(p.text)
  for (const word of trail) expand(word)
  return pos
}

// ---- 線の太さ ----

/** 線ごとの太さの段（0〜9）。edges と同じ順で返す */
export function edgeLevels(
  edges: Pick<WorkEdge, 'score' | 'random'>[],
  method: WidthMethod = WIDTH_METHOD,
): number[] {
  const count = edges.length
  const levels = new Array<number>(count).fill(0)
  if (count === 0) return levels
  if (method === 'rank') {
    const order = edges.map((_, i) => i).sort((a, b) => edges[b].score - edges[a].score || a - b)
    const top = Math.ceil(count * TOP_RATIO)
    for (let p = 0; p < top; p++) {
      levels[order[p]] = LEVELS - 1 - Math.floor((p * (LEVELS - 1)) / top)
    }
    return levels
  }
  // 'minmax': 意外な枝は、最小・最大の計算から外す（点数がとても低く、ふつうの線が全部太い側に寄るため）
  const normal = edges.filter((e) => !e.random).map((e) => e.score)
  if (normal.length === 0) return levels
  const min = Math.min(...normal)
  const max = Math.max(...normal)
  if (max === min) return levels
  edges.forEach((e, i) => {
    if (e.random) return
    levels[i] = Math.min(LEVELS - 1, Math.floor(((e.score - min) / (max - min)) * LEVELS))
  })
  return levels
}

/** 段 → 線の太さ（画面の px）。段 0 が 1px、段 9 が 8px */
export function edgeWidth(level: number): number {
  return WIDTH_MIN + (level * (WIDTH_MAX - WIDTH_MIN)) / (LEVELS - 1)
}

// ---- 間引き ----

/** 文字を何個に1個出すか。拡大率が SHOW_ALL_SCALE 以上なら 1（全部）。縮めるほど大きくなる */
export function labelStep(scale: number): number {
  return scale >= SHOW_ALL_SCALE ? 1 : Math.ceil(SHOW_ALL_SCALE / scale)
}

/** この言葉の文字を出すか。始まりの言葉はいつも出す。ほかは nodes の順で step 個に1個 */
export function showsLabel(node: Pick<PlacedNode, 'start' | 'index'>, step: number): boolean {
  return node.start || node.index % step === 0
}

// ---- カメラ ----

const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))

/** 最初のカメラ: 始まりの言葉たちの真ん中を中心に、拡大率 1 */
export function homeCamera(points: Point[]): Camera {
  if (points.length === 0) return { cx: 0, cy: 0, scale: 1 }
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length
  return { cx, cy, scale: 1 }
}

/** 点が全部、画面に入るように引く（縮める）。大きくはしない（scale は 1 まで） */
export function fitCamera(points: Point[], size: Size, margin = 60): Camera {
  if (points.length === 0) return { cx: 0, cy: 0, scale: 1 }
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  minX -= margin
  maxX += margin
  minY -= margin
  maxY += margin
  const scale = clampScale(
    Math.min(1, Math.max(1, size.w) / (maxX - minX), Math.max(1, size.h) / (maxY - minY)),
  )
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale }
}

/** 今の中心のまま、拡大率だけを SHOW_ALL_SCALE（全部の文字が出る、いちばん縮めた状態）にする */
export function textCamera(cam: Camera): Camera {
  return { ...cam, scale: SHOW_ALL_SCALE }
}

/** 画面の上で dx, dy（px）だけ、網を動かす */
export function panBy(cam: Camera, dx: number, dy: number): Camera {
  return { ...cam, cx: cam.cx - dx / cam.scale, cy: cam.cy - dy / cam.scale }
}

/** factor 倍に拡大縮小する。画面の点 at の下にある世界の点は、動かさない */
export function zoomAt(cam: Camera, factor: number, at: Point, size: Size): Camera {
  const scale = clampScale(cam.scale * factor)
  const ax = at.x - size.w / 2
  const ay = at.y - size.h / 2
  return {
    cx: cam.cx + ax / cam.scale - ax / scale,
    cy: cam.cy + ay / cam.scale - ay / scale,
    scale,
  }
}

/** カメラ用の div の transform。カメラの中心が、画面の真ん中に来る */
export function cameraTransform(cam: Camera, size: Size): string {
  const tx = size.w / 2 - cam.cx * cam.scale
  const ty = size.h / 2 - cam.cy * cam.scale
  return `translate(${tx}px, ${ty}px) scale(${cam.scale})`
}
