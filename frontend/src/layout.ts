// 網の配置・線の太さ・カメラの計算。画面の部品から分けた、純粋な関数だけを置く（状態も DOM も触らない）。
// 座標は「世界の座標」（ピクセル単位の x, y）。カメラの cx, cy は、画面の真ん中に来る世界の点。
import type { PickItem, Work, WorkEdge } from './api'
import tuning from './tuning.json'

export type Point = { x: number; y: number }
export type Size = { w: number; h: number }
export type Camera = { cx: number; cy: number; scale: number }

/** 線。太さの段（0〜9）ごとに、[x1, y1, x2, y2, …] を並べた配列 */
export type LineGroup = { width: number; alpha: number; coords: Float32Array }
/** 描く言葉。priority の小さい順に、文字の場所を取る（重ならないものだけ出すとき） */
export type Marker = {
  text: string
  x: number
  y: number
  index: number
  start: boolean
  current: boolean
  font: number
  bold: boolean
  color: 'accent' | 'text' | 'word' | 'current'
  alpha: number
}
/** 線分（星座の線・始まりの言葉への線） */
export type Segment = { x1: number; y1: number; x2: number; y2: number; width: number; alpha: number }
/** 文字の間引き方: N 個に1個（拡大率で決まる）／重ならないものだけ出す（画面の上で重なる文字を点にする） */
export type LabelMode = 'step' | 'free'

// ---- 数の定数 ----
// 数の初期値は tuning.json の1か所（デバッグ画面で変えて、書き込む）
export const START_FONT = tuning.text.startFont // 始まりの言葉の文字の大きさ（px）
export const WORD_FONT = tuning.text.wordFont // ほかの言葉
export const DOT_RADIUS = 2.5 // 間引いた言葉の点（px）
export const MIN_SCALE = tuning.camera.minScale
export const MAX_SCALE = tuning.camera.maxScale
/** ズームの範囲（拡大率） */
export type ScaleRange = { min: number; max: number }
export const SCALE_RANGE: ScaleRange = { min: MIN_SCALE, max: MAX_SCALE }
export const SHOW_ALL_SCALE = 1 // この拡大率以上なら、「N個に1個」の間引きをしない
export const PANEL_W = 236 // 左の欄（メモ・完成品の欄）の幅と余白（px）。星座は、これだけ右にずらして収める
export const LEVELS = 10 // 線の太さの段の数
export const WIDTH_MIN = tuning.line.widthMin // 段 0 の太さ（px）
export const WIDTH_MAX = tuning.line.widthMax // 段 9 の太さ（px）
const TOP_RATIO = 0.1 // 'rank' で、太くする線の割合

/** 線の太さの決め方。'rank' は点数の順位（上位1割を9段、残りは一番細い）、'minmax' は最小〜最大を10段に広げる */
export type WidthMethod = 'rank' | 'minmax'
export const WIDTH_METHOD = tuning.line.widthMethod as WidthMethod

// ---- 言葉の四角 ----

/** 言葉の四角の大きさ（幅 ≒ 文字数 × 文字の大きさ、高さ ≒ 文字の大きさ × 1.4。余白を少し足す） */
export function wordSize(text: string, font: number): { w: number; h: number } {
  return { w: [...text].length * font + 12, h: font * 1.4 }
}

export type PlacedNode = Point & { text: string; start: boolean; index: number }

// ---- 辿りながら広げる配置（現在地） ----

export const FIRST_LENGTH = tuning.line.length // 1段目の線の長さ。辿っていっても、この長さを保つ（画面の外では世界の座標）
const MAX_EDGE_RATIO = 2.2
/** 網の線の最大の長さ。これより長い線（別々に置いた言葉どうしの線）は描かない */
export const maxEdge = (length: number = FIRST_LENGTH): number => length * MAX_EDGE_RATIO
const DISPLAY_START_RING = 300 // 始まりの言葉が2語以上のときの、円の半径
const FAN_HALF = Math.PI * 0.75 // 子を広げる扇の、片側の最大の角度
const FAN_PER_CHILD = 0.35 // 子が少ないとき、1語あたりに使う扇の角度（片側は、語数 × この角度）
const LOCAL_RING_GAP = 26 // 子が多くて1本の輪に入りきらないとき、輪と輪の間
const WORD_W = 70 // 子の言葉の幅の見積もり（輪に入る数を決めるため）

