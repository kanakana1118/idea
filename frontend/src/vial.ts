// 016 小瓶と書き出しの計算。純粋な関数だけ（状態も DOM も Three.js も触らない）。
// 瓶の座標は中心 x = 0、y 上向き、幅およそ -0.5〜0.5、底 y = -0.62。
import { formatDate, type Vessel, type WordAttrs, type WorkResult } from './api'
import { HUE_ANGLE, attrRgb, lchToRgb, type Rgb } from './attrColor'
import { elementOf, type Element } from './effects'

export type { Vessel } from './api'

export const VESSELS: readonly Vessel[] = ['square', 'slim', 'round']
export const VESSEL_LABELS: Record<Vessel, string> = {
  square: '角ばった瓶',
  slim: '細長い瓶',
  round: '丸いフラスコ',
}

/** 小瓶の調整できる数（tuning.json の vial） */
export type VialTuning = {
  fill: number // 液面の高さ（瓶の中の割合）
  blur: number // 層の境目のぼかし（0〜1）
  startSize: number // 始まりの言葉の立体の大きさ（瓶の幅に対して）
  wordSize: number // 残した語の立体の大きさ
  spin: number // 回る速さ
  float: number // 漂う幅
  sealMs: number // 密閉の演出の長さ（ms）
}

export type Pt = { x: number; y: number }

export type VesselAccent = {
  fills: Pt[][] // 赤で塗りつぶす多角形（タグ本体・リボン帯など）
  lines: Pt[][] // 赤い紐・結び線（頂点の折れ線）
}

export type VesselShape = {
  outline: Pt[] // 外側の閉じた輪郭
  inner: Pt[] // 液体が入る凸多角形（水平帯で切っても常に1つの凸多角形になる）
  neckY: number
  mouthY: number
  mouthHalfW: number
  innerMinY: number
  innerMaxY: number
  cap: Pt[] // 栓の閉じた輪郭
  capLines: Pt[][] // 栓の面取り線・コルクの質感線
  highlight: Pt[][] // ガラスの光沢線（開いた折れ線）
  accent: VesselAccent
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
}

export type VialLayer = {
  hue: string
  count: number
  color: Rgb
  from: number // 0〜1（下端）
  to: number // 0〜1（上端）
}

export type StartSolidKind =
  | 'person'
  | 'leaf'
  | 'bolt'
  | 'hourglass'
  | 'mountain'
  | 'arrow'
  | 'crystal'
  | 'prism'
  | 'nested'
  | 'star'
export type WordSolidKind = 'tetra' | 'octa' | 'icosa' | 'cube' | 'dodeca'
export type SolidKind = StartSolidKind | WordSolidKind

export type VialSolid = {
  word: string
  kind: SolidKind
  isStart: boolean
  x: number
  y: number
  size: number
  color: Rgb
  phase: number
}

export type VialScene = {
  vessel: Vessel
  shape: VesselShape
  layers: VialLayer[]
  solids: VialSolid[]
  fillY: number
  blur: number
  spin: number
  float: number
}

export type SealState = {
  progress: number
  bgMix: number // 注ぎながら背景色を refine(0) → done(1) へ進める割合
  flaskTilt: number // 0..1（傾き）
  flaskAlpha: number // 0..1
  streamAlpha: number // 0..1
  streamReach: number // 0..1（流れが瓶底・液面まで届く割合）
  liquidFrac: number // 0..1（目標液面に対する今の液面）
  solidDrops: number[] // 各立体が 0(口上) → 1(目標位置) へ落ちた割合
  capDrop: number // 0(上) → 1(密閉位置)
  accentAlpha: number // 0..1（赤い飾りの出現）
  turnedRed: boolean // 背景が done へ到達したか
  done: boolean
}

const DEFAULT_SATURATION = 5
const NEUTRAL_HUE = '無彩色'
const NEUTRAL_LAYER_COLOR: Rgb = { r: 0.68, g: 0.72, b: 0.78 }
const NEUTRAL_SOLID_COLOR: Rgb = { r: 0.88, g: 0.9, b: 0.94 }

