// 塗りつぶしの形（火の炎）。色と濃さが同じ三角形を、1つの Mesh にまとめる。世界の座標（y は下向き）。
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three'
import type { TintedFill } from '../effects'
import type { Rgba } from './color'

/** tintMix は、混ぜる属性の色（tint）の強さ（0〜1。省くと、色は変えない） */
export type FillBatch = TintedFill & { tintMix?: number }
export type FillObject = { mesh: Mesh<BufferGeometry, MeshBasicMaterial>; batch: FillBatch }

export function makeFillObject(batch: FillBatch, order: number): FillObject {
  const c = batch.tris
  const pos = new Float32Array((c.length / 2) * 3) // 頂点 = [x, y, 0]。three の座標は y が上向きなので、符号を逆にする
  for (let i = 0, o = 0; i < c.length; i += 2, o += 3) {
    pos[o] = c[i]
    pos[o + 1] = -c[i + 1]
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(pos, 3))
  const material = new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: DoubleSide })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return { mesh, batch }
}

/** 色（基本の色に、tint を tintMix の強さで混ぜる）と濃さを直す */
export function styleFillObject(obj: FillObject, rgba: Rgba) {
  const { tint, tintMix } = obj.batch
  const k = tint && tintMix ? Math.min(1, Math.max(0, tintMix)) : 0
  obj.mesh.material.color.setRGB(
    rgba.r + ((tint?.r ?? 0) - rgba.r) * k,
    rgba.g + ((tint?.g ?? 0) - rgba.g) * k,
    rgba.b + ((tint?.b ?? 0) - rgba.b) * k,
    SRGBColorSpace,
  )
  obj.mesh.material.opacity = rgba.a * obj.batch.alpha
}

export function disposeFillObject(obj: FillObject) {
  obj.mesh.geometry.dispose()
  obj.mesh.material.dispose()
}
