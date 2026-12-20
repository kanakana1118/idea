// 小瓶の計算（016）。純粋な関数だけ（状態も DOM も WebGL も触らない。入力が同じなら、いつも同じ答え）。
// 液体の層（色でまとめる）と、粒（選んだ順に下から。最初の語だけカテゴリの形）を決め、2.5D の面（facets.ts）の描画の部品にする。
// 描くのは gl/vial.ts。密閉の演出の時間割（sealFrame）もここ。
import type { WordAttrs } from './api'
import { attrRgb, type AttrTuning, type Rgb } from './attrColor'
import { bottleShape, decoShape, type Bottle, BOTTLES } from './bottles'
import { elementOf, unit, type EffectTuning } from './effects'
import { EASE } from './motion'
import {
  applyAffine,
  bounds,
  fanFaces,
  mix,
  rect,
  regularPolygon,
  rgba,
  roundedOutline,
  strokePolys,
  toneColor,
  WHITE,
  BLACK,
  widthAt,
  type Affine,
  type Poly,
  type Pt,
  type Tone,
} from './facets'
import { FIGURE_OF, figureShape, type FigureId } from './figures'
import { settle, type SettleBody } from './settle'

export { BOTTLES, BOTTLE_LABEL, DEFAULT_BOTTLE, isBottle, type Bottle } from './bottles'

/** 小瓶の調整できる数（tuning.json の vial。範囲と意味は tuning.ts の TUNING_FIELDS） */
export type VialTuning = {
  blendSteps: number // 液体の層の境目の中間色の段数
  pieceScale: number // 粒の大きさ
  pieceLighten: number // 粒の色を白へ寄せる割合
  facetShade: number // 面の明暗の差
  sealMs: number // 密閉の演出の長さ
}

/** 残した語（選んだ順）と、その属性 */
export type VialItem = { word: string; attrs: WordAttrs | null }

/** 残した語を、選んだ順に VialItem にする（属性が無い語は null） */
export function keptItems(words: string[], attrs: Record<string, WordAttrs | undefined>): VialItem[] {
  return words.map((word) => ({ word, attrs: attrs[word] ?? null }))
}

// ---- 場面（何がどこにあるか） ----

export type Layer = { rgb: Rgb; count: number }
export type Piece = {
  word: string
  kind: 'gem' | 'figure'
  sides: number // 宝石の角の数（kind が gem のとき）
  figure: FigureId | null
  x: number
  y: number // 落ち着いた位置（瓶の単位の座標）
  r: number // 大きさ（半径）
  rotation: number
  back: boolean // 奥の粒は、少し小さく・暗く、先に描く
  rgb: Rgb
}
export type VialScene = { bottle: Bottle; layers: Layer[]; pieces: Piece[]; settled?: boolean } // settled: 粒を積んだ（lumen の D6。落ちるとき、口を通ってから横へ広がる）

const NEUTRAL_LIGHTNESS = 5 // 属性が無い語の層の明るさ
const FIGURE_SCALE = 1.7 // 最初の語の形は、「大」の粒の何倍か
const SIZE_OF: Record<string, number> = { もの: 0.19, 生物: 0.19, 人: 0.19, 場所: 0.19, 行動: 0.15, 現象: 0.15, 性質: 0.11, 概念: 0.11, 時間: 0.11 }
const SIZE_DEFAULT = 0.15
const ROTATION_OF: Record<string, number> = { 春: 0, 夏: (15 * Math.PI) / 180, 秋: Math.PI, 冬: Math.PI / 2 }

const neutralRgb = (chroma: number, lightness = NEUTRAL_LIGHTNESS): Rgb =>
  attrRgb({ hue: '無彩色', saturation: 0, lightness }, chroma) ?? { r: 0.5, g: 0.5, b: 0.5 }

/** 液体の層: 色相＋明度が同じ語を1つにまとめ、語数の多い順（同じ数は先に選んだ順）に。属性の無い語は、中立（無彩色）の層 */
export function liquidLayers(items: VialItem[], chroma: number): Layer[] {
  const groups = new Map<string, { count: number; first: number; hue: string | null; lightness: number | null; saturation: number[] }>()
  items.forEach((item, i) => {
    const a = item.attrs
    const colored = a !== null && a.hue !== null && a.lightness !== null && attrRgb(a, chroma) !== null
    const key = colored ? `${a.hue}|${a.lightness}` : 'none'
    const g = groups.get(key) ?? { count: 0, first: i, hue: colored ? a.hue : null, lightness: colored ? a.lightness : null, saturation: [] }
    g.count += 1
    if (colored) g.saturation.push(a.saturation ?? 5)
    groups.set(key, g)
  })
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .map((g) => {
      if (g.hue === null || g.lightness === null) return { rgb: neutralRgb(chroma), count: g.count }
      const saturation = g.saturation.reduce((s, v) => s + v, 0) / g.saturation.length
      const rgb = attrRgb({ hue: g.hue, saturation, lightness: g.lightness }, chroma) ?? neutralRgb(chroma)
      return { rgb, count: g.count }
    })
}

