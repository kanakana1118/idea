// 017 一人称のカテゴリの演出の計算。純粋な関数だけ（状態も DOM も three も触らない。入力が同じなら、いつも同じ答え）。
// 一人称で、現在地とつながっている語に、その語のカテゴリ（9種）の演出を、決まった順番で出し続ける（fxSchedule）。形は 016 の figures.ts（小瓶の粒と同じ）、
// 色は小瓶の粒と同じ決め方（呼ぶ側が base を渡す）、2.5D（明るい・中・暗い）の塗り分けは facets.ts。
//
// 流れ: fxElements（世界の空間に立つ板。位置 x, y, z・大きさ・画面の回転・面ごとの濃さ）→ fxPolys（画面の多角形にする）。
// 形は、いつもカメラを向く板（画面の回転だけ持つ）。大きさは世界の座標で決め、写すときに本当の遠近（focal / depth）で px にする。
// 座標: 世界は (x, y)（y は下向き）と高さ z（上向き）。形の中は、単位の大きさ（半径およそ 1。y は下向き）
import { unit } from './effects'
import { fanFaces, mix, rgba, strokePolys, toneColor, WHITE, regularPolygon, rect, type Poly, type Pt, type Tone } from './facets'
import { figureShape, FIGURE_OF } from './figures'
import { project3, type FirstView } from './first'
import type { Rgb } from './attrColor'
import type { FirstTuning } from './tuning'

/** 演出の置き場所: x, y は、その語の位置（床の点）。yaw は、到着したときのカメラの向き（左右の向きの元） */
export type FxAnchor = { x: number; y: number; yaw: number }
/** 出す演出の1つ。start は、現在地に着いてからの秒 */
export type FxShow = { word: string; category: string; seed: string; start: number }

/** 形の1つの面。tone は 1＝明るい・0＝中・-1＝暗い。shaded は扇形に3段で塗る。lift は白へ寄せる割合（省くと要素の lift）。a は濃さの倍率 */
export type FxPart = { pts: Pt[]; tone: Tone; shaded?: boolean; lift?: number; a?: number; stroke?: boolean; color?: Rgb }
/** 形の線（針・葉脈など）。w は単位の太さ */
export type FxLine = { pts: Pt[]; w: number; tone?: Tone }
/** 世界の空間に立つ板。x, y, z は形の原点（単位の (0, 0)）の世界の位置、size は単位 1 の世界の長さ、rot は画面の回転（ラジアン。時計回りが正） */
export type FxElement = {
  x: number
  y: number
  z: number
  size: number
  rot: number
  alpha: number
  lift?: number
  color?: Rgb
  parts: FxPart[]
  lines: FxLine[]
  // ---- 光（lumen の light）のときだけ付く。fxLightElements の戻り値にだけあり、fxElements の戻り値には無い ----
  glows?: FxGlow[] // 形の後ろ・まわりのやわらかい光（板の座標）
  back?: number // 後ろの光の大きさの倍率（省くと 1）
  boxFrom?: number // 後ろの光の大きさを決める形は、parts のこの番号から（省くと 0。さす光の筋を除くため）
  noEdge?: boolean // 明るい輪郭の線を引かない（残像）
  free?: boolean // 長さの前後 15% の決まり（形の濃さの上がり下がり・後ろの光）を通さない（足した光の扇）
}
/** 板の座標（単位。y は下向き）の光の1つ。r は半径、a は強さ（後ろの光なら 0.25。呼ぶ側が glow を掛ける）、flat は縦のつぶれ（床に沿った光）、lift は白へ寄せる割合、ring は輪 */
export type FxGlow = { x: number; y: number; r: number; a: number; flat?: number; lift?: number; ring?: boolean; front?: boolean }

/** カテゴリごとの長さ（秒。fxSpeed で割る前） */
const DURATION: Record<string, number> = {
  人: 1.6,
  生物: 2,
  現象: 1.6,
  時間: 1.6,
  場所: 2.4,
  行動: 1.1,
  もの: 1.4,
  性質: 1.6,
  概念: 1.2,
}

/** 演出があるカテゴリか */
export const hasFx = (category: string | null | undefined): category is string => !!category && category in DURATION && category in FIGURE_OF

/** 演出の長さ（ms）。fxSpeed が大きいほど短い */
export const fxDurationMs = (category: string, tuning: Pick<FirstTuning, 'fxSpeed'>): number => ((DURATION[category] ?? 0) / tuning.fxSpeed) * 1000

// ---- 小さな道具 ----

const TAU = Math.PI * 2
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}
/** 0〜1 の経過 u で、inEnd までに濃くなり、outStart から薄くなる */
const fade = (u: number, inEnd: number, outStart: number) => smooth(u / inEnd) * (1 - smooth((u - outStart) / (1 - outStart)))
const rad = (deg: number) => (deg * Math.PI) / 180