const CATEGORY_SOLID: Record<string, StartSolidKind> = {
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

const ELEMENT_SOLID: Record<Element, WordSolidKind> = {
  fire: 'tetra',
  air: 'octa',
  water: 'icosa',
  earth: 'cube',
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

/** 文字列から 0〜2π の決まった位相を作る */
function wordPhase(word: string): number {
  let h = 2166136261
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619)
  return ((h >>> 0) / 4294967296) * Math.PI * 2
}

/** 左右対称の瓶の片側（上から下への点列）を閉じた輪郭にする */
function mirrorRight(rightTopToBottom: Pt[]): Pt[] {
  const left = [...rightTopToBottom].reverse().map((p) => ({ x: -p.x, y: p.y }))
  return [...rightTopToBottom, ...left]
}

function computeBounds(pts: Pt[]) {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of pts) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  return { minX, maxX, minY, maxY }
}

/** 丸い胴体（中心 (0, cy), 半径 r, 下端 flatY で水平に立つ）の上から下への右側輪郭 */
function roundSidePoints(cy: number, r: number, flatY: number, neckX: number, topY: number, steps = 11): Pt[] {
  const pts: Pt[] = []
  const aTop = Math.acos(clamp(neckX / r, -1, 1))
  const aBot = -Math.asin(clamp((cy - flatY) / r, -1, 1))
  pts.push({ x: neckX, y: topY })
  for (let i = 0; i <= steps; i++) {
    const a = aTop + ((aBot - aTop) * i) / steps
    pts.push({ x: Math.cos(a) * r, y: cy + Math.sin(a) * r })
  }
  return pts
}

/** 丸いフラスコの内部（厳密に凸な多角形） */
function roundInnerPolygon(cy: number, r: number, flatY: number, neckX: number, topY: number, steps = 11): Pt[] {
  const right = roundSidePoints(cy, r, flatY, neckX, topY, steps)
  const left = [...right].reverse().map((p) => ({ x: -p.x, y: p.y }))
  // 上辺・下辺を素直につなぎ、反時計回りの凸多角形にする
  return [...left, ...right]
}

