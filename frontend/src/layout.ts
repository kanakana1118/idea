// 網の配置・線の太さ・カメラの計算。画面の部品から分けた、純粋な関数だけを置く（状態も DOM も触らない）。
// 座標は「世界の座標」（ピクセル単位の x, y）。カメラの cx, cy は、画面の真ん中に来る世界の点。
import type { PickItem, Work, WorkEdge } from './api'
import { attrRgb, type Rgb } from './attrColor'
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
  spacing: number // 字間（em）。四角の大きさ（wordSize）と、文字の絵（gl/text.ts）が同じ値を使う
  bold: boolean // 強調する言葉（太さは gl/text.ts の STRONG_WEIGHT）
  color: 'accent' | 'text' | 'word' | 'current'
  alpha: number
  /** 属性の色。ピックしていない語の文字の色（省くか null なら、color の色） */
  tint?: Rgb | null
  /** 属性の色。ピックした語のまわりの光の色（文字は color の読みやすい色のまま） */
  glow?: Rgb | null
}
/**
 * 線分（星座の線・始まりの言葉への線）。to は行き先の語、from は前の語（辿った線）。
 * u1・u2 は、元の辿った線（前の語 → 次の語）の上の位置（0〜1。省くと 0〜1。形を変えた線の1つの部分が、元の線のどこかを表す。一人称の色のグラデーションに使う）
 */
export type Segment = { x1: number; y1: number; x2: number; y2: number; width: number; alpha: number; to?: string; from?: string; u1?: number; u2?: number }
/** 文字の間引き方: N 個に1個（拡大率で決まる）／重ならないものだけ出す（画面の上で重なる文字を点にする） */
export type LabelMode = 'step' | 'free' | 'all'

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
export const CUT_TOP = 70 // 削る画面・完成品の星座の、上の欄の高さ（px）。星座は、その下に収める（背景の枠もここに合わせる）
export const CUT_BOTTOM = 16 // 星座の下の余白（px）
export const PANEL_W = 236 // 左の欄（メモ・完成品の欄）の幅と余白（px）。星座は、これだけ右にずらして収める
/** 次へ進む矢印（022）が右端に使う幅（px）。準備の左右の余白と、削る画面の星座の右の余白 */
export const nextWidth = (next: { hitW: number; edge: number }): number => next.hitW + next.edge * 2
export const LEVELS = 10 // 線の太さの段の数
export const WIDTH_MIN = tuning.line.widthMin // 段 0 の太さ（px）
export const WIDTH_MAX = tuning.line.widthMax // 段 9 の太さ（px）
const TOP_RATIO = 0.1 // 'rank' で、太くする線の割合

/** 線の太さの決め方。'rank' は点数の順位（上位1割を9段、残りは一番細い）、'minmax' は最小〜最大を10段に広げる */
export type WidthMethod = 'rank' | 'minmax'
export const WIDTH_METHOD = tuning.line.widthMethod as WidthMethod

// ---- 言葉の四角 ----

/** 言葉の四角の大きさ（幅 ≒ 文字数 × 文字の大きさ ×（1 + 字間 spacing）、高さ ≒ 文字の大きさ × 1.4。余白を少し足す） */
export function wordSize(text: string, font: number, spacing: number): { w: number; h: number } {
  return { w: [...text].length * font * (1 + spacing) + 12, h: font * 1.4 }
}

export type PlacedNode = Point & { text: string; start: boolean; index: number }

// ---- 辿りながら広げる配置（現在地） ----