/** 点を、(px, py) のまわりに angle だけ回す（y は下向き。正が時計回り） */
const turnAt = (pts: Pt[], angle: number, px = 0, py = 0): Pt[] => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return pts.map(([x, y]) => [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c] as const)
}
const mirror = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [-x, y] as const)

/** 床の点 anchor から、右（画面の右）へ r・道の向きへ f だけ離れた世界の点 */
function around(a: FxAnchor, r: number, f: number): { x: number; y: number } {
  const rx = -Math.sin(a.yaw)
  const ry = Math.cos(a.yaw) // 右の向き（道の向きを上にして見たときの、画面の右）
  return { x: a.x + rx * r + Math.cos(a.yaw) * f, y: a.y + ry * r + Math.sin(a.yaw) * f }
}

const el = (x: number, y: number, z: number, size: number, alpha: number, parts: FxPart[], lines: FxLine[] = [], extra: Partial<FxElement> = {}): FxElement => ({
  x,
  y,
  z,
  size,
  rot: 0,
  alpha,
  parts,
  lines,
  ...extra,
})

/** 人形など、図形（figureShape）の面を、そのまま FxPart にする */
const partsOf = (fig: ReturnType<typeof figureShape>): FxPart[] => fig.parts.map((p) => ({ pts: p.pts, tone: p.tone, shaded: p.shaded }))
const linesOf = (fig: ReturnType<typeof figureShape>, w: number): FxLine[] => fig.lines.map((pts) => ({ pts, w, tone: -1 as Tone }))

// ---- カテゴリごとの演出 ----

/** 演出の形の下の高さ（fxSize の倍。語の文字にかからないよう、少し上に立たせる） */
const BASE_LIFT = 0.2

/** 光の扇の虹（赤・黄・緑・青・紫。語の色ではない） */
const RAINBOW: Rgb[] = [
  { r: 1, g: 0.25, b: 0.25 },
  { r: 1, g: 0.85, b: 0.25 },
  { r: 0.3, g: 1, b: 0.4 },
  { r: 0.3, g: 0.55, b: 1 },
  { r: 0.7, g: 0.4, b: 1 },
]

/**
 * 時刻 t（秒。出し始めから）の、カテゴリの演出を作る世界の板の並び（描く順。終わったあとは空）。
 * seed は出し始めに決めた文字（同じ seed なら同じ演出）。形は、語の文字の少し上（BASE_LIFT）に立つ
 */
export function fxElements(category: string, seed: string, t: number, anchor: FxAnchor, tuning: Pick<FirstTuning, 'fxSize' | 'fxSpeed'>): FxElement[] {
  return make(category, seed, t, anchor, tuning, null)
}

/** 光（lumen の light）のときの強さ。呼ぶ側が掛ける数 */
type Lit = { glow: number }

function make(category: string, seed: string, t: number, anchor: FxAnchor, tuning: Pick<FirstTuning, 'fxSize' | 'fxSpeed'>, lit: Lit | null): FxElement[] {
  const D = DURATION[category]
  if (D === undefined || t < 0) return []
  const s = t * tuning.fxSpeed // 演出の中の秒（fxSpeed を掛けた）
  const u = s / D
  if (u >= 1) return []
  const S = tuning.fxSize
  const rnd = (i: number, j = 0) => unit(seed, i, j)
  let out: FxElement[] = []
  switch (category) {
    case '人':
      out = doll(s, u, anchor, S, rnd)
      break
    case '生物':
      out = leaves(u, anchor, S, rnd)
      break
    case '現象':
      out = fishes(s, u, anchor, S, rnd)
      break
    case '時間':
      out = clock(s, u, anchor, S, rnd, lit)
      break
    case '場所':
      out = house(u, anchor, S, rnd, lit)
      break
    case '行動':
      out = arrow(u, anchor, S, rnd)
      break
    case 'もの':
      out = apple(u, anchor, S, rnd, lit)
      break
    case '性質':
      out = prism(s, u, anchor, S, rnd, lit)
      break
    case '概念':
      out = lights(s, anchor, S, rnd, seed, lit)
      break
  }
  const lifted = out.map((e) => ({ ...e, z: e.z + BASE_LIFT * S }))
  return lit ? lightFinish(lifted, u, LIGHT_GAIN[category] ?? 1) : lifted
}

// ---- 光（lumen の light）: 形は足し合わせで描き、後ろにその語の色のやわらかい光を置く ----