/** 宝石の形（4元素。015 の elementOf）: 火＝三角形・風＝菱形・水＝六角形・土＝正方形・元素なし＝五角形 */
function gemSides(attrs: WordAttrs | null, threshold: number): { sides: number; base: number } {
  const el = elementOf(attrs ?? undefined, threshold)
  switch (el?.element) {
    case 'fire':
      return { sides: 3, base: 0 }
    case 'air':
      return { sides: 4, base: 0 } // 頂点が真上＝菱形
    case 'water':
      return { sides: 6, base: 0 }
    case 'earth':
      return { sides: 4, base: Math.PI / 4 } // 正方形
    default:
      return { sides: 5, base: 0 }
  }
}

/** 積む置き方の指定（lumen の D6）。pieceScale は、描くときに粒の半径に掛かる数（tuning.vial.pieceScale）。report には、決まった「試す順」の番号が渡る */
export type StackOpts = { pieceScale: number; report?: (tried: number) => void }

/** 積むときの「試す順」（最初に全部の粒が置けた所で決める）。大きさは、全部の粒に同じ割合で掛ける。ceiling が true なら液面より下に収める */
export const SETTLE_TRIES: { below: boolean; scale: number }[] = [
  { below: true, scale: 1 },
  { below: true, scale: 0.92 },
  { below: true, scale: 0.85 },
  { below: true, scale: 0.78 },
  { below: true, scale: 0.72 },
  { below: false, scale: 0.72 },
  { below: false, scale: 0.64 },
  { below: false, scale: 0.56 },
  { below: false, scale: 0.48 },
  { below: false, scale: 0.4 },
  { below: false, scale: 0.33 },
]
const SETTLE_MARGIN = 0.025 // 粒の形の点と、瓶の内側の壁との間
const SETTLE_DEPTH_OVERLAP = 0.15 // 奥と手前の粒が、重なってよい割合

/** 最初の語のカテゴリの形（描くときと、壁の判定で同じ形を使う） */
const pieceFigure = (p: Pick<Piece, 'figure' | 'word'>) => (p.figure === null ? null : figureShape(p.figure, (i) => unit(p.word, 10 + i)))

/** 粒の描く半径（pieceScale と奥の粒の小ささを掛けたもの。composeVial と同じ） */
const drawRadius = (p: Pick<Piece, 'r' | 'back'>, pieceScale: number) => p.r * pieceScale * (p.back ? 0.85 : 1)

const SETTLE_STEP = 0.05 // 壁の判定で、粒の輪郭の点を、これより粗くしない（壁の凹んだ角が辺に食い込むのを見逃さないため）

/** 点の並び（closed なら最後から最初へも）を、点の間が SETTLE_STEP 以下になるように細かくする */
function densify(line: Pt[], closed: boolean): Pt[] {
  const out: Pt[] = []
  const n = line.length
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = line[i]
    const b = line[(i + 1) % n]
    const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / SETTLE_STEP))
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k])
  }
  if (!closed && n > 0) out.push(line[n - 1])
  return out
}

/** 積む計算に渡す粒の形。大きさ scale を全部の粒に掛ける */
function settleBody(p: Piece, pieceScale: number, scale: number): SettleBody {
  const r = drawRadius(p, pieceScale) * scale
  const fig = p.kind === 'figure' ? pieceFigure(p) : null
  if (fig) {
    // カテゴリの形: 全部の面と線の点（辺の途中も）。間合いは、形の中心からの最大の距離 × 0.8
    const pts: Pt[] = []
    let far = 0
    const lines: { pts: Pt[]; closed: boolean }[] = [...fig.parts.map((part) => ({ pts: part.pts, closed: true })), ...fig.lines.map((l) => ({ pts: l, closed: false }))]
    for (const line of lines) {
      for (const [x, y] of line.pts) far = Math.max(far, Math.hypot(x, y))
      for (const [x, y] of densify(line.pts.map(([x, y]) => [x * r, y * r] as const), line.closed)) pts.push([x, y])
    }
    // 形そのもの（ほかの粒との間合いは、円ではなく形までの距離で見る）。r は予備（相手も形のとき）
    const solid = { polys: fig.parts.map((part) => part.pts.map(([x, y]) => [x * r, y * r] as const)), lines: fig.lines.map((l) => l.map(([x, y]) => [x * r, y * r] as const)) }
    return { pts, r: far * r * 0.8, back: p.back, pick: unit(p.word, 4), solid }
  }
  // 宝石: 頂点と辺の途中。間合いは、外接円と内接円の間
  return { pts: densify(regularPolygon(p.sides, r, p.rotation), true), r: (r * (1 + Math.cos(Math.PI / p.sides))) / 2, back: p.back, pick: unit(p.word, 4) }
}

