// 棚の計算（016）。純粋な関数だけ（状態も DOM も触らない。入力が同じなら、いつも同じ答え）。
// 棚は、穴（一点透視で奥行きを描いた、瓶が立つ窪み）を段ごとに並べ、穴の下の板に始まりの言葉を書く。段の左右の端に飾りを置く。
import { bottleBounds, bottleShape, type Bottle } from './bottles'
import { DECOR_CATEGORIES, type DecorCategory } from './decor'
import type { Pt } from './facets'

/** 棚の調整できる数（tuning.json の shelf。範囲と意味は tuning.ts の TUNING_FIELDS） */
export type ShelfTuning = {
  depth: number // 穴の奥行き（口に対する、奥の壁の縮み）
  sideW: number // 左右の飾りの場所の幅（px）
  placeDeg: number // 作った瓶を置くときの傾き（度。0＝揺れない。022）
  placeMs: number // 置くときの揺れの長さ（ms。022）
}

export const HOLE_W = 152 // 穴1つの大きさ（px）
export const HOLE_H = 196
export const HOLE_GAP = 0 // 穴どうしの間（0＝1段は仕切りのない1つながりの穴）
export const BOARD_H = 40 // 穴の下の板の高さ（始まりの言葉を書く）
export const BOTTLE_W = 72 // 瓶の絵の大きさ（高さは 1.5 倍）
export const BOTTLE_H = 108
const VANISH_Y = 0.35 // 消失点の高さ（穴の上から）

/** 画面の幅から、1段に並ぶ穴の数と、段の数 */
export function shelfLayout(count: number, viewportW: number, tuning: ShelfTuning): { cols: number; rows: number } {
  const room = viewportW - 2 * tuning.sideW + HOLE_GAP
  const cols = Math.max(1, Math.floor(room / (HOLE_W + HOLE_GAP)))
  return { cols, rows: Math.max(1, Math.ceil(count / cols)) }
}

/** 穴の面（穴の左上が (0, 0)）。opacity は、文字の色（--text）を重ねる濃さ。左の壁＝明るい・右の壁＝暗い・床＝中・天井＝ごく薄い・奥＝中 */
export type HoleFace = { role: 'left' | 'right' | 'floor' | 'ceiling' | 'back'; pts: Pt[]; opacity: number }
export type Hole = { faces: HoleFace[]; front: Pt[]; corners: Pt[][]; floorY: number }

/** 穴の形。口（手前の四角）と、消失点へ depth だけ縮めた奥の壁と、その間の4つの面 */
export function holeShape(depth: number, width = HOLE_W): Hole {
  const d = Math.min(0.6, Math.max(0, depth))
  // 奥の壁の縮みは、穴1つ分の幅を基準にした絶対の長さ（段が長くなっても、両端の奥行きは同じ）
  const ix = (d * HOLE_W) / 2
  const iyTop = d * HOLE_H * VANISH_Y
  const iyBottom = d * HOLE_H * (1 - VANISH_Y)
  const f: Pt[] = [[0, 0], [width, 0], [width, HOLE_H], [0, HOLE_H]]
  const b: Pt[] = [[ix, iyTop], [width - ix, iyTop], [width - ix, HOLE_H - iyBottom], [ix, HOLE_H - iyBottom]]
  return {
    front: f,
    corners: f.map((p, i) => [p, b[i]]),
    faces: [
      { role: 'back', pts: b, opacity: 0.07 },
      { role: 'ceiling', pts: [f[0], f[1], b[1], b[0]], opacity: 0.04 },
      { role: 'left', pts: [f[0], b[0], b[3], f[3]], opacity: 0.14 },
      { role: 'right', pts: [f[1], b[1], b[2], f[2]], opacity: 0.03 },
      { role: 'floor', pts: [f[3], b[3], b[2], f[2]], opacity: 0.09 },
    ],
    floorY: (HOLE_H + b[3][1]) / 2, // 瓶の足元（床の手前と奥の真ん中）
  }
}

/** 段の飾り: カテゴリの中からランダムに、左端に2つか3つ・右端に2つか3つ（左右も含めて重ならない） */
export type DecorPick = { category: DecorCategory; left: string[]; right: string[] }

/** 段の順番から、その段のカテゴリ（実験室・書斎・天文と博物を、この順に繰り返す） */
export const decorCategoryOf = (row: number): DecorCategory => DECOR_CATEGORIES[row % DECOR_CATEGORIES.length].id

/** 種（整数）から決まる 0〜1 の数の並び（同じ種なら同じ並び） */
export function seededRandom(seed: number): () => number {
  let a = Math.floor(seed) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 段の飾りをランダムに決める（rand は 0〜1 の数を返す関数） */
export function pickDecor(row: number, rand: () => number): DecorPick {
  const cat = DECOR_CATEGORIES[row % DECOR_CATEGORIES.length]
  const pool = [...cat.items]
  const take = () => {
    const n = rand() < 0.5 ? 2 : 3
    const ids: string[] = []
    while (ids.length < n && pool.length > 0) ids.push(pool.splice(Math.floor(rand() * pool.length), 1)[0])
    return ids
  }
  const left = take()
  return { category: cat.id, left, right: take() }
}

const FOOT_BAND = 0.04 // 足とみなす高さ（いちばん下の点から、瓶の高さの何割以内か）
const FOOT_MIN = 0.2 // 足の幅の下限（絵の幅に対する割合）。底の丸い瓶は、ここまで広げる

/**
 * 瓶の足（022 の置くときの揺れの軸）。left・right は底の左端・右端の x（絵の幅に対する割合 0〜1）、
 * bottom は床の高さ＝瓶のいちばん下の y（絵の高さに対する割合）。瓶の絵は、単位の座標の 幅 2・高さ 3 がそのまま絵の全体（gl/vial.ts の vialDrawList）
 */
export function bottleFeet(bottle: Bottle): { left: number; right: number; bottom: number } {
  const [, y0, , y1] = bottleBounds(bottle)
  const xs = bottleShape(bottle)
    .outer.flat()
    .filter(([, y]) => y >= y1 - (y1 - y0) * FOOT_BAND)
    .map(([x]) => x / 2)
  let left = Math.min(...xs)
  let right = Math.max(...xs)
  if (right - left < FOOT_MIN) {
    const center = (left + right) / 2
    left = center - FOOT_MIN / 2
    right = center + FOOT_MIN / 2
  }
  return { left, right, bottom: y1 / 3 }
}

export type Rect = { x: number; y: number; w: number; h: number }
const SNAP = 8

/**
 * ポップアップの置き場所（M3 の rich tooltip）。既定は、対象の下の真ん中（間 gap）。画面の下に入らなければ上。
 * 横にはみ出すときは、8px 刻みでずらす。対象は隠さない
 */
export function tooltipPlace(anchor: Rect, size: { w: number; h: number }, viewport: { w: number; h: number }, gap = 8): { x: number; y: number } {
  let x = anchor.x + anchor.w / 2 - size.w / 2
  if (x < SNAP) x += Math.ceil((SNAP - x) / SNAP) * SNAP
  if (x + size.w > viewport.w - SNAP) x -= Math.ceil((x + size.w - (viewport.w - SNAP)) / SNAP) * SNAP
  x = Math.max(0, x)
  let y = anchor.y + anchor.h + gap
  if (y + size.h > viewport.h) y = anchor.y - gap - size.h
  if (y < 0) y = Math.max(0, viewport.h - size.h)
  return { x, y }
}
