// 小瓶の中の立体（016）。角ばったローポリ。大きさは、いちばん長い辺がおよそ 1（使う側が size を掛ける）。
// 形は仮。始まりの言葉はカテゴリの形（人・葉・稲妻・砂時計・山・矢印・水晶・プリズム・入れ子の多面体・星）、
// 残した語は4元素のプラトン立体（火＝正四面体・空気＝正八面体・水＝正二十面体・土＝立方体・元素なし＝正十二面体）。
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  OctahedronGeometry,
  Shape,
  TetrahedronGeometry,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SolidKind } from '../vial'

export type SolidGeometry = { faces: BufferGeometry; edges: BufferGeometry }

const S = 0.5 // 形の座標（±1）を、大きさおよそ 1 にする

function shape(points: [number, number][]): Shape {
  const s = new Shape()
  points.forEach(([x, y], i) => (i === 0 ? s.moveTo(x * S, y * S) : s.lineTo(x * S, y * S)))
  s.closePath()
  return s
}

function ngon(cx: number, cy: number, r: number, n: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number]
  })
}

/** 平らな形を、厚みをつけた板にする（z の真ん中を 0 に） */
function plate(shapes: Shape[], depth: number): BufferGeometry {
  const parts = shapes.map((sh) => {
    const g = new ExtrudeGeometry(sh, { depth, bevelEnabled: false })
    g.translate(0, 0, -depth / 2)
    return g
  })
  return parts.length === 1 ? parts[0] : (mergeGeometries(parts) ?? parts[0])
}

function lineSegments(list: number[]): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(list, 3))
  return g
}

function outline(faces: BufferGeometry, ...extra: BufferGeometry[]): BufferGeometry {
  const edges = new EdgesGeometry(faces, 20)
  return extra.length === 0 ? edges : (mergeGeometries([edges, ...extra]) ?? edges)
}

function star(): Shape {
  const points: [number, number][] = Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i / 10) * Math.PI * 2
    const r = i % 2 === 0 ? 1 : 0.45
    return [Math.cos(a) * r, Math.sin(a) * r] as [number, number]
  })
  return shape(points)
}

export function makeSolid(kind: SolidKind): SolidGeometry {
  switch (kind) {
    case 'person': {
      const faces = plate(
        [
          shape(ngon(0, 0.68, 0.26, 8)),
          shape([[-0.3, 0.38], [0.3, 0.38], [0.5, -0.2], [0.36, -0.95], [-0.36, -0.95], [-0.5, -0.2]]),
        ],
        0.22,
      )
      return { faces, edges: outline(faces) }
    }
    case 'leaf': {
      const side: [number, number][] = [[0.22, 0.66], [0.42, 0.2], [0.38, -0.32], [0.14, -0.72]]
      const outlinePts: [number, number][] = [[0, 1], ...side, [0, -0.88], ...side.map(([x, y]) => [-x, y] as [number, number]).reverse()]
      const faces = plate([shape(outlinePts)], 0.12)
      const z = 0.062 // 葉脈は、表の面のすぐ前に置く
      const v: number[] = [0, -0.8 * S, z, 0, 0.88 * S, z]
      for (const y of [-0.4, 0, 0.36]) {
        v.push(0, y * S, z, 0.26 * S, (y + 0.2) * S, z, 0, y * S, z, -0.26 * S, (y + 0.2) * S, z)
      }
      return { faces, edges: outline(faces, lineSegments(v)) }
    }
    case 'lightning': {
      const faces = plate([shape([[0.25, 1], [-0.35, 0.05], [-0.02, 0.05], [-0.25, -1], [0.38, -0.12], [0.05, -0.12], [0.4, 0.45]])], 0.14)
      return { faces, edges: outline(faces) }
    }
    case 'hourglass': {
      const faces = plate(
        [
          shape([[-0.75, 0.9], [0.75, 0.9], [0.08, 0], [0.75, -0.9], [-0.75, -0.9], [-0.08, 0]]),
          shape([[-0.9, 0.9], [0.9, 0.9], [0.9, 1.04], [-0.9, 1.04]]),
          shape([[-0.9, -0.9], [0.9, -0.9], [0.9, -1.04], [-0.9, -1.04]]),
        ],
        0.28,
      )
      return { faces, edges: outline(faces) }
    }
    case 'mountain': {
      const faces = plate([shape([[-1, -0.7], [-0.6, 0], [-0.4, -0.1], [-0.1, 0.7], [0.15, 0.3], [0.32, 0.42], [1, -0.7]])], 0.36)
      return { faces, edges: outline(faces) }
    }
    case 'arrow': {
      const faces = plate([shape([[-0.95, 0.22], [0.2, 0.22], [0.2, 0.62], [0.98, 0], [0.2, -0.62], [0.2, -0.22], [-0.95, -0.22]])], 0.2)
      return { faces, edges: outline(faces) }
    }
    case 'crystal': {
      const body = new CylinderGeometry(0.2, 0.2, 0.6, 6)
      const tip = new ConeGeometry(0.2, 0.36, 6)
      tip.translate(0, 0.48, 0)
      const faces = mergeGeometries([body, tip]) ?? body
      faces.translate(0, -0.18, 0)
      return { faces, edges: outline(faces) }
    }
    case 'prism': {
      const faces = new CylinderGeometry(0.3, 0.3, 0.85, 3)
      faces.rotateZ(Math.PI / 2)
      return { faces, edges: outline(faces) }
    }
    case 'nested': {
      const faces = new IcosahedronGeometry(0.17)
      const frame = new EdgesGeometry(new DodecahedronGeometry(0.5))
      return { faces, edges: outline(faces, frame) }
    }
    case 'star': {
      const faces = plate([star()], 0.3)
      return { faces, edges: outline(faces) }
    }
    case 'tetra': {
      const faces = new TetrahedronGeometry(0.55)
      return { faces, edges: outline(faces) }
    }
    case 'octa': {
      const faces = new OctahedronGeometry(0.5)
      return { faces, edges: outline(faces) }
    }
    case 'icosa': {
      const faces = new IcosahedronGeometry(0.5)
      return { faces, edges: outline(faces) }
    }
    case 'cube': {
      const faces = new BoxGeometry(0.7, 0.7, 0.7)
      return { faces, edges: outline(faces) }
    }
    default: {
      const faces = new DodecahedronGeometry(0.5)
      return { faces, edges: outline(faces) }
    }
  }
}

/** 形ごとに1つだけ作って使い回す入れ物 */
export class SolidCache {
  private map = new Map<SolidKind, SolidGeometry>()

  get(kind: SolidKind): SolidGeometry {
    let g = this.map.get(kind)
    if (!g) {
      g = makeSolid(kind)
      this.map.set(kind, g)
    }
    return g
  }

  dispose() {
    for (const g of this.map.values()) {
      g.faces.dispose()
      g.edges.dispose()
    }
    this.map.clear()
  }
}