/** 始まりの言葉の置き場所（放射状）: 1語なら真ん中、2語以上は円（上から等間隔） */
export function startPositions(work: Pick<Work, 'start_words'>): PlacedNode[] {
  const n = work.start_words.length
  return work.start_words.map((text, index) => {
    if (n === 1) return { x: 0, y: 0, text, start: true, index }
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / n
    return { x: Math.cos(angle) * DISPLAY_START_RING, y: Math.sin(angle) * DISPLAY_START_RING, text, start: true, index }
  })
}

/**
 * 出ている言葉の座標。始まりの言葉（startPositions）と、ピックした言葉（保存した座標。同じ言葉は最初のピック）は固定。
 * そのうえで、始まりの言葉それぞれの隣（木の線でつながる言葉）と、現在地（ピックの最後）の隣を、そのつど、
 * 長さ FIRST_LENGTH くらいの線で置く。同じ入力なら同じ座標。ピックを外しても、ピックと始まりの言葉は動かない
 */
export function revealLayout(
  nodes: Work['nodes'],
  starts: (Point & { text: string })[],
  picks: PickItem[],
  length: number = FIRST_LENGTH,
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
  for (const pick of picks) if (!pos.has(pick.word)) pos.set(pick.word, { x: pick.x, y: pick.y })
  const gx = starts.reduce((sum, p) => sum + p.x, 0) / Math.max(1, starts.length)
  const gy = starts.reduce((sum, p) => sum + p.y, 0) / Math.max(1, starts.length)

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
    const rings = Math.max(1, Math.ceil((n * WORD_W) / ((out === null ? 2 * Math.PI : 2 * half) * length)))
    // 真ん中の枠から先に使う（近い言葉が、扇の真ん中に来る）
    const slots = Array.from({ length: n }, (_, i) => i).sort(
      (a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2) || a - b,
    )
    fresh.forEach((t, c) => {
      const i = slots[c]
      const angle =
        out === null ? -Math.PI / 2 + (2 * Math.PI * i) / n : out - half + (2 * half * (i + 0.5)) / n
      const r = length + (i % rings) * LOCAL_RING_GAP
      pos.set(t, { x: p.x + Math.cos(angle) * r, y: p.y + Math.sin(angle) * r })
    })
  }
  for (const p of starts) expand(p.text)
  if (picks.length > 0) expand(picks[picks.length - 1].word)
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
export function edgeWidth(level: number, min: number = WIDTH_MIN, max: number = WIDTH_MAX): number {
  return min + (level * (max - min)) / (LEVELS - 1)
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

const clampScale = (s: number, range: ScaleRange) => Math.min(range.max, Math.max(range.min, s))

/** 最初のカメラ: 始まりの言葉たちの真ん中を中心に、拡大率 1 */
export function homeCamera(points: Point[]): Camera {
  if (points.length === 0) return { cx: 0, cy: 0, scale: 1 }
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length
  return { cx, cy, scale: 1 }
}

/** 点が全部、画面に入るように引く（縮める）。大きくはしない（scale は 1 まで） */
export function fitCamera(points: Point[], size: Size, margin = 60, range: ScaleRange = SCALE_RANGE): Camera {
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
    range,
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
export function zoomAt(cam: Camera, factor: number, at: Point, size: Size, range: ScaleRange = SCALE_RANGE): Camera {
  const scale = clampScale(cam.scale * factor, range)
  const ax = at.x - size.w / 2
  const ay = at.y - size.h / 2
  return {
    cx: cam.cx + ax / cam.scale - ax / scale,
    cy: cam.cy + ay / cam.scale - ay / scale,
    scale,
  }
}

// ---- 画面に描く言葉の決め方（描くのは gl/、ここは計算だけ） ----

export const DOT_HIT = 8 // 点を押せる半径（画面の px）
const LABEL_CELL_W = 90 // 重なりを調べるマス目（画面の px）
const LABEL_CELL_H = 30

/** 世界の座標 → 画面の px */
export function toScreen(p: Point, cam: Camera, size: Size): Point {
  return { x: (p.x - cam.cx) * cam.scale + size.w / 2, y: (p.y - cam.cy) * cam.scale + size.h / 2 }
}

/** 同じ太さ・濃さの線分を、1つの配列（[x1, y1, x2, y2, …]）にまとめる */
export function segmentGroups(segments: Segment[]): LineGroup[] {
  const groups = new Map<string, { width: number; alpha: number; coords: number[] }>()
  for (const l of segments) {
    const key = `${l.width}|${l.alpha}`
    const g = groups.get(key)
    if (g) g.coords.push(l.x1, l.y1, l.x2, l.y2)
    else groups.set(key, { width: l.width, alpha: l.alpha, coords: [l.x1, l.y1, l.x2, l.y2] })
  }
  return [...groups.values()].map((g) => ({ width: g.width, alpha: g.alpha, coords: Float32Array.from(g.coords) }))
}

/** 画面に描く文字（sx, sy は画面の px。中心） */
export type LabelDraw = Pick<Marker, 'text' | 'font' | 'bold' | 'color' | 'alpha'> & { sx: number; sy: number }
/** 画面に描く点（間引いた言葉） */
export type DotDraw = { sx: number; sy: number; alpha: number }
/** 画面に描いた言葉（押したときの当たり判定に使う。x, y は中心、w, h は四角の大きさ。画面の px） */
export type Hit = { text: string; x: number; y: number; w: number; h: number }

type Rect = { x: number; y: number; w: number; h: number }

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

/**
 * 画面に出す言葉を、文字にするか点にするかに分ける。画面の外の言葉は落とす。
 * 現在地・始まりの言葉は、重なっていてもなるべく出す。「N個に1個」は番号で決める。
 * 「重ならないものだけ」は、場所を取る順（markers の順）に、重ならなければ出す。
 * labels は markers の順（強い言葉が先）
 */
export function planLabels(
  markers: Marker[],
  cam: Camera,
  size: Size,
  labelMode: LabelMode,
): { labels: LabelDraw[]; dots: DotDraw[]; hits: Hit[] } {
  const step = labelStep(cam.scale)
  const taken = new Map<number, Rect[]>()
  const labels: LabelDraw[] = []
  const dots: DotDraw[] = []
  const hits: Hit[] = []
  for (const m of markers) {
    const { x: sx, y: sy } = toScreen(m, cam, size)
    if (sx < -100 || sx > size.w + 100 || sy < -30 || sy > size.h + 30) continue
    const box = wordSize(m.text, m.font)
    const always = m.current || m.start
    const show =
      labelMode === 'free'
        ? claim(taken, { x: sx, y: sy, w: box.w, h: box.h }) || m.current
        : always || showsLabel(m, step)
    if (show) {
      labels.push({ text: m.text, font: m.font, bold: m.bold, color: m.color, alpha: m.alpha, sx, sy })
      hits.push({ text: m.text, x: sx, y: sy, w: box.w, h: box.h })
    } else {
      dots.push({ sx, sy, alpha: m.alpha })
      hits.push({ text: m.text, x: sx, y: sy, w: DOT_HIT * 2, h: DOT_HIT * 2 })
    }
  }
  return { labels, dots, hits }
}

/** 画面の点 at を押したとき、いちばん近い言葉（四角の中）。無ければ null */
export function hitTest(hits: Hit[], at: Point): string | null {
  let best: Hit | null = null
  let bestDist = Infinity
  for (const h of hits) {
    if (Math.abs(at.x - h.x) > h.w / 2 || Math.abs(at.y - h.y) > h.h / 2) continue
    const d = Math.hypot(at.x - h.x, at.y - h.y)
    if (d < bestDist) {
      best = h
      bestDist = d
    }
  }
  return best ? best.text : null
}

// ---- 009 探索「白」: 補助線・虫眼鏡・波紋・線が伸びる ----

export const NEAR_LINE_WIDTH = 1 // 始まりの言葉への補助線（控えめに。網の線の色で、淡く）
export const NEAR_LINE_ALPHA = 0.6
export const TRAIL_WIDTH = 3 // 辿った線（星座の線）
export const TRAIL_ALPHA = 0.9
export const RIPPLE_R = 28 // 波紋の最後の半径（画面の px）
export const TOOL_GAP = 6 // 言葉の四角の右端と、虫眼鏡の間（画面の px）

/** Google 検索のページの URL（言葉の虫眼鏡） */
export function searchUrl(word: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(word)}`
}

/** 言葉のそばに出す操作（虫眼鏡）の置き場所（画面の px。左端・縦の真ん中）。その言葉が画面に無ければ null */
export function toolAnchor(hits: Hit[], word: string | null): Point | null {
  if (word === null) return null
  const h = hits.find((x) => x.text === word)
  return h ? { x: h.x + h.w / 2 + TOOL_GAP, y: h.y } : null
}

/** 辿った線が1本増えたときの、その1本（前のピック → 新しいピック）。前が無いとき・同じ言葉のときは null（線は引かない） */
export function grownSegment(prev: PickItem | undefined, next: PickItem): Segment | null {
  if (!prev || prev.word === next.word) return null
  return { x1: prev.x, y1: prev.y, x2: next.x, y2: next.y, width: TRAIL_WIDTH, alpha: TRAIL_ALPHA }
}

/** 線を、始点から t（0〜1）の分だけ伸ばしたもの */
export function partSegment(seg: Segment, t: number): Segment {
  return { ...seg, x2: seg.x1 + (seg.x2 - seg.x1) * t, y2: seg.y1 + (seg.y2 - seg.y1) * t }
}

/** 出だしが速く、終わりがゆっくりな動き（0〜1 → 0〜1） */
export const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3)

// ---- 011 削る「黄」: 星座を大きく置き、重なる言葉を星ごと押し広げる ----

export const BONE_WIDTH = 1.5 // 外した語がつながる、骨組みの線の太さ
export const CUT_MARGIN = 60 // 星座の外枠のまわりの余白（世界の座標）
const CUT_MAX_ITER = 300 // 押し広げる回数の上限
const CUT_EPS = 0.5 // これ以下の重なり（px）は、重なっていないことにする

/** 削る画面に置く言葉（x, y は世界の座標。font は文字の大きさ） */
export type CutItem = { word: string; x: number; y: number; font: number }
export type CutOptions = { gap: number; maxScale: number; minScale: number }

/**
 * 星座を area（左上が原点）の中に大きく置いた、言葉ごとの画面の位置（items と同じ順）。
 * 1. 外枠が収まる拡大率（minScale〜maxScale。1 より大きくしてよい）で、真ん中に置く
 * 2. 文字の四角（＋ gap）が重なる組を、重なりの小さい向きへ半分ずつ押し離す。押すたびに、四角が area の外へ出ないよう押し戻す。
 *    重なりが無くなるか CUT_MAX_ITER 回で止める（語が多すぎて残った重なりは、area の中で重なったまま出す）
 * 入力が同じなら、いつも同じ答え（乱数は使わない）
 */
export function cutLayout(items: CutItem[], area: Size, opts: CutOptions): Point[] {
  const n = items.length
  if (n === 0) return []
  const xs = items.map((i) => i.x)
  const ys = items.map((i) => i.y)
  const minX = Math.min(...xs) - CUT_MARGIN
  const maxX = Math.max(...xs) + CUT_MARGIN
  const minY = Math.min(...ys) - CUT_MARGIN
  const maxY = Math.max(...ys) + CUT_MARGIN
  const scale = Math.min(
    opts.maxScale,
    Math.max(opts.minScale, Math.min(Math.max(1, area.w) / (maxX - minX), Math.max(1, area.h) / (maxY - minY))),
  )
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const px = items.map((i) => (i.x - cx) * scale + area.w / 2)
  const py = items.map((i) => (i.y - cy) * scale + area.h / 2)
  const hw = items.map((i) => (wordSize(i.word, i.font).w + opts.gap) / 2) // 四角の半分の幅・高さ
  const hh = items.map((i) => (wordSize(i.word, i.font).h + opts.gap) / 2)

  // 四角が area の中に収まるように（四角のほうが大きいときは真ん中）
  const keepIn = () => {
    for (let i = 0; i < n; i++) {
      px[i] = hw[i] * 2 > area.w ? area.w / 2 : Math.min(area.w - hw[i], Math.max(hw[i], px[i]))
      py[i] = hh[i] * 2 > area.h ? area.h / 2 : Math.min(area.h - hh[i], Math.max(hh[i], py[i]))
    }
  }
  keepIn()
  for (let iter = 0; iter < CUT_MAX_ITER; iter++) {
    let moved = false
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = px[j] - px[i]
        const dy = py[j] - py[i]
        const ox = hw[i] + hw[j] - Math.abs(dx)
        const oy = hh[i] + hh[j] - Math.abs(dy)
        if (ox <= CUT_EPS || oy <= CUT_EPS) continue
        moved = true
        if (ox < oy) {
          const d = (dx >= 0 ? 1 : -1) * (ox / 2)
          px[i] -= d
          px[j] += d
        } else {
          const d = (dy >= 0 ? 1 : -1) * (oy / 2)
          py[i] -= d
          py[j] += d
        }
      }
    }
    keepIn()
    if (!moved) break
  }
  return items.map((_, i) => ({ x: px[i], y: py[i] }))
}
