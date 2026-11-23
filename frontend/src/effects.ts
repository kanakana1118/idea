// 015 成長する線と粒子の計算。純粋な関数だけ（状態も DOM も触らない。入力が同じなら、いつも同じ答え）。
// 線: 辿った線を、行き先の語の4元素（熱冷 × 湿乾）の形の短い線の列にする。粒子: 現在地と前のピックのまわりを、季節ごとの動きで舞う点にする。
import type { WordAttrs } from './api'
import { luminance, type Rgb } from './attrColor'
import type { LineGroup, Segment } from './layout'

/** 線の動き: 動き続ける／伸びるときだけ動く */
export type EffectMotion = 'always' | 'grow'

/** エフェクトの調整できる数（tuning.json の effect。範囲と意味は tuning.ts の TUNING_FIELDS） */
export type EffectTuning = {
  motion: EffectMotion
  threshold: number // 熱冷・湿乾が、これ未満なら無いとみなす
  wobble: number // 揺らぎ・変形の大きさ（世界の座標。強さ 1 のとき）
  lineSpeed: number // 線の動きの速さ
  lineTint: number // 辿った線に混ぜる属性の色の強さ
  flameAlpha: number // 火の炎の塗りの濃さ（小さいほど透明）
  particleCount: number // 現在地の粒子の数
  particleWords: number // 現在地の前の、粒子を出すピックの数
  particleSpeed: number // 粒子の速さ
  particleSize: number // 粒子の大きさ（px）
  particleRange: number // 粒子が舞う範囲（px）
}

export type Element = 'fire' | 'water' | 'earth' | 'air'
export type ElementOf = { element: Element; strength: number }

/** 熱冷・湿乾から4元素を決める。両方が threshold 未満・値が無い語は null（元素なし＝今の直線） */
export function elementOf(attrs: Pick<WordAttrs, 'hot_cold' | 'wet_dry'> | undefined, threshold: number): ElementOf | null {
  if (!attrs) return null
  const hc = attrs.hot_cold
  const wd = attrs.wet_dry
  const hot = hc !== null && Math.abs(hc) >= threshold ? hc : null
  const wet = wd !== null && Math.abs(wd) >= threshold ? wd : null
  if (hot === null && wet === null) return null
  const strength = Math.min(1, Math.max(Math.abs(hot ?? 0), Math.abs(wet ?? 0)))
  if (hot !== null && wet !== null) {
    // 火＝熱＋乾・空気＝熱＋湿・水＝冷＋湿・土＝冷＋乾
    const element: Element = hot > 0 ? (wet > 0 ? 'air' : 'fire') : wet > 0 ? 'water' : 'earth'
    return { element, strength }
  }
  if (hot !== null) return { element: hot > 0 ? 'fire' : 'water', strength }
  return { element: (wet ?? 0) > 0 ? 'air' : 'earth', strength }
}

// ---- 線の形 ----

const TAU = Math.PI * 2
const env = (u: number) => Math.sin(Math.PI * u) // 端で 0 になる包絡（語に着く）
const MIN_STEPS = 8
const MAX_STEPS = 80
const FLAME_PITCH = 18 // 炎の舌の間隔（世界の座標）
const FLAME_HEIGHT = 4.5 // 炎の舌の高さ（wobble × 強さ に掛ける）
const FLAME_STEPS = 5
const CRYSTAL_PITCH = 18 // 結晶の間隔
const AIR_STRANDS = 3

