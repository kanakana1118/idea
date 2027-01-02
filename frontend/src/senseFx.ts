// 023 五感の動き（仕様書「5.」）: 現在地の候補の道が、五感ごとの控えめな動き方で時々動く。
// 純粋な関数だけ（状態も DOM も three も触らない。入力が同じなら、いつも同じ答え）。前半は時間割、後半は道の形。
//
// 座標は wire.ts と同じ（世界の x, y。y は下向き。高さ z は上向き）。u は道の上の位置（0＝現在地の側・1＝候補の語の側）。
import { unit } from './effects'
import type { Rgba } from './gl/color'
import { addSolid, emptySolid, floorRibbon, ribbon, type RibbonPoint, type Solid } from './wire'

// ---- 時間割 ----

export type Sense = '味覚' | '聴覚' | '視覚' | '触覚' | '嗅覚'

/** 動き1回の長さ（秒） */
export const SENSE_SECONDS: Record<Sense, number> = { 視覚: 0.9, 聴覚: 1.2, 触覚: 1.4, 味覚: 2.2, 嗅覚: 2 }

const isSense = (s: string): s is Sense => Object.prototype.hasOwnProperty.call(SENSE_SECONDS, s)

/** 五感の動きを出す語（現在地の候補の語のうち、知っている五感が1つ以上あるもの） */
export type SenseTarget = { word: string; senses: string[] }

/** 五感の動きを出す語を選ぶ。connected は現在地とつながっている語。ピックした語は候補ではないので除く（カテゴリの演出の fxTargets と同じ決め方） */
export function senseTargets(connected: string[], picks: { word: string }[], sensesOf: Map<string, readonly string[] | undefined>): SenseTarget[] {
  const picked = new Set(picks.map((p) => p.word))
  return connected.flatMap((word) => {
    const senses = (sensesOf.get(word) ?? []).filter(isSense)
    return !picked.has(word) && senses.length > 0 ? [{ word, senses }] : []
  })
}

/** 今出ている動き。index は何回目か（0 から）、t は始まってからの秒、seed はこの回の形の乱数の種 */
export type SenseShow = { sense: Sense; index: number; t: number; seed: string }

/**
 * その語の道で、到着から sec 秒の今出ている動き（無ければ null）。
 * 周期は gap × 0.6〜1.4（語ごとの乱数。ただし、その語の動きの一番長い長さより短くしない＝前の回の途中で次を始めない）。
 * 最初の回は周期の中の乱数の時刻で、そのあと周期ごと。stopSec（到着からの秒）より後に始まる回は出さない（始まった回は最後まで）
 */
export function senseShow(word: string, senses: readonly string[], seed: string, gap: number, sec: number, stopSec = Infinity): SenseShow | null {
  const known = [...new Set(senses)].filter(isSense)
  if (known.length === 0 || !(gap > 0) || !(sec >= 0)) return null
  const key = `${seed}|${word}`
  const longest = Math.max(...known.map((s) => SENSE_SECONDS[s]))
  const period = Math.max(gap * (0.6 + 0.8 * unit(key, 0, 101)), longest)
  const first = period * unit(key, 0, 102)
  if (sec < first) return null
  const index = Math.floor((sec - first) / period)
  const start = first + index * period
  const sense = known[Math.floor(unit(key, index, 103) * known.length)]
  const t = Math.max(0, sec - start)
  if (start > stopSec || t >= SENSE_SECONDS[sense]) return null
  return { sense, index, t, seed: `${key}|${index}` }
}

// ---- 道の形 ----

type Line = { x1: number; y1: number; x2: number; y2: number }

/** 候補の道の向きをそろえる: 始点（x1, y1・from）が現在地、終点（to）が候補の語。現在地につながらない線は null */
export function orientRoad<S extends Line & { from?: string; to?: string }>(road: S, current: string): S | null {
  if (road.from === current) return road
  if (road.to !== current) return null
  return { ...road, x1: road.x2, y1: road.y2, x2: road.x1, y2: road.y1, from: road.to, to: road.from }
}

export type SenseRoadStyle = {
  width: number // 道の幅（世界の座標。WireLook の roadWidth）
  color: Rgba // 道の色（濃さ込み）
  size: number // S（first.fxSize）
  amount: number // wire.senseAmount
  yaw: number // 今のカメラの向き（firstCam.yaw）。立ちのぼる帯の幅を、カメラに向けるため
}

const STEPS = 48 // 動いている道を分ける数