/** 3つの小瓶の形（輪郭・凸な内部空間・栓・赤の飾り） */
export function vesselShape(vessel: Vessel): VesselShape {
  switch (vessel) {
    case 'square': {
      // 角ばった瓶: 広い胴・面取りした肩・台形のガラス栓・右肩の赤い五角形タグ
      const outline = mirrorRight([
        { x: 0.16, y: 0.44 },
        { x: 0.16, y: 0.39 },
        { x: 0.135, y: 0.37 },
        { x: 0.135, y: 0.25 },
        { x: 0.42, y: 0.13 },
        { x: 0.42, y: -0.58 },
        { x: 0.37, y: -0.62 },
      ])
      const inner: Pt[] = [
        { x: -0.105, y: 0.22 },
        { x: -0.375, y: 0.11 },
        { x: -0.375, y: -0.57 },
        { x: 0.375, y: -0.57 },
        { x: 0.375, y: 0.11 },
        { x: 0.105, y: 0.22 },
      ]
      const cap: Pt[] = [
        { x: -0.11, y: 0.34 },
        { x: -0.11, y: 0.44 },
        { x: -0.18, y: 0.49 },
        { x: -0.14, y: 0.65 },
        { x: 0.14, y: 0.65 },
        { x: 0.18, y: 0.49 },
        { x: 0.11, y: 0.44 },
        { x: 0.11, y: 0.34 },
      ]
      const capLines: Pt[][] = [
        [
          { x: -0.18, y: 0.49 },
          { x: 0.18, y: 0.49 },
        ],
        [
          { x: -0.11, y: 0.44 },
          { x: 0.11, y: 0.44 },
        ],
      ]
      const highlight: Pt[][] = [
        [
          { x: -0.31, y: 0.05 },
          { x: -0.31, y: -0.51 },
        ],
        [
          { x: 0.31, y: 0.04 },
          { x: 0.31, y: -0.18 },
        ],
      ]
      // 五角形タグ（穴あきの代わりに上に少し角を立てた荷札形）＋首からの紐
      const tag: Pt[] = [
        { x: 0.21, y: 0.17 },
        { x: 0.31, y: 0.17 },
        { x: 0.35, y: 0.09 },
        { x: 0.35, y: -0.07 },
        { x: 0.17, y: -0.07 },
        { x: 0.17, y: 0.09 },
      ]
      const accent: VesselAccent = {
        fills: [tag],
        lines: [
          [
            { x: -0.14, y: 0.31 },
            { x: 0.14, y: 0.30 },
            { x: 0.26, y: 0.17 },
          ],
        ],
      }
      return {
        outline,
        inner,
        neckY: 0.25,
        mouthY: 0.44,
        mouthHalfW: 0.135,
        innerMinY: -0.57,
        innerMaxY: 0.22,
        cap,
        capLines,
        highlight,
        accent,
        bounds: computeBounds([...outline, ...cap, ...tag, { x: -0.48, y: -0.65 }, { x: 0.48, y: 0.69 }]),
      }
    }

    case 'slim': {
      // 細長い瓶: すらりとした縦長・斜めカットのガラス栓・首元の赤いリボン
      const outline = mirrorRight([
        { x: 0.13, y: 0.50 },
        { x: 0.13, y: 0.45 },
        { x: 0.105, y: 0.43 },
        { x: 0.105, y: 0.31 },
        { x: 0.265, y: 0.21 },
        { x: 0.265, y: -0.59 },
        { x: 0.23, y: -0.62 },
      ])
      const inner: Pt[] = [
        { x: -0.08, y: 0.29 },
        { x: -0.225, y: 0.19 },
        { x: -0.225, y: -0.575 },
        { x: 0.225, y: -0.575 },
        { x: 0.225, y: 0.19 },
        { x: 0.08, y: 0.29 },
      ]
      // 斜めに切ったシャープな栓
      const cap: Pt[] = [
        { x: -0.085, y: 0.40 },
        { x: -0.085, y: 0.50 },
        { x: -0.115, y: 0.53 },
        { x: -0.115, y: 0.61 },
        { x: 0.115, y: 0.69 },
        { x: 0.115, y: 0.53 },
        { x: 0.085, y: 0.50 },
        { x: 0.085, y: 0.40 },
      ]
      const capLines: Pt[][] = [
        [
          { x: -0.115, y: 0.53 },
          { x: 0.115, y: 0.53 },
        ],
      ]
      const highlight: Pt[][] = [
        [
          { x: -0.175, y: 0.16 },
          { x: -0.175, y: -0.52 },
        ],
        [
          { x: 0.175, y: 0.15 },
          { x: 0.175, y: -0.12 },
        ],
      ]
      const band: Pt[] = [
        { x: -0.11, y: 0.38 },
        { x: 0.11, y: 0.38 },
        { x: 0.11, y: 0.345 },
        { x: -0.11, y: 0.345 },
      ]
      const tail1: Pt[] = [
        { x: 0.08, y: 0.36 },
        { x: 0.13, y: 0.35 },
        { x: 0.24, y: 0.17 },
        { x: 0.19, y: 0.16 },
      ]
      const tail2: Pt[] = [
        { x: 0.09, y: 0.355 },
        { x: 0.13, y: 0.34 },
        { x: 0.28, y: 0.25 },
        { x: 0.25, y: 0.21 },
      ]
      const accent: VesselAccent = {
        fills: [band, tail1, tail2],
        lines: [],
      }
      return {
        outline,
        inner,
        neckY: 0.31,
        mouthY: 0.50,
        mouthHalfW: 0.105,
        innerMinY: -0.575,
        innerMaxY: 0.29,
        cap,
        capLines,
        highlight,
        accent,
        bounds: computeBounds([...outline, ...cap, { x: -0.45, y: -0.65 }, { x: 0.45, y: 0.70 }]),
      }
    }

    case 'round': {
      // 丸いフラスコ: 球体胴・細首・台形コルク栓・赤いリボン
      const cy = -0.19
      const r = 0.44
      const flatY = -0.62
      const side = roundSidePoints(cy, r, flatY, 0.11, 0.26, 12)
      const rightTopToBottom: Pt[] = [{ x: 0.14, y: 0.44 }, { x: 0.14, y: 0.39 }, { x: 0.11, y: 0.37 }, ...side]
      const outline = mirrorRight(rightTopToBottom)
      const inner = roundInnerPolygon(cy, 0.395, -0.575, 0.085, 0.21, 11)
      const cap: Pt[] = [
        { x: -0.09, y: 0.35 },
        { x: -0.135, y: 0.58 },
        { x: 0.135, y: 0.58 },
        { x: 0.09, y: 0.35 },
      ]
      const capLines: Pt[][] = [
        [
          { x: -0.105, y: 0.45 },
          { x: 0.105, y: 0.45 },
        ],
        [
          { x: -0.12, y: 0.52 },
          { x: 0.12, y: 0.52 },
        ],
      ]
      // 球面の左上に丸みに沿ったハイライト線
      const highlight: Pt[][] = [
        [
          { x: -0.22, y: 0.10 },
          { x: -0.32, y: -0.03 },
          { x: -0.34, y: -0.20 },
          { x: -0.29, y: -0.36 },
        ],
      ]
      const band: Pt[] = [
        { x: -0.115, y: 0.325 },
        { x: 0.115, y: 0.325 },
        { x: 0.115, y: 0.29 },
        { x: -0.115, y: 0.29 },
      ]
      const tail1: Pt[] = [
        { x: 0.08, y: 0.305 },
        { x: 0.13, y: 0.295 },
        { x: 0.25, y: 0.14 },
        { x: 0.20, y: 0.12 },
      ]
      const tail2: Pt[] = [
        { x: 0.09, y: 0.30 },
        { x: 0.14, y: 0.29 },
        { x: 0.30, y: 0.22 },
        { x: 0.27, y: 0.175 },
      ]
      const accent: VesselAccent = {
        fills: [band, tail1, tail2],
        lines: [],
      }
      return {
        outline,
        inner,
        neckY: 0.24,
        mouthY: 0.44,
        mouthHalfW: 0.11,
        innerMinY: -0.575,
        innerMaxY: 0.21,
        cap,
        capLines,
        highlight,
        accent,
        bounds: computeBounds([...outline, ...cap, { x: -0.48, y: -0.65 }, { x: 0.48, y: 0.69 }]),
      }
    }
  }
}

