// 小瓶（016）の計算。純粋な関数だけ（状態も DOM も three も触らない）。描くのは gl/vial.ts。
// 瓶の座標は「瓶の座標」: 底の真ん中が x=0・y=0、y は上向き、幅はおよそ 1。
import type { WordAttrs } from './api'
import { attrRgb, type Rgb } from './attrColor'
import { elementOf, type Element } from './effects'

export type Vessel = 'square' | 'slim' | 'round'
export const VESSELS: Vessel[] = ['square', 'slim', 'round']
export const VESSEL_LABELS: Record<Vessel, string> = { square: '角ばった瓶', slim: '細長い瓶', round: '丸いフラスコ' }
/** バックエンドから来た値を Vessel にする（知らない値は square） */
export const asVessel = (v: string | undefined): Vessel => (VESSELS.includes(v as Vessel) ? (v as Vessel) : 'square')

export type Pt = { x: number; y: number }

/** 小瓶の調整できる数（tuning.json の vial） */
export type VialTuning = {
  fill: number // 液面の高さ（瓶の中の割合）
  blur: number // 層の境目のぼかし
  startSize: number // 始まりの言葉の立体の大きさ（瓶の座標の幅 0.5 に対する割合）
  wordSize: number // 残した語の立体の大きさ（同じ）
  spin: number // 回る速さ
  float: number // 漂う幅（瓶の幅に対して）
  sealMs: number // 密閉の演出の長さ（ms）
}

export type VesselShape = {
  outlines: Pt[][] // 輪郭（閉じた線）
  inner: Pt[] // 液の入る空間（凸の多角形）
  liquidBottom: number // 液の底（fill 0 の高さ）
  liquidTop: number // 瓶の中の、液を満たせる高さ（fill 1）
  cap: Pt[] // 栓（閉じた多角形。seatY に座る）
  seatY: number // 栓が座る高さ
  accent: Pt[][] // 赤のワンポイント（タグ・リボン）
  mouth: Pt // 注ぎ口（栓の下の、口の真ん中）
}

const circle = (cx: number, cy: number, r: number, n: number, ry = r): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * ry }
  })
const pts = (list: [number, number][]): Pt[] => list.map(([x, y]) => ({ x, y }))

/** 瓶の形（スケッチの3つ: 角ばった瓶・細長い瓶・丸いフラスコ。形は仮） */
export function vesselShape(vessel: Vessel): VesselShape {
  switch (vessel) {
    case 'slim':
      return {
        outlines: [pts([[-0.22, 0], [0.22, 0], [0.22, 1.2], [-0.22, 1.2]])],
        inner: pts([[-0.18, 0.04], [0.18, 0.04], [0.18, 1.12], [-0.18, 1.12]]),
        liquidBottom: 0.04,
        liquidTop: 1.12,
        cap: pts([[-0.2, 1.2], [0.2, 1.2], [0.2, 1.27], [-0.04, 1.44], [-0.2, 1.44]]),
        seatY: 1.2,
        accent: [circle(0.34, 1.06, 0.13, 10, 0.08)],
        mouth: { x: 0, y: 1.2 },
      }
    case 'round':
      return {
        outlines: [circle(0, 0.5, 0.5, 28), pts([[-0.1, 0.97], [0.1, 0.97], [0.1, 1.1], [-0.1, 1.1]])],
        inner: circle(0, 0.5, 0.46, 28),
        liquidBottom: 0.04,
        liquidTop: 0.96,
        cap: pts([[-0.12, 1.1], [0.12, 1.1], [0.12, 1.28], [-0.12, 1.28]]),
        seatY: 1.1,
        accent: [circle(0.27, 1.02, 0.12, 10, 0.08)],
        mouth: { x: 0, y: 1.1 },
      }
    default:
      return {
        outlines: [pts([[-0.4, 0], [0.4, 0], [0.4, 0.9], [0.2, 0.9], [0.2, 1.1], [-0.2, 1.1], [-0.2, 0.9], [-0.4, 0.9]])],
        inner: pts([[-0.36, 0.04], [0.36, 0.04], [0.36, 0.86], [-0.36, 0.86]]),
        liquidBottom: 0.04,
        liquidTop: 0.86,
        cap: pts([[-0.24, 1.1], [0.24, 1.1], [0.28, 1.28], [-0.28, 1.28]]),
        seatY: 1.1,
        accent: [pts([[0.2, 1.0], [0.52, 1.08], [0.6, 0.9], [0.48, 0.76], [0.26, 0.84]])],
        mouth: { x: 0, y: 1.1 },
      }
  }
}