export const FIRST_LENGTH = tuning.line.length // 1段目の線の長さ。辿っていっても、この長さを保つ（画面の外では世界の座標）
const MAX_EDGE_RATIO = 2.2
/** 網の線の最大の長さ。これより長い線（別々に置いた言葉どうしの線）は描かない */
export const maxEdge = (length: number = FIRST_LENGTH): number => length * MAX_EDGE_RATIO
const DISPLAY_START_RING = 300 // 始まりの言葉が2語以上のときの、円の半径
/** 子を広げる扇の決め方（ラジアン） */
export type Fan = {
  perChild: number // 子が少ないとき、1語あたりに使う扇の角度（片側は、語数 × この角度）
  half: number // 扇の片側の最大の角度
  around: boolean // 来た向きが無いとき、周り 360° に並べるか（false なら、北へ扇を広げる）
}
/** 三人称（と完成品・棚の絵）の扇。省いたときはこれ */
export const THIRD_FAN: Fan = { perChild: 0.35, half: Math.PI * 0.75, around: true }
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
  expandAll = false,
  fan: Fan = THIRD_FAN,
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
    if (out === null && !fan.around) out = -Math.PI / 2 // 周りに並べないときは、北（一人称の最初の向き）へ広げる
    const n = fresh.length
    const half = out === null ? Math.PI : Math.min(fan.half, n * fan.perChild)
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
  if (expandAll) {
    // 辿った言葉を全部、ピックの順に広げる（完成品の「当時の網」。選ばなかった選択肢も出す）
    for (const word of new Set(picks.map((p) => p.word))) expand(word)
  } else if (picks.length > 0) {
    expand(picks[picks.length - 1].word)
  }
  return pos
}

/**
 * 網に出す言葉の座標。revealLayout の座標のうち、始まりの言葉・ピックした言葉・現在地の隣（いまの選択肢）だけ残す
 * （選ばれなかった選択肢は消す）。ピックが空か、始まりの言葉だけの間は、始まりの言葉それぞれの隣も出す。
 * expandAll のときは、ピックした言葉それぞれの隣を全部出す（完成品の「当時の網」）
 */
export function visibleWords(
  nodes: Work['nodes'],
  starts: (Point & { text: string })[],
  picks: PickItem[],
  length: number = FIRST_LENGTH,
  expandAll = false,
  fan: Fan = THIRD_FAN,
): Map<string, Point> {
  const all = revealLayout(nodes, starts, picks, length, expandAll, fan)
  const adj = new Map<string, string[]>()
  for (const n of nodes) {
    if (n.parent === null) continue
    adj.set(n.parent, [...(adj.get(n.parent) ?? []), n.text])
    adj.set(n.text, [...(adj.get(n.text) ?? []), n.parent])
  }
  const startTexts = starts.map((p) => p.text)
  const keep = new Set<string>([...startTexts, ...picks.map((p) => p.word)])
  const now = picks.length > 0 ? picks[picks.length - 1].word : null
  const around = expandAll ? picks.map((p) => p.word) : now ? [now] : []
  for (const w of around) for (const t of adj.get(w) ?? []) keep.add(t)
  if (picks.every((p) => startTexts.includes(p.word))) {
    for (const t of startTexts) for (const u of adj.get(t) ?? []) keep.add(u)
  }
  return new Map([...all].filter(([text]) => keep.has(text)))
}

/**
 * 2つの並べ方の間の座標（t = 0 で a、t = 1 で b）。両方にある言葉は座標を補間し、片方にしか無い言葉はその座標のまま。
 * 三人称 ⇄ 一人称の切り替えの間、選択肢をすべらせるのに使う
 */
