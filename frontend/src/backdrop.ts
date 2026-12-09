// 背景（C1。lumen）の計算だけ。星の位置・経緯線・目盛りの座標を返す純粋な関数。描くのは components/Backdrop.tsx
import { seededRandom } from './shelf'

export const STAR_MAX = 140 // 準備の星の数の上限
const STAR_SEED = 20261210 // 星の位置の種（いつも同じ位置にする）
const RING_STEP = 120 // 経緯線の同心円のおき（px）
const SPOKE_STEP = 15 // 経緯線の放射の線のおき（度）
const TICK_STEP = 24 // 枠の目盛りのおき（px）
const TICK_LONG_EVERY = 5 // 長い目盛りの間隔（何個ごとか）
export const FRAME_INSET = 10 // 星座の場所の内側から、枠までの距離（px）
export const FRAME_GAP = 3 // 二重の枠の、線と線の間（px）
export const TICK_SHORT = 4
export const TICK_LONG = 8

export type Star = { x: number; y: number; r: number; alpha: number } // x・y は画面の幅・高さに対する割合（0〜1）

/** 準備の星。番号の小さい星から出す（残る語数の割合で、先頭から数を決める） */
export function makeStars(count = STAR_MAX, seed = STAR_SEED): Star[] {
  const rand = seededRandom(seed)
  return Array.from({ length: count }, () => ({
    x: rand(),
    y: rand(),
    r: 0.5 + rand() * 0.7, // 半径 0.5〜1.2px
    alpha: 0.15 + rand() * 0.45, // 濃さ 0.15〜0.6
  }))
}

/** 残る語数の割合（0〜1）から、出す星の数 */
export function starCount(ratio: number, max = STAR_MAX): number {
  if (!Number.isFinite(ratio)) return max
  return Math.round(max * Math.min(1, Math.max(0, ratio)))
}

/** 星座の場所（四角） */
export type Area = { x: number; y: number; w: number; h: number }

/** 純化の、経緯線の同心円の半径（中心から、四角の隅に届くまで） */
export function gridRings(area: Area, step = RING_STEP): number[] {
  const reach = Math.hypot(area.w / 2, area.h / 2)
  const out: number[] = []
  for (let r = step; r < reach + step; r += step) out.push(r)
  return out
}

/** 放射の線の向き（度。0〜180 未満。両側に伸ばして使う）。中心から端まで引くので、15° おきなら 12 本の直線で 24 本分 */
export function gridSpokes(step = SPOKE_STEP): number[] {
  return Array.from({ length: Math.floor(180 / step) }, (_, i) => i * step)
}

export type Tick = { x1: number; y1: number; x2: number; y2: number }

/**
 * 枠の目盛り。外の線（四角の内側 FRAME_INSET）から、外（四角の縁のほう）へ伸びる。
 * 24px おき・5つ目ごとに長い。四隅から数える
 */
export function frameTicks(area: Area): Tick[] {
  const x0 = area.x + FRAME_INSET
  const y0 = area.y + FRAME_INSET
  const x1 = area.x + area.w - FRAME_INSET
  const y1 = area.y + area.h - FRAME_INSET
  const len = (i: number) => (i % TICK_LONG_EVERY === 0 ? TICK_LONG : TICK_SHORT)
  const out: Tick[] = []
  for (let i = 0, x = x0; x <= x1 + 0.5; i++, x += TICK_STEP) {
    out.push({ x1: x, y1: y0, x2: x, y2: y0 - len(i) })
    out.push({ x1: x, y1: y1, x2: x, y2: y1 + len(i) })
  }
  for (let i = 0, y = y0; y <= y1 + 0.5; i++, y += TICK_STEP) {
    out.push({ x1: x0, y1: y, x2: x0 - len(i), y2: y })
    out.push({ x1: x1, y1: y, x2: x1 + len(i), y2: y })
  }
  return out
}
