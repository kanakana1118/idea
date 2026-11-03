// 言葉の配置と距離の計算。画面の部品から分けた、純粋な関数だけを置く（状態も DOM も触らない）。
// 座標は「世界の座標」（ピクセル単位の x, y）。
import type { LinkedWord, SimilarWord } from './api'

export type Point = { x: number; y: number }
export type Center = Point & { word: string }

export type Placed = Point & {
  text: string
  kind: 'link' | 'near'
  font: number // 文字の大きさ（px）
  rank?: number // near のときだけ
}

export type Camera = { cx: number; cy: number; scale: number }

export const CENTER_FONT = 28
const MIN_FONT = 15
const MAX_FONT = 18

/** 言葉を置く場所の余白（px）。上は入力欄、下は意外さのつまみとストックの帯。言葉がその裏に隠れないように */
export const FIELD_PAD = { top: 70, bottom: 130, left: 40, right: 40 }

type Size = { w: number; h: number }

/** 距離の基準 D: 言葉を置く場所（余白を除いた所）の、幅と高さの小さいほう */
export function fieldD(size: Size): number {
  return Math.max(
    200,
    Math.min(size.w - FIELD_PAD.left - FIELD_PAD.right, size.h - FIELD_PAD.top - FIELD_PAD.bottom),
  )
}

/** 画面の上で、カメラの中心を置く点（言葉を置く場所の真ん中） */
function anchor(size: Size): Point {
  return {
    x: FIELD_PAD.left + (size.w - FIELD_PAD.left - FIELD_PAD.right) / 2,
    y: FIELD_PAD.top + (size.h - FIELD_PAD.top - FIELD_PAD.bottom) / 2,
  }
}

// 距離の割合（D は fieldD で求める）
const LINK_RATIO = 0.22
const NEAR_MIN = 0.16
const NEAR_MAX = 0.46
const RANK_SCALE = 130
const RELAX_ROUNDS = 30

/** 文字列の簡単なハッシュ（同じ言葉なら、いつも同じ値） */
export function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 近い順位 rank の言葉の、中心からの距離。点数ではなく順位を使う（点数は 0.85〜0.95 に固まるため） */
export function nearDistance(rank: number, D: number): number {
  const f = Math.min(1, Math.log(1 + rank) / Math.log(1 + RANK_SCALE))
  return NEAR_MIN * D + (NEAR_MAX - NEAR_MIN) * D * f
}

/** 中心に近いほど大きい（15〜18px） */
function fontFor(distance: number, D: number): number {
  const t = Math.min(1, Math.max(0, (distance - NEAR_MIN * D) / ((NEAR_MAX - NEAR_MIN) * D)))
  return MAX_FONT - (MAX_FONT - MIN_FONT) * t
}

/** 言葉の四角の大きさ（幅 ≒ 文字数 × 文字の大きさ、高さ ≒ 文字の大きさ × 1.4。ボタンの余白を少し足す） */
export function wordSize(text: string, font: number): { w: number; h: number } {
  return { w: [...text].length * font + 12, h: font * 1.4 }
}

/** つながりと近い言葉を交互に並べる（片方が尽きたら、残りを続ける） */
function interleave<A, B>(a: A[], b: B[]): (['link', A] | ['near', B])[] {
  const out: (['link', A] | ['near', B])[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) out.push(['link', a[i]])
    if (i < b.length) out.push(['near', b[i]])
  }
  return out
}

/** 重なった四角を、少しずつ押し離す。center は動かさない（中心の言葉の四角）。完璧でなくてよい */
function relax(items: Placed[], center: Center): void {
  const boxes = items.map((p) => wordSize(p.text, p.font))
  const cbox = wordSize(center.word, CENTER_FONT)
  for (let round = 0; round < RELAX_ROUNDS; round++) {
    let moved = false
    for (let i = 0; i < items.length; i++) {
      // 中心の言葉とは、こちらだけが動く
      moved = push(items[i], boxes[i], center, cbox, 1) || moved
      for (let j = i + 1; j < items.length; j++) {
        moved = push(items[i], boxes[i], items[j], boxes[j], 0.5, true) || moved
      }
    }
    if (!moved) break
  }
}

type Box = { w: number; h: number }

/** a と b の四角が重なっていたら、重なりの小さい軸の向きに a を share の割合だけ動かす（both なら b も逆向きに） */
function push(a: Point, ab: Box, b: Point, bb: Box, share: number, both = false): boolean {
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

/** 中心のまわりに、つながりと近い言葉を配る。同じ入力なら、いつも同じ配置 */
export function placeAround(
  center: Center,
  links: LinkedWord[],
  similar: SimilarWord[],
  D: number,
): Placed[] {
  const order = interleave(links, similar)
  const n = order.length
  const start = ((hashString(center.word) % 3600) / 3600) * Math.PI * 2
  const items: Placed[] = order.map((entry, i) => {
    const angle = start + (Math.PI * 2 * i) / n
    const distance =
      entry[0] === 'link' ? LINK_RATIO * D : nearDistance(entry[1].rank, D)
    return {
      text: entry[1].text,
      kind: entry[0],
      rank: entry[0] === 'near' ? entry[1].rank : undefined,
      font: fontFor(distance, D),
      x: center.x + Math.cos(angle) * distance,
      y: center.y + Math.sin(angle) * distance,
    }
  })
  relax(items, center)
  return items
}

/** 掛け合わせで出た言葉を、2語の真ん中のまわりに、小さな円の形で並べる */
export function placeBlend(mid: Point, texts: string[], D: number): (Point & { text: string })[] {
  const radius = Math.max(60, 0.09 * D)
  return texts.map((text, i) => {
    const angle = -Math.PI / 2 + (Math.PI * 2 * i) / texts.length
    return { text, x: mid.x + Math.cos(angle) * radius, y: mid.y + Math.sin(angle) * radius }
  })
}

export const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** ふだんのカメラ: 中心の言葉が画面の真ん中に来る */
export function followCamera(center: Point): Camera {
  return { cx: center.x, cy: center.y, scale: 1 }
}

/** 点が全部、言葉を置く場所に入るように引く（縮める）。大きくはしない（scale は 1 まで） */
export function fitCamera(
  points: Point[],
  size: Size,
  margin = 50, // 言葉の大きさの分の余白（世界の座標）
): Camera {
  if (points.length === 0) return { cx: 0, cy: 0, scale: 1 }
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const minX = Math.min(...xs) - margin
  const maxX = Math.max(...xs) + margin
  const minY = Math.min(...ys) - margin
  const maxY = Math.max(...ys) + margin
  const availW = Math.max(1, size.w - FIELD_PAD.left - FIELD_PAD.right)
  const availH = Math.max(1, size.h - FIELD_PAD.top - FIELD_PAD.bottom)
  const scale = Math.min(1, availW / (maxX - minX), availH / (maxY - minY))
  // 点の範囲の真ん中を、カメラの中心にする（画面では、言葉を置く場所の真ん中に来る）
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale }
}

/** カメラ用の div の transform。カメラの中心が、言葉を置く場所の真ん中に来る */
export function cameraTransform(cam: Camera, size: Size): string {
  const a = anchor(size)
  const tx = a.x - cam.cx * cam.scale
  const ty = a.y - cam.cy * cam.scale
  return `translate(${tx}px, ${ty}px) scale(${cam.scale})`
}