export function blendLayouts(a: Map<string, Point>, b: Map<string, Point>, t: number): Map<string, Point> {
  const out = new Map<string, Point>()
  for (const [text, p] of a) {
    const q = b.get(text)
    out.set(text, q ? { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t } : { x: p.x, y: p.y })
  }
  for (const [text, q] of b) if (!a.has(text)) out.set(text, { x: q.x, y: q.y })
  return out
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

// ---- 網の場面（作業中の網と、完成品の「当時の網」で同じ計算を使う） ----

export const NEAR_LINE_WIDTH = 1 // 始まりの言葉への補助線（控えめに。網の線の色で、淡く）
export const NEAR_LINE_ALPHA = 0.6
export const TRAIL_WIDTH = 3 // 辿った線（星座の線）
export const TRAIL_ALPHA = 0.9

export type NetSceneInput = {
  nodes: Work['nodes']
  edges: Work['edges']
  picks: PickItem[]
  reveal: Map<string, Point> // 出ている言葉の座標（visibleWords）
  current: string | null // 現在地（強調する言葉）。完成品のページは null
  levels: number[] // 線ごとの太さの段（edgeLevels。edges と同じ順）
  startFont: number
  wordFont: number
  wordSpacing: number // 言葉の字間（em）
  lineLength: number
  widthMin: number
  widthMax: number
  chroma: number // 属性の色の鮮やかさ（tuning.attr.chroma）
}
/** roads は、網の線（lines と同じもの）を、両端の語（from＝親・to＝子）と太さつきの線分にしたもの。候補の道（023）に使う */
export type NetScene = { markers: Marker[]; lines: LineGroup[]; roads: Segment[]; trailLines: Segment[]; nearLines: Segment[] }

/**
 * 網の線として描く辺か（netScene の線と、connectedWords が同じものを使う）。両端が出ている木の線だけ。
 * 始まりの言葉どうしの線はいつも出す。長い線は描かない（辿っても、1段目の長さを保つ）
 */
export function shownEdge(nodes: Work['nodes'], reveal: Map<string, Point>, lineLength: number): (e: WorkEdge) => boolean {
  const edgeCap = maxEdge(lineLength)
  const depthOf = new Map(nodes.map((n) => [n.text, n.depth]))
  const firstParent = new Map(nodes.map((n) => [n.text, n.parent]))
  return (e) => {
    if (!reveal.has(e.parent) || !reveal.has(e.child)) return false
    const dp = depthOf.get(e.parent) ?? 0
    const dc = depthOf.get(e.child) ?? 0
    if (dp === 0 && dc === 0) return true
    const a = reveal.get(e.parent)
    const b = reveal.get(e.child)
    if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) > edgeCap) return false
    return firstParent.get(e.child) === e.parent
  }
}

/** word から網の線が出ている語（両方向。補助線・辿った線だけでつながる語は入らない）。出てきた順で、同じ語は1つ。現在地でも、ランタンで当てた言葉でも使う */
export function connectedWords(nodes: Work['nodes'], edges: Work['edges'], reveal: Map<string, Point>, current: string, lineLength: number): string[] {
  const isShown = shownEdge(nodes, reveal, lineLength)
  const out = new Set<string>()
  for (const e of edges) {
    if (e.parent !== current && e.child !== current) continue
    if (!isShown(e)) continue
    out.add(e.parent === current ? e.child : e.parent)
  }
  out.delete(current)
  return [...out]
}

