// 016 小瓶の計算。純粋な関数だけ（状態も DOM も触らない。入力が同じなら、いつも同じ答え）。
// 小瓶 ＝ 瓶の形（3つ）＋ 残した語の色のグラデーション層 ＋ 角ばった立体（内容物）＋ 赤の飾り。描くのは gl/vial.ts。
// 座標は「瓶の座標」: 角ばった瓶の幅が 1（x は −0.5〜0.5）、y は上向きで、瓶の底が 0。
import { formatDate, type Vessel, type WordAttrs } from './api'
import { attrRgb, type Rgb } from './attrColor'
import { elementOf, type Element } from './effects'

export type { Vessel }

/** 小瓶の調整できる数（tuning.json の vial。範囲と意味は tuning.ts の TUNING_FIELDS） */
export type VialTuning = {
  fill: number // 液面の高さ（瓶の中の割合）
  blur: number // 層の境目のぼかし
  startSize: number // 始まりの言葉の立体の大きさ（瓶の幅に対して）
  wordSize: number // 残した語の立体の大きさ
  spin: number // 回る速さ
  float: number // 漂う幅
  sealMs: number // 密閉の演出の長さ（ms）
}

export const VESSELS: Vessel[] = ['square', 'slim', 'round']
export const VESSEL_LABELS: Record<Vessel, string> = { square: '角ばった瓶', slim: '細長い瓶', round: '丸いフラスコ' }

export type Pt = { x: number; y: number }

// ---- 瓶の形 ----

export type VesselShape = {
  outline: Pt[] // 瓶の輪郭（閉じた多角形）
  inner: Pt[] // 中の空間（液を収める多角形。輪郭の少し内側）
  base: number // 中の空間の底の高さ
  bodyTop: number // 胴の上（肩の始まり）の高さ。液面は base〜bodyTop の割合で決める
  neckY: number // 首の始まりの高さ
  mouthY: number // 口（栓の下）の高さ
  mouthHalf: number // 口の幅の半分
  cap: Pt[][] // 栓（閉じた多角形。口の上に置いた位置）
  accent: Pt[][] // 赤の飾り（塗りつぶす多角形）
  accentLines: Pt[][] // 赤の飾りの紐（折れ線）
}

/** 円弧の点（中心・半径・角度は度、from → to を steps 等分） */
function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) })
  }
  return out
}

/** 首に結んだリボン（帯・左右の羽・2本の垂れ）。cy は結び目の高さ、half は首の幅の半分 */
function ribbon(cy: number, half: number): Pt[][] {
  const w = half + 0.08 // 羽の先
  const band = [
    { x: -half - 0.015, y: cy - 0.03 },
    { x: half + 0.015, y: cy - 0.03 },
    { x: half + 0.015, y: cy + 0.03 },
    { x: -half - 0.015, y: cy + 0.03 },
  ]
  const left = [
    { x: -0.02, y: cy },
    { x: -w, y: cy + 0.09 },
    { x: -w + 0.02, y: cy - 0.07 },
  ]
  const right = left.map((p) => ({ x: -p.x, y: p.y }))
  const tailL = [
    { x: -0.005, y: cy - 0.01 },
    { x: -0.035, y: cy - 0.02 },
    { x: -0.11, y: cy - 0.2 },
    { x: -0.07, y: cy - 0.21 },
  ]
  const tailR = tailL.map((p) => ({ x: -p.x, y: p.y })).reverse()
  return [band, left, right, tailL, tailR]
}