/** 密閉演出で上から注ぐ側の丸いフラスコ（栓・飾りなし） */
export function flaskShape(): VesselShape {
  const cy = -0.16
  const r = 0.40
  const flatY = -0.55
  const side = roundSidePoints(cy, r, flatY, 0.13, 0.24, 12)
  const outline = mirrorRight([{ x: 0.17, y: 0.44 }, { x: 0.17, y: 0.40 }, { x: 0.13, y: 0.38 }, ...side])
  const inner = roundInnerPolygon(cy, 0.36, -0.51, 0.10, 0.22, 11)
  return {
    outline,
    inner,
    neckY: 0.24,
    mouthY: 0.44,
    mouthHalfW: 0.13,
    innerMinY: -0.51,
    innerMaxY: 0.22,
    cap: [],
    capLines: [],
    highlight: [
      [
        { x: -0.20, y: 0.10 },
        { x: -0.29, y: -0.04 },
        { x: -0.30, y: -0.22 },
      ],
    ],
    accent: { fills: [], lines: [] },
    bounds: computeBounds(outline),
  }
}

/** 凸多角形 polygon を、水平帯 [y0, y1] で切り抜く（Sutherland–Hodgman 法） */
export function clipBand(polygon: Pt[], y0: number, y1: number): Pt[] {
  if (y1 <= y0 || polygon.length < 3) return []
  const clipEdge = (pts: Pt[], keep: (p: Pt) => boolean, intersectY: number): Pt[] => {
    const out: Pt[] = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      const ka = keep(a)
      const kb = keep(b)
      if (ka && kb) {
        out.push(b)
      } else if (ka && !kb) {
        const t = (intersectY - a.y) / (b.y - a.y || 1e-9)
        out.push({ x: a.x + (b.x - a.x) * t, y: intersectY })
      } else if (!ka && kb) {
        const t = (intersectY - a.y) / (b.y - a.y || 1e-9)
        out.push({ x: a.x + (b.x - a.x) * t, y: intersectY }, b)
      }
    }
    return out
  }
  const bottom = clipEdge(polygon, (p) => p.y >= y0 - 1e-7, y0)
  const both = clipEdge(bottom, (p) => p.y <= y1 + 1e-7, y1)
  // 近接重複頂点を除く
  const clean: Pt[] = []
  for (const p of both) {
    const prev = clean[clean.length - 1]
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-5) clean.push(p)
  }
  if (clean.length > 1 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) <= 1e-5) {
    clean.pop()
  }
  return clean.length >= 3 ? clean : []
}

