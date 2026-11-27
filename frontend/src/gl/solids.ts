// 016 小瓶の内容物の 3D 造形（結晶・鉱物・天球儀細工風の多面体・面取り立体）。
// Three.js 標準ジオメトリ（LatheGeometry・面取り ExtrudeGeometry・プラトン立体等）だけを使って作る。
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
  LatheGeometry,
  Matrix4,
  OctahedronGeometry,
  Shape,
  TetrahedronGeometry,
  TorusGeometry,
  Vector2,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { SolidKind } from '../vial'

export type SolidGeometrySet = {
  fill: BufferGeometry | null // 結晶面（null なら枠線のみ）
  edges: BufferGeometry // 稜線・細工線
  outerEdges?: BufferGeometry // 概念（nested）用の外枠（別回転させる）
  core?: BufferGeometry // 内側の核・屈折面
}

/** 属性を position のみに揃えて結合し、中心を原点・最大半径 0.5 に正規化する */
function cleanAndMerge(parts: BufferGeometry[], normalize = true): BufferGeometry {
  const prepped = parts.map((src) => {
    const g = src.index ? src.toNonIndexed() : src.clone()
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position') g.deleteAttribute(key)
    }
    return g
  })
  const merged = prepped.length === 1 ? prepped[0] : (mergeGeometries(prepped, false) ?? prepped[0])
  if (prepped.length > 1) {
    for (const p of prepped) p.dispose()
  }
  if (normalize) {
    merged.computeBoundingBox()
    const box = merged.boundingBox
    if (box) {
      const cx = (box.min.x + box.max.x) / 2
      const cy = (box.min.y + box.max.y) / 2
      const cz = (box.min.z + box.max.z) / 2
      merged.translate(-cx, -cy, -cz)
    }
    const pos = merged.getAttribute('position')
    let maxR = 0
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i))
      if (r > maxR) maxR = r
    }
    if (maxR > 1e-6) {
      const s = 0.5 / maxR
      merged.scale(s, s, s)
    }
  }
  merged.computeVertexNormals()
  return merged
}

/** 複数の線分ジオメトリ（position のみの LineSegments 用）を結合する */
function mergeLineGeoms(geoms: BufferGeometry[]): BufferGeometry {
  const prepped = geoms.map((src) => {
    const g = src.index ? src.toNonIndexed() : src.clone()
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position') g.deleteAttribute(key)
    }
    return g
  })
  const merged = prepped.length === 1 ? prepped[0] : (mergeGeometries(prepped, false) ?? prepped[0])
  if (prepped.length > 1) for (const p of prepped) p.dispose()
  return merged
}

function transformed(g: BufferGeometry, m: Matrix4): BufferGeometry {
  g.applyMatrix4(m)
  return g
}

/** 頂点列から線分ジオメトリ（ペア [a0, b0, a1, b1, ...]）を作る */
function lineSegmentsFromCoords(coords: number[]): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(Float32Array.from(coords), 3))
  return g
}

/** 生物（leaf）: ゆるやかに反る立体的な曲面葉＋立体葉脈 */
function makeLeaf(): SolidGeometrySet {
  const steps = 6
  const positions: number[] = []
  const veinCoords: number[] = []
  const ptAt = (u: number, side: -1 | 0 | 1): [number, number, number] => {
    const y = -0.45 + u * 0.90
    const arch = Math.sin(u * Math.PI) * 0.10
    if (side === 0) return [0, y, arch + 0.025]
    const w = Math.sin(Math.pow(u, 0.78) * Math.PI) * 0.34
    return [side * w, y, arch - 0.055 * (w / 0.34)]
  }
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(...a, ...b, ...c)
  }
  for (let i = 0; i < steps; i++) {
    const u0 = i / steps
    const u1 = (i + 1) / steps
    const c0 = ptAt(u0, 0)
    const c1 = ptAt(u1, 0)
    const l0 = ptAt(u0, -1)
    const l1 = ptAt(u1, -1)
    const r0 = ptAt(u0, 1)
    const r1 = ptAt(u1, 1)
    // 左葉身・右葉身（厚みも裏側に少し持たせるため、DoubleSide で綺麗に陰影が出る）
    pushTri(c0, l0, c1)
    pushTri(l0, l1, c1)
    pushTri(c0, c1, r0)
    pushTri(r0, c1, r1)
    veinCoords.push(...c0, ...c1)
    if (i > 0 && i < steps - 1) {
      const mid = ptAt(u0 + 0.05, 0)
      veinCoords.push(...mid, ...l1, ...mid, ...r1)
    }
  }
  // 葉柄
  const stem = transformed(
    new CylinderGeometry(0.018, 0.026, 0.22, 6),
    new Matrix4().makeTranslation(0, -0.52, 0.01),
  )
  const blade = new BufferGeometry()
  blade.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3))
  const fill = cleanAndMerge([blade, stem], true)
  blade.dispose()
  stem.dispose()
  const baseEdges = new EdgesGeometry(fill, 10)
  const veins = lineSegmentsFromCoords(veinCoords)
  const edges = mergeLineGeoms([baseEdges, veins])
  baseEdges.dispose()
  veins.dispose()
  return { fill, edges }
}

