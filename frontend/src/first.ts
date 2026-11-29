// 017 一人称視点の計算。純粋な関数だけ（状態も DOM も three も触らない）。
// 実行時の import は持たない（型だけ import する）。three の PerspectiveCamera と同じ式で、世界の点を画面の px にする。
//
// 座標: 世界の座標は (x, y)（y は下向き）。高さを z（上向き）とする。
// 中の計算は three の座標 P3 = (x, -y, z)（右手系）でする。向きの角度（yaw・pitch）はラジアン。
//   yaw   = 床の上で向いている向き（世界の x, y の中の角度。atan2(dy, dx)。真上＝北は -π/2）
//   pitch = 見下ろす角度（0 で水平・π/2 で真下）
import type { Camera, LineGroup, Point, Segment, Size } from './layout'
import type { Rgb } from './attrColor'

/** 一人称のカメラ: 現在地 (ax, ay) のまわりを回る。見る点は、現在地から向きの先へ lead 進んだ床の点 */
export type FirstCamera = { ax: number; ay: number; yaw: number; pitch: number; dist: number; lead: number }

export type Vec3 = readonly [number, number, number]

/** 写すのに要るものを全部まとめたもの（firstView が作る。three の座標） */
export type FirstView = {
  eye: Vec3 // 目の位置
  f: Vec3 // 前の向き
  u: Vec3 // 上の向き（前と直角）
  r: Vec3 // 右の向き（前 × 上）
  focal: number // 焦点距離（画面の px）
  fovDeg: number // 縦の視野（度）
  size: Size
  fogNear: number // ここから薄くなる（奥行き）
  fogFar: number // ここで消える
  near: number // 描く範囲の手前・奥（three のカメラ用）
  far: number
  refDepth: number // 現在地 (ax, ay) の奥行き（ここで倍率 1）
}

/** 写した点（x, y は画面の px。depth は奥行き。scale は文字などの大きさの倍率。alpha は地平線のフェードの濃さ） */
export type Projected3 = { x: number; y: number; depth: number; scale: number; alpha: number }

export const NEAR_DEPTH = 2 // これより手前（カメラの後ろ）の点は写さない
export const SCALE_MIN = 0.35 // 大きさの倍率の範囲
export const SCALE_MAX = 1.3
export const PITCH_MIN = (5 * Math.PI) / 180 // 見下ろす角度の範囲
export const PITCH_MAX = (80 * Math.PI) / 180
export const NORTH = -Math.PI / 2 // 世界の北（画面の上）の yaw
const REF_MIN_RATIO = 0.3 // 大きさの倍率の基準の奥行きの下限（dist に対する割合）
const FADE_PER_DIST = 2.2 // フェードの距離の下限（目から見る点までの距離の何倍か）。真上から見るときに、全体が薄くならないため

const rad = (deg: number) => (deg * Math.PI) / 180
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** 角度を -π〜π にする */
export function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (Math.PI * 2)
  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI
}

/** カメラ（一人称）から、写すのに要るものを作る。fade は、地平線のフェードの距離（半分から薄くなり、ここで消える） */
export function firstView(cam: FirstCamera, size: Size, fovDeg: number, fade: number): FirstView {
  const cp = Math.cos(cam.pitch)
  const sp = Math.sin(cam.pitch)
  const yaw3 = -cam.yaw // three の座標は y が逆なので、向きの角度も逆
  const cy = Math.cos(yaw3)
  const sy = Math.sin(yaw3)
  const f: Vec3 = [cp * cy, cp * sy, -sp]
  const u: Vec3 = [sp * cy, sp * sy, cp] // 前と直角（真下を見ても決まる）
  const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]]
  // 見る点（床）。世界の向き (cos yaw, sin yaw) の先へ lead
  const lx = cam.ax + Math.cos(cam.yaw) * cam.lead
  const ly = cam.ay + Math.sin(cam.yaw) * cam.lead
  const eye: Vec3 = [lx - f[0] * cam.dist, -ly - f[1] * cam.dist, -f[2] * cam.dist]
  const focal = size.h / 2 / Math.tan(rad(fovDeg) / 2)
  const far = Math.max(fade, cam.dist * FADE_PER_DIST) // 真上から見たとき（奥行きが全部 dist）に、薄くならないように
  const view: FirstView = {
    eye,
    f,
    u,
    r,
    focal,
    fovDeg,
    size,
    fogNear: far / 2,
    fogFar: far,
    near: NEAR_DEPTH,
    far: far * 1.3 + cam.dist,
    refDepth: 1,
  }
  // 現在地の奥行き。近く寄って、現在地がカメラの後ろ・すぐ手前に来たときも、全部が最小の大きさにならないよう、dist の 0.3 倍を下限にする
  view.refDepth = Math.max(cam.dist * REF_MIN_RATIO, NEAR_DEPTH, dot([cam.ax - eye[0], -cam.ay - eye[1], -eye[2]], f))
  return view
}

