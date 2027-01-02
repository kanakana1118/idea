// 017・023 一人称のカテゴリの演出の計算。純粋な関数だけ（状態も DOM も three も触らない。入力が同じなら、いつも同じ答え）。
// 一人称で、現在地とつながっている候補の語に、その語のカテゴリ（9種）の演出を、決まった順番で出し続ける（fxSchedule）。
//
// 演出は、語の輪（床の点 A・半径 wire.ring）のまわりに置く、世界の金属の立体（wire.ts の Solid）と、やわらかい光（世界の点）。
// 描くのは gl/metal.ts（立体）と画面の光の層（光）で、ここは形と色と濃さを作るだけ。薄れる動きは、頂点の色の濃さ（a）で付ける。
// 座標: 世界は (x, y)（y は下向き）と高さ z（上向き。床は z＝0）。「前」は到着したときのカメラの向き、「右」はその右。
// 長さと大きさの S は first.fxSize、R は wire.ring、w は wire.width。形と数は仮（docs/specs/023-wire-effects.md の「4.」）
import { unit } from './effects'
import { FIGURE_OF } from './figures'
import type { FirstView } from './first'
import type { Rgb } from './attrColor'
import type { Rgba } from './gl/color'
import type { FirstTuning } from './tuning'
import { addSolid, box, emptySolid, floorRibbon, lathe, plate, ribbon, RING_SEGMENTS, ringPoints, tube, type PathPoint, type RibbonPoint, type Solid, type Vec3 } from './wire'

/** 出す演出の1つ。start は、現在地に着いてからの秒 */
export type FxShow = { word: string; category: string; seed: string; start: number }

/** 演出を作るのに要るもの */
export type FxInput = {
  category: string
  seed: string // 出し始めに決めた文字（同じ seed なら同じ演出）
  t: number // 出し始めてからの秒
  at: { x: number; y: number } // 語の床の点 A
  yaw: number // 到着したときのカメラの向き（「前」と「右」の元）
  size: number // S（first.fxSize）
  speed: number // first.fxSpeed
  alpha: number // 濃さ（first.fxAlpha。蒸発の倍率も掛けて渡す）
  ring: number // R（wire.ring）
  width: number // w（wire.width）
  lift: number // 文字が浮く高さ（wire.lift）
  color: Rgb // 金属の色（語の属性の色）
  view: Pick<FirstView, 'f' | 'r' | 'u'> // 今のカメラの前・右・上（魚がカメラを向くため。幕を奥から並べるため）
  flat: FlatRing | null // その語の元の平らな輪の見た目（性質の演出が、輪の代わりに描く。輪が平らでない語は null）
}

/** 平らな輪の見た目（wire.ts の ringSolids が描くのと同じ色・濃さ・帯の幅） */
export type FlatRing = { color: Rgb; alpha: number; width: number }

/** 光の1つ（世界の点）。size は直径（世界の座標）、power は強さ（呼ぶ側が lumen.glow を掛ける） */
export type FxGlow = { x: number; y: number; z: number; size: number; color: Rgb; power: number }

/** 演出の中身: 金属の立体と、光 */
export type FxShapes = { solid: Solid; glows: FxGlow[] }

/** カテゴリごとの長さ（秒。fxSpeed で割る前） */
const DURATION: Record<string, number> = {
  人: 2.4,
  生物: 2,
  現象: 2.2,
  時間: 2,
  場所: 3.6,
  行動: 2.2,
  もの: 2,
  性質: 2.6,
  概念: 1.6,
}

/** 演出があるカテゴリか */
export const hasFx = (category: string | null | undefined): category is string => !!category && category in DURATION && category in FIGURE_OF

/** 語の平らな輪そのものを描き直す演出か（出ている間は、元の平らな輪を描かない） */
export const drawsRing = (category: string): boolean => category === '性質'

/** 出し始めてから t 秒の演出が、まだ出ているか（fxShapes が形を返す間） */
export const fxRunning = (category: string, t: number, speed: number): boolean => t >= 0 && t * speed < (DURATION[category] ?? 0)

/** 演出の長さ（ms）。fxSpeed が大きいほど短い */
export const fxDurationMs = (category: string, tuning: Pick<FirstTuning, 'fxSpeed'>): number => ((DURATION[category] ?? 0) / tuning.fxSpeed) * 1000

/**
 * 演出を出す語（候補の語だけ）: 現在地と網の線でつながる語（connected）のうち、ピックしていない語で、
 * カテゴリと座標があるもの。来た道の前の語は、ピックした語なので出ない
 */
export function fxTargets<P extends { x: number; y: number }>(
  connected: string[],
  picks: { word: string }[],
  categoryOf: Map<string, string | null | undefined>,
  positions: Map<string, P>,
): { word: string; category: string; x: number; y: number }[] {
  const picked = new Set(picks.map((p) => p.word))
  return connected.flatMap((word) => {
    const category = categoryOf.get(word)
    const at = positions.get(word)
    return !picked.has(word) && hasFx(category) && at ? [{ word, category, x: at.x, y: at.y }] : []
  })
}

// ---- 小さな道具 ----