/** 後ろの光の強さ（呼ぶ側が lumen.glow を掛ける）と、大きさ（形の大きさの倍率） */
const BACK_ALPHA = 0.25
const BACK_SIZE = 1.6
/** 光の演出の濃さ（足し合わせは重なると白くつぶれるので、fxAlpha にさらに掛ける。絵を見て決めた） */
export const FX_LIGHT_ALPHA = 1
/** カテゴリごとの、光の形の濃さの倍率（面が白に近い形は、足し合わせで白くつぶれるので下げる。絵を見て決めた） */
const LIGHT_GAIN: Record<string, number> = { 人: 0.85, 生物: 0.85, 現象: 0.85, 時間: 0.85, 場所: 0.85, 行動: 0.85, もの: 0.85, 性質: 0.85, 概念: 0.85 }
/** 残像: 動くカテゴリ。40ms おきに、lumen.trail 個、だんだん薄く（濃さ。4つめ以降は同じ） */
export const FX_TRAIL: ReadonlySet<string> = new Set(['人', '生物', '現象', '行動', 'もの'])
export const FX_TRAIL_STEP = 0.04
export const FX_TRAIL_ALPHA = [0.35, 0.2, 0.1, 0.06]

/** 後ろの光: 長さの最初から最後まで（先に灯り、あとから消える） */
const glowEnv = (u: number) => smooth(u / 0.15) * (1 - smooth((u - 0.85) / 0.15))
/** 形の濃さ: 長さの最初の 15% のあとから上がり、最後の 15% の前に下がり終える */
const formGate = (u: number) => smooth((u - 0.15) / 0.15) * (1 - smooth((u - 0.7) / 0.15))

/** 板の形（parts の boxFrom 番から）の、中心と、いちばん大きい半分の幅 */
function boxOf(e: FxElement): { cx: number; cy: number; half: number } {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  const eat = (pts: Pt[]) => {
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  }
  for (const p of e.parts.slice(e.boxFrom ?? 0)) eat(p.pts)
  for (const l of e.lines) eat(l.pts)
  if (x0 > x1) return { cx: 0, cy: 0, half: 0.5 }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, half: Math.max(0.3, (x1 - x0) / 2, (y1 - y0) / 2) }
}

/**
 * 板に、後ろの光を足し、形の濃さに長さの前後 15% の決まりを掛ける。光の強さは、板が出ているあいだ（今の濃さの 2.5 倍で頭打ち）の、最初から最後まで
 * （板の濃さが上がる前に灯り、下がったあとも残る）
 */
function lightFinish(els: FxElement[], u: number, gain: number): FxElement[] {
  const env = glowEnv(u)
  const gate = formGate(u)
  return els.map((e) => {
    if (e.free) return e
    const pres = Math.min(1, 2.5 * e.alpha) * env
    const box = boxOf(e)
    const glows: FxGlow[] = [{ x: box.cx, y: box.cy, r: box.half * BACK_SIZE * (e.back ?? 1), a: BACK_ALPHA * pres }]
    for (const g of e.glows ?? []) glows.push({ ...g, a: g.a * pres })
    return { ...e, alpha: e.alpha * gate * gain, glows }
  })
}

/**
 * 光（lumen の light）の演出の板。fxElements と同じ時刻・同じ乱数で、形は同じ。足したもの: 後ろの光・形の濃さの前後 15%・個別の光
 * （場所の煙・時間の針の光・ものの輪・概念の光の大きさ・性質の虹の扇）。glow は lumen.glow（0 なら、光の扇は出さない）。
 * 残像は、呼ぶ側が前の時刻（t − FX_TRAIL_STEP × k）で呼ぶ
 */
export function fxLightElements(category: string, seed: string, t: number, anchor: FxAnchor, tuning: Pick<FirstTuning, 'fxSize' | 'fxSpeed'>, glow: number): FxElement[] {
  return make(category, seed, t, anchor, tuning, { glow })
}

type Rnd = (i: number, j?: number) => number

/** 付け根 (px, py) から下へ長さ len の細長い四角（太さは上 w・下 w * 0.85）。腕・脚の面 */
const limb = (px: number, py: number, w: number, len: number): Pt[] => [
  [px - w, py],
  [px + w, py],
  [px + w * 0.85, py + len],
  [px - w * 0.85, py + len],
]

/**
 * 人: 6〜7 頭身の細長い人（頭は小さな六角形・胴は細く・腕と脚は長く細い、別々の面）が、床に立ち、脚と腕を付け根で小さく（18°）交互に振り、
 * わずかに弾みながら、ゆっくり短く歩く（片側 0.6 × fxSize。向きは左→右か右→左）。形は小瓶の人形（figures.ts）とは別に、ここで作る
 */
