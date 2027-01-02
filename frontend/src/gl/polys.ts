// 多角形（facets.ts の Poly）を three の三角形にする。小瓶の描画（gl/vial.ts）が使う。
// 座標は画面の px で、y が下向き。three の y は上向きなので、符号を逆にして置く。
import { BufferGeometry, Color, Float32BufferAttribute, SRGBColorSpace, ShapeUtils, Vector2 } from 'three'
import type { Poly, Pt } from '../facets'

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