/** 3D 8芒星の天球コンパス星（カテゴリなしの始まりの言葉） */
function makeStar(): SolidGeometrySet {
  const n = 16 // 8尖端 + 8谷
  const positions: number[] = []
  const front: [number, number, number] = [0, 0, 0.16]
  const back: [number, number, number] = [0, 0, -0.16]
  const ring: [number, number, number][] = []
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n
    const r = i % 2 === 0 ? (i % 4 === 0 ? 0.50 : 0.34) : 0.15
    ring.push([Math.cos(a) * r, Math.sin(a) * r, 0])
  }
  for (let i = 0; i < n; i++) {
    const p0 = ring[i]
    const p1 = ring[(i + 1) % n]
    positions.push(...front, ...p0, ...p1)
    positions.push(...back, ...p1, ...p0)
  }
  const raw = new BufferGeometry()
  raw.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3))
  const fill = cleanAndMerge([raw], true)
  raw.dispose()
  return { fill, edges: new EdgesGeometry(fill, 10) }
}

function buildSolid(kind: SolidKind): SolidGeometrySet {
  switch (kind) {
    case 'tetra': {
      const fill = cleanAndMerge([new TetrahedronGeometry(0.5, 0)])
      return { fill, edges: new EdgesGeometry(fill, 10), core: cleanAndMerge([new OctahedronGeometry(0.16, 0)], false) }
    }
    case 'octa': {
      const fill = cleanAndMerge([new OctahedronGeometry(0.5, 0)])
      return { fill, edges: new EdgesGeometry(fill, 10), core: cleanAndMerge([new OctahedronGeometry(0.16, 0)], false) }
    }
    case 'icosa': {
      const fill = cleanAndMerge([new IcosahedronGeometry(0.5, 0)])
      return { fill, edges: new EdgesGeometry(fill, 10), core: cleanAndMerge([new OctahedronGeometry(0.16, 0)], false) }
    }
    case 'cube': {
      const fill = cleanAndMerge([new BoxGeometry(0.56, 0.56, 0.56)])
      return { fill, edges: new EdgesGeometry(fill, 10), core: cleanAndMerge([new OctahedronGeometry(0.16, 0)], false) }
    }
    case 'dodeca': {
      const fill = cleanAndMerge([new DodecahedronGeometry(0.5, 0)])
      return { fill, edges: new EdgesGeometry(fill, 10), core: cleanAndMerge([new OctahedronGeometry(0.16, 0)], false) }
    }
    case 'person': {
      // チェスの駒・彫刻風の面取り人影
      const bodyProfile = [
        new Vector2(0.0, -0.48),
        new Vector2(0.24, -0.48),
        new Vector2(0.22, -0.40),
        new Vector2(0.14, -0.20),
        new Vector2(0.10, -0.02),
        new Vector2(0.22, 0.14),
        new Vector2(0.14, 0.21),
        new Vector2(0.08, 0.24),
        new Vector2(0.0, 0.24),
      ]
      const body = new LatheGeometry(bodyProfile, 10)
      const collar = transformed(
        new CylinderGeometry(0.11, 0.14, 0.04, 10),
        new Matrix4().makeTranslation(0, 0.24, 0),
      )
      const head = transformed(new IcosahedronGeometry(0.145, 0), new Matrix4().makeTranslation(0, 0.39, 0))
      const fill = cleanAndMerge([body, collar, head])
      body.dispose()
      collar.dispose()
      head.dispose()
      return { fill, edges: new EdgesGeometry(fill, 12) }
    }
    case 'leaf':
      return makeLeaf()
    case 'bolt': {
      // 面取りした結晶の稲妻
      const s = new Shape()
      s.moveTo(0.08, 0.48)
      s.lineTo(-0.22, 0.03)
      s.lineTo(-0.02, 0.03)
      s.lineTo(-0.14, -0.48)
      s.lineTo(0.22, -0.02)
      s.lineTo(0.02, -0.02)
      s.closePath()
      const raw = new ExtrudeGeometry(s, {
        depth: 0.10,
        bevelEnabled: true,
        bevelThickness: 0.045,
        bevelSize: 0.035,
        bevelSegments: 1,
      })
      const fill = cleanAndMerge([raw])
      raw.dispose()
      return { fill, edges: new EdgesGeometry(fill, 14) }
    }
    case 'hourglass': {
      // 上下ガラス球＋上下六角台座＋3本の細柱＋内側の砂の円錐
      const bulbProfile = [
        new Vector2(0.0, -0.34),
        new Vector2(0.22, -0.34),
        new Vector2(0.24, -0.20),
        new Vector2(0.15, -0.08),
        new Vector2(0.04, 0.0),
        new Vector2(0.15, 0.08),
        new Vector2(0.24, 0.20),
        new Vector2(0.22, 0.34),
        new Vector2(0.0, 0.34),
      ]
      const glass = new LatheGeometry(bulbProfile, 8)
      const topCap = transformed(new CylinderGeometry(0.28, 0.28, 0.055, 6), new Matrix4().makeTranslation(0, 0.37, 0))
      const botCap = transformed(new CylinderGeometry(0.28, 0.28, 0.055, 6), new Matrix4().makeTranslation(0, -0.37, 0))
      const pillars: BufferGeometry[] = []
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3
        pillars.push(
          transformed(
            new CylinderGeometry(0.022, 0.022, 0.72, 6),
            new Matrix4().makeTranslation(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24),
          ),
        )
      }
      const fill = cleanAndMerge([glass, topCap, botCap, ...pillars])
      glass.dispose()
      topCap.dispose()
      botCap.dispose()
      for (const p of pillars) p.dispose()
      const sandBot = transformed(new ConeGeometry(0.13, 0.20, 8), new Matrix4().makeTranslation(0, -0.22, 0))
      const sandTop = transformed(
        new ConeGeometry(0.10, 0.14, 8),
        new Matrix4().makeRotationX(Math.PI).setPosition(0, 0.14, 0),
      )
      const core = cleanAndMerge([sandBot, sandTop], false)
      sandBot.dispose()
      sandTop.dispose()
      return { fill, edges: new EdgesGeometry(fill, 15), core }
    }
    case 'mountain': {
      // 主峰・左右副峰・六角段つき台座の結晶山脈
      const main = transformed(new ConeGeometry(0.27, 0.64, 6), new Matrix4().makeTranslation(0, 0.10, 0))
      const left = transformed(new ConeGeometry(0.19, 0.42, 5), new Matrix4().makeTranslation(-0.20, -0.02, 0.05))
      const right = transformed(new ConeGeometry(0.17, 0.36, 5), new Matrix4().makeTranslation(0.22, -0.05, -0.04))
      const base = transformed(new CylinderGeometry(0.36, 0.42, 0.11, 6), new Matrix4().makeTranslation(0, -0.24, 0))
      const fill = cleanAndMerge([main, left, right, base])
      main.dispose()
      left.dispose()
      right.dispose()
      base.dispose()
      return { fill, edges: new EdgesGeometry(fill, 12) }
    }
    case 'arrow': {
      // 翼のある羅針盤の矢尻
      const s = new Shape()
      s.moveTo(0, 0.48)
      s.lineTo(0.28, -0.26)
      s.lineTo(0.08, -0.14)
      s.lineTo(0.08, -0.44)
      s.lineTo(-0.08, -0.44)
      s.lineTo(-0.08, -0.14)
      s.lineTo(-0.28, -0.26)
      s.closePath()
      const raw = transformed(
        new ExtrudeGeometry(s, {
          depth: 0.09,
          bevelEnabled: true,
          bevelThickness: 0.04,
          bevelSize: 0.03,
          bevelSegments: 1,
        }),
        new Matrix4().makeRotationZ(-0.35),
      )
      const fill = cleanAndMerge([raw])
      raw.dispose()
      return { fill, edges: new EdgesGeometry(fill, 14) }
    }
    case 'crystal': {
      // 主柱＋2本の副結晶からなる水晶クラスター
      const mainShaft = transformed(new CylinderGeometry(0.13, 0.15, 0.50, 6), new Matrix4().makeTranslation(0, -0.05, 0))
      const mainTip = transformed(new ConeGeometry(0.13, 0.24, 6), new Matrix4().makeTranslation(0, 0.32, 0))
      const sub1 = transformed(
        cleanAndMerge(
          [
            transformed(new CylinderGeometry(0.08, 0.095, 0.34, 6), new Matrix4().makeTranslation(0, 0.17, 0)),
            transformed(new ConeGeometry(0.08, 0.16, 6), new Matrix4().makeTranslation(0, 0.42, 0)),
          ],
          false,
        ),
        new Matrix4().makeRotationZ(0.45).setPosition(-0.10, -0.26, 0.05),
      )
      const sub2 = transformed(
        cleanAndMerge(
          [
            transformed(new CylinderGeometry(0.07, 0.085, 0.28, 6), new Matrix4().makeTranslation(0, 0.14, 0)),
            transformed(new ConeGeometry(0.07, 0.14, 6), new Matrix4().makeTranslation(0, 0.35, 0)),
          ],
          false,
        ),
        new Matrix4().makeRotationZ(-0.52).makeRotationX(0.25).setPosition(0.10, -0.28, -0.04),
      )
      const fill = cleanAndMerge([mainShaft, mainTip, sub1, sub2])
      mainShaft.dispose()
      mainTip.dispose()
      sub1.dispose()
      sub2.dispose()
      return { fill, edges: new EdgesGeometry(fill, 12) }
    }
    case 'prism': {
      // 面取りした光学三角プリズム＋内部の屈折面
      const h = 0.32
      const r = 0.30
      const tri = new Shape()
      tri.moveTo(0, r)
      tri.lineTo(-r * 0.866, -r * 0.5)
      tri.lineTo(r * 0.866, -r * 0.5)
      tri.closePath()
      const raw = transformed(
        new ExtrudeGeometry(tri, {
          depth: h,
          bevelEnabled: true,
          bevelThickness: 0.045,
          bevelSize: 0.04,
          bevelSegments: 1,
        }),
        new Matrix4().makeRotationX(0.35).multiply(new Matrix4().makeRotationY(0.25)),
      )
      const fill = cleanAndMerge([raw])
      raw.dispose()
      const coreRaw = transformed(new OctahedronGeometry(0.16, 0), new Matrix4().makeScale(1.4, 0.7, 0.45))
      return { fill, edges: new EdgesGeometry(fill, 12), core: coreRaw }
    }
    case 'nested': {
      // 枠だけの正十二面体＋傾いた天球儀リング＋内側の小さな正八面体
      const outer = new DodecahedronGeometry(0.49, 0)
      const ring1 = transformed(new TorusGeometry(0.35, 0.012, 4, 16), new Matrix4().makeRotationX(1.1))
      const e1 = new EdgesGeometry(outer, 10)
      const e2 = new EdgesGeometry(ring1, 30)
      const outerEdges = mergeLineGeoms([e1, e2])
      outer.dispose()
      ring1.dispose()
      e1.dispose()
      e2.dispose()
      const inner = cleanAndMerge([new OctahedronGeometry(0.22, 0)], false)
      return { fill: inner, edges: new EdgesGeometry(inner, 10), outerEdges }
    }
    case 'star':
      return makeStar()
  }
}

/** 種別ごとに使い回す立体ジオメトリの入れ物 */
export class SolidGeometries {
  private cache = new Map<SolidKind, SolidGeometrySet>()

  get(kind: SolidKind): SolidGeometrySet {
    let hit = this.cache.get(kind)
    if (!hit) {
      hit = buildSolid(kind)
      this.cache.set(kind, hit)
    }
    return hit
  }

  dispose() {
    for (const s of this.cache.values()) {
      s.fill?.dispose()
      s.edges.dispose()
      s.outerEdges?.dispose()
      s.core?.dispose()
    }
    this.cache.clear()
  }
}