/** 高さ y における瓶内部多角形の左端・右端の x 座標 */
export function innerSpanAt(inner: Pt[], y: number): { minX: number; maxX: number } {
  const xs: number[] = []
  for (let i = 0; i < inner.length; i++) {
    const a = inner[i]
    const b = inner[(i + 1) % inner.length]
    if ((a.y <= y && b.y >= y) || (b.y <= y && a.y >= y)) {
      if (Math.abs(a.y - b.y) < 1e-7) {
        xs.push(a.x, b.x)
      } else {
        const t = (y - a.y) / (b.y - a.y)
        xs.push(a.x + (b.x - a.x) * t)
      }
    }
  }
  if (xs.length === 0) return { minX: -0.1, maxX: 0.1 }
  return { minX: Math.min(...xs), maxX: Math.max(...xs) }
}

/** 残した語の色相ごとのグラデーション層（語数降順で下から積む）。色のある語が無ければ中立の淡い色 1 層 */
export function vialLayers(words: string[], attrsByWord: ReadonlyMap<string, WordAttrs>, chroma: number): VialLayer[] {
  const groups = new Map<string, { hue: string; count: number; first: number; sumL: number; sumS: number }>()
  words.forEach((word, index) => {
    const a = attrsByWord.get(word)
    if (!a || a.hue === null || a.lightness === null) return
    if (a.hue !== NEUTRAL_HUE && HUE_ANGLE[a.hue] === undefined) return
    const sat = a.saturation ?? DEFAULT_SATURATION
    const cur = groups.get(a.hue)
    if (cur) {
      cur.count += 1
      cur.sumL += a.lightness
      cur.sumS += sat
    } else {
      groups.set(a.hue, { hue: a.hue, count: 1, first: index, sumL: a.lightness, sumS: sat })
    }
  })
  if (groups.size === 0) {
    return [{ hue: '中立', count: 1, color: NEUTRAL_LAYER_COLOR, from: 0, to: 1 }]
  }
  const ordered = [...groups.values()].sort((a, b) => b.count - a.count || a.first - b.first)
  const total = ordered.reduce((s, g) => s + g.count, 0)
  let acc = 0
  return ordered.map((g, i) => {
    const from = acc / total
    acc += g.count
    const to = i === ordered.length - 1 ? 1 : acc / total
    const avgL = (g.sumL / g.count) * 10
    const avgS = g.sumS / g.count
    const color =
      g.hue === NEUTRAL_HUE ? lchToRgb(avgL, 0, 0) : lchToRgb(avgL, avgS * chroma, HUE_ANGLE[g.hue] ?? 0)
    return { hue: g.hue, count: g.count, color, from, to }
  })
}

/** 液体内の高さ割合 u (0..1) の色（隣り合う層の境目を blur でぼかす） */
export function layerColorAt(layers: VialLayer[], u: number, blur: number): Rgb {
  if (layers.length === 0) return NEUTRAL_LAYER_COLOR
  const x = clamp(u, 0, 1)
  if (layers.length === 1) return layers[0].color
  const bScale = clamp(blur, 0, 1)
  if (bScale > 0) {
    for (let i = 0; i < layers.length - 1; i++) {
      const a = layers[i]
      const b = layers[i + 1]
      const half = 0.5 * bScale * Math.min(a.to - a.from, b.to - b.from)
      if (half > 1e-6 && x >= a.to - half && x <= a.to + half) {
        const k = smoothstep(a.to - half, a.to + half, x)
        return {
          r: a.color.r + (b.color.r - a.color.r) * k,
          g: a.color.g + (b.color.g - a.color.g) * k,
          b: a.color.b + (b.color.b - a.color.b) * k,
        }
      }
    }
  }
  const found = layers.find((l) => x <= l.to)
  return (found ?? layers[layers.length - 1]).color
}