// 視覚: すべる照り
const GLINT_HALF = 0.08 // 照りの幅の半分（u）
const GLINT_PEAK = 0.9 // 白へ寄せる割合・濃さを上げる割合の、いちばん強い所
// 聴覚: 弾いた弦
const STRING_WAVES = 3 // 山の数
const STRING_HZ = 9 // 1秒に震える回数
const STRING_AMP = 0.03 // 横の振れ（片側。S の倍。端から端で 0.06）
// 触覚: 押されたたわみ
const PRESS_AMP = 0.07 // 横の押し込み（S の倍）
const PRESS_HALF = 0.3 // たわむ範囲の半分（u）
const PRESS_BACK = 0.25 // 戻るときの行き過ぎ（押し込みの何倍か）
// 味覚: しずく
const DROP_SWELL = 1.8 // 幅の増える分（1 + 1.8 ＝ 最大 2.8 倍）
const DROP_FRONT = 0.12 // 進む側の長さ（u）。奥行きが縮んで写るので、短いと角のように見える
const DROP_BACK = 0.22 // 後ろの長さ（u。尾を長く）
const DROP_MELT = 1.5 // 溶けるときに、長さが増える割合
// 嗅覚: 立ちのぼる帯
const SCENT_HEIGHT = 0.5 // 高さ（S の倍）
const SCENT_SWAY = 0.07 // ゆらぎの幅（S の倍）
const SCENT_WAVE = 0.35 // ゆらぎの波の長さ（S の倍）
const SCENT_SPREAD = 0.06 // 帯どうしの根もとの間（S の倍）
const SCENT_WIDTH = 0.8 // 帯の根もとの幅（道の幅の倍。ただし S の SCENT_MAX_WIDTH 倍まで）
const SCENT_MAX_WIDTH = 0.028 // 太い道でも、細い帯のままにする
const SCENT_ALPHA = 0.8 // 立った帯は床より明るく映るので、少し薄くする
const SCENT_DELAY = 0.12 // 次の帯が出るまで（長さの割合）
const SCENT_RISE_HZ = 1.1 // ゆらぎが上へ流れる速さ
const SCENT_STEPS = 16

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
/** 0〜1 を、両端がなめらかな 0〜1 に */
const smooth = (v: number) => (1 - Math.cos(Math.PI * clamp01(v))) / 2
/** 中心で 1、half 離れると 0 になる、なめらかな山 */
const hill = (d: number, half: number) => (Math.abs(d) < half ? (1 + Math.cos((Math.PI * d) / half)) / 2 : 0)

/** 道の u の位置の形: 横のずれ（世界の座標）・幅の倍率・色 */
type Bend = (u: number) => { off?: number; scale?: number; color?: Rgba }

/** 道を STEPS に分けて、bend の形にした帯（ずれも倍率も無ければ、floorRibbon の帯と同じ場所） */
function strip(seg: Line, width: number, color: Rgba, bend: Bend): Solid {
  const dx = seg.x2 - seg.x1
  const dy = seg.y2 - seg.y1
  const len = Math.hypot(dx, dy)
  const nx = -dy / len
  const ny = dx / len
  return ribbon(
    Array.from({ length: STEPS + 1 }, (_, i): RibbonPoint => {
      const u = i / STEPS
      const { off = 0, scale = 1, color: c = color } = bend(u)
      const half = (width / 2) * scale
      return { x: seg.x1 + dx * u + nx * off, y: seg.y1 + dy * u + ny * off, z: 0, color: c, h: { x: nx * half, y: ny * half, z: 0 } }
    }),
  )
}

/** 押し込んで（0→1）、少し行き過ぎて（1→−PRESS_BACK）、戻る（→0） */
function press(p: number): number {
  if (p < 0.4) return smooth(p / 0.4)
  if (p < 0.75) return 1 - (1 + PRESS_BACK) * smooth((p - 0.4) / 0.35)
  return -PRESS_BACK * (1 - smooth((p - 0.75) / 0.25))
}

