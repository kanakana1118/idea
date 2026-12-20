// 017 フラスコに入る演出の時間割と1コマの描く部品。純粋な関数だけ（状態も DOM も WebGL も触らない）。
// 「生成する」「続きから」のあと、丸いフラスコ（016 の flask。空）が現れ、始まりの言葉が光の粒になって口から落ちてたまる。
// 網ができたら、口へ寄っていって口を抜け、画面が暗く（--bg）なる。描くのは components/FlaskEntry.tsx（gl/vial.ts の VialView）。
//
// 時間割（entryMs ＝ 始まりの言葉が5つのときの長さ。2400ms を基準に、各段を entryMs / 2400 倍する。網を待つ時間は含まない）:
//   1. フラスコが現れる（0.4 秒。emphasized decelerate）
//   2. 粒が、1つずつ（0.15 秒ずつずれて）口の上から落ちて、胴の底にたまる（1つ 0.6 秒）
//      出発点（origins。lumen の P2＝準備の円の点の画面上の位置）がある粒は、初めからそこに見えていて、動き出したら、
//      前半 0.3 秒で弧を描いて口の上へ集まり、後半 0.3 秒で同じ道すじで落ちる
//   3. 網ができるまで、たまった粒がゆっくり明滅する
//   4. 網ができて、落ちるのが終わったら、口へ寄る（0.8 秒。emphasized）。口を抜けて、暗くなる
import type { Rgb } from './attrColor'
import { bottleShape } from './bottles'
import { settle } from './settle'
import { EASE } from './motion'
import { fanFaces, mix, regularPolygon, rgba, toneColor, WHITE, type Poly, type Pt } from './facets'
import { FLASK_MOUTH, composeVial, placeDrawList, type VialColors, type VialScene, type VialTuning } from './vial'
import type { VialDraw } from './gl/vial'

const BASE_MS = 2400 // entryMs の基準（始まりの言葉が5つのとき）
const APPEAR = 0.4 // 基準の秒
const FALL = 0.6
const STAGGER = 0.15
const ZOOM = 0.8
const COLOR_MS = 300 // 網ができてから、粒が属性の色へ移る時間
const PARTICLE_R = 0.12 // 粒の半径（フラスコの単位）
const ARC_LIFT = 0.35 // 出発点から口の上へ飛ぶ弧の、制御点の高さ（出発点と口の上の高いほうより、さらに上。単位）

/** 空のフラスコ（液体も粒も無い） */
export const EMPTY_FLASK: VialScene = { bottle: 'flask', layers: [], pieces: [] }

const FLASK_CENTER_X = 1
const BODY_CENTER_Y = 2.0 // 丸い胴の真ん中（vial.ts の FLASK_PIVOT）
const BODY_INNER_R = 0.78 // 胴の内側の半径（ガラスの厚みを引いた）
const FLASK_H = 2.9 // フラスコの高さ（単位）

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}

export type EntryOpts = {
  count: number // 始まりの言葉の数（粒の数）
  ready: boolean // 網ができたか（続きからは、初めから true）
  readyAt: number // 網ができた時刻（ms。演出の始まりから）。続きからは 0
  entryMs: number // tuning.json の first.entryMs
  size: { w: number; h: number } // 画面の大きさ（px）
  settle?: boolean // 粒を、丸い胴の底に積む（lumen の D6）。無い・false なら、底の弧に横1列
  origins?: (EntryOrigin | null)[] // 粒の出発点（lumen の P2。粒の番号に合わせる。null の粒は、口の上から落ちる）。無ければ、全部、口の上から
}

/** 粒の出発点: 画面の px（中心と半径） */
export type EntryOrigin = { x: number; y: number; r: number }

/** 粒1つ。x, y はフラスコの単位の座標、r は半径（単位）、alpha は濃さ */
export type EntryParticle = {
  x: number
  y: number
  r: number
  alpha: number
  fromMix?: number // 出発点の色の残り具合（1＝出発点の色・0＝今の色）。出発点がある粒だけ
}

export type EntryFrame = {
  /** フラスコの置き場所: 単位の (0, 0) が画面の (ox, oy)、単位1が scale px。alpha は現れる濃さ */
  flask: { ox: number; oy: number; scale: number; alpha: number }
  particles: EntryParticle[]
  colorMix: number // 粒を、属性の色へ移した割合（0＝--accent・1＝属性の色）
  dark: number // 暗くなる濃さ（0〜1。1 で --bg だけ）
  phase: 'appear' | 'drop' | 'wait' | 'zoom'
  done: boolean // 口を抜けて、暗くなった（網の画面へ移る）
}

