// 小瓶の内容物の形（面と辺）。three 同梱の形だけで作る、角ばったローポリ（少ない面）の立体。
// どの形も、外接球の直径が 1 になるようにそろえる（描くときに Solid.size を掛ける）。形は仮（触ってから直してよい）。
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  Shape,
  TetrahedronGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SolidKind } from '../vial'

/** faces は面（無ければ null）、edges は辺の線分の座標（[x1, y1, z1, x2, y2, z2, ...]） */
export type SolidGeometry = { faces: BufferGeometry | null; edges: Float32Array }

/** 1つの部品。faces を面に、edges を辺に使う（edges を省くと faces の角の辺、false なら辺なし） */
type Part = { geometry: BufferGeometry; faces?: boolean; edges?: boolean; extra?: number[] }

const EDGE_ANGLE = 25 // この角度（度）より折れている所を、辺として描く

/** 輪郭の点から、押し出した板（厚み depth）。中心は原点 */
function plate(points: [number, number][], depth: number): BufferGeometry {
  const shape = new Shape()
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
  shape.closePath()
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 })
  g.translate(0, 0, -depth / 2)
  return g
}

/** 輪郭（xy 平面の閉じた多角形）の前後に頂点を立てた、角ばった両錐（星など） */
function bipyramid(points: [number, number][], depth: number): BufferGeometry {
  const pos: number[] = []
  const n = points.length
  for (let i = 0; i < n; i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[(i + 1) % n]
    pos.push(ax, ay, 0, bx, by, 0, 0, 0, depth) // 前
    pos.push(bx, by, 0, ax, ay, 0, 0, 0, -depth) // 後ろ
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  return g
}

/** 星の輪郭（尖り n 個。外の半径 r1・内の半径 r2） */
function starPoints(n: number, r1: number, r2: number): [number, number][] {
  return Array.from({ length: n * 2 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / n
    const r = i % 2 === 0 ? r1 : r2
    return [r * Math.cos(a), r * Math.sin(a)] as [number, number]
  })
}

/** 形ごとの部品 */
function parts(kind: SolidKind): Part[] {
  switch (kind) {
    case 'tetra':
      return [{ geometry: new TetrahedronGeometry(0.5) }]
    case 'octa':
      return [{ geometry: new OctahedronGeometry(0.5) }]
    case 'icosa':
      return [{ geometry: new IcosahedronGeometry(0.5) }]
    case 'cube':
      return [{ geometry: new BoxGeometry(0.58, 0.58, 0.58) }]
    case 'dodeca':
      return [{ geometry: new DodecahedronGeometry(0.5) }]
    case 'person': {
      // 人影: 頭（二十面体）と、裾の広がった胴（六角の柱）
      const head = new IcosahedronGeometry(0.15)
      head.translate(0, 0.32, 0)
      const body = new CylinderGeometry(0.1, 0.22, 0.46, 6)
      body.translate(0, -0.08, 0)
      return [{ geometry: head }, { geometry: body }]
    }
    case 'leaf': {
      // 葉: 先の尖った薄い板と、葉脈（中央の脈と左右3本ずつ）
      const outline: [number, number][] = [
        [0, 0.5],
        [0.14, 0.34],
        [0.22, 0.1],
        [0.2, -0.16],
        [0.1, -0.34],
        [0, -0.42],
        [-0.1, -0.34],
        [-0.2, -0.16],
        [-0.22, 0.1],
        [-0.14, 0.34],
      ]
      const veins: number[] = [0, -0.42, 0.04, 0, 0.42, 0.04]
      for (const y of [-0.22, 0, 0.2]) veins.push(0, y, 0.04, 0.15, y + 0.14, 0.04, 0, y, 0.04, -0.15, y + 0.14, 0.04)
      return [{ geometry: plate(outline, 0.06), extra: veins }]
    }
    case 'bolt':
      // 稲妻: ジグザグの板
      return [
        {
          geometry: plate(
            [
              [0.08, 0.5],
              [-0.2, 0.02],
              [0.0, 0.02],
              [-0.12, -0.5],
              [0.22, 0.06],
              [0.02, 0.06],
              [0.2, 0.5],
            ],
            0.09,
          ),
        },
      ]
    case 'hourglass': {
      // 砂時計: 上下の板と、真ん中で先が合う2つの六角錐
      const top = new CylinderGeometry(0.26, 0.26, 0.05, 6)
      top.translate(0, 0.4, 0)
      const bottom = top.clone()
      bottom.translate(0, -0.8, 0)
      const upper = new ConeGeometry(0.2, 0.36, 6)
      upper.rotateX(Math.PI)
      upper.translate(0, 0.19, 0)
      const lower = new ConeGeometry(0.2, 0.36, 6)
      lower.translate(0, -0.19, 0)
      return [{ geometry: top }, { geometry: bottom }, { geometry: upper }, { geometry: lower }]
    }
    case 'mountain': {
      // 山: 段の付いた、五角の台を重ねた形
      const t1 = new CylinderGeometry(0.34, 0.46, 0.2, 5)
      t1.translate(0, -0.2, 0)
      const t2 = new CylinderGeometry(0.2, 0.3, 0.2, 5)
      t2.translate(0, 0.0, 0)
      const peak = new ConeGeometry(0.18, 0.24, 5)
      peak.translate(0, 0.22, 0)
      return [{ geometry: t1 }, { geometry: t2 }, { geometry: peak }]
    }
    case 'arrow':
      // 矢印: 右上を向いた板
      return [
        {
          geometry: plate(
            [
              [-0.45, 0.07],
              [0.12, 0.07],
              [0.12, 0.22],
              [0.45, 0],
              [0.12, -0.22],
              [0.12, -0.07],
              [-0.45, -0.07],
            ],
            0.1,
          ),
        },
      ]
    case 'crystal': {
      // 水晶: 六角柱の上下に、尖った六角錐
      const body = new CylinderGeometry(0.15, 0.15, 0.46, 6)
      const tip = new ConeGeometry(0.15, 0.22, 6)
      tip.translate(0, 0.34, 0)
      const foot = new ConeGeometry(0.15, 0.12, 6)
      foot.rotateX(Math.PI)
      foot.translate(0, -0.29, 0)
      return [{ geometry: body }, { geometry: tip }, { geometry: foot }]
    }
    case 'prism': {
      // プリズム: 横に寝かせた三角柱
      const g = new CylinderGeometry(0.26, 0.26, 0.62, 3)
      g.rotateZ(Math.PI / 2)
      return [{ geometry: g }]
    }
    case 'nested': {
      // 入れ子の多面体: 枠だけの正十二面体の中に、小さな正八面体
      return [
        { geometry: new DodecahedronGeometry(0.5), faces: false },
        { geometry: new OctahedronGeometry(0.2) },
      ]
    }
    case 'star':
    default:
      // 星: 尖り5つの、角ばった両錐
      return [{ geometry: bipyramid(starPoints(5, 0.5, 0.21), 0.16) }]
  }
}

/** 形を作る（面は、どの部品も頂点を共有しない形にそろえて1つにまとめる。大きさは外接球の直径 1） */
export function buildSolid(kind: SolidKind): SolidGeometry {
  const list = parts(kind)
  const faceParts: BufferGeometry[] = []
  const edges: number[] = []
  for (const p of list) {
    if (p.edges !== false) {
      const e = new EdgesGeometry(p.geometry, EDGE_ANGLE)
      edges.push(...(e.getAttribute('position').array as Float32Array))
      e.dispose()
    }
    if (p.extra) edges.push(...p.extra)
    if (p.faces !== false) {
      const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone()
      for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
      faceParts.push(g)
    }
  }
  let faces: BufferGeometry | null = null
  if (faceParts.length > 0) {
    faces = faceParts.length === 1 ? faceParts[0] : mergeGeometries(faceParts)
    if (faceParts.length > 1) for (const g of faceParts) g.dispose()
  }
  for (const p of list) p.geometry.dispose()

  // 外接球の直径を 1 に、中心を原点にそろえる（辺も同じだけ動かす）
  const pts: Vector3[] = []
  for (let i = 0; i < edges.length; i += 3) pts.push(new Vector3(edges[i], edges[i + 1], edges[i + 2]))
  if (faces) {
    const a = faces.getAttribute('position')
    for (let i = 0; i < a.count; i++) pts.push(new Vector3(a.getX(i), a.getY(i), a.getZ(i)))
  }
  const min = new Vector3(Infinity, Infinity, Infinity)
  const max = new Vector3(-Infinity, -Infinity, -Infinity)
  for (const v of pts) {
    min.min(v)
    max.max(v)
  }
  const center = min.clone().add(max).multiplyScalar(0.5)
  const radius = Math.max(1e-6, ...pts.map((v) => v.distanceTo(center)))
  const k = 0.5 / radius
  if (faces) {
    faces.translate(-center.x, -center.y, -center.z)
    faces.scale(k, k, k)
    faces.computeVertexNormals() // 頂点を共有しないので、面ごとの法線（角ばった陰影）になる
  }
  const out = new Float32Array(edges.length)
  for (let i = 0; i < edges.length; i += 3) {
    out[i] = (edges[i] - center.x) * k
    out[i + 1] = (edges[i + 1] - center.y) * k
    out[i + 2] = (edges[i + 2] - center.z) * k
  }
  return { faces, edges: out }
}

/** 形を使い回す入れ物（描画1つにつき1つ） */
export class SolidGeometries {
  private cache = new Map<SolidKind, SolidGeometry>()

  get(kind: SolidKind): SolidGeometry {
    let g = this.cache.get(kind)
    if (!g) {
      g = buildSolid(kind)
      this.cache.set(kind, g)
    }
    return g
  }

  dispose() {
    for (const g of this.cache.values()) g.faces?.dispose()
    this.cache.clear()
  }
}
