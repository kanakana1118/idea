// 小瓶の描画（VialView）。React は知らない（描くだけ）。計算は vial.ts。
// 正射影のカメラで、瓶の座標（y は上向き）をそのまま three の座標に置く。瓶の輪郭・栓は明るい線、層は瓶の中を細く切った面（頂点の色）、
// 内容物は 3D の立体（面は淡い色の陰影・辺は線）、赤の飾りは CSS の変数 --red。密閉の演出では、上のフラスコ・注ぐ流れ・落ちる立体・降りる栓も描く。
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  SRGBColorSpace,
  Scene,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  Vector2,
  WebGLRenderer,
} from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Rgb } from '../attrColor'
import type { Size } from '../layout'
import {
  NEUTRAL_SOLID,
  clipBand,
  layerColorAt,
  levelForArea,
  solidDrop,
  vesselShape,
  type Pt,
  type SealFrame,
  type VialScene,
} from '../vial'
import { readColor, type Rgba } from './color'
import { disposeLineObject, makeLineObject, styleLineObject, type LineObject } from './lines'
import { SolidGeometries } from './solids'

/** 見せる範囲（瓶の座標）。bottle は小瓶だけ、seal は上にフラスコの入る縦長 */
export type VialFrameKind = 'bottle' | 'seal'
const BOXES: Record<VialFrameKind, { x0: number; x1: number; y0: number; y1: number }> = {
  bottle: { x0: -0.78, x1: 0.78, y0: -0.06, y1: 2.0 },
  seal: { x0: -1.05, x1: 0.85, y0: -0.06, y1: 3.3 },
}

export type VialRender = {
  size: Size // 描く大きさ（CSS の px）
  dpr?: number // 画素の倍率（省くと画面の倍率）
  t?: number // 秒（回る・漂う。省くと 0＝止まった絵）
  seal?: SealFrame | null // 密閉の演出の段（省くと、密閉した後の小瓶）
  frame?: VialFrameKind // 見せる範囲（省くと bottle）
}

const LIQUID_SLICES = 48 // 液を高さで切る数（境目のぼかしを頂点の色でつなぐため）
const LIQUID_ALPHA = 0.85
const LIQUID_Z = -1
const FLASK_SCALE = 0.55 // 上のフラスコの大きさ（丸いフラスコに対して）
const FLASK_AT = { x: -0.45, y: 2.2 } // 上のフラスコの胴の中心
const FLASK_TILT = 1.9 // 傾き切ったときの角度（ラジアン。時計回り）
const FLASK_FULL = 0.75 // 上のフラスコの液の量（中の空間の面積に対する割合）
const CAP_DROP = 0.7 // 栓が降り始める高さ（口からの距離）
const DROP_FROM = 0.3 // 立体が落ち始める高さ（口からの距離）

// 描く順（大きいほど上）。面の立体は不透明で深さを使い、液はその後ろ（z が小さい）
const ORDER_LIQUID = 1
const ORDER_STREAM = 2
const ORDER_EDGES = 6
const ORDER_OUTLINE = 10
const ORDER_CAP = 11
const ORDER_ACCENT = 12

const srgb = (c: Rgb, out = new Color()) => out.setRGB(c.r, c.g, c.b, SRGBColorSpace)
const mix = (a: Rgb, b: Rgb, t: number): Rgb => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t })
const WHITE: Rgb = { r: 1, g: 1, b: 1 }

/** 閉じた多角形を、線分の座標（世界の座標は y が下向きなので、y を逆にして渡す） */
function polygonCoords(polys: Pt[][], closed = true): Float32Array {
  const out: number[] = []
  for (const poly of polys) {
    const n = closed ? poly.length : poly.length - 1
    for (let i = 0; i < n; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % poly.length]
      out.push(a.x, -a.y, b.x, -b.y)
    }
  }
  return new Float32Array(out)
}

