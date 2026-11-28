// 言葉の属性（色相・彩度・明度）→ 色。純粋な関数だけ（状態も DOM も触らない）。
// 色は CIELAB の LCh で決める: L*（明るさ）＝ 明度 × 10、C*（鮮やかさ）＝ 彩度 × chroma、h（色相の角度）＝ JIS の10色ごとの表。
// 色相か明度が無い語（属性の無い語）は null ＝ 今までの中立の色のまま。
import type { WordAttrs } from './api'

/** 色。r, g, b は 0〜1（sRGB） */
export type Rgb = { r: number; g: number; b: number }

/** 属性の色の調整できる数（tuning.json の attr） */
export type AttrTuning = {
  chroma: number // 彩度1あたりの C*
  haloContrast: number // 背景との明るさの比がこれより小さい語に、輪郭光を付ける
  haloAlpha: number // 輪郭光の濃さ
  glowRadius: number // まわりの光の広がり（px）
  glowAlpha: number // まわりの光の濃さ
}

/** JIS の基本色名10色の、LCh の色相の角度（度）。仮の値 */
export const HUE_ANGLE: Record<string, number> = {
  赤: 30,
  黄赤: 65,
  黄: 100,
  黄緑: 125,
  緑: 150,
  青緑: 190,
  青: 250,
  青紫: 285,
  紫: 320,
  赤紫: 350,
}
const NEUTRAL = '無彩色'
const DEFAULT_SATURATION = 5 // 彩度が無い語

const D65 = { x: 0.95047, y: 1, z: 1.08883 }
const encode = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)
const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))

/** LCh → sRGB。はみ出す（sRGB に無い）ときは、C* を下げて収める。L* は 0〜100 に収める */
export function lchToRgb(L: number, C: number, hDeg: number): Rgb {
  const l = Math.min(100, Math.max(0, L))
  const at = (c: number): [number, number, number] => {
    const h = (hDeg * Math.PI) / 180
    const a = c * Math.cos(h)
    const b = c * Math.sin(h)
    const fy = (l + 16) / 116
    const fx = fy + a / 500
    const fz = fy - b / 200
    const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27))
    const X = D65.x * inv(fx)
    const Y = D65.y * (l > 8 ? fy ** 3 : l / (24389 / 27))
    const Z = D65.z * inv(fz)
    return [
      3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z,
      -0.969266 * X + 1.8760108 * Y + 0.041556 * Z,
      0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z,
    ]
  }
  const inGamut = (v: number[]) => v.every((x) => x >= -0.0005 && x <= 1.0005)
  let lo = 0
  let hi = Math.max(0, C)
  let best = at(0)
  if (inGamut(at(hi))) {
    best = at(hi)
  } else {
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2
      if (inGamut(at(mid))) lo = mid
      else hi = mid
    }
    best = at(lo)
  }
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  const [r, g, b] = best.map((x) => encode(clamp(x)))
  return { r, g, b }
}

/** 属性から色にする。色相と明度が両方あるときだけ。彩度が無いときは 5 */
export function attrRgb(attrs: Pick<WordAttrs, 'hue' | 'saturation' | 'lightness'> | undefined, chroma: number): Rgb | null {
  if (!attrs || attrs.hue === null || attrs.lightness === null) return null
  const neutral = attrs.hue === NEUTRAL
  const angle = HUE_ANGLE[attrs.hue]
  if (!neutral && angle === undefined) return null
  const saturation = attrs.saturation ?? DEFAULT_SATURATION
  return lchToRgb(attrs.lightness * 10, neutral ? 0 : saturation * chroma, angle ?? 0)
}

/** 相対輝度（WCAG の式。r, g, b は sRGB の 0〜1） */
export function luminance(c: Rgb): number {
  return 0.2126 * decode(c.r) + 0.7152 * decode(c.g) + 0.0722 * decode(c.b)
}

/** 2色の明るさの比（1〜21。WCAG のコントラスト比と同じ式） */
export function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** 背景に沈む色か（背景との明るさの比が threshold より小さい） */
export const needsHalo = (c: Rgb, bg: Rgb, threshold: number): boolean => contrast(c, bg) < threshold

/** 言葉ごとの色（属性の無い語は入れない） */
export function colorByWord(nodes: { text: string; attrs?: WordAttrs }[], chroma: number): Map<string, Rgb> {
  const out = new Map<string, Rgb>()
  for (const n of nodes) {
    const c = attrRgb(n.attrs, chroma)
    if (c) out.set(n.text, c)
  }
  return out
}
