// 2.5D の面の計算（016）。純粋な関数だけ（状態も DOM も触らない。入力が同じなら、いつも同じ答え）。
// 形を面（三角形か帯）に分け、左上からの光で「明るい・中・暗い」の3段の濃さで塗り分ける。グラデーションや明かりの計算は使わない。
// 座標は y が下向き。点は [x, y]。
import type { Rgb } from './attrColor'

export type Pt = readonly [number, number]
/** 色（r, g, b, a。0〜1） */
export type Rgba = readonly [number, number, number, number]
/** 塗る多角形。convex は、凸であることが分かっているとき（扇形に三角形へ分けられる） */
export type Poly = { pts: Pt[]; color: Rgba; convex?: boolean }
/** 面の濃さの段: 1＝明るい（光の側）・0＝中・-1＝暗い */
export type Tone = -1 | 0 | 1

export const WHITE: Rgb = { r: 1, g: 1, b: 1 }
export const BLACK: Rgb = { r: 0, g: 0, b: 0 }

export const mix = (a: Rgb, b: Rgb, t: number): Rgb => ({
  r: a.r + (b.r - a.r) * t,
  g: a.g + (b.g - a.g) * t,
  b: a.b + (b.b - a.b) * t,
})

export const rgba = (c: Rgb, a = 1): Rgba => [c.r, c.g, c.b, a]

/** 段に応じた色。明るい面は白へ shade、暗い面は黒へ shade（0〜1）だけ寄せる */
export function toneColor(base: Rgb, tone: Tone, shade: number): Rgb {
  if (tone > 0) return mix(base, WHITE, shade)
  if (tone < 0) return mix(base, BLACK, shade * 1.1)
  return base
}

/** 光の向き（左上から差す。単位ベクトル。面の向きがこちらに近いほど明るい） */
export const LIGHT: Pt = [-0.6, -0.8]
const TONE_EDGE = 0.35

/** 面の中心が、基準の点から見てどちらにあるかで、濃さの段を決める */
export function faceTone(from: Pt, face: Pt): Tone {
  const dx = face[0] - from[0]
  const dy = face[1] - from[1]
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return 0
  const d = (dx * LIGHT[0] + dy * LIGHT[1]) / len
  return d > TONE_EDGE ? 1 : d < -TONE_EDGE ? -1 : 0
}

/** 外形を、中心から扇形の三角形に分けて、面ごとの濃さを付ける */
export function fanFaces(outline: Pt[], center: Pt): { pts: Pt[]; tone: Tone }[] {
  const out: { pts: Pt[]; tone: Tone }[] = []
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    out.push({ pts: [center, a, b], tone: faceTone(center, mid) })
  }
  return out
}

/** 正多角形（rotation は ラジアン。0 で頂点が真上） */
export function regularPolygon(sides: number, r: number, rotation = 0, cx = 0, cy = 0): Pt[] {
  return Array.from({ length: sides }, (_, i) => {
    const a = rotation + (i * Math.PI * 2) / sides
    return [cx + r * Math.sin(a), cy - r * Math.cos(a)] as const
  })
}

/** 角の丸みの割合 rounding（1＝丸い・0＝鋭い多角形）で、各角を弧（二次ベジェ）に置き換える。steps は1つの角の点の数 */
export function roundedOutline(points: Pt[], rounding: number, steps = 4): Pt[] {
  const r = Math.min(1, Math.max(0, rounding))
  if (r < 0.005 || points.length < 3) return points
  const out: Pt[] = []
  const n = points.length
  for (let i = 0; i < n; i++) {
    const v = points[i]
    const p = points[(i + n - 1) % n]
    const q = points[(i + 1) % n]
    const a: Pt = [v[0] + (p[0] - v[0]) * 0.5 * r, v[1] + (p[1] - v[1]) * 0.5 * r]
    const b: Pt = [v[0] + (q[0] - v[0]) * 0.5 * r, v[1] + (q[1] - v[1]) * 0.5 * r]
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const u = 1 - t
      out.push([u * u * a[0] + 2 * u * t * v[0] + t * t * b[0], u * u * a[1] + 2 * u * t * v[1] + t * t * b[1]])
    }
  }
  return out
}

/** 縦の軸（x = cx）で左右対称な形の、右半分の外形（[軸からの幅, y] を上から下へ）から、閉じた多角形にする。幅 0 の点は重ねない */
export function mirrorProfile(profile: [number, number][], cx = 1): Pt[] {
  const right: Pt[] = profile.map(([h, y]) => [cx + h, y] as const)
  const left: Pt[] = []
  for (let i = profile.length - 1; i >= 0; i--) {
    const [h, y] = profile[i]
    if (h > 1e-6) left.push([cx - h, y])
  }
  return [...right, ...left]
}