/** 3D の線分（[x1, y1, z1, x2, y2, z2, ...]）の線 */
function line3(positions: Float32Array | number[], width: number, order: number, depthTest: boolean): LineSegments2 {
  const geometry = new LineSegmentsGeometry()
  geometry.setPositions(positions instanceof Float32Array ? positions : new Float32Array(positions))
  const material = new LineMaterial({ linewidth: width, worldUnits: false, transparent: true, depthTest, depthWrite: false })
  const mesh = new LineSegments2(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return mesh
}

/** 3D の線の色・濃さ・画面の大きさを直す */
function styleLine3(mesh: LineSegments2, c: Rgb, alpha: number, size: Size) {
  mesh.material.color.setRGB(c.r, c.g, c.b, SRGBColorSpace)
  mesh.material.opacity = alpha
  mesh.material.resolution.set(size.w, size.h)
}

/** 多角形を三角形にして、頂点の色つきの面の座標と色を足す（colorAt は高さから色。z は奥行き） */
function pushPolygon(polygon: Pt[], z: number, colorAt: (y: number) => Rgb, pos: number[], col: number[]) {
  if (polygon.length < 3) return
  const contour = polygon.map((p) => new Vector2(p.x, p.y))
  const tris = ShapeUtils.triangulateShape(contour, [])
  const c = new Color()
  for (const tri of tris) {
    for (const k of tri) {
      const p = polygon[k]
      pos.push(p.x, p.y, z)
      srgb(colorAt(p.y), c) // 頂点の色は、three の中では線形の値
      col.push(c.r, c.g, c.b)
    }
  }
}

function meshFromArrays(pos: number[], col: number[], order: number): Mesh<BufferGeometry, MeshBasicMaterial> {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  const m = new Mesh(
    g,
    new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: LIQUID_ALPHA, depthWrite: false, depthTest: true }),
  )
  m.frustumCulled = false
  m.renderOrder = order
  return m
}

type SolidObject = { group: Group; faces: Mesh<BufferGeometry, MeshLambertMaterial> | null; edges: LineSegments2 }

/** 小瓶の絵の、変わらない部品（場面が変わったときだけ作り直す） */
type Built = {
  scene: VialScene
  outline: LineObject
  cap: Group
  capLines: LineObject
  accent: Group
  accentFills: Mesh<ShapeGeometry, MeshBasicMaterial>[]
  accentLines: LineObject | null
  solids: SolidObject[]
}

export class VialView {
  readonly canvas: HTMLCanvasElement
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
  private geometries = new SolidGeometries()
  private built: Built | null = null
  private liquid: Mesh<BufferGeometry, MeshBasicMaterial> | null = null
  private liquidKey = ''
  private flask: Group | null = null
  private flaskLines: LineObject | null = null
  private flaskLiquid: Mesh<BufferGeometry, MeshBasicMaterial> | null = null
  private stream: LineSegments2 | null = null
  private size: Size = { w: 0, h: 0 }
  private dpr = 0