/** 線分 seg を、元素の形の線分の列にする（世界の座標）。t は秒（止めた形は固定の値を渡す）。reach（0〜1）は、始点からどこまで描くか（伸びている途中） */
export function effectSegments(seg: Segment, el: ElementOf, t: number, tuning: EffectTuning, reach = 1): Segment[] {
  const dx = seg.x2 - seg.x1
  const dy = seg.y2 - seg.y1
  const len = Math.hypot(dx, dy)
  const upTo = Math.min(1, Math.max(0, reach))
  if (len < 1e-6 || upTo <= 0) return []
  const nx = -dy / len // 線に直角な向き
  const ny = dx / len
  const amp = tuning.wobble * el.strength
  const w = t * tuning.lineSpeed
  const at = (u: number, off: number) => ({ x: seg.x1 + dx * u + nx * off, y: seg.y1 + dy * u + ny * off })
  const piece = (a: { x: number; y: number }, b: { x: number; y: number }, width = seg.width, alpha = seg.alpha): Segment => ({
    ...seg,
    x1: a.x,
    y1: a.y,
    x2: b.x,
    y2: b.y,
    width,
    alpha,
  })
  const polyline = (offset: (u: number) => number, width = seg.width, alpha = seg.alpha): Segment[] => {
    const n = Math.max(2, Math.ceil(Math.min(MAX_STEPS, Math.max(MIN_STEPS, len / 6)) * upTo))
    const out: Segment[] = []
    let prev = at(0, 0)
    for (let i = 1; i <= n; i++) {
      const u = (i / n) * upTo
      const p = at(u, offset(u))
      out.push(piece(prev, p, width, alpha))
      prev = p
    }
    return out
  }
  const straight = (): Segment => piece(at(0, 0), at(upTo, 0))
  const thin = Math.max(1, seg.width * 0.5)

  switch (el.element) {
    case 'water': {
      const waves = Math.max(2, Math.round(len / 50))
      return polyline((u) => amp * env(u) * Math.sin(TAU * waves * u - w * 2.2))
    }
    case 'air': {
      const waves = Math.max(1.5, len / 140)
      const out: Segment[] = []
      for (let k = 0; k < AIR_STRANDS; k++) {
        const phase = (k * TAU) / AIR_STRANDS // 3本の位相を3分の1周ずつずらす（両端では包絡で1点にまとまる）
        out.push(...polyline((u) => amp * 1.5 * env(u) * Math.sin(TAU * waves * u + phase - w * 1.6), Math.max(1, seg.width * 0.6), seg.alpha))
      }
      return out
    }
    case 'earth': {
      // 直線＋小さなひし形（結晶）が等間隔に連なる。結晶はゆっくり明滅
      const out: Segment[] = [straight()]
      const n = Math.floor(len / CRYSTAL_PITCH)
      const half = Math.max(1.5, tuning.wobble * 0.45 * el.strength)
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n
        if (u > upTo) break
        const blink = 0.5 + 0.5 * (0.5 + 0.5 * Math.sin(w * 1.3 + i * 1.7))
        const c = at(u, 0)
        const ux = dx / len
        const uy = dy / len
        const along = half * 1.4
        const p = [
          { x: c.x + ux * along, y: c.y + uy * along },
          { x: c.x + nx * half, y: c.y + ny * half },
          { x: c.x - ux * along, y: c.y - uy * along },
          { x: c.x - nx * half, y: c.y - ny * half },
        ]
        for (let j = 0; j < 4; j++) out.push(piece(p[j], p[(j + 1) % 4], thin, seg.alpha * blink))
      }
      return out
    }
    case 'fire':
      // 直線だけ。炎は塗りつぶしの形（effectFills）で、線の上に重ねる
      return [straight()]
  }
}

/** 塗りつぶしの形。tris は、三角形の頂点（世界の座標）を [x, y, x, y, …] と並べたもの（3頂点で1つ） */
export type Fill = { tris: number[]; alpha: number; to?: string }