/** 網に描くもの（言葉・網の線・辿った線・始まりの言葉への補助線）を決める */
export function netScene(i: NetSceneInput): NetScene {
  const { nodes, edges, picks, reveal, current, levels, startFont, wordFont, wordSpacing, lineLength, widthMin, widthMax, chroma } = i
  const startSet = new Set(nodes.filter((n) => n.depth === 0).map((n) => n.text))
  const walked = new Set(picks.map((p) => p.word))

  // 描く言葉。文字の場所を取る順: 現在地 → 始まりの言葉 → ピック → ほかの出ている言葉
  const ranked: { m: Marker; rank: number }[] = []
  nodes.forEach((n, index) => {
    const p = reveal.get(n.text)
    if (!p) return
    const isStart = startSet.has(n.text)
    const isCurrent = n.text === current
    const rgb = attrRgb(n.attrs, chroma) // 属性の無い語は null（今の色のまま）
    const base = { text: n.text, x: p.x, y: p.y, index, start: isStart, current: isCurrent, spacing: wordSpacing }
    // ピックした語（と現在地）は、文字が読みやすい色で、属性の色はまわりの光に。ピックしていない語は、文字が属性の色
    if (isCurrent) {
      ranked.push({ rank: 0, m: { ...base, font: startFont, bold: true, color: 'current', alpha: 1, glow: rgb } })
    } else if (isStart) {
      const picked = walked.has(n.text)
      ranked.push({
        rank: 1,
        m: { ...base, font: startFont, bold: true, color: picked ? 'accent' : 'text', alpha: 1, tint: picked ? null : rgb, glow: picked ? rgb : null },
      })
    } else if (walked.has(n.text)) {
      ranked.push({ rank: 2, m: { ...base, font: wordFont, bold: false, color: 'accent', alpha: 1, glow: rgb } })
    } else {
      ranked.push({ rank: 3, m: { ...base, font: wordFont, bold: false, color: 'word', alpha: 1, tint: rgb } })
    }
  })
  ranked.sort((a, b) => a.rank - b.rank || a.m.index - b.m.index)
  const markers = ranked.map((r) => r.m)

  // 網の線: 両端が出ている木の線だけ。太さの段は、全部の線で数える
  const isShown = shownEdge(nodes, reveal, lineLength)
  const groups = new Map<number, number[]>()
  const roads: Segment[] = []
  edges.forEach((e, idx) => {
    if (!isShown(e)) return
    const a = reveal.get(e.parent)
    const b = reveal.get(e.child)
    if (!a || !b) return
    const level = levels[idx]
    const list = groups.get(level)
    if (list) list.push(a.x, a.y, b.x, b.y)
    else groups.set(level, [a.x, a.y, b.x, b.y])
    roads.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width: edgeWidth(level, widthMin, widthMax), alpha: 1, from: e.parent, to: e.child })
  })
  const lines = [...groups.entries()]
    .sort((a, b) => a[0] - b[0]) // 太い線を上に
    .map(([level, coords]) => ({ width: edgeWidth(level, widthMin, widthMax), alpha: 1, coords: Float32Array.from(coords) }))

  // 星座の線: ピックの順に、となりどうしをつなぐ（保存した座標で。同じ言葉どうしは引かない）
  const trailLines: Segment[] = []
  for (let k = 1; k < picks.length; k++) {
    const a = picks[k - 1]
    const b = picks[k]
    if (a.word === b.word) continue
    trailLines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width: TRAIL_WIDTH, alpha: TRAIL_ALPHA, to: b.word, from: a.word })
  }
  // 始まりの言葉への線: 出ている言葉が、始まりの言葉と一定以上に近いとき、その始まりの言葉へ（戻りやすくする）
  const nearLines: Segment[] = []
  for (const n of nodes) {
    const p = reveal.get(n.text)
    if (!p) continue
    for (const near of n.near_starts) {
      const q = reveal.get(near.start)
      if (q) nearLines.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: NEAR_LINE_WIDTH, alpha: NEAR_LINE_ALPHA })
    }
  }
  return { markers, lines, roads, trailLines, nearLines }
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

/** 写した点（画面の px・奥行き・大きさの倍率・濃さ）。三人称は、倍率 1・濃さ 1・奥行き 0 */
export type Projected = { x: number; y: number; depth: number; scale: number; alpha: number }
/** 世界の点を画面へ写す関数。画面に出せない（カメラの後ろなど）ときは null */
export type Projector = (p: Point) => Projected | null

/** 三人称（真上から見るカメラ）の写し方 */
export function flatProjector(cam: Camera, size: Size): Projector {
  return (p) => {
    const s = toScreen(p, cam, size)
    return { x: s.x, y: s.y, depth: 0, scale: 1, alpha: 1 }
  }
}