const TAU = Math.PI * 2
const MIN_ALPHA = 0.004 // これより薄い形は作らない
const WHITE_METAL: Rgb = { r: 1, g: 1, b: 1 }
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3
/** 少し行き過ぎてから戻る（0 → 1） */
const overshoot = (x: number) => {
  const t = clamp01(x) - 1
  return 1 + 2.7 * t * t * t + 1.7 * t * t
}
const rad = (deg: number) => (deg * Math.PI) / 180
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t })

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const mul = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k })
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x })
/** 長さ 1 にする。長さが無ければ fallback */
const norm = (a: Vec3, fallback: Vec3): Vec3 => {
  const len = Math.hypot(a.x, a.y, a.z)
  return len < 1e-6 ? fallback : mul(a, 1 / len)
}
const UP: Vec3 = { x: 0, y: 0, z: 1 }
/** three の座標の向きを、世界の向きに */
const toWorld = (v: readonly [number, number, number]): Vec3 => ({ x: v[0], y: -v[1], z: v[2] })

type Rnd = (i: number, j?: number) => number

/** 演出1つ分の作業の入れ物 */
type Ctx = FxInput & {
  s: number // 演出の中の秒（fxSpeed を掛けた）
  u: number // 0〜1 の進み
  D: number // 長さ（秒。fxSpeed で割る前）
  rnd: Rnd
  fwd: Vec3
  right: Vec3
  solid: Solid
  glows: FxGlow[]
}

/** 床の点 A から、右へ r・前へ f・高さ z の世界の点 */
const ground = (c: Ctx, r: number, f: number, z = 0): Vec3 => ({
  x: c.at.x + c.right.x * r + c.fwd.x * f,
  y: c.at.y + c.right.y * r + c.fwd.y * f,
  z,
})

/** 色に濃さを掛けた頂点の色 */
const paint = (c: Ctx, rgb: Rgb, a: number): Rgba => ({ r: rgb.r, g: rgb.g, b: rgb.b, a: clamp01(a) * c.alpha })
const seen = (c: Ctx, a: number) => clamp01(a) * c.alpha >= MIN_ALPHA

// ---- 人: 足跡 ----

/** 足跡の外形（長さ 1・幅 1。x がつま先の向き）。前の底と、すき間をあけたかかとの2枚。つま先側が少し広い */
const SOLE: [number, number][] = [
  [-0.14, -0.38],
  [0.28, -0.5],
  [0.5, -0.26],
  [0.5, 0.26],
  [0.28, 0.5],
  [-0.14, 0.38],
]
const HEEL: [number, number][] = [
  [-0.5, -0.24],
  [-0.4, -0.36],
  [-0.26, -0.34],
  [-0.26, 0.34],
  [-0.4, 0.36],
  [-0.5, 0.24],
]
const STEP_IN = 0.1
const STEP_STAY = 0.9
const STEP_OUT = 0.4

/**
 * 人: 床の上の薄い板の足跡が、左右交互に 5〜7 歩、1歩ずつ現れる。輪の手前か奥の、右向きの直線の上を、左→右か右→左へ歩く
 */
function footprints(c: Ctx) {
  const S = c.size
  const n = 5 + Math.floor(c.rnd(0) * 3)
  const line = (c.rnd(1) < 0.5 ? 1 : -1) * (c.ring + 0.35 * S) // ＋は輪の奥・−は手前
  const dir = c.rnd(2) < 0.5 ? 1 : -1 // ＋は左→右
  const gap = (c.D - (STEP_IN + STEP_STAY + STEP_OUT)) / (n - 1) // 最後の1歩が、長さの終わりに消える
  const ahead = mul(c.right, dir) // 歩く向き
  const left: Vec3 = { x: ahead.y, y: -ahead.x, z: 0 } // 歩く向きの左（世界の y は下向き）
  const thick = 0.025 * S
  for (let i = 0; i < n; i++) {
    const age = c.s - i * gap
    const a = smooth(age / STEP_IN) * (1 - smooth((age - STEP_IN - STEP_STAY) / STEP_OUT))
    if (age <= 0 || !seen(c, a)) continue
    const foot = i % 2 === 0 ? 1 : -1
    const p = add(ground(c, dir * (i - (n - 1) / 2) * 0.3 * S, line, thick / 2), mul(left, foot * 0.09 * S))
    const color = paint(c, c.color, a)
    for (const part of [SOLE, HEEL]) addSolid(c.solid, plate(part, thick, p, mul(ahead, 0.23 * S), mul(left, 0.12 * S), color))
  }
}

// ---- 生物: 葉 ----

/** 葉の外形（長さ 1。x が軸の向き）。葉脈は無く、短い柄を含む */
const LEAF: [number, number][] = [
  [-0.64, -0.025],
  [-0.44, -0.04],
  [-0.3, -0.22],
  [-0.05, -0.31],
  [0.22, -0.23],
  [0.5, 0],
  [0.22, 0.23],
  [-0.05, 0.31],
  [-0.3, 0.22],
  [-0.44, 0.04],
  [-0.64, 0.025],
]