/** 火の炎: 線から画面の上（y が小さい向き）へ立ちのぼる、先の尖った塗りつぶしの舌。舌の高さと先の向きが、場所と時間でゆらぐ。火以外・伸びる前は空 */
export function effectFills(seg: Segment, el: ElementOf, t: number, tuning: EffectTuning, reach = 1): Fill[] {
  if (el.element !== 'fire') return []
  const dx = seg.x2 - seg.x1
  const dy = seg.y2 - seg.y1
  const len = Math.hypot(dx, dy)
  const upTo = Math.min(1, Math.max(0, reach))
  if (len < 1e-6 || upTo <= 0) return []
  const amp = tuning.wobble * el.strength
  const w = t * tuning.lineSpeed
  const n = Math.max(1, Math.floor(len / FLAME_PITCH))
  const out: Fill[] = []
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n
    if (u > upTo) break
    const bx = seg.x1 + dx * u
    const by = seg.y1 + dy * u
    const flick = 0.6 + 0.4 * Math.sin(w * 2.6 + i * 2.3)
    const h = amp * FLAME_HEIGHT * env(u) * flick
    if (h < 0.5) continue
    const sway = h * 0.5 * Math.sin(w * 1.7 + i * 1.9 + u * 7)
    const half = Math.max(1.5, Math.min(7, h * 0.3)) // 舌の根元の半分の幅
    // 左右の縁を、根元から先へ。となりあう縁の点で四角を作り、2つの三角形にする（先では左右が1点に合わさる）
    const edge = (side: number, s: number) => {
      const f = s / FLAME_STEPS
      return [bx + side * half * (1 - f) + sway * f * f, by - h * f]
    }
    const tris: number[] = []
    for (let s = 0; s < FLAME_STEPS; s++) {
      const l0 = edge(-1, s)
      const r0 = edge(1, s)
      const l1 = edge(-1, s + 1)
      const r1 = edge(1, s + 1)
      tris.push(...l0, ...r0, ...l1, ...r0, ...r1, ...l1)
    }
    out.push({ tris, alpha: seg.alpha * tuning.flameAlpha, to: seg.to })
  }
  return out
}

/** 塗りつぶしを、行き先の語（to）と濃さごとにまとめる。tint は、行き先の語の属性の色（無ければ付けない） */
export type TintedFill = { tris: Float32Array; alpha: number; tint?: Rgb }
export function tintedFills(fills: Fill[], colorOf: (word: string) => Rgb | null | undefined): TintedFill[] {
  const groups = new Map<string, { tris: number[]; alpha: number; tint?: Rgb }>()
  for (const f of fills) {
    const tint = f.to ? (colorOf(f.to) ?? undefined) : undefined
    const key = `${f.to ?? ''}|${f.alpha}`
    let g = groups.get(key)
    if (!g) {
      g = { tris: [], alpha: f.alpha, tint }
      groups.set(key, g)
    }
    for (const v of f.tris) g.tris.push(v)
  }
  return [...groups.values()].map((g) => ({ tris: Float32Array.from(g.tris), alpha: g.alpha, tint: g.tint }))
}

/** 線分を、行き先の語（to）と太さ・濃さごとにまとめる。tint は、行き先の語の属性の色（無ければ付けない） */
export type TintedGroup = LineGroup & { tint?: Rgb }
export function tintedGroups(segments: Segment[], colorOf: (word: string) => Rgb | null | undefined): TintedGroup[] {
  const groups = new Map<string, { width: number; alpha: number; coords: number[]; tint?: Rgb }>()
  for (const s of segments) {
    const tint = s.to ? (colorOf(s.to) ?? undefined) : undefined
    const key = `${s.to ?? ''}|${s.width}|${s.alpha}`
    let g = groups.get(key)
    if (!g) {
      g = { width: s.width, alpha: s.alpha, coords: [], tint }
      groups.set(key, g)
    }
    g.coords.push(s.x1, s.y1, s.x2, s.y2)
  }
  return [...groups.values()].map((g) => ({ width: g.width, alpha: g.alpha, coords: Float32Array.from(g.coords), tint: g.tint }))
}

// ---- 粒子 ----

/** 粒子を舞わせる中心。画面の px。weight は、現在地が 1・前の語ほど小さい */
export type ParticleCenter = { key: string; sx: number; sy: number; color: Rgb; season: string | null; weight: number }
export type ParticleDraw = { sx: number; sy: number; size: number; alpha: number; color: Rgb }

/** 文字列と番号から決まる 0〜1 の数（同じ入力なら同じ） */
function unit(key: string, a: number, b = 0): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (a + 1), 2246822519)
  h = Math.imul(h ^ (b + 7), 3266489917)
  h ^= h >>> 15
  h = Math.imul(h, 2246822519)
  h ^= h >>> 13
  return (h >>> 0) / 4294967296
}
const fract = (x: number) => x - Math.floor(x)