/** 内容物（始まりの言葉＝カテゴリの立体、残した語＝元素のプラトン立体、入れた順） */
export function vialSolids(
  vessel: Vessel,
  startWords: string[],
  words: string[],
  attrsByWord: ReadonlyMap<string, WordAttrs>,
  tuning: Pick<VialTuning, 'fill' | 'startSize' | 'wordSize'>,
  chroma: number,
  threshold: number,
): VialSolid[] {
  const shape = vesselShape(vessel)
  const fillY = shape.innerMinY + (shape.innerMaxY - shape.innerMinY) * clamp(tuning.fill, 0.3, 0.95)
  const midSpan = innerSpanAt(shape.inner, (shape.innerMinY + shape.innerMaxY) * 0.45)
  const bodyW = midSpan.maxX - midSpan.minX

  const startUnique = [...new Set(startWords)]
  const startSet = new Set(startUnique)
  const keptUnique = [...new Set(words)].filter((w) => !startSet.has(w))

  const out: VialSolid[] = []
  const rawStartSize = tuning.startSize * bodyW
  const bottomY = shape.innerMinY + rawStartSize * 0.65
  const bottomSpan = innerSpanAt(shape.inner, bottomY)
  const availStartW = Math.max(0.14, (bottomSpan.maxX - bottomSpan.minX) * 0.88)
  const startSize =
    startUnique.length > 0 ? Math.min(rawStartSize, availStartW / Math.max(1, startUnique.length * 0.92)) : rawStartSize
  const wordSize = Math.min(tuning.wordSize * bodyW, bodyW * 0.34)

  // 始まりの言葉（底の方に横並び）
  const nS = startUnique.length
  startUnique.forEach((word, i) => {
    const a = attrsByWord.get(word)
    const kind: StartSolidKind = (a?.category && CATEGORY_SOLID[a.category]) || 'star'
    const stagger = nS >= 4 ? (i % 2 === 0 ? 0 : startSize * 0.24) : 0
    const y = shape.innerMinY + startSize * 0.68 + stagger
    const span = innerSpanAt(shape.inner, y)
    const pad = startSize * 0.56
    const lo = Math.min(0, span.minX + pad)
    const hi = Math.max(0, span.maxX - pad)
    const x = nS === 1 ? 0 : lo + ((hi - lo) * i) / (nS - 1)
    out.push({
      word,
      kind,
      isStart: true,
      x: clamp(x, lo, hi),
      y,
      size: startSize,
      color: attrRgb(a, chroma) ?? NEUTRAL_SOLID_COLOR,
      phase: wordPhase(word),
    })
  })

  // 残した語（始まりの言葉の上へ、最初にピックした順に下から上へ積む。液中と液面上に浮かぶ）
  const startTop = nS > 0 ? shape.innerMinY + startSize * 1.48 : shape.innerMinY + wordSize * 0.8
  const topCap = Math.min(shape.innerMaxY - wordSize * 0.65, fillY + (shape.innerMaxY - fillY) * 0.48)
  const lowY = Math.min(startTop, topCap - wordSize * 0.4)
  const highY = Math.max(lowY, topCap)
  const nW = keptUnique.length
  keptUnique.forEach((word, i) => {
    const a = attrsByWord.get(word)
    const el = elementOf(a, threshold)
    const kind: WordSolidKind = el ? ELEMENT_SOLID[el.element] : 'dodeca'
    const frac = nW === 1 ? 0.45 : i / (nW - 1)
    const y = lowY + (highY - lowY) * frac
    const span = innerSpanAt(shape.inner, y)
    const pad = wordSize * 0.62
    const lo = Math.min(0, span.minX + pad)
    const hi = Math.max(0, span.maxX - pad)
    const halfW = Math.max(0, (hi - lo) / 2)
    const side = i % 2 === 0 ? -1 : 1
    const shift = side * halfW * (0.45 + 0.25 * ((i >> 1) % 2))
    out.push({
      word,
      kind,
      isStart: false,
      x: clamp((lo + hi) / 2 + shift, lo, hi),
      y,
      size: wordSize,
      color: attrRgb(a, chroma) ?? NEUTRAL_SOLID_COLOR,
      phase: wordPhase(word),
    })
  })
  return out
}

