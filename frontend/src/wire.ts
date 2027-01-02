// 023 金属のワイヤーと輪の計算。純粋な関数だけ（状態も DOM も three も触らない。入力が同じなら、いつも同じ答え）。
// 前半は立体の部品（管・帯・板・箱・粒・回転体）、後半は場面の組み立て（辿った道・輪・候補の道）。描くのは gl/metal.ts。
//
// 座標は世界の座標（x, y。y は下向き）と高さ z（上向き。床は z＝0）。色は sRGB の 0〜1、a は濃さ。
import type { Rgb } from './attrColor'
import type { Crystal } from './effects'
import { mix } from './facets'
import { gradientTints } from './first'
import type { Rgba } from './gl/color'
import { TRAIL_WIDTH, type Segment } from './layout'

/** 調整できる数（tuning.json の wire。範囲と意味は tuning.ts の TUNING_FIELDS） */
export type WireTuning = {
  width: number // ワイヤーの太さ（世界の座標。断面の1辺）
  tint: number // ワイヤーに混ぜる属性の色の強さ
  ring: number // 輪の半径（世界の座標）
  flatScale: number // 候補の道の幅（線の太さの段に掛ける）
  flatAlpha: number // 候補の輪と道の濃さ
  lift: number // 文字が浮く高さ（世界の座標。一人称）
  bob: number // 文字の揺れの幅（px）
  bobSpeed: number // 文字の揺れの速さ（1秒あたりの往復）
  rough: number // 金属のざらつき（0 で鏡）
  shine: number // 映り込みの強さ
  senseGap: number // 五感の動きの間（秒）
  senseAmount: number // 五感の動きの大きさ
}

/** 立体: 三角形の頂点を並べたもの（3頂点で1つ）。pos は1頂点 x, y, z、col は1頂点 r, g, b, a。面の向き（法線）は持たない */
export type Solid = { pos: number[]; col: number[] }

export type Vec3 = { x: number; y: number; z: number }
export type Point2 = { x: number; y: number }

export const emptySolid = (): Solid => ({ pos: [], col: [] })

/** s の三角形を、into の後ろに足す（into を返す） */
export function addSolid(into: Solid, s: Solid): Solid {
  for (const v of s.pos) into.pos.push(v)
  for (const v of s.col) into.col.push(v)
  return into
}

/** 立体を並べて1つにする（元は変えない） */
export function joinSolids(...solids: Solid[]): Solid {
  return solids.reduce(addSolid, emptySolid())
}

// ---- 部品 ----

const EPS = 1e-6
const MITER_LIMIT = 2 // 角の継ぎ目の伸びの上限（幅の半分の何倍まで）

function tri(out: Solid, a: Vec3, b: Vec3, c: Vec3, ca: Rgba, cb: Rgba, cc: Rgba) {
  out.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
  out.col.push(ca.r, ca.g, ca.b, ca.a, cb.r, cb.g, cb.b, cb.a, cc.r, cc.g, cc.b, cc.a)
}

/** 四角（a → b → c → d の順に回る）。ca は a と d の色・cb は b と c の色（折れ線の始点側と終点側） */
function quad(out: Solid, a: Vec3, b: Vec3, c: Vec3, d: Vec3, ca: Rgba, cb: Rgba = ca) {
  tri(out, a, b, c, ca, cb, cb)
  tri(out, a, c, d, ca, cb, ca)
}

/** 折れ線の1点（z は底の高さ） */
export type PathPoint = Vec3 & { color: Rgba }

/** 同じ場所が続く点を1つにする */
function dedupe(points: PathPoint[], closed: boolean): PathPoint[] {
  const same = (a: Vec3, b: Vec3) => Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS && Math.abs(a.z - b.z) < EPS
  const out = points.filter((p, i) => i === 0 || !same(p, points[i - 1]))
  if (closed && out.length > 1 && same(out[0], out[out.length - 1])) out.pop()
  return out
}

/**
 * 点ごとの、水平の直角の向きのずれ（長さは half。角は斜めに継ぐので、その分だけ伸びる。上限は MITER_LIMIT 倍）。
 * ずれの側は、世界の座標の (−dy, dx)（画面で進む向きの右）
 */