/** 生物: 葉脈の無い薄い葉が 1〜5 枚、高さ 2.2S から、左右に揺れて立体で回りながら落ち、床の近くで薄れる */
function leaves(c: Ctx) {
  const S = c.size
  const n = 1 + Math.floor(c.rnd(0) * 5)
  for (let i = 0; i < n; i++) {
    const delay = i === 0 ? 0 : c.rnd(1, i) * 0.25 // 進み u の中の出始め
    const v = clamp01((c.u - delay) / (1 - delay))
    const a = smooth(v / 0.12) * (1 - smooth((v - 0.65) / 0.35))
    if (v <= 0 || !seen(c, a)) continue
    const len = 0.3 * S * (0.6 + c.rnd(2, i) * 0.8)
    const ph = c.rnd(3, i) * TAU
    const r = (c.rnd(4, i) - 0.5) * 2 * S + Math.sin(v * Math.PI * 3 + ph) * 0.25 * S
    const f = (c.rnd(5, i) - 0.5) * 1.6 * S
    const p = ground(c, r, f, 2.2 * S * (1 - v) + 0.2 * len)
    // 軸は、カメラから見た面の中で回り（beta）、軸のまわりにも傾く（roll）。真横（厚みだけ）にはならない
    const beta = ph + v * (c.rnd(6, i) < 0.5 ? 3.5 : -3.5)
    const roll = Math.sin(ph + v * 7) * 1.2
    const axis = add(mul(c.right, Math.cos(beta)), mul(UP, Math.sin(beta)))
    const flat = add(mul(c.right, -Math.sin(beta)), mul(UP, Math.cos(beta)))
    const wide = add(mul(flat, Math.cos(roll)), mul(c.fwd, Math.sin(roll)))
    addSolid(c.solid, plate(LEAF, 0.015 * S, p, mul(axis, len), mul(wide, len), paint(c, c.color, a)))
  }
}

// ---- 現象: 輪が増えて落ちる ----

const RING_STEP = 0.14
const RING_SPREAD = 0.35
const RING_FALL = 0.8

/**
 * 現象: 元の輪を入れて 2〜5 個。増える輪が、R から R＋0.22S × 番号 まで順に広がって二重丸・三重丸になり、
 * 外側から順に、床の下へ 1.5S 落ちながら薄れる
 */
function rings(c: Ctx) {
  const S = c.size
  const n = 2 + Math.floor(c.rnd(0) * 4)
  const fallFrom = c.D - RING_FALL - (n - 2) * RING_STEP // 一番内側の輪が、長さの終わりに落ち切る
  const section = 0.6 * c.width
  for (let k = 1; k < n; k++) {
    const age = c.s - (k - 1) * RING_STEP
    if (age <= 0) continue
    const drop = clamp01((c.s - fallFrom - (n - 1 - k) * RING_STEP) / RING_FALL)
    const a = smooth(age / 0.08) * (1 - drop)
    if (!seen(c, a)) continue
    const radius = c.ring + 0.22 * S * k * easeOut(age / RING_SPREAD)
    addSolid(c.solid, tube(ringPoints(c.at, radius, paint(c, c.color, a), -1.5 * S * drop * drop), section, section, true))
  }
}

// ---- 時間: 時計の針と目盛 ----

const HAND_OUT = 0.3 // 伸びる時間
const TICK_AT = 0.9 // 短い針が進み始める時刻
const HAND_BACK = 0.4 // 引っ込む時間
const MARK_GROW = 0.08 // 目盛1つが出る時間
const MARK_FROM = 1.15 // 目盛の内側の端（輪の縁から S の何倍か）。長い針が行き過ぎて伸びた先（約 1.1S）より外
// 針の面の起こし角（左右の向きを軸に、12 時の側が上がる）。床に寝かせる（0）と、低い視点では 12 時の長い針が点にしか見えない
const HAND_TILT = rad(45)

/**
 * 時間: 輪の中心から R より外へ、長い針（12時＝前）と短い針（ランダムな時）が伸びる。面は床から HAND_TILT だけ起こす。短い針が 30° を 0.12 秒で
 * 進み（33° まで行き過ぎて戻る）、その瞬間に針の先が光る。最後に輪へ引っ込む。長い針の先の少し外に、目盛の短い棒が 12 個（12・3・6・9 時は長め）、
 * 針が伸びるのに合わせて 12 時から時計回りに出て、針と一緒に引っ込む。時計回りは、上（表）から見て時計回り。文字盤の板・外枠は無い
 */