/** 立ちのぼる細い帯 2〜3 本。根もとは道の u0。出始めは高さ 0、終わりは濃さ 0 */
function scent(seg: Line, style: SenseRoadStyle, show: SenseShow, p: number): Solid {
  const { width, color, size, amount, yaw } = style
  const u0 = 0.3 + 0.4 * unit(show.seed, 0, 1)
  const count = unit(show.seed, 0, 2) < 0.5 ? 2 : 3
  const right = { x: -Math.sin(yaw), y: Math.cos(yaw) } // 画面の右の向き（世界の座標）
  const height = SCENT_HEIGHT * size * amount
  const out = emptySolid()
  for (let i = 0; i < count; i++) {
    const delay = i * SCENT_DELAY
    const q = clamp01((p - delay) / (1 - delay)) // この帯の進み具合
    const fade = SCENT_ALPHA * smooth(q / 0.15) * (1 - smooth((q - 0.45) / 0.55)) * Math.min(1, amount)
    if (fade < 0.01) continue // 見えない帯は作らない
    const top = height * (0.75 + 0.25 * unit(show.seed, i, 3)) * Math.sin((Math.PI / 2) * q)
    const bottom = top * q * q * 0.5 // 後から、根もとが道を離れる
    const side = (i - (count - 1) / 2) * SCENT_SPREAD * size
    const phase = Math.PI * 2 * unit(show.seed, i, 4)
    const points = Array.from({ length: SCENT_STEPS + 1 }, (_, j): RibbonPoint => {
      const s = j / SCENT_STEPS
      const z = bottom + (top - bottom) * s
      const wave = Math.sin(Math.PI * 2 * (z / (SCENT_WAVE * size) - SCENT_RISE_HZ * show.t) + phase)
      const off = side + SCENT_SWAY * size * amount * clamp01(z / height) * wave
      const half = (Math.min(width * SCENT_WIDTH, SCENT_MAX_WIDTH * size) * (1 - 0.6 * s)) / 2
      return {
        x: seg.x1 + (seg.x2 - seg.x1) * u0 + right.x * off,
        y: seg.y1 + (seg.y2 - seg.y1) * u0 + right.y * off,
        z,
        color: { ...color, a: clamp01(color.a * fade * (1 - 0.7 * s)) },
        h: { x: right.x * half, y: right.y * half, z: 0 },
      }
    })
    addSolid(out, ribbon(points))
  }
  return out
}

/**
 * 候補の道1本の立体。seg は、両端を輪の半径だけ切ったあとで、(x1, y1) が現在地の側（orientRoad → trimSegment）。
 * show が null（または amount が 0）なら、wire.ts の roadSolid と同じ帯
 */
export function senseRoad(seg: Line, style: SenseRoadStyle, show: SenseShow | null): Solid {
  const { width, color, size, amount } = style
  const plain = () =>
    floorRibbon(
      [
        { x: seg.x1, y: seg.y1, z: 0, color },
        { x: seg.x2, y: seg.y2, z: 0, color },
      ],
      width,
    )
  if (!show || !(amount > 0) || !(width > 0) || !(Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1) > 0)) return plain()
  const t = show.t
  const p = clamp01(t / SENSE_SECONDS[show.sense])
  switch (show.sense) {
    case '視覚': {
      const center = -GLINT_HALF + (1 + GLINT_HALF * 2) * p // 道の手前の外から、先の外まで
      const peak = clamp01(GLINT_PEAK * amount)
      return strip(seg, width, color, (u) => {
        const k = peak * hill(u - center, GLINT_HALF)
        const white = (v: number) => v + (1 - v) * k
        // 濃さは倍率で上げる（道が消えていく間は、照りも一緒に消える）
        return { color: { r: white(color.r), g: white(color.g), b: white(color.b), a: clamp01(color.a * (1 + k)) } }
      })
    }
    case '聴覚': {
      const swing = STRING_AMP * size * amount * Math.sin(Math.PI * 2 * STRING_HZ * t) * (1 - p) ** 1.5
      return strip(seg, width, color, (u) => ({ off: swing * Math.sin(Math.PI * STRING_WAVES * u) }))
    }
    case '触覚': {
      const u0 = 0.3 + 0.4 * unit(show.seed, 0, 1)
      const way = unit(show.seed, 0, 2) < 0.5 ? -1 : 1
      const push = way * PRESS_AMP * size * amount * press(p)
      return strip(seg, width, color, (u) => ({ off: push * hill(u - u0, PRESS_HALF) }))
    }
    case '味覚': {
      const center = 0.15 + 0.7 * smooth(p)
      const melt = smooth((p - 0.65) / 0.35)
      const swell = DROP_SWELL * amount * smooth(p / 0.2) * (1 - melt)
      const long = 1 + DROP_MELT * melt
      return strip(seg, width, color, (u) => ({ scale: 1 + swell * hill(u - center, (u > center ? DROP_FRONT : DROP_BACK) * long) }))
    }
    case '嗅覚':
      return addSolid(plain(), scent(seg, style, show, p))
  }
}