/** 粒を、瓶に落として積む。決まった大きさと位置を入れた粒を返す（粒の順・形・色は base のまま） */
function stackPieces(base: Piece[], bottle: Bottle, pieceScale: number, report?: (tried: number) => void): Piece[] {
  const shape = bottleShape(bottle)
  const opts = (below: boolean) => ({ ceiling: below ? shape.liquid.top : null, margin: SETTLE_MARGIN, depthOverlap: SETTLE_DEPTH_OVERLAP })
  let placed: ReturnType<typeof settle> = []
  let tried = 0
  for (; tried < SETTLE_TRIES.length; tried++) {
    const t = SETTLE_TRIES[tried]
    placed = settle(shape.inner, base.map((p) => settleBody(p, pieceScale, t.scale)), opts(t.below))
    if (placed.every((c) => c !== null)) break
  }
  const last = SETTLE_TRIES[Math.min(tried, SETTLE_TRIES.length - 1)]
  report?.(tried)
  return base.map((p, i) => {
    let at = placed[i] ?? null
    // それでも置けない粒: ほかの粒との重なりを許して、瓶の中のいちばん低い所へ。それも無理なら、今までの位置
    if (at === null) at = settle(shape.inner, [settleBody(p, pieceScale, last.scale)], opts(false))[0]
    return at === null ? { ...p, r: p.r * last.scale } : { ...p, x: at[0], y: at[1], r: p.r * last.scale }
  })
}

const STACK_CACHE_MAX = 300
const stackCache = new Map<string, Piece[]>() // 積んだ答え。数が増えすぎたら、古いものから捨てる

/** 覚えた答えを全部捨てる（時間を測るとき・テスト用） */
export const clearStackCache = () => stackCache.clear()

/**
 * 粒を置く。stack が無いときは、高さは選んだ順（1つ目が一番下。最初の語は2段分）・横は語から決まる乱数（今までの置き方）。
 * stack があるときは、選んだ順に1つずつ瓶に落として積む（1つ目がいちばん下。settle.ts）。同じ入力なら、いつも同じ並び
 */
export function placePieces(items: VialItem[], bottle: Bottle, chroma: number, lighten: number, effect: Pick<EffectTuning, 'threshold'>, stack?: StackOpts): Piece[] {
  if (stack) {
    const key = JSON.stringify([bottle, chroma, lighten, effect.threshold, stack.pieceScale, items])
    const hit = stack.report ? undefined : stackCache.get(key)
    if (hit) return hit
    const out = stackPieces(placePieces(items, bottle, chroma, lighten, effect), bottle, stack.pieceScale, stack.report)
    if (!stack.report) {
      if (stackCache.size >= STACK_CACHE_MAX) stackCache.delete(stackCache.keys().next().value as string)
      stackCache.set(key, out)
    }
    return out
  }
  const shape = bottleShape(bottle)
  const { bottom, top } = shape.liquid
  const slots = items.length > 0 ? items.length + 1 : 0 // 最初の語は2段分
  const slotH = Math.min(0.3, (0.8 * (bottom - top)) / Math.max(1, slots))
  let slot = 0
  return items.map((item, i) => {
    const a = item.attrs
    const first = i === 0
    const used = first ? 2 : 1
    const centerSlot = slot + used / 2
    slot += used
    const y = bottom - 0.05 - centerSlot * slotH
    const category = a?.category ?? null
    const base = attrRgb(a ?? undefined, chroma) ?? neutralRgb(chroma, 6)
    const figure = first && category !== null ? (FIGURE_OF[category] ?? null) : null
    const gem = gemSides(a, effect.threshold)
    const seasonRot = a?.season !== null && a?.season !== undefined ? ROTATION_OF[a.season] : undefined
    const r = (SIZE_OF[category ?? ''] ?? SIZE_DEFAULT) * (first ? FIGURE_SCALE : 1)
    const rotation = gem.base + (seasonRot ?? unit(item.word, 3) * Math.PI * 2)
    // 横の位置: その高さの内側の幅に収める
    let lo = Infinity
    let hi = -Infinity
    for (const poly of shape.inner) {
      const w = widthAt(poly, y)
      if (w) {
        lo = Math.min(lo, w[0])
        hi = Math.max(hi, w[1])
      }
    }
    const room = hi - lo - 2 * r
    const x = Number.isFinite(lo) && room > 0 ? lo + r + unit(item.word, 1) * room : (shape.bands[0] + shape.bands[1]) / 2
    return {
      word: item.word,
      kind: figure !== null ? 'figure' : 'gem',
      sides: gem.sides,
      figure,
      x,
      y,
      r,
      rotation,
      back: !first && unit(item.word, 2) < 0.45,
      rgb: mix(base, WHITE, lighten),
    } satisfies Piece
  })
}