function doll(s: number, u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
  const dir = rnd(0) < 0.5 ? 1 : -1
  const phase = TAU * 1.4 * s // 1秒に 1.4 歩
  const swing = rad(18) * Math.sin(phase)
  const shoulderY = -0.5
  const hipY = -0.02
  // 脚（左・右）・腕（左・右）・胴・頭の順に描く。付け根のまわりに、左右を逆に振る（脚と腕は、同じ側が逆）
  const leg = (x: number, ang: number): FxPart => ({ pts: turnAt(limb(x, hipY, 0.045, 0.74), ang, x, hipY), tone: -1 })
  const arm = (x: number, ang: number): FxPart => ({ pts: turnAt(limb(x, shoulderY + 0.03, 0.035, 0.46), ang, x, shoulderY + 0.03), tone: -1 })
  const parts: FxPart[] = [
    leg(-0.055, swing),
    leg(0.055, -swing),
    arm(-0.17, -swing),
    arm(0.17, swing),
    { pts: [[-0.14, shoulderY], [0.14, shoulderY], [0.095, hipY], [-0.095, hipY]], tone: 0 }, // 胴（細い）
    { pts: regularPolygon(6, 0.11, 0, 0, -0.65), tone: 1, shaded: true }, // 頭（小さな六角形）
  ]
  const size = S * 0.75
  const p = around(a, dir * (-0.6 * S + 1.2 * S * u), 0)
  const bob = 0.03 * size * Math.abs(Math.sin(phase)) // 弾みは小さく
  return [el(p.x, p.y, size * 0.76 + bob, size, fade(u, 0.15, 0.85), parts)]
}

/** 生物: 1〜5枚の葉が、上からゆらゆら回りながら落ちて、床の近くで薄れる */
function leaves(u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
  const n = 1 + Math.floor(rnd(0) * 5)
  const out: FxElement[] = []
  for (let i = 0; i < n; i++) {
    const delay = rnd(1, i) * 0.3
    const v = clamp01((u - delay) / 0.7) // この葉の落ちる進み
    if (v <= 0) continue
    const ph = rnd(2, i) * TAU
    const p = around(a, (rnd(3, i) - 0.5) * 2 * S + Math.sin(v * TAU * 1.5 + ph) * 0.2 * S, (rnd(4, i) - 0.5) * 2.4 * S)
    const size = S * 0.5
    const z = size + 2.2 * S * (1 - v) // 根元の高さ（落ち切ると床の上）
    const fig = figureShape('leaf', (k) => unit(`${rnd(5, i)}`, k))
    out.push(el(p.x, p.y, z, size, smooth(v / 0.12) * (1 - smooth((v - 0.65) / 0.35)), partsOf(fig), linesOf(fig, 0.04), { rot: ph + v * 4 }))
  }
  return out
}

/** 現象: 7匹ほどの魚が、少しずつずれて、空中を横切る（進む向きを向き、ゆらゆら泳ぐ） */
function fishes(s: number, u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
  const dir = rnd(0) < 0.5 ? 1 : -1
  const fig = figureShape('fish', () => 0)
  const parts = partsOf(fig).map((p) => (dir < 0 ? { ...p, pts: mirror(p.pts) } : p)) // 魚は右向き。左へ進むときは鏡
  const L = S * 0.9
  const out: FxElement[] = []
  for (let i = 0; i < 7; i++) {
    const along = dir * (-L + 2 * L * u) + ((i % 3) - 1) * 0.3 * S + (rnd(1, i) - 0.5) * 0.2 * S
    const p = around(a, along, (rnd(2, i) - 0.5) * 1.4 * S)
    const z = S * (0.4 + ((i * 3) % 5) * 0.15)
    out.push(el(p.x, p.y, z, S * 0.4, fade(u, 0.15, 0.85), parts, [], { rot: 0.14 * Math.sin(s * 9 + i * 1.3) }))
  }
  return out
}

/** 時間: 時計の針が1時間分ガコンと動く。短い針は、ランダムな数字から 30° を 0.12 秒で進み、少し行き過ぎて戻る。長い針は 12 */
function clock(s: number, u: number, a: FxAnchor, S: number, rnd: Rnd, lit: Lit | null): FxElement[] {
  const fig = figureShape('clock', () => 0)
  const hour = Math.floor(rnd(0) * 12)
  const dt = s - 0.45 * DURATION['時間'] // 動き出してからの秒
  let move = 0 // 短い針の進んだ角度
  if (dt >= 0) move = dt < 0.12 ? rad(33) * (dt / 0.12) : rad(30) + rad(3) * (1 - smooth((dt - 0.12) / 0.15)) // 行き過ぎて、戻る
  const hand = (len: number, ang: number): Pt[] => [
    [0, 0],
    [Math.sin(ang) * len, -Math.cos(ang) * len],
  ]
  const lines = [
    ...fig.lines.slice(2).map((pts) => ({ pts, w: 0.05, tone: -1 as Tone })), // 文字盤の目盛り（針の2本は、角度から作る）
    { pts: hand(0.4, rad(hour * 30) + move), w: 0.1, tone: -1 as Tone },
    { pts: hand(0.62, 0), w: 0.07, tone: -1 as Tone },
  ]
  const jolt = dt > 0 && dt < 0.25 ? 0.07 * Math.sin(dt * 45) * (1 - dt / 0.25) : 0 // 動く瞬間に、時計が少し揺れる
  const size = S * 0.8
  const p = around(a, 0, 0)
  const extra: Partial<FxElement> = { rot: jolt }
  if (lit && dt >= 0 && dt < 0.2) {
    // 光: 動いた瞬間、短い針の先に小さな光（0.2 秒）
    const ang = rad(hour * 30) + move
    extra.glows = [{ x: Math.sin(ang) * 0.4, y: -Math.cos(ang) * 0.4, r: 0.17, a: 0.55 * (1 - smooth(dt / 0.2)), lift: 0.4, front: true }]
  }
  return [el(p.x, p.y, size * 1.05, size, fade(u, 0.15, 0.85), partsOf(fig), lines, extra)]
}