function miterOffsets(points: Point2[], half: number, closed: boolean): Point2[] {
  const n = points.length
  const count = closed ? n : n - 1
  const dirs: (Point2 | null)[] = []
  for (let i = 0; i < count; i++) {
    const a = points[i]
    const b = points[(i + 1) % n]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    dirs.push(len < EPS ? null : { x: (b.x - a.x) / len, y: (b.y - a.y) / len })
  }
  // 水平の長さが無い区間（高さだけ変わる）は、となりの向きを使う
  const filled = dirs.map((d, i) => {
    if (d) return d
    for (let k = 1; k < count; k++) {
      const other = dirs[i - k] ?? dirs[i + k]
      if (other) return other
    }
    return { x: 1, y: 0 }
  })
  return points.map((_, i) => {
    const before = closed ? filled[(i - 1 + count) % count] : filled[Math.max(0, i - 1)]
    const after = closed ? filled[i] : filled[Math.min(count - 1, i)]
    const n1 = { x: -before.y, y: before.x }
    let mx = n1.x - after.y
    let my = n1.y + after.x
    const len = Math.hypot(mx, my)
    if (len < EPS) return { x: n1.x * half, y: n1.y * half } // 真後ろへ折り返す
    mx /= len
    my /= len
    const k = half * Math.min(MITER_LIMIT, 1 / Math.max(EPS, mx * n1.x + my * n1.y))
    return { x: mx * k, y: my * k }
  })
}

/**
 * 管: 折れ線に沿った、断面が四角の棒。width は水平の幅・height は z の高さ（点の z が底）。
 * closed は輪（始点と終点をつなぐ）。開いた端には、ふたをする。点が足りなければ空
 */
export function tube(points: PathPoint[], width: number, height: number, closed = false): Solid {
  const out = emptySolid()
  const pts = dedupe(points, closed)
  const n = pts.length
  if (n < (closed ? 3 : 2) || width <= 0) return out
  const off = miterOffsets(pts, width / 2, closed)
  // 4つの角: 右下・右上・左下・左上（右＝進む向きの右）
  const ring = pts.map((p, i) => {
    const o = off[i]
    return {
      rb: { x: p.x + o.x, y: p.y + o.y, z: p.z },
      rt: { x: p.x + o.x, y: p.y + o.y, z: p.z + height },
      lb: { x: p.x - o.x, y: p.y - o.y, z: p.z },
      lt: { x: p.x - o.x, y: p.y - o.y, z: p.z + height },
    }
  })
  const count = closed ? n : n - 1
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % n
    const a = ring[i]
    const b = ring[j]
    const ca = pts[i].color
    const cb = pts[j].color
    quad(out, a.rt, b.rt, b.lt, a.lt, ca, cb) // 上
    quad(out, a.lb, b.lb, b.rb, a.rb, ca, cb) // 下
    quad(out, a.rb, b.rb, b.rt, a.rt, ca, cb) // 右
    quad(out, a.lt, b.lt, b.lb, a.lb, ca, cb) // 左
  }
  if (!closed) {
    const s = ring[0]
    const e = ring[n - 1]
    quad(out, s.lb, s.rb, s.rt, s.lt, pts[0].color)
    quad(out, e.rb, e.lb, e.lt, e.rt, pts[n - 1].color)
  }
  return out
}

/** 帯の1点。h は、中心から縁までのベクトル（半分の幅と向き） */
export type RibbonPoint = PathPoint & { h: Vec3 }

/** 帯: 折れ線に沿った、厚みのない帯。幅の向き h を点ごとに決められる（寝かせる・立てる・ねじる） */
export function ribbon(points: RibbonPoint[], closed = false): Solid {
  const out = emptySolid()
  const n = points.length
  if (n < 2) return out
  const count = closed ? n : n - 1
  const side = (p: RibbonPoint, k: 1 | -1): Vec3 => ({ x: p.x + p.h.x * k, y: p.y + p.h.y * k, z: p.z + p.h.z * k })
  for (let i = 0; i < count; i++) {
    const a = points[i]
    const b = points[(i + 1) % n]
    quad(out, side(a, 1), side(b, 1), side(b, -1), side(a, -1), a.color, b.color)
  }
  return out
}

/** 床に寝かせる帯（幅の向きは、水平の直角。角は斜めに継ぐ） */
export function floorRibbon(points: PathPoint[], width: number, closed = false): Solid {
  const pts = dedupe(points, closed)
  if (pts.length < (closed ? 3 : 2) || width <= 0) return emptySolid()
  const off = miterOffsets(pts, width / 2, closed)
  return ribbon(
    pts.map((p, i) => ({ ...p, h: { x: off[i].x, y: off[i].y, z: 0 } })),
    closed,
  )
}

