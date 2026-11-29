// 塗りつぶしの形（火の炎）。色と濃さが同じ三角形を、1つの Mesh にまとめる。世界の座標（y は下向き）。
// 一人称では、頂点が (x, y, z) の三次元の三角形（z は床からの高さ）。霧（scene.fog）が効く。
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, SRGBColorSpace } from 'three'
import type { TintedFill } from '../effects'
import { toneColor, type Tone } from '../facets'
import type { Rgba } from './color'

/** tintMix は、混ぜる属性の色（tint）の強さ（0〜1。省くと、色は変えない）。tone は 2.5D の面の濃さの段（省くと、そのままの色） */
export type FillBatch = TintedFill & { tintMix?: number; tone?: Tone }
export type FillObject = { mesh: Mesh<BufferGeometry, MeshBasicMaterial>; batch: FillBatch }

export function makeFillObject(batch: FillBatch, order: number): FillObject {
  const c = batch.tris
  const stride = batch.dim === 3 ? 3 : 2 // 1頂点の座標の数
  const pos = new Float32Array((c.length / stride) * 3) // 頂点 = [x, y, z]。three の座標は y が上向きなので、符号を逆にする
  for (let i = 0, o = 0; i < c.length; i += stride, o += 3) {
    pos[o] = c[i]
    pos[o + 1] = -c[i + 1]
    pos[o + 2] = stride === 3 ? c[i + 2] : 0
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
export function styleFillObject(obj: FillObject, rgba: Rgba, shade = 0) {
  const { tint, tintMix, tone } = obj.batch
  const k = tint && tintMix ? Math.min(1, Math.max(0, tintMix)) : 0
  const base = {
    r: rgba.r + ((tint?.r ?? 0) - rgba.r) * k,
    g: rgba.g + ((tint?.g ?? 0) - rgba.g) * k,
    b: rgba.b + ((tint?.b ?? 0) - rgba.b) * k,
  }
  const c = tone ? toneColor(base, tone, shade) : base
  obj.mesh.material.color.setRGB(c.r, c.g, c.b, SRGBColorSpace)
  obj.mesh.material.opacity = rgba.a * obj.batch.alpha
}

export function disposeFillObject(obj: FillObject) {
  obj.mesh.geometry.dispose()
  obj.mesh.material.dispose()
}