function clock(c: Ctx) {
  const S = c.size
  const hour = 1 + Math.floor(c.rnd(0) * 10) // 1〜10 時（進んだ先の 2〜11 時も、長い針と重ならない）
  const back = 1 - smooth((c.s - (c.D - HAND_BACK)) / HAND_BACK)
  const len = overshoot(c.s / HAND_OUT) * back
  const a = smooth(c.s / 0.08) * (1 - smooth((c.u - 0.93) / 0.07))
  if (len < 0.02 || !seen(c, a)) return
  const dt = c.s - TICK_AT
  const move = dt < 0 ? 0 : dt < 0.12 ? rad(33) * (dt / 0.12) : rad(30) + rad(3) * (1 - smooth((dt - 0.12) / 0.15))
  const color = paint(c, c.color, a)
  /** 針の面の点。turn は 12 時（前）から時計回りの角度・d は中心からの距離 */
  const at = (turn: number, d: number) => ({ ...ground(c, Math.sin(turn) * d, Math.cos(turn) * d * Math.cos(HAND_TILT), Math.cos(turn) * d * Math.sin(HAND_TILT)), color })
  /** 針1本。返すのは先の点（光を置く所） */
  const hand = (turn: number, length: number, section: number): Vec3 => {
    const tip = at(turn, c.ring + length * len)
    addSolid(c.solid, tube([at(turn, c.ring), tip], section, section))
    return { x: tip.x, y: tip.y, z: tip.z + section / 2 }
  }
  hand(0, S, 0.6 * c.width)
  const tip = hand(rad(hour * 30) + move, 0.6 * S, 0.9 * c.width)
  for (let i = 0; i < 12; i++) {
    const grow = smooth((c.s - (i * HAND_OUT) / 12) / MARK_GROW) * back
    if (grow < 0.02) continue
    const from = c.ring + MARK_FROM * S
    const length = (i % 3 === 0 ? 0.3 : 0.18) * S * grow
    const section = 0.55 * c.width // 針（長い針 0.6w・短い針 0.9w）より細い
    addSolid(c.solid, tube([at(rad(i * 30), from), at(rad(i * 30), from + length)], section, section))
  }
  if (dt >= 0 && dt < 0.2) c.glows.push({ ...tip, size: 0.4 * S, color: mixRgb(c.color, WHITE_METAL, 0.4), power: 0.8 * (1 - smooth(dt / 0.2)) })
}

// ---- 場所: 街並みと乗り物 ----

const BUILD_STEP = 0.08 // 次の建物が生え始めるまで
const BUILD_GROW = 0.3 // 1つが生える時間
const SINK_FROM = 0.82 // ここから輪へ沈む（進み u）
const NEAR_LOWER = 0.82 // 手前の建物の高さを下げる割合

/**
 * 場所: 輪の外側の縁に、高さの違う箱が 8〜14 個、順に生える（3割は上に小さい箱を重ねる）。輪の上を、ミニ車・ミニ電車・
 * ミニ飛行機のどれか1つが走る（飛行機は、輪の少し外の空を1周）。最後に街が輪へ沈む
 */
function town(c: Ctx) {
  const S = c.size
  const n = 8 + Math.floor(c.rnd(0) * 7)
  const depth = 0.14 * S
  const outer = c.ring + c.width * 0.5 + depth / 2 // 輪の外側の縁に接する、箱の中心の半径
  const sink = smooth((c.u - SINK_FROM) / (1 - SINK_FROM))
  const turn0 = c.rnd(1) * TAU
  for (let i = 0; i < n; i++) {
    const age = c.s - i * BUILD_STEP
    const grow = overshoot(age / BUILD_GROW) * (1 - sink)
    const a = smooth(age / 0.1) * (1 - smooth((c.u - 0.9) / 0.1))
    if (age <= 0 || grow < 0.02 || !seen(c, a)) continue
    const angle = turn0 + ((i + (c.rnd(2, i) - 0.5) * 0.3) / n) * TAU
    const r = outer - (outer - c.ring) * sink
    const p: Vec3 = { x: c.at.x + Math.cos(angle) * r, y: c.at.y + Math.sin(angle) * r, z: 0 }
    const wide = ((TAU * outer) / n) * (0.5 + c.rnd(3, i) * 0.35)
    // カメラの側（到着の向きで手前）は低くする（高いと、輪の上の乗り物と言葉が隠れる）
    const near = smooth(-(Math.cos(angle) * c.fwd.x + Math.sin(angle) * c.fwd.y) * 1.6)
    const high = (0.12 + c.rnd(4, i) * 0.5) * S * grow * (1 - NEAR_LOWER * near)
    const color = paint(c, c.color, a)
    const heading = angle + Math.PI / 2 // 幅は輪の接線の向き
    addSolid(c.solid, box(p, wide, depth, high, heading, color))
    if (c.rnd(5, i) < 0.3) addSolid(c.solid, box({ ...p, z: high }, wide * 0.55, depth * 0.65, high * 0.35, heading, color))
  }
  vehicle(c, turn0)
}