/** 瓶の形（輪郭・中の空間・栓・赤の飾り）。瓶の座標 */
export function vesselShape(vessel: Vessel): VesselShape {
  if (vessel === 'slim') {
    // 細長い瓶: 細い胴・なで肩・長い首・斜めの栓・リボン
    return {
      outline: [
        { x: -0.27, y: 0 },
        { x: 0.27, y: 0 },
        { x: 0.3, y: 0.04 },
        { x: 0.3, y: 1.22 },
        { x: 0.12, y: 1.44 },
        { x: 0.12, y: 1.7 },
        { x: -0.12, y: 1.7 },
        { x: -0.12, y: 1.44 },
        { x: -0.3, y: 1.22 },
        { x: -0.3, y: 0.04 },
      ],
      inner: [
        { x: -0.25, y: 0.035 },
        { x: 0.25, y: 0.035 },
        { x: 0.265, y: 0.06 },
        { x: 0.265, y: 1.2 },
        { x: 0.09, y: 1.42 },
        { x: 0.09, y: 1.7 },
        { x: -0.09, y: 1.7 },
        { x: -0.09, y: 1.42 },
        { x: -0.265, y: 1.2 },
        { x: -0.265, y: 0.06 },
      ],
      base: 0.035,
      bodyTop: 1.2,
      neckY: 1.44,
      mouthY: 1.7,
      mouthHalf: 0.12,
      cap: [
        [
          { x: -0.14, y: 1.66 },
          { x: 0.14, y: 1.66 },
          { x: 0.14, y: 1.84 },
          { x: -0.14, y: 1.92 },
        ],
      ],
      accent: ribbon(1.54, 0.12),
      accentLines: [],
    }
  }
  if (vessel === 'round') {
    // 丸いフラスコ: 丸い胴（円を多角形で近づける）・細い首・コルク・リボン
    const r = 0.5
    const neck = 0.12
    const join = (Math.acos(neck / r) * 180) / Math.PI // 首と円が交わる角度（度）
    const innerR = 0.46
    const innerNeck = 0.09
    const innerJoin = (Math.acos(innerNeck / innerR) * 180) / Math.PI
    return {
      outline: [
        { x: neck, y: 1.46 },
        ...arc(0, r, r, join, -180 - join, 30),
        { x: -neck, y: 1.46 },
      ],
      inner: [
        { x: innerNeck, y: 1.46 },
        ...arc(0, r, innerR, innerJoin, -180 - innerJoin, 30),
        { x: -innerNeck, y: 1.46 },
      ],
      base: r - innerR,
      bodyTop: r + innerR,
      neckY: r + Math.sqrt(r * r - neck * neck),
      mouthY: 1.46,
      mouthHalf: neck,
      cap: [
        [
          { x: -0.105, y: 1.4 },
          { x: 0.105, y: 1.4 },
          { x: 0.14, y: 1.58 },
          { x: -0.14, y: 1.58 },
        ],
      ],
      accent: ribbon(1.2, neck),
      accentLines: [],
    }
  }
  // 角ばった瓶: 四角い胴・角を落とした肩・短い首・角ばった栓・五角形のタグ
  return {
    outline: [
      { x: -0.45, y: 0 },
      { x: 0.45, y: 0 },
      { x: 0.5, y: 0.05 },
      { x: 0.5, y: 0.95 },
      { x: 0.2, y: 1.15 },
      { x: 0.2, y: 1.32 },
      { x: -0.2, y: 1.32 },
      { x: -0.2, y: 1.15 },
      { x: -0.5, y: 0.95 },
      { x: -0.5, y: 0.05 },
    ],
    inner: [
      { x: -0.43, y: 0.04 },
      { x: 0.43, y: 0.04 },
      { x: 0.46, y: 0.07 },
      { x: 0.46, y: 0.93 },
      { x: 0.165, y: 1.13 },
      { x: 0.165, y: 1.32 },
      { x: -0.165, y: 1.32 },
      { x: -0.165, y: 1.13 },
      { x: -0.46, y: 0.93 },
      { x: -0.46, y: 0.07 },
    ],
    base: 0.04,
    bodyTop: 0.93,
    neckY: 1.15,
    mouthY: 1.32,
    mouthHalf: 0.2,
    cap: [
      [
        { x: -0.24, y: 1.3 },
        { x: 0.24, y: 1.3 },
        { x: 0.24, y: 1.42 },
        { x: 0.17, y: 1.5 },
        { x: -0.17, y: 1.5 },
        { x: -0.24, y: 1.42 },
      ],
    ],
    accent: [
      [
        { x: 0.58, y: 1.02 },
        { x: 0.68, y: 0.95 },
        { x: 0.68, y: 0.78 },
        { x: 0.48, y: 0.78 },
        { x: 0.48, y: 0.95 },
      ],
    ],
    accentLines: [
      [
        { x: 0.2, y: 1.24 },
        { x: 0.58, y: 1.02 },
      ],
    ],
  }
}

// ---- 多角形 ----

/** 多角形を、高さ y0〜y1 の帯で切り出す（Sutherland–Hodgman。上下2本の水平線で順に切る）。空なら [] */
export function clipBand(polygon: Pt[], y0: number, y1: number): Pt[] {
  const clip = (pts: Pt[], inside: (p: Pt) => boolean, edge: number): Pt[] => {
    const out: Pt[] = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      const ia = inside(a)
      const ib = inside(b)
      if (ia) out.push(a)
      if (ia !== ib) {
        const t = (edge - a.y) / (b.y - a.y)
        out.push({ x: a.x + (b.x - a.x) * t, y: edge })
      }
    }
    return out
  }
  const lo = Math.min(y0, y1)
  const hi = Math.max(y0, y1)
  const below = clip(polygon, (p) => p.y >= lo, lo)
  if (below.length < 3) return []
  const band = clip(below, (p) => p.y <= hi, hi)
  return band.length < 3 ? [] : band
}

