// 017 一人称のカテゴリの演出の計算。純粋な関数だけ（状態も DOM も three も触らない。入力が同じなら、いつも同じ答え）。
// 一人称で言葉を押して進み始めたとき、行き先の語のカテゴリ（9種）の演出を1回出す。形は 016 の figures.ts（小瓶の粒と同じ）、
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

/** 演出の置き場所: anchor は、行き先の語の、道の先の床の点。yaw は道の向き（右の向きは、これから決める） */
export type FxAnchor = { x: number; y: number; yaw: number }
/** 演出を1回出すための決まり（出し始めに決める） */
export type FxStart = { category: string; seed: string; anchor: FxAnchor; view?: FirstView; fit?: FxFit }
/** 置き場所の調整: k は全体（位置と大きさ）の縮め方、shift は anchor を手前（カメラ側。道の向きの逆）へ寄せる世界の長さ */
export type FxFit = { k: number; shift: number }

/** 形の1つの面。tone は 1＝明るい・0＝中・-1＝暗い。shaded は扇形に3段で塗る。lift は白へ寄せる割合（省くと要素の lift）。a は濃さの倍率 */
export type FxPart = { pts: Pt[]; tone: Tone; shaded?: boolean; lift?: number; a?: number; stroke?: boolean }
/** 形の線（針・葉脈など）。w は単位の太さ */
export type FxLine = { pts: Pt[]; w: number; tone?: Tone }
/** 世界の空間に立つ板。x, y, z は形の原点（単位の (0, 0)）の世界の位置、size は単位 1 の世界の長さ、rot は画面の回転（ラジアン。時計回りが正） */
export type FxElement = { x: number; y: number; z: number; size: number; rot: number; alpha: number; lift?: number; parts: FxPart[]; lines: FxLine[] }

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

/** 演出が終わったか。t は、出し始めからの秒 */
export const fxDone = (category: string, t: number, tuning: Pick<FirstTuning, 'fxSpeed'>): boolean => t * 1000 >= fxDurationMs(category, tuning)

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

/**
 * 時刻 t（秒。出し始めから）の、カテゴリの演出を作る世界の板の並び（描く順。終わったあとは空）。
 * seed は出し始めに決めた文字（同じ seed なら同じ演出）。view は、カメラが最後に着く先の視点（「もの」が必ず見える所に落ちるため。省くと見える範囲は調べない）
 */
export function fxElements(category: string, seed: string, t: number, anchor: FxAnchor, tuning: Pick<FirstTuning, 'fxSize' | 'fxSpeed'>, view?: FirstView, fit?: FxFit): FxElement[] {
  if (!fit || (fit.k === 1 && fit.shift === 0)) return rawElements(category, seed, t, anchor, tuning, view)
  // 置き場所の調整: anchor を手前へ寄せ、その床の点を中心に、位置（高さも）と大きさを k 倍にする
  const a: FxAnchor = { ...anchor, x: anchor.x - Math.cos(anchor.yaw) * fit.shift, y: anchor.y - Math.sin(anchor.yaw) * fit.shift }
  return rawElements(category, seed, t, a, tuning, view).map((e) => ({ ...e, x: a.x + (e.x - a.x) * fit.k, y: a.y + (e.y - a.y) * fit.k, z: e.z * fit.k, size: e.size * fit.k }))
}

function rawElements(category: string, seed: string, t: number, anchor: FxAnchor, tuning: Pick<FirstTuning, 'fxSize' | 'fxSpeed'>, view?: FirstView): FxElement[] {
  const D = DURATION[category]
  if (D === undefined || t < 0) return []
  const s = t * tuning.fxSpeed // 演出の中の秒（fxSpeed を掛けた）
  const u = s / D
  if (u >= 1) return []
  const S = tuning.fxSize
  const rnd = (i: number, j = 0) => unit(seed, i, j)
  switch (category) {
    case '人':
      return doll(s, u, anchor, S, rnd)
    case '生物':
      return leaves(u, anchor, S, rnd)
    case '現象':
      return fishes(s, u, anchor, S, rnd)
    case '時間':
      return clock(s, u, anchor, S, rnd)
    case '場所':
      return house(u, anchor, S, rnd)
    case '行動':
      return arrow(u, anchor, S, rnd)
    case 'もの':
      return apple(u, anchor, S, rnd, view)
    case '性質':
      return prism(s, u, anchor, S, rnd)
    case '概念':
      return lights(s, anchor, S, rnd, seed)
  }
  return []
}