/** 暗い色の粒子が背景に沈まないよう、白へ少し寄せる */
export function particleColor(c: Rgb): Rgb {
  const mix = Math.min(0.5, Math.max(0, 0.5 - luminance(c) * 1.5))
  return { r: c.r + (1 - c.r) * mix, g: c.g + (1 - c.g) * mix, b: c.b + (1 - c.b) * mix }
}

/** 粒子の数。現在地は particleCount、前の語は weight を掛けた数 */
export const particleTotal = (weight: number, tuning: EffectTuning): number => Math.max(0, Math.round(tuning.particleCount * weight))

/** 中心ごとの粒子を、時刻 t（秒）の位置・大きさ・濃さにする。季節で動き方が違う */
export function particleDraws(centers: ParticleCenter[], t: number, tuning: EffectTuning): ParticleDraw[] {
  const out: ParticleDraw[] = []
  const R = tuning.particleRange
  const v = t * tuning.particleSpeed
  for (const c of centers) {
    const n = particleTotal(c.weight, tuning)
    const fade = 0.5 + 0.5 * c.weight
    for (let j = 0; j < n; j++) {
      const r1 = unit(c.key, j, 1)
      const r2 = unit(c.key, j, 2)
      const r3 = unit(c.key, j, 3)
      let x = 0
      let y = 0
      let alpha = 1
      let size = tuning.particleSize * (0.5 + r3 * 0.8)
      switch (c.season) {
        case '春': {
          // ふわっと上へ昇る
          const p = fract(r1 + v * 0.15 * (0.6 + 0.8 * r2))
          x = (r3 - 0.5) * R * 1.6 + Math.sin(v * 1.1 + r1 * TAU) * R * 0.1
          y = R * 0.3 - p * R * 1.4
          alpha = Math.sin(Math.PI * p)
          break
        }
        case '夏': {
          // きらめく火花: 短い周期で場所を変え、すばやく明滅する
          const q = v * (0.8 + r2) + r1
          const cycle = Math.floor(q)
          const p = fract(q)
          const angle = unit(c.key, j, 10 + cycle) * TAU
          const radius = R * unit(c.key, j, 40 + cycle) * (0.4 + 0.6 * p)
          x = Math.cos(angle) * radius
          y = Math.sin(angle) * radius
          alpha = (1 - p) * (1 - p) * (0.6 + 0.4 * Math.sin(v * 25 + r1 * 20))
          size *= 0.7
          break
        }
        case '秋': {
          // ゆっくり揺れながら落ちる
          const p = fract(r1 + v * 0.12 * (0.6 + 0.8 * r2))
          x = (r3 - 0.5) * R * 2 + Math.sin(v * 1.2 + r2 * TAU + p * 6) * R * 0.25
          y = -R * 0.8 + p * R * 1.6
          alpha = Math.sin(Math.PI * p)
          break
        }
        case '冬': {
          // 静かに漂う
          x = R * 0.9 * Math.sin(v * 0.15 * (0.6 + r2) + r1 * TAU)
          y = R * 0.6 * Math.sin(v * 0.11 * (0.6 + r3) + r2 * TAU)
          alpha = 0.5 + 0.2 * Math.sin(v * 0.4 + r1 * TAU)
          break
        }
        default: {
          // 季節なし: まわりをゆっくり回る
          const angle = r1 * TAU + v * 0.25 * (0.6 + r2) * (r3 > 0.5 ? 1 : -1)
          const radius = R * (0.4 + 0.6 * r3)
          x = Math.cos(angle) * radius
          y = Math.sin(angle) * radius * 0.7
          alpha = 0.7
        }
      }
      if (alpha <= 0.01) continue
      out.push({ sx: c.sx + x, sy: c.sy + y, size, alpha: Math.min(1, alpha * fade), color: c.color })
    }
  }
  return out
}