/** i 番目の粒がたまる場所（胴の底の弧の上。フラスコの単位） */
function restAt(i: number, count: number): Pt {
  const dx = (i - (count - 1) / 2) * 0.26
  const floor = BODY_CENTER_Y + Math.sqrt(Math.max(0, BODY_INNER_R * BODY_INNER_R - dx * dx))
  return [FLASK_CENTER_X + dx, floor - PARTICLE_R * 1.15]
}

const GLOW_MAX = 1.12 // 明滅でいちばん大きいときの粒の大きさ（倍）
const stacked = new Map<number, Pt[]>() // 数ごとの、積んだ位置

/** count 個の粒を、丸い胴の底に積んだ位置（lumen の D6。壁から出ない。明滅でいちばん大きいときの八角形で見る）。置けなければ restAt */
function stackAt(count: number): Pt[] {
  let hit = stacked.get(count)
  if (!hit) {
    const r = PARTICLE_R * GLOW_MAX
    const pts = regularPolygon(8, r, Math.PI / 8) // entryDraw が描くのと同じ向き
    const bodies = Array.from({ length: count }, (_, i) => ({ pts, r: (r * (1 + Math.cos(Math.PI / 8))) / 2, back: false, pick: (0.37 + i * 0.618) % 1 }))
    const placed = settle(bottleShape('flask').inner, bodies, { ceiling: null, margin: 0.03, depthOverlap: 0 })
    hit = placed.map((c, i) => c ?? restAt(i, count))
    stacked.set(count, hit)
  }
  return hit
}

/** 時刻 ms（演出の始まりから）の1コマ */
export function entryFrame(ms: number, o: EntryOpts): EntryFrame {
  const k = Math.max(0.1, o.entryMs / BASE_MS)
  const s = ms / 1000 / k // 基準の秒
  const { w, h } = o.size
  const dropsEnd = APPEAR + (o.count - 1) * STAGGER + FALL
  const readyBase = o.readyAt / 1000 / k
  const zoomAt = o.ready ? Math.max(dropsEnd, readyBase) : Infinity
  const z = clamp01((s - zoomAt) / ZOOM)
  const e = EASE.emphasized(z)

  // フラスコ: 画面の真ん中に、高さ 62%。現れるときは少し下から上がる。寄るときは、口が画面の真ん中へ動きながら大きくなる
  const s0 = (h * 0.62) / FLASK_H
  const appear = EASE.decelerate(clamp01(s / APPEAR))
  const cx0 = w / 2 - FLASK_CENTER_X * s0
  const cy0 = h / 2 - (FLASK_H / 2) * s0 + (1 - appear) * s0 * 0.25
  const mouthX0 = cx0 + FLASK_MOUTH[0] * s0
  const mouthY0 = cy0 + FLASK_MOUTH[1] * s0
  // 口の穴（半径 0.17）が、画面の対角を超える大きさまで
  const zoomEnd = (0.6 * Math.hypot(w, h)) / 0.17 / s0
  const scale = s0 * Math.pow(zoomEnd, e)
  const mx = mouthX0 + (w / 2 - mouthX0) * e
  const my = mouthY0 + (h / 2 - mouthY0) * e
  const flask = { ox: mx - FLASK_MOUTH[0] * scale, oy: my - FLASK_MOUTH[1] * scale, scale, alpha: appear }

  const particles: EntryParticle[] = []
  for (let i = 0; i < o.count; i++) {
    const t = s - APPEAR - i * STAGGER
    const from = o.origins?.[i] ?? null
    if (t < 0 && !from) continue
    const p = clamp01(t / FALL)
    const rest = o.settle ? stackAt(o.count)[i] : restAt(i, o.count)
    const y0 = -0.45 // 口の上
    let x: number, y: number
    let alpha: number
    let r = PARTICLE_R
    let fromMix: number | undefined
    if (from) {
      // 出発点がある粒: 前半（p が 0〜0.5）は、点から口の上へ弧を描く。後半は、口の上からの落ち方（下と同じ式）を、p の代わりに q で
      alpha = 1
      if (p < 0.5) {
        // 出発点を、今のコマのフラスコの単位に直す（動き出すまで、粒は画面の上で動かない）
        const ax = (from.x - flask.ox) / flask.scale
        const ay = (from.y - flask.oy) / flask.scale
        const rx = from.r / flask.scale
        const u = smooth(p / 0.5) // 動き出しはゆっくり（ease in-out）
        // 上にふくらむ弧（2次ベジェ）。制御点は、出発点と口の上の高いほうよりさらに上（画面の上にはみ出さない所まで）
        const cx = (ax + FLASK_CENTER_X) / 2
        const cy = Math.max(Math.min(ay, y0) - ARC_LIFT, (from.r - flask.oy) / flask.scale)
        x = (1 - u) * (1 - u) * ax + 2 * u * (1 - u) * cx + u * u * FLASK_CENTER_X
        y = (1 - u) * (1 - u) * ay + 2 * u * (1 - u) * cy + u * u * y0
        r = rx + (PARTICLE_R - rx) * u
        fromMix = 1 - u
      } else {
        const q = (p - 0.5) / 0.5
        fromMix = 0
        y = y0 + (rest[1] - y0) * q * q
        x = FLASK_CENTER_X + (rest[0] - FLASK_CENTER_X) * smooth((y - 1.0) / (rest[1] - 1.0))
      }
    } else {
      y = y0 + (rest[1] - y0) * p * p // 加速して落ちる
      x = FLASK_CENTER_X + (rest[0] - FLASK_CENTER_X) * smooth((y - 1.0) / (rest[1] - 1.0)) // 首を抜けてから、横へ寄る
      alpha = smooth(p / 0.2)
    }
    if (s >= dropsEnd) {
      // たまったあとは、ゆっくり明滅する
      const glow = 0.5 + 0.5 * Math.sin(Math.PI * 2 * (s * 0.8 + i * 0.17))
      alpha *= 0.72 + 0.28 * glow
      r *= 1 + 0.12 * glow
    }
    const part: EntryParticle = { x, y, r, alpha }
    if (fromMix !== undefined) part.fromMix = fromMix
    particles.push(part)
  }

  const colorMix = !o.ready ? 0 : o.readyAt <= 0 ? 1 : smooth((ms - o.readyAt) / COLOR_MS)
  const dark = smooth((z - 0.55) / 0.45)
  const phase = z > 0 ? 'zoom' : s < APPEAR ? 'appear' : s < dropsEnd ? 'drop' : 'wait'
  return { flask, particles, colorMix, dark, phase, done: o.ready && z >= 1 }
}