/** 画面に描く文字（sx, sy は画面の px。中心）。scale は大きさの倍率・depth は奥行き（一人称。省くと 1・0） */
export type LabelDraw = Pick<Marker, 'text' | 'font' | 'spacing' | 'bold' | 'color' | 'alpha' | 'tint' | 'glow'> & { sx: number; sy: number; scale?: number; depth?: number }
/** 画面に描く点（間引いた言葉） */
export type DotDraw = { sx: number; sy: number; alpha: number; tint?: Rgb | null; glow?: Rgb | null; scale?: number; depth?: number; text?: string }
/** お気に入りの荷札（sx, sy は、紐の付け根。画面の px。形は gl/view.ts。scale は大きさの倍率。text は付いている言葉＝浮く文字と一緒に揺らすため） */
export type TagDraw = { sx: number; sy: number; alpha: number; scale?: number; text?: string }
export const TAG_W = 9 // 荷札の幅（px）
export const TAG_H = 12 // 荷札の高さ
export const TAG_STRING = 6 // 紐の長さ（付け根から札の上まで）

/** 文字の言葉の荷札の付け根: 文字の右下の角（文字の四角は余白を12px含むので、その分を引く） */
export function labelTag(l: Pick<LabelDraw, 'text' | 'font' | 'spacing' | 'sx' | 'sy' | 'alpha' | 'scale'>): TagDraw {
  const k = l.scale ?? 1
  return { sx: l.sx + ((wordSize(l.text, l.font, l.spacing).w - 12) / 2) * k, sy: l.sy + l.font * 0.4 * k, alpha: l.alpha, scale: k, text: l.text }
}

/** 点の言葉の荷札の付け根: 点の右下 */
export function dotTag(d: DotDraw): TagDraw {
  const k = d.scale ?? 1
  return { sx: d.sx + DOT_RADIUS * 0.7 * k, sy: d.sy + DOT_RADIUS * 0.7 * k, alpha: d.alpha, scale: k, text: d.text }
}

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
 * 「重ならないものだけ」は、場所を取る順（markers の順）に、重ならなければ出す。「全部表示」は、重なっても全部を文字にする。
 * labels は markers の順（強い言葉が先）
 * project を渡すと（一人称）、その写し方で位置・大きさの倍率・濃さを決める（写せない言葉は落とす）。文字の四角・荷札は倍率をかけ、
 * 濃さは言葉の濃さに掛ける。labels は近い順（近い言葉が先＝上に重なる）に並べ、「N個に1個」は使わない。省くと三人称（今の真上のカメラ）
 */
export function planLabels(
  markers: Marker[],
  cam: Camera,
  size: Size,
  labelMode: LabelMode,
  favorites?: ReadonlySet<string>, // お気に入りの言葉には、荷札を付ける
  project?: Projector,
): { labels: LabelDraw[]; dots: DotDraw[]; hits: Hit[]; tags: TagDraw[] } {
  const proj = project ?? flatProjector(cam, size)
  const step = project ? 1 : labelStep(cam.scale)
  const taken = new Map<number, Rect[]>()
  const labels: LabelDraw[] = []
  const dots: DotDraw[] = []
  const hits: Hit[] = []
  const tags: TagDraw[] = []
  for (const m of markers) {
    const at = proj(m)
    if (!at) continue
    const { x: sx, y: sy, scale, depth } = at
    const alpha = m.alpha * at.alpha
    if (alpha <= 0.004) continue
    if (sx < -100 || sx > size.w + 100 || sy < -30 || sy > size.h + 30) continue
    const base = wordSize(m.text, m.font, m.spacing)
    const box = { w: base.w * scale, h: base.h * scale }
    const always = m.current || m.start
    const show =
      labelMode === 'all'
        ? true // 全部表示（重なっても出す）
        : labelMode === 'free'
          ? claim(taken, { x: sx, y: sy, w: box.w, h: box.h }) || m.current
          : always || showsLabel(m, step)
    if (show) {
      const label: LabelDraw = { text: m.text, font: m.font, spacing: m.spacing, bold: m.bold, color: m.color, alpha, sx, sy, tint: m.tint, glow: m.glow }
      if (project) {
        label.scale = scale
        label.depth = depth
      }
      labels.push(label)
      hits.push({ text: m.text, x: sx, y: sy, w: box.w, h: box.h })
      if (favorites?.has(m.text)) tags.push(labelTag(label))
    } else {
      const dot: DotDraw = { sx, sy, alpha, tint: m.tint, glow: m.glow, text: m.text }
      if (project) {
        dot.scale = scale
        dot.depth = depth
      }
      dots.push(dot)
      hits.push({ text: m.text, x: sx, y: sy, w: DOT_HIT * 2 * scale, h: DOT_HIT * 2 * scale })
      if (favorites?.has(m.text)) tags.push(dotTag(dot))
    }
  }
  if (project) labels.sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0)) // 近い言葉を上に（先頭が上）
  return { labels, dots, hits, tags }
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
  return { x1: prev.x, y1: prev.y, x2: next.x, y2: next.y, width: TRAIL_WIDTH, alpha: TRAIL_ALPHA, to: next.word, from: prev.word }
}