type Rnd = (i: number, j?: number) => number

/** 人: 人形が床に立ち、脚と腕を付け根で交互に振り、少し弾みながら、道の先をよぎる（向きは左→右か右→左） */
function doll(s: number, u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
  const dir = rnd(0) < 0.5 ? 1 : -1
  const fig = figureShape('doll', () => 0)
  const phase = TAU * 2.2 * s // 1秒に2.2歩
  const swing = rad(25) * Math.sin(phase)
  // 部品の並び: 脚（左・右）・腕（左・右）・胴・頭。付け根のまわりに、左右を逆に振る
  const pivots: [number, number, number][] = [
    [-0.25, 0.5, swing],
    [0.25, 0.5, -swing],
    [-0.3, -0.25, -swing],
    [0.3, -0.25, swing],
  ]
  const parts = partsOf(fig).map((p, i) => (i < 4 ? { ...p, pts: turnAt(p.pts, pivots[i][2], pivots[i][0], pivots[i][1]) } : p))
  const size = S * 0.6
  const L = S * 2.6
  const p = around(a, dir * (-L + 2 * L * u), 0)
  const bob = 0.06 * size * Math.abs(Math.sin(phase))
  return [el(p.x, p.y, size * 0.95 + bob, size, fade(u, 0.15, 0.85), parts)]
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
    const p = around(a, (rnd(3, i) - 0.5) * 4 * S + Math.sin(v * TAU * 1.5 + ph) * 0.5 * S, (rnd(4, i) - 0.5) * 3 * S)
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
  const L = S * 3.2
  const out: FxElement[] = []
  for (let i = 0; i < 7; i++) {
    const along = dir * (-L + 2 * L * u) + ((i % 3) - 1) * 0.55 * S + (rnd(1, i) - 0.5) * 0.3 * S
    const p = around(a, along, (rnd(2, i) - 0.5) * 1.4 * S)
    const z = S * (1.3 + ((i * 3) % 5) * 0.3 - 0.4)
    out.push(el(p.x, p.y, z, S * 0.4, fade(u, 0.15, 0.85), parts, [], { rot: 0.14 * Math.sin(s * 9 + i * 1.3) }))
  }
  return out
}

/** 時間: 時計の針が1時間分ガコンと動く。短い針は、ランダムな数字から 30° を 0.12 秒で進み、少し行き過ぎて戻る。長い針は 12 */
function clock(s: number, u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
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
  return [el(p.x, p.y, size * 1.6, size, fade(u, 0.15, 0.85), partsOf(fig), lines, { rot: jolt })]
}

/** 場所: 煙突付きの家（1〜3階建て）が現れ、煙が立ち上ってから、家が消える */
function house(u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
  const n = 1 + Math.floor(rnd(0) * 3)
  const floorH = 0.7
  const bottom = 0.8
  const top = bottom - floorH * n // 胴の上の y
  const parts: FxPart[] = []
  const chimneyTop = top - 0.62
  parts.push({ pts: rect(0.35, chimneyTop, 0.55, top - 0.1), tone: -1 }) // 煙突（屋根の後ろ）
  for (let k = 0; k < n; k++) {
    const y1 = bottom - floorH * k
    const y0 = y1 - floorH
    parts.push({ pts: rect(-0.7, y0, 0.7, y1), tone: 0 })
    if (k === 0) parts.push({ pts: rect(-0.12, y1 - 0.52, 0.2, y1), tone: -1 }) // 1階の戸
    else for (const wx of [-0.35, 0.35]) parts.push({ pts: rect(wx - 0.13, y0 + 0.15, wx + 0.13, y0 + 0.43), tone: -1 }) // 2階より上の窓
  }
  parts.push({ pts: [[-0.9, top], [0, top - 0.75], [0.9, top]], tone: 1 }) // 屋根
  const size = S * 0.6
  const p = around(a, 0, 0)
  const houseAlpha = fade(u, 0.15, 0.85)
  const out: FxElement[] = [el(p.x, p.y, bottom * size, size, houseAlpha, parts)]
  // 煙: 八角形（2.5D）が3〜4つ、煙突の上から昇って、広がりながら薄れる（家と同じ板の座標）
  const puffs = 3 + Math.floor(rnd(1) * 2)
  const smoke: FxPart[] = []
  for (let k = 0; k < puffs; k++) {
    const v = clamp01((u - 0.2 - k * 0.1) / 0.32)
    if (v <= 0 || v >= 1) continue
    const r = 0.12 + 0.24 * v
    const pts = regularPolygon(8, r, Math.PI / 8, 0.45 + 0.22 * v + (rnd(2, k) - 0.5) * 0.1, chimneyTop - 0.1 - 1.5 * v)
    smoke.push({ pts, tone: 0, shaded: true, lift: 0.55, a: Math.sin(Math.PI * v) * 0.9, stroke: false })
  }
  if (smoke.length > 0) out[0] = { ...out[0], parts: [...parts, ...smoke] }
  return out
}

