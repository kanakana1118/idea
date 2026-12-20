// 多角形（facets.ts の Poly）を three の三角形にする。小瓶の描画（gl/vial.ts）と、一人称のカテゴリの演出（gl/view.ts）で共有する。
// 座標は画面の px で、y が下向き。three の y は上向きなので、符号を逆にして置く。
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, NormalBlending, SRGBColorSpace, Scene, ShapeUtils, Vector2 } from 'three'
import type { Poly, Pt } from '../facets'
import { glowBlend } from './light'

const linear = new Color()

/** 多角形（点の並び）を三角形にする。convex は扇形で分け、そうでなければ ear clipping */
export function triangles(pts: Pt[], convex: boolean): number[][] {
  if (pts.length < 3) return []
  if (pts.length === 3) return [[0, 1, 2]]
  if (convex) return pts.slice(2).map((_, i) => [0, i + 1, i + 2])
  return ShapeUtils.triangulateShape(
    pts.map(([x, y]) => new Vector2(x, y)),
    [],
  )
}

/** 多角形の並びを、1つの BufferGeometry にする（色を付けるなら、頂点ごとに RGBA。色は sRGB → three の作業色空間へ） */
export function geometryOf(polys: { pts: Pt[]; color?: Poly['color']; convex?: boolean }[]): BufferGeometry | null {
  const position: number[] = []
  const color: number[] = []
  let any = false
  for (const poly of polys) {
    const faces = triangles(poly.pts, poly.convex ?? false)
    let c: number[] | null = null
    if (poly.color) {
      linear.setRGB(poly.color[0], poly.color[1], poly.color[2], SRGBColorSpace)
      c = [linear.r, linear.g, linear.b, poly.color[3]]
    }
    for (const face of faces) {
      for (const i of face) {
        const [x, y] = poly.pts[i]
        position.push(x, -y, 0)
        if (c) color.push(...c)
      }
      any = true
    }
  }
  if (!any) return null
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(position, 3))
  if (color.length > 0) g.setAttribute('color', new Float32BufferAttribute(color, 4))
  return g
}

/**
 * 画面の層に、色つきの多角形を重ねて描く層（一人称のカテゴリの演出）。set のたびに、形を作り直す
 * （演出が出ている間だけ毎回呼ぶ。空の配列を渡すと、何も描かない）。順番は、並びの先頭が下
 */
export class PolyLayer {
  private mesh: Mesh<BufferGeometry, MeshBasicMaterial> | null = null
  private material = new MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true, side: DoubleSide })

  private scene: Scene
  private order: number

  constructor(scene: Scene, order: number) {
    this.scene = scene
    this.order = order
  }

  private lit = false

  /** 重ね方: true なら「明るい方を残す」（光。重なっても明るくならない。gl/light.ts の glowBlend）、false なら普通に重ねる（変わったときだけ替える） */
  setLight(on: boolean) {
    if (on === this.lit) return
    this.lit = on
    if (on) glowBlend(this.material)
    else {
      this.material.blending = NormalBlending
      this.material.premultipliedAlpha = false
      this.material.needsUpdate = true
    }
  }

  set(polys: Poly[]) {
    if (this.mesh) {
      this.scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      this.mesh = null
    }
    const g = geometryOf(polys)
    if (!g) return
    this.mesh = new Mesh(g, this.material)
    this.mesh.renderOrder = this.order
    this.mesh.frustumCulled = false
    this.scene.add(this.mesh)
  }

  dispose() {
    this.set([])
    this.material.dispose()
  }
}