/** 線を、始点から t（0〜1）の分だけ伸ばしたもの */
export function partSegment(seg: Segment, t: number): Segment {
  const u1 = seg.u1 ?? 0
  const u2 = seg.u2 ?? 1
  return { ...seg, x2: seg.x1 + (seg.x2 - seg.x1) * t, y2: seg.y1 + (seg.y2 - seg.y1) * t, u1, u2: u1 + (u2 - u1) * t }
}

// ---- 011 削る「黄」: 星座を大きく置き、重なる言葉を星ごと押し広げる ----

export const BONE_WIDTH = 1.5 // 外した語がつながる、骨組みの線の太さ
export const CUT_MARGIN = 60 // 星座の外枠のまわりの余白（世界の座標）
const CUT_MAX_ITER = 300 // 押し広げる回数の上限
const CUT_EPS = 0.5 // これ以下の重なり（px）は、重なっていないことにする

/** 削る画面に置く言葉（x, y は世界の座標。font は文字の大きさ・spacing は字間（em）） */
export type CutItem = { word: string; x: number; y: number; font: number; spacing: number }
export type CutOptions = { gap: number; maxScale: number; minScale: number }

/**
 * 星座を area（左上が原点）の中に大きく置いた、言葉ごとの画面の位置（items と同じ順）。
 * 1. 外枠が収まる拡大率（minScale〜maxScale。1 より大きくしてよい）で、真ん中に置く
 * 2. 文字の四角（＋ gap）が重なる組を、重なりの小さい向きへ半分ずつ押し離す。押すたびに、四角が area の外へ出ないよう押し戻す。
 *    重なりが無くなるか CUT_MAX_ITER 回で止める（語が多すぎて残った重なりは、area の中で重なったまま出す）
 * 入力が同じなら、いつも同じ答え（乱数は使わない）
 */
export function cutLayout(items: CutItem[], area: Size, opts: CutOptions): Point[] {
  return cutLayoutFrom(items, area, opts).to
}

/**
 * cutLayout と同じ置き方。to が押し広げたあとの位置（cutLayout の戻り値と同じ）。
 * from は、押し広げる前の位置（網にあった形を、そのまま縮めて area の真ん中に置いたもの。lumen の入るときの動きの始まり）
 */
export function cutLayoutFrom(items: CutItem[], area: Size, opts: CutOptions): { to: Point[]; from: Point[] } {
  const n = items.length
  if (n === 0) return { to: [], from: [] }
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
  const from = items.map((_, i) => ({ x: px[i], y: py[i] }))
  const hw = items.map((i) => (wordSize(i.word, i.font, i.spacing).w + opts.gap) / 2) // 四角の半分の幅・高さ
  const hh = items.map((i) => (wordSize(i.word, i.font, i.spacing).h + opts.gap) / 2)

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
  return { to: items.map((_, i) => ({ x: px[i], y: py[i] })), from }
}