/** 行動: 矢が、ランダムな向き（下向きを除く）へ、加速して飛んでいって薄れる */
function arrow(u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
  const phi = (rnd(0) - 0.5) * Math.PI // 上から時計回りの角度。左（-90°）から上を通って右（90°）まで
  const fig = figureShape('arrow', () => 0)
  const dist = 5 * S * u * u // 加速
  const side = Math.sin(phi) * dist
  const p = around(a, side, 0)
  const size = S * 0.7
  return [el(p.x, p.y, S * 1.2 + Math.cos(phi) * dist, size, fade(u, 0.08, 0.6), partsOf(fig), [], { rot: phi - Math.PI / 4 })] // 矢は右上（45°）向きの形
}

/** 一人称の画面で、点が見える範囲（余白 10%）に入るか */
function visible(view: FirstView, p: { x: number; y: number; z?: number }): boolean {
  const q = project3(view, p)
  return !!q && q.x >= view.size.w * 0.1 && q.x <= view.size.w * 0.9 && q.y >= view.size.h * 0.1 && q.y <= view.size.h * 0.9
}

/** もの: りんごが、見える範囲の床のランダムな点へ落ち、小さく跳ねて薄れる */
function apple(u: number, a: FxAnchor, S: number, rnd: Rnd, view?: FirstView): FxElement[] {
  let r = (rnd(0) - 0.5) * 6 * S
  let f = (rnd(1) - 0.5) * 4 * S
  if (view) {
    for (let k = 0; k < 10 && !visible(view, around(a, r, f)); k++) {
      r *= 0.7 // 画面の外なら、道の先の点へ寄せる
      f *= 0.7
    }
  }
  const p = around(a, r, f)
  const size = S * 0.45
  const fall = 0.55
  const land = size * 0.9 // 床に着いたときの高さ
  let z: number
  if (u < fall) z = land + 2.4 * S * (1 - (u / fall) ** 2) // 重力で落ちる
  else {
    const b = clamp01((u - fall) / 0.2)
    z = land + 0.35 * S * 4 * b * (1 - b) // 1回、小さく跳ねる
  }
  return [el(p.x, p.y, z, size, fade(u, 0.08, 0.75), partsOf(figureShape('apple', () => 0)))]
}

/** 性質: プリズムに、ランダムな向きから細い光の筋が伸びて当たり、当たった面が明るくなる */
function prism(s: number, u: number, a: FxAnchor, S: number, rnd: Rnd): FxElement[] {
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
  return [el(p.x, p.y, size * 1.2, size, fade(u, 0.1, 0.8), parts, [], { lift: 0.6 * hit })]
}

/** 概念: 1〜5個の光のマークが、道の先のまわりに、少しずつずれて現れ、大きく明るくなってから消える */
function lights(s: number, a: FxAnchor, S: number, rnd: Rnd, seed: string): FxElement[] {
  const n = 1 + Math.floor(rnd(0) * 5)
  const out: FxElement[] = []
  for (let i = 0; i < n; i++) {
    const v = (s - i * 0.12) / 0.7
    if (v <= 0 || v >= 1) continue
    const p = around(a, (rnd(1, i) - 0.5) * 4 * S, (rnd(2, i) - 0.5) * 2 * S)
    const fig = figureShape('light', (k) => unit(`${seed}|l${i}`, k))
    const peak = 0.35
    const grow = smooth(v / peak) // 0.6→1.4 倍に大きくなって、明るくなる
    const fall = 1 - smooth((v - peak) / 0.3) // 山のあと、すぐ縮んで消える（大きな暗い形が残らないように）
    const size = S * 0.5 * (0.6 + 0.8 * grow) * (0.4 + 0.6 * fall)
    out.push(el(p.x, p.y, S * (0.8 + rnd(3, i) * 1.6), size, Math.min(1, v / 0.15) * fall, partsOf(fig), [], { lift: 0.8 * grow, rot: v * 1.2 }))
  }
  return out
}