/**
 * 場所: 積み木の家（1〜3段）が現れ、煙が立ち上ってから、家が消える。段ごとの四角を、乱数で少しずつ左右にずらして積む（窓と戸は無し）。
 * いちばん上の段に三角の屋根と煙突を載せ、煙突から八角形の煙が3〜4つ昇って広がり薄れる
 */
function house(u: number, a: FxAnchor, S: number, rnd: Rnd, lit: Lit | null): FxElement[] {
  const n = 1 + Math.floor(rnd(0) * 3)
  const floorH = 0.6
  const bottom = 0.8
  const top = bottom - floorH * n // 積み木の上の y
  const blocks: { x0: number; x1: number; y0: number; y1: number }[] = []
  for (let k = 0; k < n; k++) {
    const half = 0.5 + rnd(1, k) * 0.25 // 段ごとに幅が違う
    const cx = (rnd(2, k) - 0.5) * 0.4 // 左右へ少しずらす
    blocks.push({ x0: cx - half, x1: cx + half, y0: bottom - floorH * (k + 1), y1: bottom - floorH * k })
  }
  const roof = blocks[n - 1]
  const roofMid = (roof.x0 + roof.x1) / 2
  const roofHalf = (roof.x1 - roof.x0) / 2 + 0.15
  const chimneyX = roofMid + roofHalf * 0.45 // 煙突は、屋根の右寄り
  const chimneyTop = top - 0.72
  const parts: FxPart[] = []
  parts.push({ pts: rect(chimneyX - 0.1, chimneyTop, chimneyX + 0.1, top - 0.05), tone: -1 }) // 煙突（屋根の後ろ）
  for (const b of blocks) parts.push({ pts: rect(b.x0, b.y0, b.x1, b.y1), tone: 0 })
  parts.push({ pts: [[roofMid - roofHalf, top], [roofMid, top - 0.6], [roofMid + roofHalf, top]], tone: 1 }) // 三角の屋根
  const size = S * 0.6
  const p = around(a, 0, 0)
  const houseAlpha = fade(u, 0.15, 0.85)
  const out: FxElement[] = [el(p.x, p.y, bottom * size, size, houseAlpha, parts)]
  // 煙: 八角形（2.5D）が3〜4つ、煙突の上から昇って、広がりながら薄れる（家と同じ板の座標）
  const puffs = 3 + Math.floor(rnd(3) * 2)
  const smoke: FxPart[] = []
  const puffGlows: FxGlow[] = []
  for (let k = 0; k < puffs; k++) {
    const v = clamp01((u - 0.2 - k * 0.1) / 0.32)
    if (v <= 0 || v >= 1) continue
    const r = 0.12 + 0.24 * v
    const cx = chimneyX + 0.1 + 0.22 * v + (rnd(4, k) - 0.5) * 0.1
    const cy = chimneyTop - 0.1 - 1.5 * v
    if (lit) {
      // 光: 煙は、八角形の面をやめ、やわらかい光のかたまりで昇る（数・昇り方・広がって薄れるのは同じ）
      puffGlows.push({ x: cx, y: cy, r: r * 1.8, a: Math.sin(Math.PI * v) * 0.55, lift: 0.55 })
      continue
    }
    smoke.push({ pts: regularPolygon(8, r, Math.PI / 8, cx, cy), tone: 0, shaded: true, lift: 0.55, a: Math.sin(Math.PI * v) * 0.9, stroke: false })
  }
  if (smoke.length > 0) out[0] = { ...out[0], parts: [...parts, ...smoke] }
  if (puffGlows.length > 0) out[0] = { ...out[0], glows: puffGlows }
  return out
}