/** 瓶（栓・飾りを含む）が収まる四角 */
export function vesselBounds(shape: VesselShape): { minX: number; maxX: number; minY: number; maxY: number } {
  const all = [...shape.outlines.flat(), ...shape.cap, ...shape.accent.flat()]
  return {
    minX: Math.min(...all.map((p) => p.x)),
    maxX: Math.max(...all.map((p) => p.x)),
    minY: Math.min(...all.map((p) => p.y)),
    maxY: Math.max(...all.map((p) => p.y)),
  }
}

// ---- 層（色のグラデーション） ----

export type VialLayer = { color: Rgb; from: number; to: number } // from・to は、液の底（0）〜液面（1）

export const NEUTRAL_LIQUID: Rgb = { r: 0.62, g: 0.66, b: 0.78 } // 色のある語が無いときの、中立の淡い色
export type AttrsOf = Record<string, WordAttrs | undefined>

/**
 * 残した語の色を色相ごとにまとめ、語数の多い順（同数なら先に出た順）に、下から層にする。
 * 層の厚さは語数の割合、層の色は、その色相の語の色の平均。色のある語が無いときは、中立の色の1層
 */
export function vialLayers(words: string[], attrs: AttrsOf, chroma: number): VialLayer[] {
  const groups = new Map<string, Rgb[]>()
  for (const w of words) {
    const a = attrs[w]
    const c = attrRgb(a, chroma)
    if (!a || !c || a.hue === null) continue
    const list = groups.get(a.hue)
    if (list) list.push(c)
    else groups.set(a.hue, [c])
  }
  if (groups.size === 0) return [{ color: NEUTRAL_LIQUID, from: 0, to: 1 }]
  const total = [...groups.values()].reduce((n, l) => n + l.length, 0)
  const sorted = [...groups.values()].map((list, order) => ({ list, order })).sort((a, b) => b.list.length - a.list.length || a.order - b.order)
  let at = 0
  return sorted.map(({ list }) => {
    const n = list.length
    const color = { r: list.reduce((s, c) => s + c.r, 0) / n, g: list.reduce((s, c) => s + c.g, 0) / n, b: list.reduce((s, c) => s + c.b, 0) / n }
    const from = at
    at += n / total
    return { color, from, to: at }
  })
}