/** 多角形の面積（向きによらず正） */
export function polygonArea(polygon: Pt[]): number {
  let a = 0
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i]
    const q = polygon[(i + 1) % polygon.length]
    a += p.x * q.y - q.x * p.y
  }
  return Math.abs(a) / 2
}

/** 高さ y での、多角形の横幅の半分（中心からの左右の広がりの小さい方）。横切らなければ 0 */
export function halfWidthAt(polygon: Pt[], y: number): number {
  const xs: number[] = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x))
  }
  if (xs.length < 2) return 0
  return Math.max(0, Math.min(-Math.min(...xs), Math.max(...xs)))
}

/** 多角形の、下から面積の割合 fraction（0〜1）までの高さ（液面の高さを、残る量から決めるのに使う） */
export function levelForArea(polygon: Pt[], fraction: number): number {
  const ys = polygon.map((p) => p.y)
  let lo = Math.min(...ys)
  let hi = Math.max(...ys)
  const f = Math.min(1, Math.max(0, fraction))
  if (f <= 0) return lo
  if (f >= 1) return hi
  const total = polygonArea(polygon)
  const bottom = lo
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (polygonArea(clipBand(polygon, bottom, mid)) < total * f) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

// ---- 層（残した語の色のグラデーション） ----

/** 色のある語が1つも無いときの、中立の淡い液の色 */
export const NEUTRAL_LIQUID: Rgb = { r: 0.8, g: 0.8, b: 0.84 }
/** 属性の色が無い立体の、中立の明るい色 */
export const NEUTRAL_SOLID: Rgb = { r: 0.92, g: 0.91, b: 0.93 }

/** 層。from・to は液の高さの割合（0＝底・1＝液面）。hue は色相の名前（中立の層は null）、count はその色相の語の数 */
export type Layer = { color: Rgb; from: number; to: number; hue: string | null; count: number }

const DEFAULT_SATURATION = 5 // 彩度が無い語（attrColor.ts と同じ）

/**
 * グラデーション層。残した語のうち色のある語を色相でまとめ、語数の多い順に下から積む（同じ数なら、先に出てきた色相が下）。
 * 厚さは語数の割合、色はその色相の彩度・明度の平均。色のある語が無ければ、中立の淡い色を1層
 */
export function vialLayers(words: string[], attrsByWord: ReadonlyMap<string, WordAttrs | undefined>, chroma: number): Layer[] {
  const groups = new Map<string, { order: number; words: number; saturation: number; lightness: number }>()
  for (const w of words) {
    const a = attrsByWord.get(w)
    if (!a || attrRgb(a, chroma) === null || a.hue === null || a.lightness === null) continue
    const g = groups.get(a.hue) ?? { order: groups.size, words: 0, saturation: 0, lightness: 0 }
    g.words += 1
    g.saturation += a.saturation ?? DEFAULT_SATURATION
    g.lightness += a.lightness
    groups.set(a.hue, g)
  }
  if (groups.size === 0) return [{ color: NEUTRAL_LIQUID, from: 0, to: 1, hue: null, count: 0 }]
  const total = [...groups.values()].reduce((s, g) => s + g.words, 0)
  const sorted = [...groups].sort((a, b) => b[1].words - a[1].words || a[1].order - b[1].order)
  const layers: Layer[] = []
  let from = 0
  sorted.forEach(([hue, g], i) => {
    const to = i === sorted.length - 1 ? 1 : from + g.words / total
    const color = attrRgb({ hue, saturation: g.saturation / g.words, lightness: g.lightness / g.words }, chroma) ?? NEUTRAL_LIQUID
    layers.push({ color, from, to, hue, count: g.words })
    from = to
  })
  return layers
}

const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t })
const smooth = (t: number) => t * t * (3 - 2 * t)

/** 液の高さ u（0〜1）の色。となりの層との境目の前後を、blur（薄い方の層の厚さに対する割合）の幅でなめらかに混ぜる */
export function layerColorAt(layers: Layer[], u: number, blur: number): Rgb {
  if (layers.length === 0) return NEUTRAL_LIQUID
  const v = Math.min(1, Math.max(0, u))
  let k = layers.findIndex((l) => v <= l.to)
  if (k < 0) k = layers.length - 1
  let color = layers[k].color
  for (let i = 0; i < layers.length - 1; i++) {
    const lower = layers[i]
    const upper = layers[i + 1]
    const w = Math.max(0, blur) * Math.min(lower.to - lower.from, upper.to - upper.from)
    if (w <= 0) continue
    const d = v - lower.to
    if (Math.abs(d) < w / 2) {
      color = mixRgb(lower.color, upper.color, smooth(d / w + 0.5))
      break
    }
  }
  return color
}