/**
 * 板: 平面の多角形（中心から扇形に分けられる形）に厚みを付けたもの。形の点 (px, py) は、origin + ax × px + ay × py に置く。
 * 厚みは、その面の表と裏に半分ずつ
 */
export function plate(outline: [number, number][], thickness: number, origin: Vec3, ax: Vec3, ay: Vec3, color: Rgba): Solid {
  const out = emptySolid()
  const n = outline.length
  if (n < 3) return out
  const nx = ax.y * ay.z - ax.z * ay.y
  const ny = ax.z * ay.x - ax.x * ay.z
  const nz = ax.x * ay.y - ax.y * ay.x
  const len = Math.hypot(nx, ny, nz)
  if (len < EPS) return out
  const k = thickness / 2 / len
  const at = (px: number, py: number, side: number): Vec3 => ({
    x: origin.x + ax.x * px + ay.x * py + nx * k * side,
    y: origin.y + ax.y * px + ay.y * py + ny * k * side,
    z: origin.z + ax.z * px + ay.z * py + nz * k * side,
  })
  const cx = outline.reduce((s, p) => s + p[0], 0) / n
  const cy = outline.reduce((s, p) => s + p[1], 0) / n
  for (let i = 0; i < n; i++) {
    const [x1, y1] = outline[i]
    const [x2, y2] = outline[(i + 1) % n]
    tri(out, at(cx, cy, 1), at(x1, y1, 1), at(x2, y2, 1), color, color, color)
    tri(out, at(cx, cy, -1), at(x2, y2, -1), at(x1, y1, -1), color, color, color)
    if (thickness > 0) quad(out, at(x1, y1, -1), at(x2, y2, -1), at(x2, y2, 1), at(x1, y1, 1), color)
  }
  return out
}

/** 箱: 直方体。center の z が底。heading は水平の向き（ラジアン。width はこの向き、depth はその直角） */
export function box(center: Vec3, width: number, depth: number, height: number, heading: number, color: Rgba): Solid {
  const out = emptySolid()
  const ux = (Math.cos(heading) * width) / 2
  const uy = (Math.sin(heading) * width) / 2
  const vx = (-Math.sin(heading) * depth) / 2
  const vy = (Math.cos(heading) * depth) / 2
  const corners: Point2[] = [
    { x: center.x - ux - vx, y: center.y - uy - vy },
    { x: center.x + ux - vx, y: center.y + uy - vy },
    { x: center.x + ux + vx, y: center.y + uy + vy },
    { x: center.x - ux + vx, y: center.y - uy + vy },
  ]
  const low = corners.map((p) => ({ ...p, z: center.z }))
  const high = corners.map((p) => ({ ...p, z: center.z + height }))
  quad(out, high[0], high[1], high[2], high[3], color)
  quad(out, low[3], low[2], low[1], low[0], color)
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    quad(out, low[i], low[j], high[j], high[i], color)
  }
  return out
}

/** 粒: 上下に尖った8面の結晶。along・across は、heading の向きとその直角の半分の長さ、half は上下の半分の高さ。center は真ん中 */
export function crystal(center: Vec3, along: number, across: number, half: number, heading: number, color: Rgba): Solid {
  const out = emptySolid()
  const ux = Math.cos(heading)
  const uy = Math.sin(heading)
  const around: Vec3[] = [
    { x: center.x + ux * along, y: center.y + uy * along, z: center.z },
    { x: center.x - uy * across, y: center.y + ux * across, z: center.z },
    { x: center.x - ux * along, y: center.y - uy * along, z: center.z },
    { x: center.x + uy * across, y: center.y - ux * across, z: center.z },
  ]
  const top = { ...center, z: center.z + half }
  const bottom = { ...center, z: center.z - half }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    tri(out, top, around[i], around[j], color, color, color)
    tri(out, bottom, around[j], around[i], color, color, color)
  }
  return out
}

/** 回転体: 縦の軸（center の真上）のまわりに、高さ z と半径 r の並び（上から下へ）を sides 角形でつないだもの。r が 0 の端は閉じる */
export function lathe(center: Point2, profile: { z: number; r: number }[], sides: number, color: Rgba): Solid {
  const out = emptySolid()
  const at = (p: { z: number; r: number }, i: number): Vec3 => {
    const a = (i / sides) * Math.PI * 2
    return { x: center.x + Math.cos(a) * p.r, y: center.y + Math.sin(a) * p.r, z: p.z }
  }
  for (let k = 0; k + 1 < profile.length; k++) {
    for (let i = 0; i < sides; i++) quad(out, at(profile[k], i), at(profile[k], i + 1), at(profile[k + 1], i + 1), at(profile[k + 1], i), color)
  }
  return out
}