// ---- 置き場所の調整 ----

const FIT_KS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4]
const FIT_SAMPLES = 16

/**
 * 最後に着くカメラの視点 view で、演出の全体（時間をずらして調べた、画面に写る範囲）が、画面の余白 10% の内側（下は、現在地の語の上）に収まる置き場所を探す。
 * 大きい k（縮め方が小さい）から調べ、収まるもののうち、帯（上の余白〜現在地の語）の真ん中に近い shift を選ぶ。矢は、飛んでいく最後は画面の外へ出てよい（出し始めの 40% まで調べる）。
 * 出し始めに1回だけ呼ぶ（毎コマ呼ばない）
 */
export function fxFit(category: string, seed: string, anchor: FxAnchor, tuning: Pick<FirstTuning, 'fxSize' | 'fxSpeed'>, view: FirstView): FxFit {
  const D = DURATION[category]
  if (D === undefined) return { k: 1, shift: 0 }
  const { w, h } = view.size
  const uMax = category === '行動' ? 0.4 : 1
  const base = { r: 0.5, g: 0.5, b: 0.5 }
  const extent = (fit: FxFit) => {
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (let i = 0; i < FIT_SAMPLES; i++) {
      const t = (((i + 0.5) / FIT_SAMPLES) * uMax * D) / tuning.fxSpeed
      const els = fxElements(category, seed, t, anchor, tuning, view, fit).filter((e) => e.alpha > 0.15) // 薄いときは数えない
      for (const poly of fxPolys(els, view, base, 0.25, 1)) {
        for (const [x, y] of poly.pts) {
          x0 = Math.min(x0, x)
          y0 = Math.min(y0, y)
          x1 = Math.max(x1, x)
          y1 = Math.max(y1, y)
        }
      }
    }
    return x0 <= x1 ? { x0, y0, x1, y1 } : null
  }
  const inside = (b: { x0: number; y0: number; x1: number; y1: number }) => b.x0 >= w * 0.1 && b.x1 <= w * 0.9 && b.y0 >= h * 0.1 && b.y1 <= h * 0.78
  const shifts = [0, 0.4, 0.8, 1.2, 1.6].map((m) => m * tuning.fxSize)
  const target = h * 0.45
  for (const k of FIT_KS) {
    let best: { fit: FxFit; off: number } | null = null
    for (const shift of shifts) {
      const fit = { k, shift }
      const b = extent(fit)
      if (!b || !inside(b)) continue
      const off = Math.abs((b.y0 + b.y1) / 2 - target)
      if (!best || off < best.off) best = { fit, off }
    }
    if (best) return best.fit
  }
  return { k: FIT_KS[FIT_KS.length - 1], shift: shifts[shifts.length - 1] }
}

// ---- 画面の多角形にする ----

const centroid = (pts: Pt[]): Pt => [pts.reduce((sum, p) => sum + p[0], 0) / pts.length, pts.reduce((sum, p) => sum + p[1], 0) / pts.length]

/**
 * 世界の板を、画面の多角形（Poly。画面の px・y は下向き）にする。遠い板から先（近い板が上）。
 * 大きさは、本当の遠近（世界の長さ × focal / depth。label の倍率の範囲には収めない）。
 * 濃さは、板の濃さ × 地平線のフェード × alpha（first.fxAlpha）。base は演出の色、shade は面の明暗の差（vial.facetShade）。カメラの後ろの板は出さない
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
    for (const part of e.parts) {
      const lift = part.lift ?? e.lift ?? 0
      const col = lift > 0 ? mix(base, WHITE, lift) : base
      const pa = a * (part.a ?? 1)
      const outline = place(part.pts)
      if (part.shaded) {
        for (const f of fanFaces(outline, centroid(outline))) out.push({ pts: f.pts.slice(), color: rgba(toneColor(col, f.tone, shade * 1.5), pa), convex: true })
      } else {
        out.push({ pts: outline, color: rgba(toneColor(col, part.tone, shade * 1.5), pa) })
      }
      if (part.stroke !== false) out.push(...strokePolys(outline, lw, rgba(toneColor(col, -1, shade * 2), pa * 0.8), true))
    }
    const lineBase = e.lift ? mix(base, WHITE, e.lift) : base
    for (const l of e.lines) out.push(...strokePolys(place(l.pts), Math.max(1, l.w * k), rgba(toneColor(lineBase, l.tone ?? -1, shade * 2), a)))
  }
  return out
}