/** 小瓶の場面を作る。settle が true なら、粒を積む（lumen の D6）。classic と、つまみが 0 のときは false（今までの置き方） */
export function vialScene(items: VialItem[], bottle: Bottle, tuning: { attr: AttrTuning; effect: EffectTuning; vial: VialTuning }, settle = false): VialScene {
  const stack = settle ? { pieceScale: tuning.vial.pieceScale } : undefined
  return {
    bottle,
    layers: liquidLayers(items, tuning.attr.chroma),
    pieces: placePieces(items, bottle, tuning.attr.chroma, tuning.vial.pieceLighten, tuning.effect, stack),
    ...(settle ? { settled: true } : {}),
  }
}

/** 14種類から、重ならない3つ（rand は 0〜1 の数を返す関数） */
export function drawBottles(rand: () => number, count = 3): Bottle[] {
  const pool = [...BOTTLES]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, count)
}

// ---- 描く部品（瓶の単位の座標。gl/vial.ts が三角形にして描く） ----

export type VialColors = { text: Rgb; red: Rgb; bg: Rgb }
/** 描く向きのつけ方: fill（液体の量 0〜1）・cork（栓の外れ具合 1＝外れている）・decoAlpha（赤い飾り）・pieces（落ちている粒。無ければ落ち着いた位置）・alpha（全体の濃さ） */
export type VialPose = {
  fill: number
  cork: number
  decoAlpha: number
  pieces?: ({ drop: number; rounding: number } | undefined)[]
  alpha?: number
  noCork?: boolean // 栓も赤い飾りも描かない（注ぐフラスコ）
}
export const RESTING: VialPose = { fill: 1, cork: 0, decoAlpha: 1 }

/** gl/vial.ts に渡す形。outer と inner は、重ねて切り抜く形（stencil）。glass は outer の中、contents は inner の中にだけ描く。lines は切り抜きなし */
export type DrawList = { outer: Pt[][]; glass: Poly[]; inner: Pt[][]; contents: Poly[]; lines: Poly[] }

const lineWidth = (px: number) => Math.max(1.1, px * 0.022) // 線の太さ（px）
const centroid = (pts: Pt[]): Pt => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]
const shift = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy] as const)

/** 液体の高さの区切り（上から下。ya < yb）と色 */
type Band = { ya: number; yb: number; rgb: Rgb }

function liquidBands(layers: Layer[], bottom: number, top: number, surface: number, blendSteps: number): Band[] {
  const total = layers.reduce((s, l) => s + l.count, 0)
  if (total === 0) return []
  const H = bottom - top
  const n = Math.max(0, Math.round(blendSteps))
  const bh = 0.035 * H
  const out: Band[] = []
  let c = 0
  layers.forEach((layer, k) => {
    const c0 = c
    c += layer.count / total
    let yb = bottom - c0 * H
    let ya = bottom - c * H
    if (k === 0) yb = bottom + 0.2 // 底はガラスの外まで（切り抜かれる）
    if (k > 0) yb += (n * bh) / 2 // 下の層との境目の、中間色の分を空ける
    if (k < layers.length - 1) ya += (n * bh) / 2
    if (k === layers.length - 1) ya = top - 0.3
    out.push({ ya, yb, rgb: layer.rgb })
    if (k < layers.length - 1) {
      const next = layers[k + 1].rgb
      const boundary = bottom - c * H
      for (let i = 0; i < n; i++) {
        out.push({
          ya: boundary + (n * bh) / 2 - (i + 1) * bh,
          yb: boundary + (n * bh) / 2 - i * bh,
          rgb: mix(layer.rgb, next, (i + 1) / (n + 1)),
        })
      }
    }
  })
  return out
    .map((b) => ({ ...b, ya: Math.max(b.ya, surface) }))
    .filter((b) => b.ya < b.yb - 1e-6)
}