// ---- lumen の純化「線刻」（R1）: 線は言葉の四角の手前で止まる ----

export const ETCH_GAP = 5 // 線が、言葉の四角（wordSize）の手前で止まる距離（px）
export const ETCH_RING = 3 // 外した語の中抜きの輪の半径（px。線の太さ 1px）
export const ETCH_RING_GAP = 2 // 線が、輪の手前で止まる距離（px）
export const ETCH_MIN_LEN = 2 // 切ったあとの長さがこれ未満の線は描かない（px）
export const ETCH_TRAIL_WIDTH = 1.2 // 辿った線（残す語どうし）
export const ETCH_BONE_WIDTH = 0.8 // 外した語につながる線

/** 線の端の、止まる範囲。四角（hw, hh は半分の幅・高さ）か、円（round。hw が半径） */
export type EtchEnd = { hw: number; hh: number; round: boolean }

/** 残す語の端（文字の四角を ETCH_GAP だけ広げた四角） */
export function etchTextEnd(text: string, font: number, spacing: number): EtchEnd {
  const box = wordSize(text, font, spacing)
  return { hw: box.w / 2 + ETCH_GAP, hh: box.h / 2 + ETCH_GAP, round: false }
}

/** 外した語の端（輪の半径 + ETCH_RING_GAP の円） */
export const ETCH_RING_END: EtchEnd = { hw: ETCH_RING + ETCH_RING_GAP, hh: ETCH_RING + ETCH_RING_GAP, round: true }

/** 線の中心から端の縁までの、線の長さに対する割合（線は、その端の中から出ていく） */
function etchExit(end: EtchEnd, dx: number, dy: number): number {
  const len = Math.hypot(dx, dy)
  if (len === 0) return 0
  if (end.round) return end.hw / len
  return Math.min(end.hw / Math.max(Math.abs(dx), 1e-9), end.hh / Math.max(Math.abs(dy), 1e-9))
}

export type EtchLine = {
  index: number // 辿った順（同じ語どうしの線・位置の無い語の線は数えない。短くて描かない線は数える）
  kind: 'trail' | 'bone' // 両端とも残す語＝trail・片方でも外した語＝bone
  x1: number // 両端を切ったあとの線
  y1: number
  x2: number
  y2: number
  ok: boolean // 切ったあとの長さが ETCH_MIN_LEN 以上か（false なら描かない）
}

/**
 * 線刻の線: picks の続く2語ごとに、両端を言葉の手前で切った線（辿った順）。
 * at は、言葉の位置と端の範囲（無い語は、その線を飛ばす）。cut は外した語
 */
export function etchLines(picks: { word: string }[], at: (word: string) => (Point & { end: EtchEnd }) | undefined, cut: ReadonlySet<string>): EtchLine[] {
  const out: EtchLine[] = []
  picks.slice(1).forEach((b, i) => {
    const a = picks[i]
    if (a.word === b.word) return
    const p = at(a.word)
    const q = at(b.word)
    if (!p || !q) return
    const dx = q.x - p.x
    const dy = q.y - p.y
    const len = Math.hypot(dx, dy)
    const t0 = etchExit(p.end, dx, dy)
    const t1 = 1 - etchExit(q.end, dx, dy)
    out.push({
      index: out.length,
      kind: cut.has(a.word) || cut.has(b.word) ? 'bone' : 'trail',
      x1: p.x + dx * t0,
      y1: p.y + dy * t0,
      x2: p.x + dx * t1,
      y2: p.y + dy * t1,
      ok: (t1 - t0) * len >= ETCH_MIN_LEN,
    })
  })
  return out
}

// ---- 012 完成「赤」: 棚のカードの星座の絵 ----