/**
 * 1コマの描く部品（gl/vial.ts の VialView.render に渡す）。フラスコは 016 の composeVial（flask・空）、
 * 粒は八角形（2.5D の明るい・中・暗いの3段。facets.ts）。粒の色は、--accent から属性の色（targets。無い語は null＝--accent のまま）へ colorMix だけ移す
 */
export function entryDraw(
  f: EntryFrame,
  colors: VialColors,
  tuning: Pick<VialTuning, 'blendSteps' | 'facetShade' | 'pieceScale'>,
  accent: Rgb,
  targets: (Rgb | null)[],
  starts?: (Rgb | null)[], // 出発点の色（lumen の P2。粒の番号に合わせる。無い・null の粒は、今までの色）
): { vials: VialDraw[]; extra: Poly[] } {
  const { ox, oy, scale } = f.flask
  const visible = f.flask.alpha * (1 - f.dark)
  const list = placeDrawList(composeVial(EMPTY_FLASK, { fill: 0, cork: 0, decoAlpha: 0, noCork: true, alpha: visible }, colors, tuning, scale), { ox, oy, scale })
  const extra: Poly[] = []
  f.particles.forEach((p, i) => {
    const target = targets[i] ?? accent
    let base = mix(accent, target, f.colorMix)
    const start = starts?.[i]
    if (p.fromMix !== undefined && start) base = mix(base, start, p.fromMix) // 出発点の色から、今の色へ移る
    const center: Pt = [ox + p.x * scale, oy + p.y * scale]
    const outline = regularPolygon(8, p.r * scale, Math.PI / 8, center[0], center[1])
    for (const face of fanFaces(outline, center)) {
      extra.push({ pts: face.pts.slice(), color: rgba(toneColor(base, face.tone, tuning.facetShade * 1.5), p.alpha * (1 - f.dark)), convex: true })
    }
  })
  return { vials: [{ list }], extra }
}

/** 粒の色（属性の色を、小瓶の粒と同じに、白へ lighten だけ寄せる） */
export const lightened = (rgb: Rgb, lighten: number): Rgb => mix(rgb, WHITE, lighten)
