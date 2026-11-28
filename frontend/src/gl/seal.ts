// 密閉の演出の1コマ（016）。時刻 t から、2つの瓶（注ぐフラスコと、詰める瓶）と注ぎの流れを、画面の px の描く部品にする。
// 画面の重ね（components/SealOverlay.tsx）が毎コマ呼ぶ。時間割は vial.ts の sealFrame。
import { applyAffine, type Poly, type Pt } from '../facets'
import { bottleShape, type Bottle } from '../bottles'
import type { Size } from '../layout'
import type { Tuning } from '../tuning'
import {
  FLASK_MOUTH,
  FLASK_PIVOT,
  composeVial,
  placeDrawList,
  placeTilted,
  sealFrame,
  sealLayout,
  streamPolys,
  vialScene,
  type SealFrame,
  type VialColors,
  type VialItem,
  type VialScene,
} from '../vial'
import type { VialDraw } from './vial'

export type SealPlan = { bottle: Bottle; scene: VialScene; flaskScene: VialScene; backs: boolean[] }

/** 演出の用意（粒の並び・フラスコの中身）。残した語と瓶の形が決まったら1回だけ作る */
export function prepareSeal(items: VialItem[], bottle: Bottle, tuning: Pick<Tuning, 'attr' | 'effect' | 'vial'>): SealPlan {
  const scene = vialScene(items, bottle, tuning)
  return { bottle, scene, flaskScene: { bottle: 'flask', layers: scene.layers, pieces: [] }, backs: scene.pieces.map((p) => p.back) }
}

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

export type SealView = { frame: SealFrame; vials: VialDraw[]; extra: Poly[]; opacity: number }

/** 時刻 t（0〜1）の絵 */
export function sealView(plan: SealPlan, t: number, size: Size, tuning: Pick<Tuning, 'vial'>, colors: VialColors): SealView {
  const f = sealFrame(t, plan.backs)
  const L = sealLayout(size, plan.bottle)
  const shape = bottleShape(plan.bottle)
  const pxB = L.bottle.w / 2
  const bottleList = placeDrawList(
    composeVial(plan.scene, { fill: f.fillBottle, cork: f.cork, decoAlpha: f.decoAlpha, pieces: f.pieces, alpha: f.enter }, colors, tuning.vial, pxB),
    { ox: L.bottle.x, oy: L.bottle.y + (1 - f.enter) * size.h * 0.06, scale: pxB },
  )
  const fs = L.flask.scale
  const angle = f.tilt * L.flask.angle
  const p = lerp(L.flask.start, L.flask.end, f.tilt)
  const dx = -(1 - f.enter) * size.w * 0.08
  const flaskList = placeTilted(
    composeVial(plan.flaskScene, { fill: f.fillFlask, cork: 0, decoAlpha: 0, noCork: true, alpha: f.enter * f.flaskAlpha }, colors, tuning.vial, fs),
    { ox: p[0] - FLASK_PIVOT[0] * fs + dx, oy: p[1] - FLASK_PIVOT[1] * fs, scale: fs, angle, pivot: FLASK_PIVOT },
  )
  // 注ぎの流れ: フラスコの口から、瓶の液面（レトルトは口）まで
  let extra: Poly[] = []
  if (f.stream) {
    const rot = applyAffine(FLASK_MOUTH, { angle, scale: 1, ox: 0, oy: 0, px: FLASK_PIVOT[0], py: FLASK_PIVOT[1] })
    const mx = p[0] + (rot[0] - FLASK_PIVOT[0]) * fs + dx
    const my = p[1] + (rot[1] - FLASK_PIVOT[1]) * fs
    const surface = L.bottle.y + (shape.liquid.bottom - f.fillBottle * (shape.liquid.bottom - shape.liquid.top)) * pxB
    const endY = plan.bottle === 'retort' ? L.bottle.y + shape.mouth[1] * pxB : Math.max(surface, my + 4)
    const top = plan.scene.layers.length > 0 ? plan.scene.layers[plan.scene.layers.length - 1].rgb : { r: 0.5, g: 0.5, b: 0.5 }
    extra = streamPolys(mx, my, endY, pxB * 0.06, top, tuning.vial.facetShade, f.enter)
  }
  return { frame: f, vials: [{ list: bottleList }, { list: flaskList }], extra, opacity: Math.min(f.enter, 1 - f.leave) }
}
