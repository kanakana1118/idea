// 線。太さ（画面の px）・濃さが同じ線を、1つの LineSegments2 にまとめる。
import { SRGBColorSpace } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Rgb } from '../attrColor'
import type { LineGroup } from '../layout'
import type { Rgba } from './color'

/** 線の色の名前（CSS の変数に対応する） */
export type LineColor = 'line' | 'accent'
/** tint は、混ぜる属性の色。tintMix（0〜1）は、その混ぜる強さ（省くと、色は変えない） */
export type LineBatch = LineGroup & { color: LineColor; tint?: Rgb; tintMix?: number }

export type LineObject = { mesh: LineSegments2; batch: LineBatch }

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

/** 色・濃さ・画面の大きさ（線の太さの px を、画面の px にそろえる）を直す */
export function styleLineObject(obj: LineObject, rgba: Rgba, resolution: { w: number; h: number }) {
  const m = obj.mesh.material
  const { tint, tintMix } = obj.batch
  const k = tint && tintMix ? Math.min(1, Math.max(0, tintMix)) : 0
  m.color.setRGB(
    rgba.r + ((tint?.r ?? 0) - rgba.r) * k,
    rgba.g + ((tint?.g ?? 0) - rgba.g) * k,
    rgba.b + ((tint?.b ?? 0) - rgba.b) * k,
    SRGBColorSpace,
  )
  m.opacity = rgba.a * obj.batch.alpha
  m.resolution.set(resolution.w, resolution.h)
}

export function disposeLineObject(obj: LineObject) {
  obj.mesh.geometry.dispose()
  obj.mesh.material.dispose()
}