export type VialSceneInput = {
  vessel: Vessel
  startWords: string[]
  words: string[]
  attrsByWord: ReadonlyMap<string, WordAttrs>
  tuning: VialTuning
  chroma: number
  threshold: number
}

/** 描くための小瓶1本分の場面データ */
export function vialScene(input: VialSceneInput): VialScene {
  const shape = vesselShape(input.vessel)
  const fill = clamp(input.tuning.fill, 0.3, 0.95)
  return {
    vessel: input.vessel,
    shape,
    layers: vialLayers(input.words, input.attrsByWord, input.chroma),
    solids: vialSolids(
      input.vessel,
      input.startWords,
      input.words,
      input.attrsByWord,
      input.tuning,
      input.chroma,
      input.threshold,
    ),
    fillY: shape.innerMinY + (shape.innerMaxY - shape.innerMinY) * fill,
    blur: clamp(input.tuning.blur, 0, 1),
    spin: input.tuning.spin,
    float: input.tuning.float,
  }
}

/** 密閉演出のタイムライン（注ぎながら背景を徐々に白→赤モードへ変化させ、栓・赤飾りで確定する） */
export function sealTimeline(elapsedMs: number, totalMs: number, solidCount: number): SealState {
  const p = clamp(elapsedMs / Math.max(1, totalMs), 0, 1)
  // 注ぎ始め〜注ぎ終わりで背景を徐々に赤モードへ
  const bgMix = smoothstep(0.06, 0.72, p)
  // フラスコ: 0..0.14 で傾き、0.52..0.68 で戻って消える
  const tiltIn = smoothstep(0, 0.14, p)
  const tiltOut = p > 0.52 ? 1 - smoothstep(0.52, 0.68, p) : 1
  const flaskTilt = tiltIn * tiltOut
  const flaskAlpha = p > 0.56 ? 1 - smoothstep(0.56, 0.70, p) : 1
  // 液体が注がれる流れ
  const streamReach = smoothstep(0.08, 0.18, p)
  const streamAlpha = p < 0.08 ? 0 : p > 0.52 ? 1 - smoothstep(0.52, 0.60, p) : smoothstep(0.08, 0.16, p)
  const liquidFrac = smoothstep(0.14, 0.58, p)
  // 立体が順に口から落ちる（0.18..0.56）
  const solidDrops: number[] = []
  for (let i = 0; i < solidCount; i++) {
    const start = 0.16 + (solidCount <= 1 ? 0 : (0.28 * i) / (solidCount - 1))
    const end = Math.min(0.60, start + 0.15)
    solidDrops.push(smoothstep(start, end, p))
  }
  const capDrop = smoothstep(0.58, 0.78, p)
  const accentAlpha = smoothstep(0.74, 0.90, p)
  return {
    progress: p,
    bgMix,
    flaskTilt,
    flaskAlpha,
    streamAlpha,
    streamReach,
    liquidFrac,
    solidDrops,
    capDrop,
    accentAlpha,
    turnedRed: p >= 0.72,
    done: p >= 1,
  }
}

/** クリップボードにコピーする文章 */
export function exportText(result: Pick<WorkResult, 'words' | 'memo' | 'created_at'>, startWords: string[]): string {
  const lines = [`始まりの言葉: ${startWords.join('・')}`, `残した言葉: ${result.words.join('・')}`]
  if (result.memo.trim() !== '') {
    lines.push('メモ:', result.memo)
  }
  lines.push(formatDate(result.created_at))
  return lines.join('\n')
}

/** 保存する PNG のファイル名（idea-YYYYMMDD-HHMM.png） */
export function pngName(createdAt: string): string {
  const ymd = createdAt.slice(0, 10).replace(/-/g, '')
  const hm = createdAt.slice(11, 16).replace(/:/g, '')
  return `idea-${ymd}-${hm}.png`
}
