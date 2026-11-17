// 網の配置・線の太さ・カメラの計算。画面の部品から分けた、純粋な関数だけを置く（状態も DOM も触らない）。
// 座標は「世界の座標」（ピクセル単位の x, y）。カメラの cx, cy は、画面の真ん中に来る世界の点。
import type { PickItem, Work, WorkEdge } from './api'

export type Point = { x: number; y: number }
export type Size = { w: number; h: number }
export type Camera = { cx: number; cy: number; scale: number }

// ---- 数の定数 ----
export const START_FONT = 20 // 始まりの言葉の文字の大きさ（px）
export const WORD_FONT = 14 // ほかの言葉
export const DOT_RADIUS = 2.5 // 間引いた言葉の点（px）
export const MIN_SCALE = 0.05
export const MAX_SCALE = 2
export const SHOW_ALL_SCALE = 1 // この拡大率以上なら、「N個に1個」の間引きをしない
export const PANEL_W = 236 // 左の欄（メモ・完成品の欄）の幅と余白（px）。星座は、これだけ右にずらして収める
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

export type PlacedNode = Point & { text: string; start: boolean; index: number }

// ---- 辿りながら広げる配置（現在地） ----

export const FIRST_LENGTH = 130 // 1段目の線の長さ。辿っていっても、この長さを保つ（画面の外では世界の座標）
/** 網の線の最大の長さ。これより長い線（別々に置いた言葉どうしの線）は描かない */
export const MAX_EDGE = FIRST_LENGTH * 2.2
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