/** three の Fog（smoothstep）と同じ濃さ。奥行きが near 以下で 1、far 以上で 0 */
export function fadeAlpha(depth: number, near: number, far: number): number {
  if (far <= near) return depth <= near ? 1 : 0
  const t = clamp((depth - near) / (far - near), 0, 1)
  return 1 - t * t * (3 - 2 * t)
}

/** 世界の点（x, y と、あれば高さ z）を画面へ写す。カメラの後ろ（奥行きが近すぎる）なら null */
export function project3(view: FirstView, p: { x: number; y: number; z?: number }): Projected3 | null {
  const dx = p.x - view.eye[0]
  const dy = -p.y - view.eye[1]
  const dz = (p.z ?? 0) - view.eye[2]
  const depth = dx * view.f[0] + dy * view.f[1] + dz * view.f[2]
  if (depth < NEAR_DEPTH) return null
  const right = dx * view.r[0] + dy * view.r[1] + dz * view.r[2]
  const up = dx * view.u[0] + dy * view.u[1] + dz * view.u[2]
  return {
    x: view.size.w / 2 + (view.focal * right) / depth,
    y: view.size.h / 2 - (view.focal * up) / depth,
    depth,
    scale: clamp(view.refDepth / depth, SCALE_MIN, SCALE_MAX),
    alpha: fadeAlpha(depth, view.fogNear, view.fogFar),
  }
}

/** 画面の 1px あたり、現在地の奥行きでの世界の長さの逆数（現在地での、世界の座標 1 あたりの px） */
export const pixelsPerUnit = (view: FirstView): number => view.focal / view.refDepth

// ---- 真上から見たカメラ・補間 ----

/**
 * 三人称の Camera（中心・拡大率）と同じ絵になる、一人称のカメラ（真下を向き、向きは北。奥行きが一定なので、倍率は 1）。
 * 見える高さ（世界の座標）は size.h / scale
 */
export function overheadCamera(cam: Camera, size: Size, fovDeg: number): FirstCamera {
  const focal = size.h / 2 / Math.tan(rad(fovDeg) / 2)
  return { ax: cam.cx, ay: cam.cy, yaw: NORTH, pitch: Math.PI / 2, dist: focal / cam.scale, lead: 0 }
}

/** 2つの一人称のカメラの間（t は 0〜1）。向きは近い回り、距離は倍率で動かす */
export function lerpFirst(a: FirstCamera, b: FirstCamera, t: number): FirstCamera {
  return {
    ax: a.ax + (b.ax - a.ax) * t,
    ay: a.ay + (b.ay - a.ay) * t,
    yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * t,
    pitch: a.pitch + (b.pitch - a.pitch) * t,
    dist: a.dist * Math.pow(b.dist / a.dist, t),
    lead: a.lead + (b.lead - a.lead) * t,
  }
}

// ---- 向き・最初のカメラ ----

/** 最初の向き: 来た向き（前のピック → 現在地）。ピックが1つ以下のとき（や、同じ場所のとき）は、世界の北 */
export function headingOf(picks: Point[]): number {
  if (picks.length < 2) return NORTH
  const now = picks[picks.length - 1]
  for (let i = picks.length - 2; i >= 0; i--) {
    const dx = now.x - picks[i].x
    const dy = now.y - picks[i].y
    if (Math.hypot(dx, dy) > 1e-6) return Math.atan2(dy, dx)
  }
  return NORTH
}

/** 一人称の最初の数（tuning.json の first のうち、カメラの置き方）。pitch は度 */
export type FirstLook = { fov: number; pitch: number; dist: number; lead: number }

/** 現在地（ピックの最後）にいるときのカメラ。向きは来た向き */
export function cameraAt(picks: Point[], look: FirstLook): FirstCamera {
  const now = picks[picks.length - 1]
  return { ax: now.x, ay: now.y, yaw: headingOf(picks), pitch: rad(look.pitch), dist: look.dist, lead: look.lead }
}