/** 場所の乗り物（車・電車・飛行機のどれか1つ） */
function vehicle(c: Ctx, turn0: number) {
  const S = c.size
  const go = clamp01((c.s - 0.5) / (c.D * SINK_FROM - 0.5)) // 走る進み（街が沈み始めるまで）
  const a = smooth(go / 0.08) * (1 - smooth((go - 0.92) / 0.08))
  if (go <= 0 || !seen(c, a)) return
  const kind = Math.floor(c.rnd(6) * 3)
  const way = c.rnd(7) < 0.5 ? 1 : -1
  const from = turn0 + c.rnd(8) * TAU
  const color = paint(c, mixRgb(c.color, WHITE_METAL, 0.5), a) // 同じ色の街の中で見分けられるよう、白へ寄せる
  /** 輪の上の箱1つ。angle は輪の上の位置、back は進む向きの後ろへのずれ */
  const on = (angle: number, length: number, wide: number, high: number, z: number, back = 0) => {
    const heading = angle + (way * Math.PI) / 2
    const p: Vec3 = {
      x: c.at.x + Math.cos(angle) * c.ring - Math.cos(heading) * back,
      y: c.at.y + Math.sin(angle) * c.ring - Math.sin(heading) * back,
      z,
    }
    addSolid(c.solid, box(p, length, wide, high, heading, color))
  }
  if (kind === 0) {
    // 車: 車体と、その上の小さい箱
    const angle = from + way * rad(300) * go
    on(angle, 0.32 * S, 0.16 * S, 0.11 * S, 0.01 * S)
    on(angle, 0.16 * S, 0.14 * S, 0.1 * S, 0.12 * S, 0.03 * S)
  } else if (kind === 1) {
    // 電車: 箱 3〜4 両
    const cars = 3 + Math.floor(c.rnd(9) * 2)
    const between = (0.22 * S) / c.ring // 車両の間（ラジアン）
    for (let i = 0; i < cars; i++) on(from + way * (rad(300) * go - i * between), 0.19 * S, 0.12 * S, 0.17 * S, 0.01 * S)
  } else {
    // 飛行機: 胴の箱・翼と尾翼の薄い板の十字。高さ 0.75S・半径 R＋0.2S を1周。輪の内側へ少し傾く（翼が横から見える）
    const angle = from + way * TAU * go
    const r = c.ring + 0.2 * S
    const heading = angle + (way * Math.PI) / 2
    const ahead: Vec3 = { x: Math.cos(heading), y: Math.sin(heading), z: 0 }
    const inward: Vec3 = { x: -Math.cos(angle), y: -Math.sin(angle), z: 0 }
    const bank = rad(35)
    const wing = add(mul(inward, Math.cos(bank)), mul(UP, -Math.sin(bank))) // 内側の翼が下がる
    const p: Vec3 = { x: c.at.x + Math.cos(angle) * r, y: c.at.y + Math.sin(angle) * r, z: 0.75 * S }
    addSolid(c.solid, box({ ...p, z: p.z - 0.03 * S }, 0.34 * S, 0.06 * S, 0.06 * S, heading, color))
    const WING: [number, number][] = [
      [0.5, 0],
      [0.1, 0.5],
      [-0.5, 0.5],
      [-0.2, 0],
      [-0.5, -0.5],
      [0.1, -0.5],
    ]
    const TAIL: [number, number][] = [
      [0.5, 0],
      [-0.2, 1],
      [-0.5, 1],
      [-0.5, 0],
    ]
    addSolid(c.solid, plate(WING, 0.015 * S, p, mul(ahead, 0.13 * S), mul(wing, 0.34 * S), color))
    addSolid(c.solid, plate(TAIL, 0.015 * S, add(p, mul(ahead, -0.13 * S)), mul(ahead, 0.08 * S), mul(UP, 0.11 * S), color))
  }
}

// ---- 行動: 魚の群れ ----

const FISH_BODY: [number, number][] = [
  [-0.28, 0],
  [-0.12, -0.12],
  [0.08, -0.18],
  [0.32, -0.13],
  [0.5, 0],
  [0.32, 0.13],
  [0.08, 0.18],
  [-0.12, 0.12],
]
/** 尾（切れ込みのある三角を、上下の2枚で） */
const FISH_TAIL: [number, number][][] = [-1, 1].map((k): [number, number][] => [
  [-0.24, 0],
  [-0.5, 0.2 * k],
  [-0.41, 0],
])
const FISH_LIFE = 1.1 // 1匹が跳ねて戻るまで

/** 行動: 魚（8角の胴と、切れ込みのある尾の薄い板）5〜7 匹が、輪の上の点から順に跳ね出し、輪に沿って 50° 進む弧を描いて輪へ戻る */
function fishes(c: Ctx) {
  const S = c.size
  const n = 5 + Math.floor(c.rnd(0) * 3)
  const way = c.rnd(1) < 0.5 ? 1 : -1
  const base = c.rnd(2) * TAU
  const gap = (c.D - FISH_LIFE) / (n - 1)
  const arc = rad(50)
  const high = 0.45 * S
  const look = norm(cross(toWorld(c.view.u), toWorld(c.view.r)), c.fwd) // カメラの前（向きの正負は、板には関係しない）
  const length = 0.35 * S
  for (let i = 0; i < n; i++) {
    const p = (c.s - i * gap) / FISH_LIFE
    if (p <= 0 || p >= 1) continue
    const a = smooth(p / 0.15) * (1 - smooth((p - 0.85) / 0.15))
    if (!seen(c, a)) continue
    const angle = base + way * ((i / n) * TAU + arc * p)
    const pos: Vec3 = { x: c.at.x + Math.cos(angle) * c.ring, y: c.at.y + Math.sin(angle) * c.ring, z: high * Math.sin(Math.PI * p) }
    const ahead = norm(
      { x: -Math.sin(angle) * way * arc * c.ring, y: Math.cos(angle) * way * arc * c.ring, z: high * Math.PI * Math.cos(Math.PI * p) },
      UP,
    )
    const side = norm(cross(look, ahead), UP) // 体の幅の向き（面が、なるべくカメラを向く）
    const color = paint(c, c.color, a)
    for (const part of [FISH_BODY, ...FISH_TAIL]) addSolid(c.solid, plate(part, 0.012 * S, pos, mul(ahead, length), mul(side, length), color))
  }
}