/**
 * 液体の色で灯るときの色（lumen の D2・D5）。いちばん下の層（語数が最も多い）の色。層が無い・属性の無い語の層（無彩色）なら、淡い白
 */
export function glowRgb(items: VialItem[], chroma: number): Rgb {
  const layers = liquidLayers(items, chroma)
  const neutral = neutralRgb(chroma)
  const first = layers[0]
  if (!first || (first.rgb.r === neutral.r && first.rgb.g === neutral.g && first.rgb.b === neutral.b)) return { r: 0.92, g: 0.92, b: 0.94 }
  return first.rgb
}

const GLOSS_FROM = 0.12 // 照りの、胴の高さのどこから
const GLOSS_TO = 0.62 // どこまで（上から）
const GLOSS_GAP = 0.06 // 内側の幅の、壁から何割内側か
const GLOSS_W = 0.05 // 照りの幅（内側の幅の何割か）
const GLOSS_STEPS = 6

/**
 * 照り（lumen の D1）: 内側の左の壁に沿った、細い平行四辺形。胴（液体の底〜いっぱいの液面）の上から 12%〜62% の高さ。
 * 壁の位置は widthAt で測るので、斜めの壁・曲がった壁にも沿う。ぼかさない。作れなければ null
 */
export function glossPoly(inner: Pt[][], liquid: { bottom: number; top: number }, px: number): Pt[] | null {
  const H = liquid.bottom - liquid.top
  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i <= GLOSS_STEPS; i++) {
    const y = liquid.top + (GLOSS_FROM + ((GLOSS_TO - GLOSS_FROM) * i) / GLOSS_STEPS) * H
    let lo = Infinity
    let hi = -Infinity
    for (const poly of inner) {
      const w = widthAt(poly, y)
      if (w) {
        lo = Math.min(lo, w[0])
        hi = Math.max(hi, w[1])
      }
    }
    if (!(hi > lo)) continue
    const room = hi - lo
    const xa = lo + GLOSS_GAP * room
    left.push([xa, y])
    right.push([xa + Math.max(GLOSS_W * room, 2.2 / px), y])
  }
  return left.length >= 2 ? [...left, ...right.reverse()] : null
}

/**
 * 小瓶を描く部品にする。px は、1単位が何 px か（線の太さを決める）。
 * gloss は lumen の照りの濃さ（0 または省くと、照りも液面の線も出さない＝今の絵のまま）
 */