const smooth = (a: number, b: number, x: number) => {
  if (b <= a) return x < a ? 0 : 1
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 液の高さ u（0〜1）の色。層の境目は、blur（0〜1）の幅でなだらかにつなぐ */
export function layerColorAt(layers: VialLayer[], u: number, blur: number): Rgb {
  const half = blur * 0.15
  let c = layers[0].color
  for (let i = 1; i < layers.length; i++) {
    const k = smooth(layers[i].from - half, layers[i].from + half, u)
    const n = layers[i].color
    c = { r: c.r + (n.r - c.r) * k, g: c.g + (n.g - c.g) * k, b: c.b + (n.b - c.b) * k }
  }
  return c
}

/** 多角形を、y0 ≤ y ≤ y1 の帯に切る（Sutherland–Hodgman）。瓶の形に層を収めるのに使う */
export function clipBand(poly: Pt[], y0: number, y1: number): Pt[] {
  const clip = (input: Pt[], inside: (p: Pt) => boolean, cut: (a: Pt, b: Pt) => Pt) => {
    const out: Pt[] = []
    input.forEach((cur, i) => {
      const prev = input[(i + input.length - 1) % input.length]
      if (inside(cur)) {
        if (!inside(prev)) out.push(cut(prev, cur))
        out.push(cur)
      } else if (inside(prev)) {
        out.push(cut(prev, cur))
      }
    })
    return out
  }
  const at = (y: number) => (a: Pt, b: Pt): Pt => {
    const t = (y - a.y) / (b.y - a.y)
    return { x: a.x + (b.x - a.x) * t, y }
  }
  const low = clip(poly, (p) => p.y >= y0, at(y0))
  return low.length === 0 ? [] : clip(low, (p) => p.y <= y1, at(y1))
}

/** 瓶の中の空間の、高さ y での横の幅（左端・右端）。無ければ null */
export function innerSpan(inner: Pt[], y: number): { l: number; r: number } | null {
  const band = clipBand(inner, y - 1e-6, y + 1e-6)
  if (band.length === 0) return null
  return { l: Math.min(...band.map((p) => p.x)), r: Math.max(...band.map((p) => p.x)) }
}

// ---- 内容物（角ばった立体） ----

/** 始まりの言葉の形（カテゴリ。無い語は star） */
export type CategoryKind = 'person' | 'leaf' | 'lightning' | 'hourglass' | 'mountain' | 'arrow' | 'crystal' | 'prism' | 'nested' | 'star'
/** 残した語の形（4元素のプラトン立体。元素なしは正十二面体） */
export type PlatonicKind = 'tetra' | 'octa' | 'icosa' | 'cube' | 'dodeca'
export type SolidKind = CategoryKind | PlatonicKind

const CATEGORY_KIND: Record<string, CategoryKind> = {
  人: 'person',
  生物: 'leaf',
  現象: 'lightning',
  時間: 'hourglass',
  場所: 'mountain',
  行動: 'arrow',
  もの: 'crystal',
  性質: 'prism',
  概念: 'nested',
}
const ELEMENT_KIND: Record<Element, PlatonicKind> = { fire: 'tetra', air: 'octa', water: 'icosa', earth: 'cube' }
export const NEUTRAL_SOLID: Rgb = { r: 0.7, g: 0.74, b: 0.9 } // 属性の色が無い語の立体の色（中立の明るい色）
const START_SCALE_STAR = 1.25 // カテゴリの無い語（星形）は、大きめ
const SIZE_REF = 0.5 // 立体の大きさ（startSize・wordSize）の基準にする幅（瓶の座標。瓶の形によらず同じ大きさにする）

export type VialSolid = {
  word: string
  kind: SolidKind
  start: boolean // 始まりの言葉の形か
  x: number // 瓶の座標（立体の中心）
  y: number
  size: number // 大きさ（瓶の座標）
  color: Rgb
  phase: number // 回り・漂いの位相（0〜2π。語から決まる）
}

/** 語から決まる乱数（0〜1） */
export function hash01(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 100000) / 100000
}

/** 語の立体の形 */
export function solidKind(word: string, start: boolean, attrs: AttrsOf, threshold: number): SolidKind {
  const a = attrs[word]
  if (start) return (a?.category && CATEGORY_KIND[a.category]) || 'star'
  const el = elementOf(a, threshold)
  return el ? ELEMENT_KIND[el.element] : 'dodeca'
}

/**
 * 内容物を決める。始まりの言葉は、残したかどうかによらず、カテゴリの形（無い語は星形）で1つずつ。
 * 残した語は、始まりの言葉の分を除いて、元素の立体で1つずつ。位置は入れた順に、底から段ごとに左から置く。
 * 入りきらないときは、全体を小さくしてやり直す
 */
