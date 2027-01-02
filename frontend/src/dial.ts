// 準備の「調合の円」（lumen の P1）の計算だけ。点・名前の置き場所・線・小枝・弧の座標を返す純粋な関数（React も DOM も使わない）。描くのは components/PrepDial.tsx
import { seededRandom } from './shelf'

export const DIAL_SIZE = 420 // viewBox の一辺
export const CENTER = DIAL_SIZE / 2
export const TICK_RADIUS = 186 // 目盛りの輪の半径
export const ARC_RADIUS = 198 // 残る語数の弧の半径
export const WORD_RADIUS = 150 // 言葉の点を置く円の半径
export const NAME_MAX = 8 // 名前の最大の字数（超えたら 8 字＋「…」）
const TICK_SHORT = 4
const TICK_LONG = 9
const TWIG_SIDE_DEG = 35 // 小枝が線から開く角度
const TWIG_MIN = 14
const TWIG_MAX = 22
const TWIG_FROM = 0.25 // 小枝の場所（中心から点までのうち）
const TWIG_TO = 0.85
const TWIG_SLOTS = 4 // 小枝を散らす区画の数（意外さの最大 = 4）
const TWIG_SLOT_ORDER = [2, 0, 3, 1] // 区画を使う順（1本のときは真ん中あたり。増えても、前の枝は動かない）
const NAME_PAD = 7 // 名前の端と、目盛りの輪のあいだの余白
const NAME_GAP = 9 // 点と名前のあいだ
const NAME_SIZE = 13
const HOME_NAME_SIZE = 16

export type Pt = { x: number; y: number }

/** 真上を 0°、時計回りの角度（度）と半径から、座標 */
export function polar(radius: number, deg: number): Pt {
  const a = (deg * Math.PI) / 180
  return { x: CENTER + radius * Math.sin(a), y: CENTER - radius * Math.cos(a) }
}

export type Tick = { x1: number; y1: number; x2: number; y2: number; long: boolean }

/** 目盛りの輪: 5° おきの短い目盛り（4px）・30° おきの長い目盛り（9px）。輪（半径 186）から外へ伸ばす */
export function ticks(): Tick[] {
  return Array.from({ length: 72 }, (_, i) => {
    const deg = i * 5
    const long = deg % 30 === 0
    const a = polar(TICK_RADIUS, deg)
    const b = polar(TICK_RADIUS + (long ? TICK_LONG : TICK_SHORT), deg)
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, long }
  })
}

export type Arc = { kind: 'dash' } | { kind: 'full' } | { kind: 'none' } | { kind: 'arc'; d: string }

/**
 * 残る語数の弧。真上から時計回りに 360° × 割合。数えている途中（null）は淡い点線の輪、割合が 1 以上は、ひと回りの輪。
 * 0 のときは何も出さない
 */
export function arcOf(ratio: number | null): Arc {
  if (ratio === null || !Number.isFinite(ratio)) return { kind: 'dash' }
  if (ratio >= 1) return { kind: 'full' }
  if (ratio <= 0) return { kind: 'none' }
  const end = polar(ARC_RADIUS, 360 * ratio)
  const start = polar(ARC_RADIUS, 0)
  const large = ratio > 0.5 ? 1 : 0
  return { kind: 'arc', d: `M ${r2(start.x)} ${r2(start.y)} A ${ARC_RADIUS} ${ARC_RADIUS} 0 ${large} 1 ${r2(end.x)} ${r2(end.y)}` }
}

/** 残る語数の割合（0〜1）。数えている途中・総数 0 は null */
export function ratioOf(count: { count: number; total: number } | null): number | null {
  if (!count || count.total <= 0) return null
  return Math.min(1, Math.max(0, count.count / count.total))
}

const r2 = (n: number) => Math.round(n * 100) / 100

export type Twig = { x1: number; y1: number; x2: number; y2: number }