export function composeVial(scene: VialScene, pose: VialPose, colors: VialColors, tuning: Pick<VialTuning, 'blendSteps' | 'facetShade' | 'pieceScale'>, px: number, gloss = 0): DrawList {
  const shape = bottleShape(scene.bottle)
  const alpha = pose.alpha ?? 1
  const w = lineWidth(px) / px // 単位に直した線の太さ
  const shade = tuning.facetShade
  const [bx0, by0, bx1, by1] = bounds(shape.outer)
  const textRgb = colors.text
  const line = (a: number) => rgba(textRgb, a * alpha)
  const list: DrawList = { outer: shape.outer, glass: [], inner: shape.inner, contents: [], lines: [] }

  // ガラス: 縦の帯（左＝明るい・中・右＝暗い＝何も重ねない）を、ごく薄く重ねる
  const [g0, g1] = shape.bands
  list.glass.push(
    { pts: rect(bx0 - 0.1, by0 - 0.1, g0, by1 + 0.1), color: rgba(textRgb, 0.1 * alpha), convex: true },
    { pts: rect(g0, by0 - 0.1, g1, by1 + 0.1), color: rgba(textRgb, 0.04 * alpha), convex: true },
  )

  // 液体: 層の帯 ×（左・中・右の3段の濃さ）。液面のすぐ下に、明るい細い帯
  const { bottom, top } = shape.liquid
  const fill = Math.min(1, Math.max(0, pose.fill))
  const surface = bottom - fill * (bottom - top)
  const bands = fill > 0.001 ? liquidBands(scene.layers, bottom, top, surface, tuning.blendSteps) : []
  const cuts: [number, number, Tone][] = [[bx0 - 0.1, g0, 1], [g0, g1, 0], [g1, bx1 + 0.1, -1]]
  for (const b of bands) {
    for (const [xa, xb, tone] of cuts) {
      list.contents.push({ pts: rect(xa, b.ya, xb, b.yb), color: rgba(toneColor(b.rgb, tone, shade), alpha), convex: true })
    }
  }
  if (bands.length > 0) {
    const topRgb = bands[bands.length - 1].rgb
    list.contents.push({ pts: rect(bx0 - 0.1, surface, bx1 + 0.1, surface + 0.045), color: rgba(mix(topRgb, WHITE, 0.45), alpha), convex: true })
    // lumen（D1）: 液面の 1px の線（液体の色を白へ寄せた色）
    if (gloss > 0) {
      list.contents.push({ pts: rect(bx0 - 0.1, surface, bx1 + 0.1, surface + 1 / px), color: rgba(mix(topRgb, WHITE, 0.78), Math.min(1, gloss * 1.6) * alpha), convex: true })
    }
  }

  // 粒: 奥のものを先に。落ちている粒は、上から。丸 → 角は rounding（1＝丸い・0＝鋭い）
  const startY = shape.mouth[1] - 0.5
  const order = scene.pieces.map((p, i) => ({ p, i })).sort((a, b) => Number(b.p.back) - Number(a.p.back) || a.i - b.i)
  for (const { p, i } of order) {
    const state = pose.pieces?.[i]
    const drop = state?.drop ?? 0
    const rounding = state?.rounding ?? 0
    const y = p.y - drop * (p.y - startY)
    // 積んだ粒（lumen の D6）は、瓶の口を通って首を抜けてから、落ち着く位置へ横に寄る（レトルトは今までどおり）
    let x = p.x
    if (scene.settled && scene.bottle !== 'retort' && drop > 0) {
      const y0 = shape.mouth[1] + 0.25
      const t = p.y > y0 + 1e-6 ? Math.min(1, Math.max(0, (y - y0) / (p.y - y0))) : 1
      x = shape.mouth[0] + (p.x - shape.mouth[0]) * (t * t * (3 - 2 * t))
    }
    const r = drawRadius(p, tuning.pieceScale)
    const base = p.back ? mix(p.rgb, BLACK, 0.25) : p.rgb
    pushPiece(list, p, { x, y }, r, base, rounding, shade, line, w, alpha)
  }

  // lumen（D1）: ガラスの照り。粒の上に重ねる（瓶の内側に切り抜かれる）
  if (gloss > 0) {
    const g = glossPoly(shape.inner, shape.liquid, px)
    if (g) {
      // 明るい面にしたいので、文字の色が暗い（純化の紙の地）ときは白にする
      const lum = 0.299 * textRgb.r + 0.587 * textRgb.g + 0.114 * textRgb.b
      list.contents.push({ pts: g, color: rgba(lum > 0.5 ? textRgb : WHITE, 0.55 * gloss * alpha) })
    }
  }

  // 瓶: 外の線・内側の線（ガラスの厚み）・折れ目・栓・赤い飾り
  for (const poly of shape.outer) list.lines.push(...strokePolys(poly, w * 1.4, line(0.9), true))
  for (const poly of shape.inner) list.lines.push(...strokePolys(poly, w * 0.7, line(0.22), true))
  for (const f of shape.folds) list.lines.push(...strokePolys(f, w * 0.8, line(0.35)))
  const lift = pose.cork
  const cork = shift(shape.cork, shape.corkLift[0] * lift, shape.corkLift[1] * lift)
  const corkRgb = mix(textRgb, colors.bg, 0.55)
  if (!pose.noCork) {
    for (const f of fanFaces(cork, centroid(cork))) {
      list.lines.push({ pts: f.pts.slice(), color: rgba(toneColor(corkRgb, f.tone, shade), alpha), convex: true })
    }
    list.lines.push(...strokePolys(cork, w * 1.2, line(0.9), true))
  }
  const decoAlpha = pose.noCork ? 0 : pose.decoAlpha * alpha
  if (decoAlpha > 0.001) {
    const deco = decoShape(shape.deco)
    for (const part of deco.parts) {
      if (part.shaded) {
        for (const f of fanFaces(part.pts, centroid(part.pts))) {
          list.lines.push({ pts: f.pts.slice(), color: rgba(toneColor(colors.red, f.tone, shade * 1.4), decoAlpha), convex: true })
        }
      } else {
        list.lines.push({ pts: part.pts, color: rgba(toneColor(colors.red, part.tone, shade * 1.4), decoAlpha), convex: part.pts.length <= 4 })
      }
    }
    for (const l of deco.lines) list.lines.push(...strokePolys(l, w, rgba(toneColor(colors.red, -1, shade * 1.4), decoAlpha)))
  }
  return list
}