// ---- もの: 波紋 ----

const RIPPLE_NEXT = 0.28 // 次の場所が始まるまで
const RIPPLE_LAYER = 0.22 // 同じ場所の次の輪が始まるまで
const RIPPLE_LIFE = 0.9

/** もの: 語のまわりの床のランダムな点 1〜3 か所に、少しずつずれて、細い管の輪が 3 重に広がる（広がるほど細く薄く）。物は描かない */
function ripples(c: Ctx) {
  const S = c.size
  const n = 1 + Math.floor(c.rnd(0) * 3)
  for (let i = 0; i < n; i++) {
    const spot = ground(c, (c.rnd(1, i) - 0.5) * 2.4 * S, (c.rnd(2, i) - 0.5) * 2.4 * S)
    for (let k = 0; k < 3; k++) {
      const p = (c.s - i * RIPPLE_NEXT - k * RIPPLE_LAYER) / RIPPLE_LIFE
      if (p <= 0 || p >= 1) continue
      const a = smooth(p / 0.08) * (1 - p)
      if (!seen(c, a)) continue
      const section = c.width * (0.75 - 0.55 * p)
      const radius = S * (0.05 + 0.5 * (1 - (1 - p) ** 1.5))
      // 高さは低く（低い視点でも、円の中が抜けて、波紋に見える）
      addSolid(c.solid, tube(ringPoints(spot, radius, paint(c, c.color, a)), section, section * 0.35, true))
    }
  }
}

// ---- 性質: 輪が溶けて戻る ----

const MELT_IN = 0.3 // 平らな輪が金属の輪になる時間
const MELT_END = 1.5 // ここから、全体が落ちながら薄れる
const GONE_AT = 1.9 // 消え切る。ここから、平らな輪を描き直す
const REDRAW = 0.6 // 描き直す時間（残りは、描き終わった輪のまま）
const DRIP_SIDES = 8 // しずくの断面の角の数
const SAG_WIDTH = 0.32 // しずくに引かれて、輪がたわむ幅（ラジアン）

/** 平らな輪を、輪の上の点 from から p（0〜1）周ぶんだけ描く。p が 1 なら、wire.ts の ringSolids の平らな輪と同じ形 */
function flatArc(c: Ctx, flat: FlatRing, from: number, p: number, alpha: number) {
  if (p <= 0 || alpha <= 0) return
  const color: Rgba = { r: flat.color.r, g: flat.color.g, b: flat.color.b, a: flat.alpha * alpha } // 元の輪の濃さのまま（fxAlpha は掛けない）
  const all = ringPoints(c.at, c.ring, color)
  if (p >= 1) {
    addSolid(c.solid, floorRibbon(all, flat.width, true))
    return
  }
  const end = p * RING_SEGMENTS
  const path: PathPoint[] = Array.from({ length: Math.floor(end) + 1 }, (_, i) => all[(from + i) % RING_SEGMENTS])
  const a = all[(from + Math.floor(end)) % RING_SEGMENTS]
  const b = all[(from + Math.floor(end) + 1) % RING_SEGMENTS]
  const k = end - Math.floor(end)
  path.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: 0, color })
  addSolid(c.solid, floorRibbon(path, flat.width))
}

/**
 * 性質: 語の平らな輪が、厚みの付いた金属の輪になり、4〜7 か所からしずくが床の下へどろっと伸びる（輪は引かれてたわみ、細くなる）。
 * 全体が落ちながら薄れて消え、元の平らな輪が1か所から一周して描き直される
 */