/** 文字列から、同じ文字列なら同じ数になる種 */
function hashOf(s: string): number {
  let h = 2166136261
  for (const ch of s) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * 意外さの小枝: 線（中心から点）ごとに level 本。長さ 14〜22px・線から ±35°（左右交互）・場所は線の 25%〜85%。
 * 場所と長さは言葉の文字列から決まる（同じ言葉なら同じ形）。level が増えても、前からある枝は動かない
 */
export function twigsOf(word: string, deg: number, level: number): Twig[] {
  const n = Math.max(0, Math.min(TWIG_SLOTS, Math.floor(level)))
  const rand = seededRandom(hashOf(word))
  const span = (TWIG_TO - TWIG_FROM) / TWIG_SLOTS
  const out: Twig[] = []
  for (let k = 0; k < TWIG_SLOTS; k++) {
    // 乱数は、使う枝の数に関わらず同じ順で引く
    const jitter = 0.15 + 0.7 * rand()
    const len = TWIG_MIN + (TWIG_MAX - TWIG_MIN) * rand()
    if (k >= n) continue
    const t = TWIG_FROM + span * (TWIG_SLOT_ORDER[k] + jitter)
    const base = polar(WORD_RADIUS * t, deg)
    const dir = deg + (k % 2 === 0 ? -TWIG_SIDE_DEG : TWIG_SIDE_DEG) // 点の側へ開く
    const a = (dir * Math.PI) / 180
    out.push({ x1: r2(base.x), y1: r2(base.y), x2: r2(base.x + len * Math.sin(a)), y2: r2(base.y - len * Math.cos(a)) })
  }
  return out
}

/** 8字を超えたら、8字＋「…」 */
export function shortName(word: string): string {
  const chars = [...word]
  return chars.length > NAME_MAX ? chars.slice(0, NAME_MAX).join('') + '…' : word
}

/** 名前の幅の見積もり（全角は 1em、半角は 0.6em。1字ごとに字間 spacing（em）を足す） */
function textWidth(s: string, size: number, spacing: number): number {
  let w = 0
  for (const ch of s) w += ((ch.codePointAt(0) ?? 0) > 0x2e7f ? size : size * 0.6) + size * spacing
  return w
}

export type Anchor = 'start' | 'middle' | 'end'

export type DialWord = {
  index: number // 入力欄の番号
  deg: number // 真上から時計回りの角度
  home: boolean // 歩き始める言葉か
  pt: Pt // 点
  radius: number // 点の半径
  name: string // 出す名前（8字を超えたら「…」）
  nameX: number
  nameY: number // 文字の基準線
  anchor: Anchor
  nameSize: number
  line: { x1: number; y1: number; x2: number; y2: number } // 点から中心へ
  twigs: Twig[]
}

export type DialEmpty = { index: number; pt: Pt }

export type DialShape = {
  words: DialWord[]
  empties: DialEmpty[] // 言葉の入っていない欄（淡い小さな輪）
}

/** 名前の置き場所: 上半分は点の上・下半分は点の下。左右は外向きを先に、輪（目盛り）にかかるなら、まん中・内向きの順 */
function placeName(pt: Pt, name: string, size: number, spacing: number): { x: number; y: number; anchor: Anchor } {
  const above = pt.y < CENTER - 1 // 真上の点も、上半分
  const ascent = size * 0.85
  const y = above ? pt.y - NAME_GAP - size * 0.2 : pt.y + NAME_GAP + ascent
  const outerY = above ? y - ascent : y + size * 0.2 // 文字の、中心からいちばん遠い端
  const dy = outerY - CENTER
  const chord = Math.sqrt(Math.max(0, TICK_RADIUS * TICK_RADIUS - dy * dy)) - NAME_PAD // この高さで、輪の中に収まる半幅
  const w = textWidth(name, size, spacing)
  const right = pt.x > CENTER + 1
  const left = pt.x < CENTER - 1
  const outward: Anchor = right ? 'start' : left ? 'end' : 'middle'
  const inward: Anchor = right ? 'end' : left ? 'start' : 'middle'
  const x0 = (a: Anchor) => (a === 'start' ? pt.x : a === 'end' ? pt.x - w : pt.x - w / 2)
  const fits = (a: Anchor) => x0(a) >= CENTER - chord && x0(a) + w <= CENTER + chord
  const anchor = [outward, 'middle' as Anchor, inward].find(fits) ?? inward
  // 外向き・内向きは、点の真上（下）から少しずらして、点と文字が重ならないようにする
  const x = anchor === 'middle' ? pt.x : pt.x + (anchor === 'start' ? -2 : 2)
  return { x, y, anchor }
}

/**
 * 円の中身: 言葉の入っている欄は点（歩き始める言葉は大きい点）・名前・線・小枝、空の欄は小さな輪。
 * 欄 i の場所は、半径 150 の、真上から時計回りに 72° おき。欄の数が 5 未満なら、ある欄のぶんだけ。spacing は画面の文字の字間（em。名前の幅の見積もりに使う）
 */
export function dialShape(inputs: string[], homeIndex: number, level: number, spacing: number): DialShape {
  const words: DialWord[] = []
  const empties: DialEmpty[] = []
  const count = Math.min(inputs.length, 5)
  for (let i = 0; i < count; i++) {
    const deg = i * 72
    const pt = polar(WORD_RADIUS, deg)
    const word = inputs[i].trim()
    if (!word) {
      empties.push({ index: i, pt })
      continue
    }
    const home = i === homeIndex
    const size = home ? HOME_NAME_SIZE : NAME_SIZE
    const name = shortName(word)
    const at = placeName(pt, name, size, spacing)
    words.push({
      index: i,
      deg,
      home,
      pt,
      radius: home ? 7 : 4,
      name,
      nameX: at.x,
      nameY: at.y,
      anchor: at.anchor,
      nameSize: size,
      line: { x1: r2(pt.x), y1: r2(pt.y), x2: CENTER, y2: CENTER },
      twigs: twigsOf(word, deg, level),
    })
  }
  return { words, empties }
}