/** 1つの粒を list.contents に足す（宝石＝正多角形を扇形の面に分ける。最初の語＝カテゴリの形の面） */
function pushPiece(
  list: DrawList,
  p: Piece,
  at: { x: number; y: number },
  r: number,
  base: Rgb,
  rounding: number,
  shade: number,
  line: (a: number) => ReturnType<typeof rgba>,
  w: number,
  alpha: number,
): void {
  const faceColor = (tone: Tone) => rgba(toneColor(base, tone, shade * 1.5), alpha)
  if (p.kind === 'figure' && p.figure !== null) {
    const fig = pieceFigure(p) ?? { parts: [], lines: [] }
    const place = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [at.x + x * r, at.y + y * r] as const)
    for (const part of fig.parts) {
      const outline = place(part.pts.length >= 4 ? roundedOutline(part.pts, rounding, 3) : part.pts)
      if (part.shaded) {
        for (const f of fanFaces(outline, centroid(outline))) list.contents.push({ pts: f.pts.slice(), color: faceColor(f.tone), convex: true })
      } else {
        list.contents.push({ pts: outline, color: faceColor(part.tone) })
      }
      list.contents.push(...strokePolys(outline, w * 1.1, line(0.75), true))
    }
    for (const l of fig.lines) list.contents.push(...strokePolys(place(l), w * 0.9, line(0.6)))
    return
  }
  const original = regularPolygon(p.sides, r, p.rotation, at.x, at.y)
  const outline = roundedOutline(original, rounding, 4)
  const center: Pt = [at.x, at.y - 0.08 * r] // カットの中心は、少し上
  for (const f of fanFaces(outline, center)) list.contents.push({ pts: f.pts.slice(), color: faceColor(f.tone), convex: true })
  list.contents.push(...strokePolys(outline, w * 1.2, line(0.85), true))
  const cutAlpha = 0.55 * (1 - Math.min(1, Math.max(0, rounding)))
  if (cutAlpha > 0.01) {
    for (const v of original) list.contents.push(...strokePolys([center, v], w * 0.8, line(cutAlpha)))
  }
}

/** 描く部品を、画面の px に置く。scale は 1単位が何 px か。angle は pivot（単位の座標）のまわりの回転（ラジアン） */
export function placeDrawList(list: DrawList, t: { ox: number; oy: number; scale: number; angle?: number; pivot?: Pt }): DrawList {
  const pivot = t.pivot ?? [1, 1.5]
  const a: Affine = { angle: t.angle ?? 0, scale: 1, ox: 0, oy: 0, px: pivot[0], py: pivot[1] }
  const f = (p: Pt): Pt => {
    const q = a.angle === 0 ? p : applyAffine(p, a)
    return [q[0] * t.scale + t.ox, q[1] * t.scale + t.oy]
  }
  const poly = (q: Poly): Poly => ({ ...q, pts: q.pts.map(f) })
  return {
    outer: list.outer.map((pts) => pts.map(f)),
    glass: list.glass.map(poly),
    inner: list.inner.map((pts) => pts.map(f)),
    contents: list.contents.map(poly),
    lines: list.lines.map(poly),
  }
}

/** 傾ける瓶（注ぐフラスコ）を、画面の px に置く。殻（外形・内側・ガラス・線）は pivot のまわりに回すが、液体は回さない（水平のまま） */
export function placeTilted(list: DrawList, t: { ox: number; oy: number; scale: number; angle: number; pivot: Pt }): DrawList {
  const rotated = placeDrawList(list, t)
  const upright = placeDrawList(list, { ox: t.ox, oy: t.oy, scale: t.scale, pivot: t.pivot })
  return { ...rotated, contents: upright.contents }
}

/** 注ぎの流れ（2段の濃さの細い縦の帯）。(x, y0) から (x, y1) へ、幅 width（px） */
export function streamPolys(x: number, y0: number, y1: number, width: number, rgb: Rgb, shade: number, alpha: number): Poly[] {
  if (y1 <= y0) return []
  const h = width / 2
  return [
    { pts: rect(x - h, y0, x, y1), color: rgba(toneColor(rgb, 1, shade * 1.5), alpha), convex: true },
    { pts: rect(x, y0, x + h, y1), color: rgba(toneColor(rgb, -1, shade * 1.5), alpha), convex: true },
  ]
}

/** 密閉の演出の置き場所（画面の大きさ w × h から）。瓶の幅 bottleW（高さは 1.5 倍）と左上、フラスコの大きさ・傾ける前と傾けたあとの中心 */
export type SealLayout = {
  bottle: { x: number; y: number; w: number }
  flask: { scale: number; pivot: Pt; start: Pt; end: Pt; angle: number }
}
export const FLASK_PIVOT: Pt = [1, 2.0] // フラスコの回す中心（丸い胴の真ん中）
export const FLASK_MOUTH: Pt = [1, 0.54]