export function vialSolids(
  startWords: string[],
  words: string[],
  attrs: AttrsOf,
  shape: VesselShape,
  tuning: Pick<VialTuning, 'fill' | 'startSize' | 'wordSize'>,
  chroma: number,
  threshold: number,
): VialSolid[] {
  const items = [...startWords.map((w) => ({ word: w, start: true })), ...words.filter((w) => !startWords.includes(w)).map((w) => ({ word: w, start: false }))]
  const top = shape.liquidBottom + tuning.fill * (shape.liquidTop - shape.liquidBottom)
  const maxW = Math.max(...shape.inner.map((p) => p.x)) - Math.min(...shape.inner.map((p) => p.x))
  const build = (scale: number): { out: VialSolid[]; fits: boolean } => {
    const out: VialSolid[] = []
    let rowBottom = shape.liquidBottom + 0.02
    let row: { item: (typeof items)[number]; size: number }[] = []
    const flush = () => {
      if (row.length === 0) return
      const h = Math.max(...row.map((r) => r.size)) * 1.1
      const y = rowBottom + h / 2
      const span = innerSpan(shape.inner, y) ?? { l: -maxW / 2, r: maxW / 2 }
      const gap = 0.012
      const total = row.reduce((s, r) => s + r.size, 0) + gap * (row.length - 1)
      let x = (span.l + span.r) / 2 - total / 2
      for (const { item, size } of row) {
        const kind = solidKind(item.word, item.start, attrs, threshold)
        out.push({
          word: item.word,
          kind,
          start: item.start,
          x: x + size / 2,
          y,
          size,
          color: attrRgb(attrs[item.word], chroma) ?? NEUTRAL_SOLID,
          phase: hash01(item.word) * Math.PI * 2,
        })
        x += size + gap
      }
      rowBottom += h
      row = []
    }
    for (const item of items) {
      const kind = solidKind(item.word, item.start, attrs, threshold)
      const base = item.start ? tuning.startSize : tuning.wordSize
      const size = base * SIZE_REF * scale * (kind === 'star' ? START_SCALE_STAR : 1)
      const y = rowBottom + Math.max(size, ...row.map((r) => r.size)) * 0.55
      const span = innerSpan(shape.inner, y) ?? { l: -maxW / 2, r: maxW / 2 }
      const width = row.reduce((s, r) => s + r.size + 0.012, 0) + size
      if (row.length > 0 && width > span.r - span.l) flush()
      row.push({ item, size })
    }
    flush()
    const last = out.length ? Math.max(...out.map((s) => s.y + s.size / 2)) : 0
    return { out, fits: last <= top + 1e-6 }
  }
  let scale = 1
  let result = build(scale)
  for (let i = 0; i < 12 && !result.fits; i++) {
    scale *= 0.88
    result = build(scale)
  }
  return result.out
}

// ---- 文章のコピー ----

/** 「文章をコピー」の文章。メモが空なら、メモの行は省く */
export function exportText(startWords: string[], words: string[], memo: string, createdAt: string): string {
  const lines = [`始まりの言葉: ${startWords.join('・')}`, `残した言葉: ${words.join('・')}`]
  if (memo.trim() !== '') lines.push('メモ:', memo)
  lines.push(`${createdAt.slice(0, 10)} ${createdAt.slice(11, 16)}`)
  return lines.join('\n')
}

/** 書き出す PNG のファイル名（完成した日時から） */
export const exportFileName = (createdAt: string): string =>
  `idea-${createdAt.slice(0, 10).replaceAll('-', '')}-${createdAt.slice(11, 16).replace(':', '')}.png`

// ---- 描画への入力 ----

/** 小瓶を描くための入力（gl/vial.ts の VialView.setVial に渡す） */
export type VialInput = {
  vessel: Vessel
  layers: VialLayer[]
  solids: VialSolid[]
  fill: number // 液面の高さ（瓶の中の割合）
  blur: number // 層の境目のぼかし
  flask?: boolean // 注ぐ演出の、上のフラスコも作る
}

/** 瓶の形・始まりの言葉・残した語・属性から、小瓶の入力を作る */
export function buildVialInput(
  vessel: Vessel,
  startWords: string[],
  words: string[],
  attrs: AttrsOf,
  tuning: VialTuning,
  chroma: number,
  threshold: number,
  flask = false,
): VialInput {
  const shape = vesselShape(vessel)
  return {
    vessel,
    layers: vialLayers(words, attrs, chroma),
    solids: vialSolids(startWords, words, attrs, shape, tuning, chroma, threshold),
    fill: tuning.fill,
    blur: tuning.blur,
    flask,
  }
}