function melt(c: Ctx) {
  const S = c.size
  const grow = smooth(c.s / MELT_IN)
  const from = Math.floor(c.rnd(0) * RING_SEGMENTS)
  if (c.flat) {
    flatArc(c, c.flat, from, 1, 1 - grow) // 始めは、元の平らな輪と入れ替わる
    if (c.s >= GONE_AT) flatArc(c, c.flat, from, smooth((c.s - GONE_AT) / REDRAW), 1)
  }
  const drop = clamp01((c.s - MELT_END) / (GONE_AT - MELT_END))
  const a = grow * (1 - smooth(drop))
  if (c.s >= GONE_AT || !seen(c, a)) return
  const color = paint(c, c.color, a)
  const soft = smooth((c.s - MELT_IN) / (MELT_END - MELT_IN)) // 溶けた進み
  const fall = 0.6 * S * drop * drop
  const thick = c.width * (1.6 - 0.85 * soft) * grow // 輪の太さ（だんだん細くなる）
  const n = 4 + Math.floor(c.rnd(1) * 4)
  const drips = Array.from({ length: n }, (_, j) => {
    const start = MELT_IN + c.rnd(2, j) * 0.4
    const q = clamp01((c.s - start) / (GONE_AT - 0.15 - start))
    return { angle: ((j + (c.rnd(3, j) - 0.5) * 0.7) / n + c.rnd(4)) * TAU, q, length: (0.12 + c.rnd(5, j) * 0.83) * S * q ** 2 }
  })
  /** 輪の、その角度の所の下がり（全体が少しと、しずくのある所） */
  const sag = (angle: number) =>
    drips.reduce((sum, d) => {
      const diff = Math.atan2(Math.sin(angle - d.angle), Math.cos(angle - d.angle))
      return sum + 0.12 * S * smooth(d.q * 1.4) * Math.exp(-((diff / SAG_WIDTH) ** 2))
    }, 0.04 * S * soft)
  const ring = ringPoints(c.at, c.ring, color).map((p, i) => ({ ...p, z: -sag((i / RING_SEGMENTS) * TAU) - fall }))
  addSolid(c.solid, tube(ring, thick, thick, true))
  const body = c.width * 1.6 // しずくの太さの元
  for (const d of drips) {
    const swell = smooth(d.q / 0.35)
    if (swell <= 0) continue
    const top = -sag(d.angle) - fall + thick * 0.5 // 輪の中から垂れる
    const len = d.length + body * swell
    const bulb = body * (0.55 + 0.4 * d.q) * swell // 先のふくらみの半径
    const head = Math.min(len * 0.6, bulb * 2.6) // ふくらみの高さ
    const stem = len - head
    const neck = body * (0.5 - 0.2 * d.q) * swell
    const p = { x: c.at.x + Math.cos(d.angle) * c.ring, y: c.at.y + Math.sin(d.angle) * c.ring }
    addSolid(
      c.solid,
      lathe(
        p,
        [
          { z: top, r: neck },
          { z: top - stem * 0.3, r: neck * 0.9 },
          { z: top - stem * 0.65, r: neck * 0.8 },
          { z: top - stem, r: neck },
          { z: top - stem - head * 0.34, r: bulb * 0.72 },
          { z: top - stem - head * 0.65, r: bulb },
          { z: top - stem - head * 0.88, r: bulb * 0.72 },
          { z: top - len, r: 0 },
        ],
        DRIP_SIDES,
        color,
      ),
    )
  }
}

// ---- 概念: 金属の幕 ----

const CURTAIN_IN = 0.6 // 一周して出る時間
const CURTAIN_HOLD = 0.4 // 止まる時間（残りが、消える時間）
const FOLDS = 11 // ひだの数
const FOLD_STEPS = 6 // ひだ1つの分け方
const CURL = rad(75) // 端がすぼまる長さ（角度）

/**
 * 概念: 輪の真上に、ひだのある薄い金属の幕。輪の上の1か所から一周して出て、少し止まり、同じ向きにもう一回りしながら、
 * 出始めた所から順に消える。動いている端は、低くすぼまって内へ巻く
 */
function curtain(c: Ctx) {
  const S = c.size
  const leave = CURTAIN_IN + CURTAIN_HOLD
  const head = TAU * smooth(c.s / CURTAIN_IN) // 出ている所の前の端（出始めからの角度）
  const tail = TAU * smooth((c.s - leave) / (c.D - leave)) // 後ろの端
  if (head - tail < 0.02 || !seen(c, 1)) return
  const end = Math.min(CURL, TAU - (head - tail)) // 端のすぼまる長さ。輪が閉じるにつれて 0（つなぎ目が出ない）
  const high = Math.max(0.45 * S, c.lift + 0.3 * S) // 浮いている言葉が隠れる高さ
  const way = c.rnd(0) < 0.5 ? 1 : -1
  const from = c.rnd(1) * TAU
  const step = TAU / (FOLDS * FOLD_STEPS)
  const between = Array.from({ length: FOLDS * FOLD_STEPS + 1 }, (_, i) => i * step).filter((phi) => phi > tail + 1e-3 && phi < head - 1e-3)
  /** 出始めから phi の所の、幕の縦の1列（裾・真ん中・上） */
  const column = (phi: number) => {
    const angle = from + way * phi
    const rise = end < 1e-3 ? 1 : smooth((head - phi) / end) * smooth((phi - tail) / end)
    const wave = Math.sin(angle * FOLDS)
    const color = paint(c, mixRgb({ r: 0, g: 0, b: 0 }, c.color, 0.82 + 0.18 * wave), 1) // 奥へ入るひだは、少し暗く
    const points = [0.16, 0.13, 0.09].map((swing, row) => {
      const r = c.ring * (1 + swing * wave - 0.28 * (1 - rise))
      return { x: c.at.x + Math.cos(angle) * r, y: c.at.y + Math.sin(angle) * r, z: high * rise * (row / 2) }
    })
    return { points, color }
  }
  const columns = [tail, ...between, head].map(column)
  const forward = toWorld(c.view.f)
  // 手前の面から順に並べる（描くと奥行きが書かれ、奥の幕は手前の幕に隠れる。透けて重なると、ひだが読めなくなるため）
  const depth = (i: number) => (columns[i].points[1].x + columns[i + 1].points[1].x) * forward.x + (columns[i].points[1].y + columns[i + 1].points[1].y) * forward.y
  const order = Array.from({ length: columns.length - 1 }, (_, i) => i).sort((a, b) => depth(a) - depth(b))
  for (const i of order) {
    for (let row = 0; row < 2; row++) {
      const band = [columns[i], columns[i + 1]].map(({ points, color }): RibbonPoint => {
        const low = points[row]
        const up = points[row + 1]
        return { ...mul(add(low, up), 0.5), h: mul(add(up, mul(low, -1)), 0.5), color }
      })
      addSolid(c.solid, ribbon(band))
    }
  }
}