/** 点の並びの拡大・回転・移動（回転は pivot のまわり。単位は同じ） */
export type Affine = { angle: number; scale: number; ox: number; oy: number; px: number; py: number }
export const IDENTITY: Affine = { angle: 0, scale: 1, ox: 0, oy: 0, px: 0, py: 0 }

/** 点を、(px, py) のまわりに angle だけ回し、scale 倍して、(ox, oy) だけ動かす */
export function applyAffine(p: Pt, t: Affine): Pt {
  const dx = p[0] - t.px
  const dy = p[1] - t.py
  const c = Math.cos(t.angle)
  const s = Math.sin(t.angle)
  return [t.px + (dx * c - dy * s) * t.scale + t.ox, t.py + (dx * s + dy * c) * t.scale + t.oy]
}

/** 折れ線を、幅 width の細い四角形の列にする（端は width/2 だけ延ばして、角の隙間を埋める） */
export function strokePolys(pts: Pt[], width: number, color: Rgba, closed = false): Poly[] {
  const out: Poly[] = []
  const n = closed ? pts.length : pts.length - 1
  const h = width / 2
  for (let i = 0; i < n; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (len < 1e-9) continue
    const ux = dx / len
    const uy = dy / len
    const nx = -uy * h
    const ny = ux * h
    const a2: Pt = [a[0] - ux * h, a[1] - uy * h]
    const b2: Pt = [b[0] + ux * h, b[1] + uy * h]
    out.push({
      pts: [
        [a2[0] + nx, a2[1] + ny],
        [b2[0] + nx, b2[1] + ny],
        [b2[0] - nx, b2[1] - ny],
        [a2[0] - nx, a2[1] - ny],
      ],
      color,
      convex: true,
    })
  }
  return out
}

/** 長方形 */
export const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

/** 多角形を水平線 y で切ったときの、x の範囲（交わらなければ null）。凹んだ形では、一番外の範囲 */
export function widthAt(poly: Pt[], y: number): [number, number] | null {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
      const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
      lo = Math.min(lo, x)
      hi = Math.max(hi, x)
    }
  }
  return lo <= hi ? [lo, hi] : null
}

/** 点の並びの外接の四角（x0, y0, x1, y1） */
export function bounds(polys: Pt[][]): [number, number, number, number] {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const poly of polys) {
    for (const [x, y] of poly) {
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  }
  return [x0, y0, x1, y1]
}

/**
 * 炎の三角形（[底辺の端1, 底辺の端2, 先] を並べたもの。世界の座標。stride は1頂点の座標の数で、2＝x, y・3＝x, y, z（一人称で立てた炎））を、
 * 先から底辺の真ん中への線で左右の面に分け、光（左上。x, y の向き）に近い方を明るい面・遠い方を暗い面として返す（021 の 2.5D）
 */
export function splitFlames(tris: Float32Array, stride: 2 | 3 = 2): { bright: Float32Array; dark: Float32Array } {
  const size = stride * 3 // 三角形1つの座標の数
  const n = Math.floor(tris.length / size)
  const bright = new Float32Array(n * size)
  const dark = new Float32Array(n * size)
  for (let i = 0; i < n; i++) {
    const o = i * size
    const v = (k: number) => Array.from(tris.subarray(o + k * stride, o + (k + 1) * stride)) // k 番目の頂点
    const [p1, p2, p3] = [v(0), v(1), v(2)]
    const mid = p1.map((c, k) => (c + p2[k]) / 2) // 底辺の真ん中
    const a = [...p1, ...mid, ...p3] // 端1の側の面
    const b = [...mid, ...p2, ...p3] // 端2の側の面
    const cx = (p1[0] + p2[0] + p3[0]) / 3
    const cy = (p1[1] + p2[1] + p3[1]) / 3
    const light = (f: number[]) =>
      ((f[0] + f[stride] + f[stride * 2]) / 3 - cx) * LIGHT[0] + ((f[1] + f[stride + 1] + f[stride * 2 + 1]) / 3 - cy) * LIGHT[1]
    const [lit, shade] = light(a) >= light(b) ? [a, b] : [b, a]
    bright.set(lit, o)
    dark.set(shade, o)
  }
  return { bright, dark }
}