/** 行動: 矢が、左・右・斜め下のどれかへ（水平から真下までの、ランダムな向き。上向きは無し）、加速して短く飛んでいって薄れる */
function arrow(u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
  const phi = (rnd(0) < 0.5 ? 1 : -1) * (Math.PI / 2 + rnd(1) * (Math.PI / 2)) // 上から時計回りの角度。右（90°）〜真下（180°）か、左（-90°）〜真下（-180°）
  const fig = figureShape('arrow', () => 0)
  const dist = 3 * S * u * u // 加速
  const side = Math.sin(phi) * dist
  const p = around(a, side, 0)
  const size = S * 0.7
  return [el(p.x, p.y, S * 1.2 + Math.cos(phi) * dist, size, fade(u, 0.08, 0.6), partsOf(fig), [], { rot: phi - Math.PI / 4 })] // 矢は右上（45°）向きの形
}

/** もの: りんごが、その語のまわりのランダムな点へ落ち、小さく跳ねて薄れる */
function apple(u: number, a: FxAnchor, S: number, rnd: Rnd, lit: Lit | null): FxElement[] {
  const p = around(a, (rnd(0) - 0.5) * 2.4 * S, (rnd(1) - 0.5) * 2.4 * S)
  const size = S * 0.45
  const fall = 0.55
  const land = size * 0.9 // 床に着いたときの高さ
  let z: number
  if (u < fall) z = land + 2.4 * S * (1 - (u / fall) ** 2) // 重力で落ちる
  else {
    const b = clamp01((u - fall) / 0.2)
    z = land + 0.35 * S * 4 * b * (1 - b) // 1回、小さく跳ねる
  }
  const extra: Partial<FxElement> = {}
  const ring = clamp01(((u - fall) * DURATION['もの']) / 0.4)
  if (lit && ring > 0 && ring < 1) {
    // 光: 落ちた所に、床に沿った（横長につぶれた）小さな光の輪が広がって消える（0.4 秒）。床は、板の中心から z / size だけ下
    extra.glows = [{ x: 0, y: z / size, r: 0.6 + 2 * ring, a: (1 - ring) * smooth(ring / 0.1), flat: 0.3, ring: true }]
  }
  return [el(p.x, p.y, z, size, fade(u, 0.08, 0.75), partsOf(figureShape('apple', () => 0)), [], extra)]
}

/** 性質: プリズムに、ランダムな向きから細い光の筋が伸びて当たり、当たった面が明るくなる */
function prism(s: number, u: number, a: FxAnchor, S: number, rnd: Rnd, lit: Lit | null): FxElement[] {
  const psi = rnd(0) * TAU // 光が来る向き（上から時計回り）
  const out3: Pt = [Math.sin(psi), -Math.cos(psi)]
  const fig = figureShape('prism', () => 0)
  const grow = smooth((s - 0.15) / 0.4) // 0.4 秒で、筋が伸びる
  const far = 3.2
  const head = far - (far - 0.5) * grow
  const parts: FxPart[] = []
  if (grow > 0) {
    const n: Pt = [-out3[1] * 0.06, out3[0] * 0.06]
    const p1: Pt = [out3[0] * far, out3[1] * far]
    const p2: Pt = [out3[0] * head, out3[1] * head]
    parts.push({ pts: [[p1[0] + n[0], p1[1] + n[1]], [p2[0] + n[0], p2[1] + n[1]], [p2[0] - n[0], p2[1] - n[1]], [p1[0] - n[0], p1[1] - n[1]]], tone: 0, lift: 0.7, stroke: false })
  }
  parts.push(...partsOf(fig))
  const hit = smooth((s - 0.55) / 0.2) // 当たったあと、面が明るくなる
  const size = S * 0.7
  const p = around(a, 0, 0)
  // 筋の部品は、自分の lift（白に近い）。プリズムの面は、要素の lift（当たると明るい）
  const main = el(p.x, p.y, size * 0.75, size, fade(u, 0.1, 0.8), parts, [], { lift: 0.6 * hit, ...(lit ? { boxFrom: grow > 0 ? 1 : 0 } : {}) })
  if (!lit || lit.glow <= 0) return [main]
  // 光: さした光がプリズムに当たったあと、反対側へ、5本の細い光の扇（赤・黄・緑・青・紫の虹。開き 28°・長さは fxSize の 0.5 倍）が短く伸びて、薄れる
  const open = smooth((s - 0.58) / 0.35)
  const fanAlpha = smooth((s - 0.58) / 0.12) * (1 - smooth((s - 0.95) / 0.5))
  if (open <= 0 || fanAlpha <= 0) return [main]
  const base = Math.atan2(-out3[1], -out3[0]) // 反対側（さす向きの逆）
  const r0 = 0.55
  const len = (0.8 * S) / size
  const rays: FxPart[] = RAINBOW.flatMap((color, j) => {
    const th = base + rad(-14 + 7 * j)
    const dir: Pt = [Math.cos(th), Math.sin(th)]
    const nrm: Pt = [-dir[1], dir[0]]
    const reach = r0 + len * open
    // 根元から先へ、4つに分けて薄れる（面は1色なので、段で薄くする。先は 0 へ）
    return [0, 1, 2, 3].map((m): FxPart => {
      const a0 = r0 + ((reach - r0) * m) / 4
      const a1 = r0 + ((reach - r0) * (m + 1)) / 4
      const hw = (r: number) => 0.016 + 0.026 * ((r - r0) / len)
      return {
        pts: [
          [dir[0] * a0 + nrm[0] * hw(a0), dir[1] * a0 + nrm[1] * hw(a0)],
          [dir[0] * a1 + nrm[0] * hw(a1), dir[1] * a1 + nrm[1] * hw(a1)],
          [dir[0] * a1 - nrm[0] * hw(a1), dir[1] * a1 - nrm[1] * hw(a1)],
          [dir[0] * a0 - nrm[0] * hw(a0), dir[1] * a0 - nrm[1] * hw(a0)],
        ],
        tone: 0,
        color,
        a: [1, 0.62, 0.32, 0.1][m],
        stroke: false,
      }
    })
  })
  return [main, el(p.x, p.y, size * 0.75, size, fanAlpha, rays, [], { free: true })]
}