export const THUMB_W = 216 // 絵の大きさ（CSS の px）
export const THUMB_H = 132
export const THUMB_MARGIN = 30 // 外枠のまわりの余白（世界の座標）
export const THUMB_PAD = 8 // 絵の縁に点がかからないための余白（絵の px）
export const THUMB_FONT = 11 // 始まりの言葉の文字の大きさ（px）
const THUMB_TRAIL_WIDTH = 1.5
const THUMB_BONE_WIDTH = 1
const THUMB_RANGE: ScaleRange = { min: 0.02, max: 1 }

export type ThumbInput = {
  picks: PickItem[] // 押した順
  startWords: string[]
  words: string[] // 削った後の語（残した語）
  dotAlpha: number // 外した語の点の濃さ
  spacing: number // 言葉の字間（em）
  /** 絵の大きさ・余白・始まりの言葉の文字の大きさ・線の太さの倍率（PNG の書き出しで大きく描くとき。省くと棚のポップアップの値） */
  look?: { size: Size; pad: number; font: number; lineScale: number }
}
export type ThumbScene = { trail: Segment[]; bone: Segment[]; dots: DotDraw[]; labels: LabelDraw[]; size: Size }

/**
 * 棚のカードの星座の絵（線と点。文字は始まりの言葉だけ）。座標は絵の px（左上が原点）。
 * 点: ピックの言葉（同じ言葉は最初のピックの座標）と始まりの言葉。線: ピックの順に続く2語。
 * 両端とも残した語なら trail、片方でも外した語なら bone
 */
export function thumbScene(input: ThumbInput): ThumbScene {
  const size = input.look?.size ?? { w: THUMB_W, h: THUMB_H }
  const pad = input.look?.pad ?? THUMB_PAD
  const font = input.look?.font ?? THUMB_FONT
  const lineScale = input.look?.lineScale ?? 1
  const kept = new Set(input.words)
  const starts = new Set(input.startWords)
  const world = new Map<string, Point>()
  for (const p of input.picks) if (!world.has(p.word)) world.set(p.word, { x: p.x, y: p.y })
  for (const s of startPositions({ start_words: input.startWords })) if (!world.has(s.text)) world.set(s.text, { x: s.x, y: s.y })
  const inner = { w: size.w - pad * 2, h: size.h - pad * 2 }
  const cam = fitCamera([...world.values()], inner, THUMB_MARGIN, THUMB_RANGE)
  const at = new Map<string, Point>(
    [...world].map(([w, p]) => {
      const q = toScreen(p, cam, inner)
      return [w, { x: q.x + pad, y: q.y + pad }]
    }),
  )

  const trail: Segment[] = []
  const bone: Segment[] = []
  input.picks.slice(1).forEach((b, i) => {
    const a = input.picks[i]
    if (a.word === b.word) return
    const p = at.get(a.word)
    const q = at.get(b.word)
    if (!p || !q) return
    if (kept.has(a.word) && kept.has(b.word)) {
      trail.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: THUMB_TRAIL_WIDTH * lineScale, alpha: 0.9 })
    } else {
      bone.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: THUMB_BONE_WIDTH * lineScale, alpha: 1 })
    }
  })
  const dots: DotDraw[] = []
  const labels: LabelDraw[] = []
  for (const [word, p] of at) {
    const alpha = kept.has(word) ? 1 : input.dotAlpha
    if (starts.has(word)) {
      // 文字が絵の縁で切れないように、絵の中に収める
      const box = wordSize(word, font, input.spacing)
      const sx = Math.min(size.w - box.w / 2, Math.max(box.w / 2, p.x))
      const sy = Math.min(size.h - box.h / 2, Math.max(box.h / 2, p.y))
      labels.push({ text: word, font, spacing: input.spacing, bold: true, color: 'text', alpha, sx, sy })
    } else {
      dots.push({ sx: p.x, sy: p.y, alpha })
    }
  }
  return { trail, bone, dots, labels, size }
}