export function sealLayout(size: { w: number; h: number }, bottle: Bottle): SealLayout {
  const bw = Math.max(80, Math.min((size.h * 0.5) / 1.5, size.w * 0.34))
  const bx = size.w / 2 - bw / 2
  const by = size.h * 0.62 - (bw * 1.5) / 2
  const pxB = bw / 2
  const mouth = bottleShape(bottle).mouth
  const target: Pt = [bx + mouth[0] * pxB, by + mouth[1] * pxB - bw * 0.55] // 傾けたフラスコの口が来る所
  const scale = pxB * 0.6
  const angle = (105 * Math.PI) / 180
  // 口は、中心から (0, -1.46) 単位。angle だけ回すと (1.46 sin, -1.46 cos)
  const mx = (FLASK_PIVOT[1] - FLASK_MOUTH[1]) * Math.sin(angle)
  const my = -(FLASK_PIVOT[1] - FLASK_MOUTH[1]) * Math.cos(angle)
  const end: Pt = [target[0] - mx * scale, target[1] - my * scale]
  const start: Pt = [Math.max(scale * 2, end[0] - bw * 1.2), end[1] - bw * 0.2]
  return { bottle: { x: bx, y: by, w: bw }, flask: { scale, pivot: FLASK_PIVOT, start, end, angle } }
}

// ---- 密閉の演出の時間割 ----

/** 各段の始まりと終わり（全体を 1 とする割合。sealMs＝3600ms のときの 0, 400, 900, 1900, 2400, 2900, 3400, 3600 ms） */
export const SEAL_AT = {
  enter: [0, 400 / 3600],
  tilt: [400 / 3600, 900 / 3600],
  pour: [900 / 3600, 1900 / 3600],
  drop: [1900 / 3600, 2400 / 3600],
  cork: [2400 / 3600, 2900 / 3600],
  red: [2900 / 3600, 3200 / 3600],
  leave: [3400 / 3600, 1],
} as const

const span = (t: number, [a, b]: readonly [number, number]) => Math.min(1, Math.max(0, (t - a) / (b - a)))

export type SealFrame = {
  enter: number // 重ねと瓶の入り方 0〜1
  tilt: number // フラスコの傾き 0〜1
  flaskAlpha: number // 注ぎ終わったフラスコが消える 1 → 0
  stream: number // 注ぎの流れ 0〜1（0 で出さない）
  fillFlask: number // フラスコの中身 1 → 0
  fillBottle: number // 瓶の中身 0 → 1
  pieces: { drop: number; rounding: number }[]
  cork: number // 栓の外れ具合 1 → 0
  decoAlpha: number
  leave: number // 重ねが消える 0〜1
  red: boolean // 画面を完成「赤」へ切り替える時刻を過ぎたか
  done: boolean
}

/** 時刻 t（0〜1）の密閉の演出。backs は、粒ごとの「奥か」（落ちる順は選んだ順。奥の粒は少し遅れる） */
export function sealFrame(t: number, backs: boolean[]): SealFrame {
  const pour = span(t, SEAL_AT.pour)
  const dropT = span(t, SEAL_AT.drop)
  const corkT = span(t, SEAL_AT.cork)
  const n = Math.max(1, backs.length)
  const roundingNow = 1 - EASE.emphasized(corkT)
  return {
    enter: EASE.decelerate(span(t, SEAL_AT.enter)),
    tilt: EASE.emphasized(span(t, SEAL_AT.tilt)),
    flaskAlpha: 1 - span(t, [SEAL_AT.pour[1], SEAL_AT.pour[1] + 0.06]),
    stream: t >= SEAL_AT.pour[0] && t < SEAL_AT.pour[1] ? 1 : 0,
    fillFlask: 1 - EASE.standard(pour),
    fillBottle: EASE.standard(pour),
    pieces: backs.map((back, i) => {
      // 選んだ順に、少しずつずらして落とす。奥の粒は、さらに遅れる
      const delay = (i / n) * 0.5 + (back ? 0.12 : 0)
      const local = Math.min(1, Math.max(0, (dropT - delay) / (1 - 0.62)))
      return { drop: 1 - EASE.decelerate(local), rounding: roundingNow }
    }),
    cork: 1 - EASE.emphasized(corkT),
    decoAlpha: span(t, SEAL_AT.red),
    leave: EASE.accelerate(span(t, SEAL_AT.leave)),
    red: t >= SEAL_AT.red[0],
    done: t >= 1,
  }
}