/** 概念: 1〜5個の光のマークが、道の先のまわりに、少しずつずれて現れ、大きく明るくなってから消える */
function lights(s: number, a: FxAnchor, S: number, rnd: Rnd, seed: string, lit: Lit | null): FxElement[] {
  const n = 1 + Math.floor(rnd(0) * 5)
  const out: FxElement[] = []
  for (let i = 0; i < n; i++) {
    const v = (s - i * 0.12) / 0.7
    if (v <= 0 || v >= 1) continue
    const p = around(a, (rnd(1, i) - 0.5) * 2.4 * S, (rnd(2, i) - 0.5) * 1.6 * S)
    const fig = figureShape('light', (k) => unit(`${seed}|l${i}`, k))
    const peak = 0.35
    const grow = smooth(v / peak) // 0.6→1.4 倍に大きくなって、明るくなる
    const fall = 1 - smooth((v - peak) / 0.3) // 山のあと、すぐ縮んで消える（大きな暗い形が残らないように）
    const size = S * 0.5 * (0.6 + 0.8 * grow) * (0.4 + 0.6 * fall)
    const extra: Partial<FxElement> = { lift: 0.8 * grow, rot: v * 1.2 }
    // 光: 灯る瞬間に、マークの後ろの光が 2.2 倍まで大きくなってから戻る
    if (lit) extra.back = 1 + 1.2 * Math.sin(Math.PI * clamp01((v - 0.05) / 0.5)) ** 2
    out.push(el(p.x, p.y, S * (0.4 + rnd(3, i) * 0.8), size, Math.min(1, v / 0.15) * fall, partsOf(fig), [], extra))
  }
  return out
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

// ---- 画面の多角形にする ----

const centroid = (pts: Pt[]): Pt => [pts.reduce((sum, p) => sum + p[0], 0) / pts.length, pts.reduce((sum, p) => sum + p[1], 0) / pts.length]

/**
 * 世界の板を、画面の多角形（Poly。画面の px・y は下向き）にする。遠い板から先（近い板が上）。
 * 大きさは、本当の遠近（世界の長さ × focal / depth。label の倍率の範囲には収めない）。
 * 濃さは、板の濃さ × 地平線のフェード × alpha（first.fxAlpha）。base は演出の色（板に color があればそちら）、shade は面の明暗の差（vial.facetShade）。カメラの後ろの板は出さない
 */
export function fxPolys(elements: FxElement[], view: FirstView, base: Rgb, shade: number, alpha: number): Poly[] {
  const items = elements.flatMap((e) => {
    const p = project3(view, { x: e.x, y: e.y, z: e.z })
    return p ? [{ e, p }] : []
  })
  items.sort((a, b) => b.p.depth - a.p.depth)
  const out: Poly[] = []
  for (const { e, p } of items) {
    const k = (e.size * view.focal) / p.depth // 単位 1 が何 px か
    const a = e.alpha * p.alpha * alpha
    if (a < 0.004) continue
    const c = Math.cos(e.rot)
    const s = Math.sin(e.rot)
    const place = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [p.x + (x * c - y * s) * k, p.y + (x * s + y * c) * k] as const)
    const lw = Math.min(2.2, Math.max(1, k * 0.03)) // 輪郭の太さ（px）
    const own = e.color ?? base
    for (const part of e.parts) {
      const lift = part.lift ?? e.lift ?? 0
      const col = lift > 0 ? mix(own, WHITE, lift) : own
      const pa = a * (part.a ?? 1)
      const outline = place(part.pts)
      if (part.shaded) {
        for (const f of fanFaces(outline, centroid(outline))) out.push({ pts: f.pts.slice(), color: rgba(toneColor(col, f.tone, shade * 1.5), pa), convex: true })
      } else {
        out.push({ pts: outline, color: rgba(toneColor(col, part.tone, shade * 1.5), pa) })
      }
      if (part.stroke !== false) out.push(...strokePolys(outline, lw, rgba(toneColor(col, -1, shade * 2), pa * 0.8), true))
    }
    const lineBase = e.lift ? mix(own, WHITE, e.lift) : own
    for (const l of e.lines) out.push(...strokePolys(place(l.pts), Math.max(1, l.w * k), rgba(toneColor(lineBase, l.tone ?? -1, shade * 2), a)))
  }
  return out
}