// ---- 内容物（角ばった立体） ----

/** 始まりの言葉の形（カテゴリ。無ければ星）と、残した語の形（4元素のプラトン立体。元素なしは正十二面体） */
export type CategoryKind = 'person' | 'leaf' | 'bolt' | 'hourglass' | 'mountain' | 'arrow' | 'crystal' | 'prism' | 'nested' | 'star'
export type ElementKind = 'tetra' | 'octa' | 'icosa' | 'cube' | 'dodeca'
export type SolidKind = CategoryKind | ElementKind

export const CATEGORY_KIND: Record<string, CategoryKind> = {
  人: 'person',
  生物: 'leaf',
  現象: 'bolt',
  時間: 'hourglass',
  場所: 'mountain',
  行動: 'arrow',
  もの: 'crystal',
  性質: 'prism',
  概念: 'nested',
}
export const ELEMENT_KIND: Record<Element, ElementKind> = { fire: 'tetra', air: 'octa', water: 'icosa', earth: 'cube' }

/** 立体。x, y は中心（瓶の座標）、size はおおよその差し渡し。color は属性の色（無い語は null）。phase は回り・漂いのずれ（ラジアン） */
export type Solid = { word: string; kind: SolidKind; start: boolean; x: number; y: number; size: number; color: Rgb | null; phase: number }

export type SolidsInput = {
  startWords: string[]
  words: string[] // 残した語（最初にピックした順）
  attrsByWord: ReadonlyMap<string, WordAttrs | undefined>
  shape: VesselShape
  tuning: VialTuning
  chroma: number
  threshold: number // 元素とみなす熱冷・湿乾の大きさ（tuning.effect.threshold）
}

const GOLDEN = 2.399963 // 黄金角（ラジアン）。立体ごとの位相をばらけさせる

/**
 * 内容物。始まりの言葉＝カテゴリの形、残した語（始まりの言葉は除く）＝元素のプラトン立体。位置は入れた順:
 * 始まりの言葉が先で底の方に横に並び（入りきらなければ段を重ねる）、残した語はその上へ下から積む（左右は交互に少しずらす）
 */
export function vialSolids(input: SolidsInput): Solid[] {
  const { shape, tuning, attrsByWord } = input
  const starts = [...new Set(input.startWords)]
  const startSet = new Set(starts)
  const words = [...new Set(input.words)].filter((w) => !startSet.has(w))
  const out: Solid[] = []
  const gap = 0.02
  const bodyH = shape.bodyTop - shape.base
  const widthAt = (y: number) => 2 * halfWidthAt(shape.inner, Math.min(shape.bodyTop, Math.max(shape.base + 0.001, y)))

  // 始まりの言葉: 底から横に並べる。中の幅に入る数ずつ段にし、段が胴の4割を超えるなら小さくする
  let s = tuning.startSize
  const bottomW = widthAt(shape.base + s / 2) * 0.94
  let perRow = Math.max(1, Math.floor(bottomW / (s + gap)))
  let rows = Math.ceil(starts.length / perRow)
  while (starts.length > 0 && rows * (s + gap) > bodyH * 0.4 && s > 0.04) {
    s *= 0.9
    perRow = Math.max(1, Math.floor(bottomW / (s + gap)))
    rows = Math.ceil(starts.length / perRow)
  }
  starts.forEach((word, i) => {
    const row = Math.floor(i / perRow)
    const inRow = Math.min(perRow, starts.length - row * perRow)
    const col = i - row * perRow
    const y = shape.base + gap + s / 2 + row * (s + gap)
    const pitch = Math.min(s + gap, (widthAt(y) * 0.94) / inRow)
    const a = attrsByWord.get(word)
    out.push({
      word,
      kind: (a?.category && CATEGORY_KIND[a.category]) || 'star',
      start: true,
      x: (col - (inRow - 1) / 2) * pitch,
      y,
      size: s,
      color: attrRgb(a, input.chroma),
      phase: (out.length * GOLDEN) % (Math.PI * 2),
    })
  })

  // 残した語: 始まりの段の上から、胴の上（液面の少し上まで）へ、下から順に積む
  const w = tuning.wordSize
  const lowY = shape.base + gap + rows * (s + gap) + w / 2
  const highY = Math.max(lowY, Math.min(shape.bodyTop - w / 2, shape.base + bodyH * Math.min(1, tuning.fill + 0.2)))
  const step = words.length > 1 ? Math.min(w * 1.15, (highY - lowY) / (words.length - 1)) : 0
  words.forEach((word, i) => {
    const y = lowY + i * step
    const half = Math.max(0, widthAt(y) / 2 - w / 2)
    const side = i % 2 === 0 ? -1 : 1
    const a = attrsByWord.get(word)
    const el = elementOf(a, input.threshold)
    out.push({
      word,
      kind: el ? ELEMENT_KIND[el.element] : 'dodeca',
      start: false,
      x: side * Math.min(half, Math.max(w * 0.6, half * 0.45)),
      y,
      size: w,
      color: attrRgb(a, input.chroma),
      phase: (out.length * GOLDEN) % (Math.PI * 2),
    })
  })
  return out
}