export const RING_SEGMENTS = 32 // 輪は正32角形（角ばるのは断面）

/** 輪の折れ線（正32角形の頂点。閉じた折れ線として使う） */
export function ringPoints(center: Point2, radius: number, color: Rgba, z = 0): PathPoint[] {
  return Array.from({ length: RING_SEGMENTS }, (_, i) => {
    const a = (i / RING_SEGMENTS) * Math.PI * 2
    return { x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius, z, color }
  })
}

/** 線分の両端を r だけ切る。切ると長さが無くなるなら null */
export function trimSegment<S extends { x1: number; y1: number; x2: number; y2: number }>(seg: S, r: number): S | null {
  const dx = seg.x2 - seg.x1
  const dy = seg.y2 - seg.y1
  const len = Math.hypot(dx, dy)
  if (len <= r * 2 + EPS) return null
  const ux = (dx / len) * r
  const uy = (dy / len) * r
  return { ...seg, x1: seg.x1 + ux, y1: seg.y1 + uy, x2: seg.x2 - ux, y2: seg.y2 - uy }
}

// ---- 場面の組み立て ----

const MIN_TUBE_PX = 1.5 // 三人称で、管がこれより細く見えない（画面の px）
const MIN_BAND_PX = 1 // 帯
const FLAT_RING_RATIO = 0.5 // 平らな輪の帯の幅（wire.width の何倍か）

/** 場面の組み立てに渡す「見た目」（太さ・色。wireLook で作る） */
export type WireLook = {
  tube: (ratio: number) => { w: number; h: number } // 管の幅と高さ。ratio は、基本の太さの何倍か（風の細い3本）
  ringRadius: number
  bandWidth: number // 平らな輪の帯の幅
  roadWidth: (lineWidth: number) => number // 候補の道の幅。lineWidth は、網の線の太さの段（edgeWidth）
  accent: Rgb // --accent
  line: Rgb // --line
  flatAlpha: number // 候補の輪と道の濃さ
  tint: number // ワイヤーに混ぜる属性の色の強さ
  colorOf: (word: string) => Rgb | null | undefined // 語の属性の色（無ければ null）
  dim?: (x: number, y: number) => number // 遠くの暗さ: その点の明るさ（0〜1）。省くと暗くしない
}

export type WireLookInput = Pick<WireLook, 'accent' | 'line' | 'colorOf' | 'dim'> & {
  scale?: number // 三人称の拡大率（世界の座標 1 あたりの画面の px）。一人称は省く（px の下限なし）
  fade?: number // 候補の輪と道の濃さに掛ける倍率（省くと 1）
}

/** 調整できる数から「見た目」を作る。三人称は、細くなりすぎないよう、画面の px の下限を付ける */
export function wireLook(tuning: WireTuning, input: WireLookInput): WireLook {
  const { accent, line, colorOf, dim, scale, fade = 1 } = input
  const tubeMin = scale ? MIN_TUBE_PX / scale : 0
  const bandMin = scale ? MIN_BAND_PX / scale : 0
  return {
    tube: (ratio) => ({ w: Math.max(tuning.width * ratio, tubeMin), h: tuning.width * ratio }),
    ringRadius: tuning.ring,
    bandWidth: Math.max(tuning.width * FLAT_RING_RATIO, bandMin),
    roadWidth: (lineWidth) => Math.max(lineWidth * tuning.flatScale, bandMin),
    accent,
    line,
    flatAlpha: tuning.flatAlpha * fade,
    tint: tuning.tint,
    colorOf,
    dim,
  }
}

/** その点の色（遠くの暗さを掛ける） */
function shade(look: WireLook, p: Point2, c: Rgb, a: number): Rgba {
  const k = look.dim ? look.dim(p.x, p.y) : 1
  return { r: c.r * k, g: c.g * k, b: c.b * k, a }
}

/** 語の金属の色: --accent に属性の色を混ぜる（属性の色が無い語は --accent） */
function wordColor(look: WireLook, word: string): Rgb {
  const c = look.colorOf(word)
  return c ? mix(look.accent, c, look.tint) : look.accent
}

/** 辿った線の上の位置 u の色（前の語の色 → 次の語の色） */
function trailColor(look: WireLook, from: string | undefined, to: string | undefined, u: number): Rgb {
  const [r, g, b, k] = gradientTints(from ? look.colorOf(from) : null, to ? look.colorOf(to) : null, u, u)
  return mix(look.accent, { r, g, b }, k * look.tint)
}