  /** WebGL が使えないときは、例外を投げる。preserveDrawingBuffer は、描いた絵を toDataURL で読むとき（renderVials）に true */
  constructor(canvas: HTMLCanvasElement, preserveDrawingBuffer = false) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer })
    this.renderer.setClearColor(0x000000, 0)
    this.camera.position.z = 10
    // 光の強さは、three の陰影の式（1/π が掛かる）に合わせた値。暗い面は約5割、光の当たる面は約10割の明るさ
    this.scene.add(new AmbientLight(0xffffff, 1.6))
    const sun = new DirectionalLight(0xffffff, 1.6)
    sun.position.set(0.6, 1, 1.2)
    this.scene.add(sun)
  }

  /** 線の太さの基準（px）。絵の高さに合わせる */
  private lineBase(): number {
    return Math.min(4, Math.max(1.1, this.size.h / 150))
  }

  private clearBuilt() {
    const b = this.built
    if (!b) return
    this.scene.remove(b.outline.mesh, b.cap, b.accent)
    disposeLineObject(b.outline)
    disposeLineObject(b.capLines)
    for (const m of b.accentFills) {
      m.geometry.dispose()
      m.material.dispose()
    }
    if (b.accentLines) disposeLineObject(b.accentLines)
    for (const s of b.solids) {
      this.scene.remove(s.group)
      s.faces?.material.dispose()
      s.edges.geometry.dispose()
      s.edges.material.dispose()
    }
    this.built = null
  }

  /** 場面の、変わらない部品を作る */
  private build(scene: VialScene) {
    this.clearBuilt()
    const base = this.lineBase()
    const shape = scene.shape
    const outline = makeLineObject({ width: base * 1.2, alpha: 1, coords: polygonCoords([shape.outline]), color: 'line' }, ORDER_OUTLINE)
    outline.mesh.material.depthTest = false
    this.scene.add(outline.mesh)

    const cap = new Group()
    const capLines = makeLineObject({ width: base * 1.2, alpha: 1, coords: polygonCoords(shape.cap), color: 'line' }, ORDER_CAP)
    cap.add(capLines.mesh)
    this.scene.add(cap)

    const accent = new Group()
    const accentFills = shape.accent.map((poly) => {
      const s = new Shape(poly.map((p) => new Vector2(p.x, p.y)))
      const m = new Mesh(new ShapeGeometry(s), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }))
      m.position.z = 2
      m.renderOrder = ORDER_ACCENT
      m.frustumCulled = false
      accent.add(m)
      return m
    })
    let accentLines: LineObject | null = null
    if (shape.accentLines.length > 0) {
      accentLines = makeLineObject({ width: base, alpha: 1, coords: polygonCoords(shape.accentLines, false), color: 'accent' }, ORDER_ACCENT)
      accentLines.mesh.material.depthTest = false
      accent.add(accentLines.mesh)
    }
    this.scene.add(accent)

    const solids = scene.solids.map((s) => {
      const geo = this.geometries.get(s.kind)
      const group = new Group()
      let faces: SolidObject['faces'] = null
      if (geo.faces) {
        faces = new Mesh(geo.faces, new MeshLambertMaterial({ flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }))
        faces.frustumCulled = false
        group.add(faces)
      }
      const edges = line3(geo.edges, base * 0.9, ORDER_EDGES, true)
      group.add(edges)
      group.scale.setScalar(s.size)
      this.scene.add(group)
      return { group, faces, edges }
    })
    this.built = { scene, outline, cap, capLines, accent, accentFills, accentLines, solids }
    this.liquidKey = ''
  }

  /** 小瓶の液（底から level（0〜1）まで） */
  private drawLiquid(scene: VialScene, level: number) {
    const key = `${scene.liquidTop}|${scene.tuning.blur}|${level.toFixed(3)}`
    if (this.liquid && this.liquidKey === key && this.built?.scene === scene) return
    this.liquidKey = key
    if (this.liquid) {
      this.scene.remove(this.liquid)
      this.liquid.geometry.dispose()
      this.liquid.material.dispose()
      this.liquid = null
    }
    const { shape, layers, liquidTop } = scene
    const h = liquidTop - shape.base
    const top = shape.base + h * Math.min(1, Math.max(0, level))
    if (top <= shape.base + 1e-4) return
    const pos: number[] = []
    const col: number[] = []
    const colorAt = (y: number) => layerColorAt(layers, (y - shape.base) / h, scene.tuning.blur)
    for (let i = 0; i < LIQUID_SLICES; i++) {
      const y0 = shape.base + (h * i) / LIQUID_SLICES
      if (y0 >= top) break
      const y1 = Math.min(top, shape.base + (h * (i + 1)) / LIQUID_SLICES)
      pushPolygon(clipBand(shape.inner, y0, y1), LIQUID_Z, colorAt, pos, col)
    }
    this.liquid = meshFromArrays(pos, col, ORDER_LIQUID)
    this.scene.add(this.liquid)
  }

  private clearSeal() {
    if (this.flask) {
      this.scene.remove(this.flask)
      this.flask = null
    }
    if (this.flaskLines) {
      disposeLineObject(this.flaskLines)
      this.flaskLines = null
    }
    this.clearFlaskLiquid()
    if (this.stream) {
      this.scene.remove(this.stream)
      this.stream.geometry.dispose()
      this.stream.material.dispose()
      this.stream = null
    }
  }

  private clearFlaskLiquid() {
    if (!this.flaskLiquid) return
    this.scene.remove(this.flaskLiquid)
    this.flaskLiquid.geometry.dispose()
    this.flaskLiquid.material.dispose()
    this.flaskLiquid = null
  }

  /** 上のフラスコ（傾く・液が減る・去る）と、注ぐ流れ */
  private drawSeal(scene: VialScene, seal: SealFrame, line: Rgba) {
    const base = this.lineBase()
    const flaskShape = vesselShape('round')
    if (!this.flask) {
      this.flask = new Group()
      this.flaskLines = makeLineObject({ width: base * 1.1, alpha: 1, coords: polygonCoords([flaskShape.outline]), color: 'line' }, ORDER_OUTLINE)
      this.flaskLines.mesh.material.depthTest = false
      this.flask.add(this.flaskLines.mesh)
      this.flask.scale.setScalar(FLASK_SCALE)
      this.scene.add(this.flask)
    }
    const visible = seal.away < 1
    const angle = -FLASK_TILT * seal.tilt
    const cx = FLASK_AT.x
    const cy = FLASK_AT.y + seal.away * 0.8
    // フラスコの座標 → 瓶の座標（胴の中心 (0, 0.5) を回りの中心にする）
    const toWorld = (p: Pt): Pt => {
      const x = (p.x - 0) * FLASK_SCALE
      const y = (p.y - 0.5) * FLASK_SCALE
      return { x: cx + x * Math.cos(angle) - y * Math.sin(angle), y: cy + x * Math.sin(angle) + y * Math.cos(angle) }
    }
    this.flask.visible = visible
    this.flask.rotation.z = angle
    const pivot = toWorld({ x: 0, y: 0 })
    this.flask.position.set(pivot.x, pivot.y, 1)
    if (this.flaskLines) styleLineObject(this.flaskLines, { ...line, a: line.a * (1 - seal.away) }, this.size)

    // フラスコの液: 面積の割合で液面を決め、液面はいつも水平（瓶の座標で切る）。上の方ほど先に注がれる色（小瓶の今の液面の色）
    this.clearFlaskLiquid()
    const remain = FLASK_FULL * (1 - seal.pour)
    if (visible && remain > 0.005) {
      const inner = flaskShape.inner.map(toWorld)
      const lo = Math.min(...inner.map((p) => p.y))
      const level = levelForArea(inner, remain)
      const pos: number[] = []
      const col: number[] = []
      const colorAt = (y: number) => {
        const s = level > lo ? (y - lo) / (level - lo) : 0
        return layerColorAt(scene.layers, seal.pour + (1 - seal.pour) * (1 - s), scene.tuning.blur)
      }
      pushPolygon(clipBand(inner, lo, level), 0.5, colorAt, pos, col)
      this.flaskLiquid = meshFromArrays(pos, col, ORDER_LIQUID)
      this.flaskLiquid.material.opacity = LIQUID_ALPHA * (1 - seal.away)
      this.scene.add(this.flaskLiquid)
    }

    // 注ぐ流れ: フラスコの口 → 小瓶の口 → 液面
    if (this.stream) {
      this.scene.remove(this.stream)
      this.stream.geometry.dispose()
      this.stream.material.dispose()
      this.stream = null
    }
    if (seal.tilt > 0.9 && seal.pour > 0 && seal.pour < 1) {
      const mouth = toWorld({ x: 0, y: flaskShape.mouthY })
      const shape = scene.shape
      const surface = shape.base + (scene.liquidTop - shape.base) * seal.pour
      const z = 0.6
      this.stream = line3([mouth.x, mouth.y, z, 0, shape.mouthY, z, 0, shape.mouthY, z, 0, surface, z], base * 2.2, ORDER_STREAM, false)
      styleLine3(this.stream, layerColorAt(scene.layers, seal.pour, scene.tuning.blur), LIQUID_ALPHA, this.size)
      this.scene.add(this.stream)
    }
  }

  private resize(size: Size, dpr: number, frame: VialFrameKind) {
    if (size.w !== this.size.w || size.h !== this.size.h || dpr !== this.dpr) {
      this.size = { ...size }
      this.dpr = dpr
      this.renderer.setPixelRatio(dpr)
      this.renderer.setSize(size.w, size.h, false)
      if (this.built) this.build(this.built.scene) // 線の太さを、絵の大きさに合わせ直す
    }
    // 見せる範囲を、絵の縦横の比に合わせて、真ん中に収める
    const box = BOXES[frame]
    const bw = box.x1 - box.x0
    const bh = box.y1 - box.y0
    const aspect = size.w / Math.max(1, size.h)
    let w = bw
    let h = bh
    if (aspect > bw / bh) w = bh * aspect
    else h = bw / aspect
    const cx = (box.x0 + box.x1) / 2
    const cy = (box.y0 + box.y1) / 2
    this.camera.left = cx - w / 2
    this.camera.right = cx + w / 2
    this.camera.top = cy + h / 2
    this.camera.bottom = cy - h / 2
    this.camera.updateProjectionMatrix()
  }

  /** 描く。同じ場面（同じ入れ物）なら、部品は作り直さない */
  render(scene: VialScene, opts: VialRender) {
    const dpr = opts.dpr ?? (window.devicePixelRatio || 1)
    const frame = opts.frame ?? 'bottle'
    this.resize(opts.size, dpr, frame)
    if (this.built?.scene !== scene) this.build(scene)
    const b = this.built
    if (!b) return
    const t = opts.t ?? 0
    const seal = opts.seal ?? null
    const line = readColor('--text', '#ece6e6')
    const red = readColor('--red', '#d8443a')
    const lineRgb: Rgb = { r: line.r, g: line.g, b: line.b }

    styleLineObject(b.outline, line, this.size)
    // 栓: 演出では、上から降りてくる
    b.cap.visible = !seal || seal.cap > 0
    b.cap.position.set(0, seal ? (1 - seal.cap) * CAP_DROP : 0, 1.5)
    styleLineObject(b.capLines, line, this.size)
    // 赤の飾り: 演出では、栓のあとで現れる
    const accentAlpha = seal ? seal.accent : 1
    b.accent.visible = accentAlpha > 0
    for (const m of b.accentFills) {
      m.material.color.setRGB(red.r, red.g, red.b, SRGBColorSpace)
      m.material.opacity = red.a * accentAlpha
    }
    if (b.accentLines) styleLineObject(b.accentLines, { ...red, a: red.a * accentAlpha }, this.size)

    // 液: 演出では、注いだ分だけ
    this.drawLiquid(scene, seal ? seal.pour : 1)

    // 内容物: 回る・漂う。演出では、口から順に落ちて入る
    const { spin, float } = scene.tuning
    const shape = scene.shape
    const n = b.solids.length
    b.solids.forEach((o, i) => {
      const s = scene.solids[i]
      const base = s.color ?? NEUTRAL_SOLID
      if (o.faces) srgb(mix(base, WHITE, 0.35), o.faces.material.color)
      const edge = mix(s.color ?? lineRgb, lineRgb, 0.5)
      styleLine3(o.edges, edge, 1, this.size)
      let x = s.x
      let y = s.y + float * Math.sin(t * 1.1 + s.phase)
      let visible = true
      if (seal) {
        const p = solidDrop(seal.drop, i, n)
        visible = p > 0
        const e = 1 - (1 - p) * (1 - p)
        const fromY = shape.mouthY + DROP_FROM
        x = s.x * e
        y = fromY + (y - fromY) * e
      }
      o.group.visible = visible
      o.group.position.set(x, y, 0)
      // 止まった絵（t = 0）でも、平たい形（葉・稲妻・矢印・星）が真横を向かないよう、はじめの向きは正面から ±0.6 ラジアンに収める
      o.group.rotation.set(0.35 + 0.15 * Math.sin(t * 0.7 + s.phase), 0.6 * Math.sin(s.phase) + t * spin, 0.1 * Math.sin(s.phase))
    })

    if (seal) this.drawSeal(scene, seal, line)
    else this.clearSeal()

    this.renderer.render(this.scene, this.camera)
  }

  toDataURL(): string {
    return this.canvas.toDataURL('image/png')
  }

  dispose() {
    this.clearBuilt()
    this.clearSeal()
    if (this.liquid) {
      this.liquid.geometry.dispose()
      this.liquid.material.dispose()
      this.liquid = null
    }
    this.geometries.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

/**
 * 小瓶の絵を、場面ごとに1枚の画像（PNG の data URL）にする。描画（VialView）を1つだけ作って順に描く（WebGL の数の上限を避ける）。
 * dpr を省くと画面の倍率。WebGL が使えないときは null
 */
export function renderVials(scenes: VialScene[], size: Size, dpr?: number): string[] | null {
  if (scenes.length === 0) return []
  const canvas = document.createElement('canvas')
  let view: VialView
  try {
    view = new VialView(canvas, true)
  } catch {
    return null
  }
  try {
    return scenes.map((sc) => {
      view.render(sc, { size, dpr, t: 0 })
      return view.toDataURL()
    })
  } finally {
    view.dispose()
  }
}