/**
 * ピックが無いときのカメラ: 始まりの言葉たちの真ん中を見る点にして、始まりの言葉とその隣（reach の外まで）が入る距離まで引く。
 * 円に並ぶ始まりの言葉（真ん中から 300 の輪）が、カメラの後ろに隠れないようにする。向きは北。
 * 入る距離は、見る点を中心にした半径 R の球が、縦・横のどちらの視野にも収まる距離（R / sin(視野の半分)）。tuning の dist より近くはしない
 */
export function startCamera(starts: Point[], size: Size, look: FirstLook, reach: number): FirstCamera {
  const n = Math.max(1, starts.length)
  const ax = starts.reduce((s, p) => s + p.x, 0) / n
  const ay = starts.reduce((s, p) => s + p.y, 0) / n
  const radius = starts.reduce((m, p) => Math.max(m, Math.hypot(p.x - ax, p.y - ay)), 0) + reach * 1.2
  const vHalf = rad(look.fov) / 2
  const hHalf = Math.atan(Math.tan(vHalf) * (size.w / Math.max(1, size.h)))
  const dist = Math.max(look.dist, (radius * 1.1) / Math.sin(Math.min(vHalf, hHalf)))
  return { ax, ay, yaw: NORTH, pitch: rad(look.pitch), dist, lead: 0 }
}

// ---- 見回す・寄る引く ----

/** 見回す: 向きと見下ろす角度を変える（角度の範囲は 5°〜80°） */
export function lookAround(cam: FirstCamera, dyaw: number, dpitch: number): FirstCamera {
  return { ...cam, yaw: wrapAngle(cam.yaw + dyaw), pitch: clamp(cam.pitch + dpitch, PITCH_MIN, PITCH_MAX) }
}

/**
 * 寄る・引く: factor 倍に寄る（距離を 1/factor 倍にする）。距離は min〜max に収める。
 * 今の距離が max より遠いとき（始まりの言葉が全部入る所まで引いているとき）は、引くことはできず、寄ることはできる
 */
export function dollyFirst(cam: FirstCamera, factor: number, min: number, max: number): FirstCamera {
  const hi = Math.max(max, cam.dist)
  return { ...cam, dist: clamp(cam.dist / factor, min, hi) }
}

// ---- 光の道の色（前の語 → 次の語の属性の色のグラデーション） ----

/**
 * 線の1つの部分（元の線の上の位置 u1〜u2）の、両端の色。8つの数 [r, g, b, k, r, g, b, k]（始点・終点）。
 * k は、その点に属性の色を混ぜるか（0＝混ぜない＝基本の色のまま・1＝混ぜる）。属性の色が無い端は、k が 0 から 1 へ（または 1 から 0 へ）移る
 */
export function gradientTints(from: Rgb | null | undefined, to: Rgb | null | undefined, u1 = 0, u2 = 1): number[] {
  const a = from ?? to ?? { r: 0, g: 0, b: 0 }
  const b = to ?? from ?? { r: 0, g: 0, b: 0 }
  const ka = from ? 1 : 0
  const kb = to ? 1 : 0
  const at = (u: number): number[] => [
    a.r + (b.r - a.r) * u,
    a.g + (b.g - a.g) * u,
    a.b + (b.b - a.b) * u,
    ka + (kb - ka) * u,
  ]
  return [...at(u1), ...at(u2)]
}

/** 光の道の線（太さの px は、世界の座標の太さへの倍率に使う）。tints は、線ごとの両端の色（gradientTints の並び） */
export type RoadGroup = LineGroup & { tints: Float32Array }

/**
 * 辿った線の部分（元の線の前の語 from → 次の語 to の上の u1〜u2）を、太さと濃さが同じものごとにまとめ、
 * 部分ごとに、前の語の色 → 次の語の色のグラデーションの両端の色を付ける。colorOf は、語の属性の色（無ければ null）
 */
export function roadGroups(segments: Segment[], colorOf: (word: string) => Rgb | null | undefined): RoadGroup[] {
  const groups = new Map<string, { width: number; alpha: number; coords: number[]; tints: number[] }>()
  for (const s of segments) {
    const key = `${s.width}|${s.alpha}`
    let g = groups.get(key)
    if (!g) {
      g = { width: s.width, alpha: s.alpha, coords: [], tints: [] }
      groups.set(key, g)
    }
    g.coords.push(s.x1, s.y1, s.x2, s.y2)
    g.tints.push(...gradientTints(s.from ? colorOf(s.from) : null, s.to ? colorOf(s.to) : null, s.u1 ?? 0, s.u2 ?? 1))
  }
  return [...groups.values()].map((g) => ({
    width: g.width,
    alpha: g.alpha,
    coords: Float32Array.from(g.coords),
    tints: Float32Array.from(g.tints),
  }))
}
