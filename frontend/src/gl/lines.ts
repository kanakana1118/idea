// 線。太さ（画面の px）・濃さが同じ線を、1つの LineSegments2 にまとめる。
import { SRGBColorSpace } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Rgb } from '../attrColor'
import { toneColor } from '../facets'
import type { LineGroup } from '../layout'
import type { Rgba } from './color'

/** 線の色の名前（CSS の変数に対応する） */
export type LineColor = 'line' | 'accent'
/** tint は、混ぜる属性の色。tintMix（0〜1）は、その混ぜる強さ（省くと、色は変えない） */
export type LineBatch = LineGroup & { color: LineColor; tint?: Rgb; tintMix?: number }

/** shadow は 2.5D の影の線（同じ形の線を、右下に 1px ずらして、暗い色で下に敷く。作るのは、2.5D にしたときだけ） */
export type LineObject = { mesh: LineSegments2; batch: LineBatch; shadow?: LineSegments2 }

const SHADOW_ALPHA = 0.6 // 影の線の濃さ（線の濃さに掛ける）

/** 世界の座標（y は下向き）の線を、three の座標（y は上向き）の1本の線の束にする */
export function makeLineObject(batch: LineBatch, order: number): LineObject {
  const c = batch.coords
  const pos = new Float32Array((c.length / 4) * 6) // 1本 = [x1, y1, 0, x2, y2, 0]
  for (let i = 0, o = 0; i < c.length; i += 4, o += 6) {
    pos[o] = c[i]
    pos[o + 1] = -c[i + 1]
    pos[o + 3] = c[i + 2]
    pos[o + 4] = -c[i + 3]
  }
  const geometry = new LineSegmentsGeometry()
  geometry.setPositions(pos)
  const material = new LineMaterial({
    linewidth: batch.width,
    worldUnits: false,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new LineSegments2(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return { mesh, batch }
}

/** 影の線を作る（形は、本体の線と同じものを使い回す） */
export function makeShadow(obj: LineObject, order: number): LineSegments2 {
  const material = new LineMaterial({
    linewidth: obj.batch.width,
    worldUnits: false,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new LineSegments2(obj.mesh.geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return mesh
}

/**
 * 色・濃さ・画面の大きさ（線の太さの px を、画面の px にそろえる）を直す。
 * shade が数のときは、影の線も直す（右下へ 1 画面 px ずらす。scale は世界の拡大率）。null のときは、影を隠す
 */
export function styleLineObject(obj: LineObject, rgba: Rgba, resolution: { w: number; h: number }, shade: number | null = null, scale = 1) {
  const m = obj.mesh.material
  const { tint, tintMix } = obj.batch
  const k = tint && tintMix ? Math.min(1, Math.max(0, tintMix)) : 0
  const color = {
    r: rgba.r + ((tint?.r ?? 0) - rgba.r) * k,
    g: rgba.g + ((tint?.g ?? 0) - rgba.g) * k,
    b: rgba.b + ((tint?.b ?? 0) - rgba.b) * k,
  }
  m.color.setRGB(color.r, color.g, color.b, SRGBColorSpace)
  m.opacity = rgba.a * obj.batch.alpha
  m.resolution.set(resolution.w, resolution.h)
  const sh = obj.shadow
  if (!sh) return
  sh.visible = shade !== null
  if (shade === null) return
  const dark = toneColor(color, -1, shade)
  sh.material.color.setRGB(dark.r, dark.g, dark.b, SRGBColorSpace)
  sh.material.opacity = m.opacity * SHADOW_ALPHA
  sh.material.resolution.set(resolution.w, resolution.h)
  sh.position.set(1 / scale, -1 / scale, 0) // 画面の右下へ 1px（three の y は上向き）
}

export function disposeLineObject(obj: LineObject) {
  if (obj.shadow) {
    obj.shadow.removeFromParent()
    obj.shadow.material.dispose()
  }
  obj.mesh.geometry.dispose()
  obj.mesh.material.dispose()
}