const SHAPES: Record<string, (c: Ctx) => void> = {
  人: footprints,
  生物: leaves,
  現象: rings,
  時間: clock,
  場所: town,
  行動: fishes,
  もの: ripples,
  性質: melt,
  概念: curtain,
}

/** 時刻 t（秒。出し始めから）の、カテゴリの演出の立体と光。始まる前・終わったあと・無いカテゴリは空 */
export function fxShapes(input: FxInput): FxShapes {
  const solid = emptySolid()
  const glows: FxGlow[] = []
  const D = DURATION[input.category]
  if (D === undefined || input.t < 0) return { solid, glows }
  const s = input.t * input.speed
  if (s >= D) return { solid, glows }
  SHAPES[input.category]({
    ...input,
    s,
    u: s / D,
    D,
    rnd: (i, j = 0) => unit(input.seed, i, j),
    fwd: { x: Math.cos(input.yaw), y: Math.sin(input.yaw), z: 0 },
    right: { x: -Math.sin(input.yaw), y: Math.cos(input.yaw), z: 0 },
    solid,
    glows,
  })
  return { solid, glows }
}

// ---- 出す順番 ----

/** 演出の長さ（秒）。fxSpeed が大きいほど短い */
const lengthOf = (category: string, tuning: Pick<FirstTuning, 'fxSpeed'>): number => fxDurationMs(category, tuning) / 1000

/**
 * 現在地とつながっている語（targets）の演出を、いつ出すかの時間割。純粋で、同じ seed なら同じ並び。
 * 語の並びは seed で混ぜる。
 *  1. 到着（t = 0）と同時に ceil(N/2) 個、2. その演出が全部終わると同時に残りの ceil(残り/2) 個、3. また全部終わると同時に残り全部（空の段は飛ばす）
 *  4. そのあとは fxGap 秒おいて 1〜2 個（乱数）。出した回数が一番少ない語から、乱数で選ぶ。全部終わって fxGap 秒おいて、次の 1〜2 個。ずっと続ける
 * 段が「終わる」のは、その段の演出のうち一番長いものが終わったとき。
 * t（到着からの秒）までに始まったものを返す。activeOnly が true なら、そのうち t でまだ出ているものだけ（毎コマ呼ぶ側が、長く経ったあとの配列を小さく保つため）
 */
export function fxSchedule(
  targets: { word: string; category: string }[],
  seed: string,
  t: number,
  tuning: Pick<FirstTuning, 'fxSpeed' | 'fxGap'>,
  activeOnly = false,
): FxShow[] {
  const N = targets.length
  if (N === 0) return []
  const order = targets.map((_, i) => i).sort((a, b) => unit(seed, a, 7) - unit(seed, b, 7)) // 混ぜた並び
  const count = new Array<number>(N).fill(0) // 語ごとに出した回数
  const out: FxShow[] = []
  let at = 0 // 次に出す時刻
  /** 語の並びの番号たち（targets の番号）を、時刻 at に出す。全部終わる時刻（一番長いものの終わり）を返す */
  const emit = (ids: number[]): number => {
    let end = at
    for (const i of ids) {
      const { word, category } = targets[i]
      const len = lengthOf(category, tuning)
      if (!activeOnly || at + len > t) out.push({ word, category, seed: `${seed}|${word}|${count[i]}`, start: at })
      count[i]++
      end = Math.max(end, at + len)
    }
    return end
  }
  // 最初の3段（半分 → 残りの半分 → 残り）
  const a = Math.ceil(N / 2)
  const b = Math.ceil((N - a) / 2)
  const waves = [order.slice(0, a), order.slice(a, a + b), order.slice(a + b)]
  for (const ids of waves) {
    if (ids.length === 0) continue
    if (at > t) return out
    at = emit(ids)
  }
  at += tuning.fxGap
  // そのあと: 1〜2 個ずつ
  for (let n = 0; at <= t; n++) {
    const k = Math.min(N, unit(seed, n, 100) < 0.5 ? 1 : 2)
    const key = (i: number) => count[i] + unit(`${seed}|c${n}`, i, 3) * 0.5 // 回数が少ない順。同じ回数は乱数で
    const picked = targets.map((_, i) => i).sort((x, y) => key(x) - key(y)).slice(0, k)
    at = emit(picked) + tuning.fxGap
  }
  return out
}