// ---- 描く単位 ----

export type VialInput = {
  vessel: Vessel
  startWords: string[]
  words: string[]
  attrsByWord: ReadonlyMap<string, WordAttrs | undefined>
  tuning: VialTuning
  chroma: number
  threshold: number
}

/** 描く単位。liquidTop は液面の高さ（瓶の座標）。tuning は、描くときの数（回る速さ・漂う幅・ぼかし） */
export type VialScene = {
  vessel: Vessel
  shape: VesselShape
  layers: Layer[]
  solids: Solid[]
  liquidTop: number
  tuning: VialTuning
}

export function vialScene(input: VialInput): VialScene {
  const shape = vesselShape(input.vessel)
  return {
    vessel: input.vessel,
    shape,
    layers: vialLayers(input.words, input.attrsByWord, input.chroma),
    solids: vialSolids({ ...input, shape }),
    liquidTop: shape.base + (shape.bodyTop - shape.base) * input.tuning.fill,
    tuning: input.tuning,
  }
}

// ---- 密閉の演出 ----

/** 演出の段ごとの進み具合（0〜1）。capped は栓をした後、done は終わった後 */
export type SealFrame = {
  tilt: number // 上のフラスコが傾く
  pour: number // 注ぐ（小瓶の液面が上がる・フラスコの液が減る）
  drop: number // 立体が順に落ちて入る
  away: number // フラスコが去る
  cap: number // 栓が降りる
  accent: number // 赤の飾りが付く
  capped: boolean
  done: boolean
}

const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))

/** 経った時間（ms）から、演出の段ごとの進み具合。段の割合は、全体の長さ（sealMs）に対する割合で決まっている */
export function sealTimeline(elapsedMs: number, sealMs: number): SealFrame {
  const t = Math.max(0, elapsedMs) / Math.max(1, sealMs)
  return {
    tilt: smooth(span(t, 0, 0.15)),
    pour: span(t, 0.12, 0.6),
    drop: span(t, 0.18, 0.66),
    away: smooth(span(t, 0.6, 0.72)),
    cap: smooth(span(t, 0.66, 0.8)),
    accent: smooth(span(t, 0.8, 0.92)),
    capped: t >= 0.8,
    done: t >= 1,
  }
}

/** n 個の立体のうち i 番目の、落ちる進み具合（0＝まだ・1＝入った）。drop は sealTimeline の drop。順に少しずつ重ねて落とす */
export function solidDrop(drop: number, i: number, n: number): number {
  if (n <= 0) return 1
  const len = n === 1 ? 1 : 0.45
  const start = n === 1 ? 0 : (i / (n - 1)) * (1 - len)
  return span(drop, start, start + len)
}

// ---- 書き出し ----

/** コピーする文章（始まりの言葉・残した言葉・メモ（空なら行ごと省く）・日時） */
export function exportText(result: { words: string[]; memo: string; created_at: string }, startWords: string[]): string {
  const lines = [`始まりの言葉: ${startWords.join('・')}`, `残した言葉: ${result.words.join('・')}`]
  if (result.memo.trim() !== '') lines.push('メモ:', result.memo)
  lines.push(formatDate(result.created_at))
  return lines.join('\n')
}

/** PNG のファイル名（完成した日時）: idea-YYYYMMDD-HHMM.png */
export function pngName(createdAt: string): string {
  const d = createdAt.slice(0, 10).replace(/-/g, '')
  const t = createdAt.slice(11, 16).replace(':', '')
  return `idea-${d}-${t}.png`
}