/**
 * 辿った道: effectSegments の答え（短い線分の列）を、つながるもの（終点＝次の始点）ごとに1本の折れ線にして管にする。
 * 太さは 線分の width / TRAIL_WIDTH 倍（風の3本は細い）。土の結晶（effectCrystals）は、粒にして床に置く（明滅は色の明るさ）
 */
export function trailSolid(segments: Segment[], crystals: Crystal[], look: WireLook): Solid {
  const out = emptySolid()
  let path: PathPoint[] = []
  let prev: Segment | null = null
  const point = (x: number, y: number, s: Segment, u: number): PathPoint => ({ x, y, z: 0, color: shade(look, { x, y }, trailColor(look, s.from, s.to, u), 1) })
  const flush = () => {
    if (prev) {
      const { w, h } = look.tube(prev.width / TRAIL_WIDTH)
      addSolid(out, tube(path, w, h))
    }
    path = []
  }
  for (const s of segments) {
    const joined = prev !== null && prev.from === s.from && prev.to === s.to && prev.width === s.width && Math.abs(prev.x2 - s.x1) < EPS && Math.abs(prev.y2 - s.y1) < EPS
    if (!joined) {
      flush()
      path.push(point(s.x1, s.y1, s, s.u1 ?? 0))
    }
    path.push(point(s.x2, s.y2, s, s.u2 ?? 1))
    prev = s
  }
  flush()
  for (const c of crystals) {
    const base = trailColor(look, c.from, c.to, c.u)
    const color = shade(look, c, { r: base.r * c.blink, g: base.g * c.blink, b: base.b * c.blink }, 1)
    const half = c.half
    addSolid(out, crystal({ x: c.x, y: c.y, z: half }, half * 1.4, half, half, Math.atan2(c.dy, c.dx), color))
  }
  return out
}

/** 輪を置く語。metal は金属の輪（ピックした語）、そうでなければ平らな輪。rise は金属の輪の高さの倍率 0〜1（省くと 1） */
export type RingItem = { word: string; x: number; y: number; metal: boolean; rise?: number }

/** 語の輪: 金属の輪（管）と平らな輪（帯）を、別々の立体で */
export function ringSolids(items: RingItem[], look: WireLook): { metal: Solid; flat: Solid } {
  const metal = emptySolid()
  const flat = emptySolid()
  const section = look.tube(1)
  for (const item of items) {
    if (item.metal) {
      const color = shade(look, item, wordColor(look, item.word), 1)
      addSolid(metal, tube(ringPoints(item, look.ringRadius, color), section.w, section.h * (item.rise ?? 1), true))
    } else {
      const color = shade(look, item, look.line, look.flatAlpha)
      addSolid(flat, floorRibbon(ringPoints(item, look.ringRadius, color), look.bandWidth, true))
    }
  }
  return { metal, flat }
}

/** 候補の道: 網の線の線分（両端の語・太さ）を、両端を輪の半径だけ切った平らな帯にする */
export function roadSolid(roads: Segment[], look: WireLook): Solid {
  const out = emptySolid()
  for (const road of roads) {
    const s = trimSegment(road, look.ringRadius)
    if (!s) continue
    const point = (x: number, y: number): PathPoint => ({ x, y, z: 0, color: shade(look, { x, y }, look.line, look.flatAlpha) })
    addSolid(out, floorRibbon([point(s.x1, s.y1), point(s.x2, s.y2)], look.roadWidth(s.width)))
  }
  return out
}

/** 道の2語の組の名前（向きは区別しない） */
export const pairKey = (a: string | undefined, b: string | undefined): string => JSON.stringify([a ?? '', b ?? ''].sort())

/**
 * 候補の道を分ける。辿った道と同じ2語を結ぶ線は、どちらにも入れない（ワイヤーと重なるため）。
 * near は live の語（現在地と、演出の流れが残っている語）につながる道（毎コマ作る）、still はそれ以外。live が空なら、全部 still
 */
export function splitRoads(roads: Segment[], trail: Segment[], live: ReadonlySet<string>): { still: Segment[]; near: Segment[] } {
  const walked = new Set(trail.map((s) => pairKey(s.from, s.to)))
  const still: Segment[] = []
  const near: Segment[] = []
  for (const r of roads) {
    if (walked.has(pairKey(r.from, r.to))) continue
    if ((r.from !== undefined && live.has(r.from)) || (r.to !== undefined && live.has(r.to))) near.push(r)
    else still.push(r)
  }
  return { still, near }
}