/** 光では、暗い面を黒へ寄せすぎない（足し合わせでは、暗い面は暗い光になるだけ。形が読めなくなるのを防ぐ） */
const toneShade = (tone: Tone, shade: number): number => (tone < 0 ? shade * 0.9 : shade * 1.5)

/** 光の輪郭線の太さ（px） */
const EDGE_PX = 1

/** 画面の光の1つ。中心（px）・大きさ・色（強さを掛けてある） */
export type FxGlowDraw = { sx: number; sy: number; w: number; h: number; color: Rgb }

/**
 * 光（lumen の light）の板を、画面の多角形（足し合わせで描く）と、画面の光（やわらかい光・輪）にする。輪郭の線は引かない。針・葉脈などの線は、白へ寄せた明るい線。
 * alpha は多角形の濃さ（fxAlpha × FX_LIGHT_ALPHA × 蒸発）、glowK は光の強さの倍率（lumen.glow × 蒸発）。光は、形の濃さとは別に、板ごとの強さで出す
 */
export function fxLightPolys(elements: FxElement[], view: FirstView, base: Rgb, shade: number, alpha: number, glowK: number): { polys: Poly[]; glows: FxGlowDraw[]; rings: FxGlowDraw[]; fronts: FxGlowDraw[] } {
  const polys: Poly[] = []
  const glows: FxGlowDraw[] = []
  const rings: FxGlowDraw[] = []
  const fronts: FxGlowDraw[] = [] // 形の手前に出す光（針の先の火花）
  for (const e of elements) {
    const p = project3(view, { x: e.x, y: e.y, z: e.z })
    if (!p) continue
    const k = (e.size * view.focal) / p.depth // 単位 1 が何 px か
    const c = Math.cos(e.rot)
    const s = Math.sin(e.rot)
    const own = e.color ?? base
    const a = e.alpha * p.alpha * alpha
    if (a >= 0.004) {
      const place = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [p.x + (x * c - y * s) * k, p.y + (x * s + y * c) * k] as const)
      for (const part of e.parts) {
        const lift = part.lift ?? e.lift ?? 0
        const own2 = part.color ?? own
        const col = lift > 0 ? mix(own2, WHITE, lift) : own2
        const pa = a * (part.a ?? 1)
        const outline = place(part.pts)
        if (part.shaded) {
          for (const f of fanFaces(outline, centroid(outline))) polys.push({ pts: f.pts.slice(), color: rgba(toneColor(col, f.tone, toneShade(f.tone, shade)), pa), convex: true })
        } else {
          polys.push({ pts: outline, color: rgba(toneColor(col, part.tone, toneShade(part.tone, shade)), pa) })
        }
        // 明るい細い輪郭（重なった形を見分ける。classic の暗い縁取りと同じ形。残像には付けない）
        if (part.stroke !== false && !e.noEdge) polys.push(...strokePolys(outline, EDGE_PX, rgba(mix(col, WHITE, 0.7), pa * 0.7), true))
      }
      const lineBase = mix(e.lift ? mix(own, WHITE, e.lift) : own, WHITE, 0.85) // 「明るい方を残す」では、面より明るい線だけが見える
      for (const l of e.lines) polys.push(...strokePolys(place(l.pts), Math.max(1, l.w * k), rgba(lineBase, a)))
    }
    for (const g of e.glows ?? []) {
      const str = g.a * p.alpha * glowK
      if (str < 0.004) continue
      const col = g.lift ? mix(own, WHITE, g.lift) : own
      const w = 2 * g.r * k
      const item = {
        sx: p.x + (g.x * c - g.y * s) * k,
        sy: p.y + (g.x * s + g.y * c) * k,
        w,
        h: w * (g.flat ?? 1),
        color: { r: col.r * str, g: col.g * str, b: col.b * str },
      }
      ;(g.front ? fronts : g.ring ? rings : glows).push(item)
    }
  }
  return { polys, glows, rings, fronts }
}
