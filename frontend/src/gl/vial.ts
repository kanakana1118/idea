// 小瓶の描画（016）。Three.js の描画の入れ物。React は知らない（描くだけ）。
// 瓶の座標（vial.ts）の図を、1つの Group に入れて、拡大して置く。カメラは、画面の px の OrthographicCamera（y は three の向き＝上向き）。
// 瓶の輪郭・栓・赤の飾りは線と面、液は層の色の面（瓶の形に切った帯をつなぐ）、内容物は3Dの立体（回る・漂う）。
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  Plane,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  Shape,
  ShapeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Rgb } from '../attrColor'
import type { Size } from '../layout'
import { clipBand, layerColorAt, vesselBounds, vesselShape, type Pt, type VialInput, type VialLayer, type VialSolid } from '../vial'
import { readColor } from './color'
import { disposeLineObject, makeLineObject, styleLineObject, type LineObject } from './lines'
import { SolidCache } from './solids'

/** 瓶を置く場所（画面の px。左上が原点。底の真ん中の位置と、瓶の座標 1 の px） */
export type VialPlace = { cx: number; bottom: number; scale: number }
/** 注ぐフラスコ。cx・cy は丸い胴の中心（画面の px）、scale は瓶の座標 1 の px、tilt は傾き（rad。負で右へ傾く）、level は中身の残り（0〜1）、stream は流れの長さ（0〜1） */
export type VialFlask = { cx: number; cy: number; scale: number; tilt: number; level: number; stream: number }
export type VialFrame = {
  size: Size
  t: number // 秒（止めた絵は 0）
  spin: number
  float: number
  place?: VialPlace // 省くと、瓶が収まるように真ん中に置く
  level?: number // 液のたまり具合（0〜1。省くと 1）
  solidsProgress?: number // 内容物が落ちて入る進み具合（0〜1。省くと全部入っている）
  capLift?: number // 栓の持ち上げ（瓶の座標。省くと 0＝座っている）
  accent?: number // 赤の飾りの濃さ（0〜1。省くと 1）
  flask?: VialFlask
}

const STRIPS = 64 // 液を、高さの帯に切る数
const PAD = 8 // 自動で置くときの、絵の縁の余白（px）
const LINE_W = 2
const ORDER_LIQUID = 1
const ORDER_SOLID = 10
const ORDER_LINES = 100

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)
const easeIn = (t: number) => t * t

/** sRGB の色を three の色（内部は線形）にして、[r, g, b] を返す（頂点の色に使う） */
function linear(c: Rgb): [number, number, number] {
  const k = new Color().setRGB(c.r, c.g, c.b, SRGBColorSpace)
  return [k.r, k.g, k.b]
}

/** 閉じた多角形の線。瓶の座標（y 上向き）を、makeLineObject の座標（y 下向き）にして渡す */
function loopCoords(poly: Pt[]): Float32Array {
  const out = new Float32Array(poly.length * 4)
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]
    out.set([a.x, -a.y, b.x, -b.y], i * 4)
  })
  return out
}

function polyGeometry(poly: Pt[]): BufferGeometry {
  const s = new Shape()
  poly.forEach((p, i) => (i === 0 ? s.moveTo(p.x, p.y) : s.lineTo(p.x, p.y)))
  s.closePath()
  return new ShapeGeometry(s)
}

/**
 * 液の面。inner（瓶の中の空間）を、底から top までの帯 STRIPS 枚に切り、帯ごとに層の色を付ける。
 * 色は、液面を 1 としたときの高さで決まる（途中までのたまりは、あとで平面で切って見せる）
 */
function liquidGeometry(inner: Pt[], layers: VialLayer[], bottom: number, top: number, blur: number): BufferGeometry {
  const positions: number[] = []
  const colors: number[] = []
  const height = Math.max(1e-6, top - bottom)
  for (let i = 0; i < STRIPS; i++) {
    const y0 = bottom + (height * i) / STRIPS
    const y1 = bottom + (height * (i + 1)) / STRIPS
    const poly = clipBand(inner, y0, y1)
    if (poly.length < 3) continue
    const [r, g, b] = linear(layerColorAt(layers, (i + 0.5) / STRIPS, blur))
    for (let k = 1; k < poly.length - 1; k++) {
      for (const p of [poly[0], poly[k], poly[k + 1]]) {
        positions.push(p.x, p.y, 0)
        colors.push(r, g, b)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  return g
}

type SolidItem = { solid: VialSolid; group: Group; faces: MeshLambertMaterial; edges: LineBasicMaterial }
type Disposable = { dispose(): void }

export class VialView {
  readonly canvas: HTMLCanvasElement
  private renderer: WebGLRenderer
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5000)
  private cache = new SolidCache()
  private dpr: number
  private size: Size = { w: 0, h: 0 }

  // 瓶
  private root = new Group()
  private input: VialInput | null = null
  private lineObjs: LineObject[] = []
  private lineKinds: ('text' | 'red')[] = []
  private liquidPlane = new Plane(new Vector3(0, -1, 0), 0)
  private liquidMat: MeshBasicMaterial | null = null
  private capGroup = new Group()
  private capMat: MeshBasicMaterial | null = null
  private accentMats: MeshBasicMaterial[] = []
  private solids: SolidItem[] = []
  private disposables: Disposable[] = []

  // 注ぐフラスコ（input.flask のとき）
  private flaskPivot = new Group()
  private flaskLiquidGroup = new Group()
  private flaskPlane = new Plane(new Vector3(0, -1, 0), 0)
  private streamMesh: Mesh<PlaneGeometry, MeshBasicMaterial> | null = null
  private flaskBuilt = false

  constructor(canvas?: HTMLCanvasElement, opts: { preserve?: boolean; dpr?: number } = {}) {
    this.canvas = canvas ?? document.createElement('canvas')
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: opts.preserve ?? false })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.localClippingEnabled = true
    this.dpr = opts.dpr ?? (window.devicePixelRatio || 1)
    this.cam.position.z = 2000
    this.scene.add(new AmbientLight(0xffffff, 1.3))
    const sun = new DirectionalLight(0xffffff, 2.2)
    sun.position.set(0.6, 1, 1.4)
    this.scene.add(sun)
    this.scene.add(this.root)
    this.root.add(this.capGroup)
    this.scene.add(this.flaskPivot)
    this.scene.add(this.flaskLiquidGroup)
  }

  private track<T extends Disposable>(d: T): T {
    this.disposables.push(d)
    return d
  }

  private addLines(parent: Group, poly: Pt[], kind: 'text' | 'red', order = ORDER_LINES) {
    const obj = makeLineObject({ width: LINE_W, alpha: 1, coords: loopCoords(poly), color: 'line' }, order)
    parent.add(obj.mesh)
    this.lineObjs.push(obj)
    this.lineKinds.push(kind)
  }

  /** この入力を、もう置いてあるか（同じ入力を何度も置き直さないため） */
  has(input: VialInput): boolean {
    return this.input === input
  }

  private clear() {
    for (const o of this.lineObjs) {
      o.mesh.removeFromParent()
      disposeLineObject(o)
    }
    this.lineObjs = []
    this.lineKinds = []
    for (const d of this.disposables) d.dispose()
    this.disposables = []
    for (const child of [...this.root.children]) if (child !== this.capGroup) child.removeFromParent()
    for (const child of [...this.capGroup.children]) child.removeFromParent()
    for (const g of [this.flaskPivot, this.flaskLiquidGroup]) for (const child of [...g.children]) child.removeFromParent()
    this.streamMesh?.removeFromParent()
    this.streamMesh = null
    this.solids = []
    this.accentMats = []
    this.liquidMat = null
    this.capMat = null
    this.flaskBuilt = false
  }

  /** 中身を置き換える（前のは捨てる） */
  setVial(input: VialInput) {
    this.clear()
    this.input = input
    const shape = vesselShape(input.vessel)
    const top = shape.liquidBottom + input.fill * (shape.liquidTop - shape.liquidBottom)

    // 液
    const liquid = this.track(liquidGeometry(shape.inner, input.layers, shape.liquidBottom, top, input.blur))
    this.liquidMat = this.track(
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.85,
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
        clippingPlanes: [this.liquidPlane],
      }),
    )
    const liquidMesh = new Mesh(liquid, this.liquidMat)
    liquidMesh.renderOrder = ORDER_LIQUID
    liquidMesh.frustumCulled = false
    this.root.add(liquidMesh)

    // 内容物
    for (const solid of input.solids) {
      const { faces, edges } = this.cache.get(solid.kind)
      const [r, g, b] = [solid.color.r, solid.color.g, solid.color.b]
      const faceMat = this.track(
        new MeshLambertMaterial({ color: new Color().setRGB(r, g, b, SRGBColorSpace), flatShading: true, transparent: true, opacity: 0.92, side: DoubleSide }),
      )
      const edgeColor = new Color().setRGB(r + (1 - r) * 0.6, g + (1 - g) * 0.6, b + (1 - b) * 0.6, SRGBColorSpace)
      const edgeMat = this.track(new LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.95 }))
      const group = new Group()
      const mesh = new Mesh(faces, faceMat)
      mesh.renderOrder = ORDER_SOLID
      const lines = new LineSegments(edges, edgeMat)
      lines.renderOrder = ORDER_SOLID + 1
      group.add(mesh, lines)
      group.frustumCulled = false
      this.root.add(group)
      this.solids.push({ solid, group, faces: faceMat, edges: edgeMat })
    }

    // 輪郭・栓・赤の飾り
    for (const poly of shape.outlines) this.addLines(this.root, poly, 'text')
    this.capMat = this.track(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, side: DoubleSide, depthTest: false, depthWrite: false }))
    const capGeo = this.track(polyGeometry(shape.cap))
    const capMesh = new Mesh(capGeo, this.capMat)
    capMesh.renderOrder = ORDER_LINES - 1
    this.capGroup.add(capMesh)
    this.addLines(this.capGroup, shape.cap, 'text')
    for (const poly of shape.accent) {
      const mat = this.track(new MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.9, side: DoubleSide, depthTest: false, depthWrite: false }))
      this.accentMats.push(mat)
      const mesh = new Mesh(this.track(polyGeometry(poly)), mat)
      mesh.renderOrder = ORDER_LINES - 1
      this.root.add(mesh)
      this.addLines(this.root, poly, 'red')
    }

    if (input.flask) this.buildFlask(input)
  }

  /** 注ぐ演出の、上のフラスコ（栓を抜いた丸いフラスコ）と流れ */
  private buildFlask(input: VialInput) {
    const shape = vesselShape('round')
    const body = new Group() // 胴の中心（0, 0.5）が原点になるように、瓶の座標をずらす
    body.position.y = -0.5
    this.flaskPivot.add(body)
    for (const poly of shape.outlines) this.addLines(body, poly, 'text')
    const liquid = this.track(liquidGeometry(shape.inner, input.layers, shape.liquidBottom, shape.liquidTop, input.blur))
    const mat = this.track(
      new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, side: DoubleSide, depthTest: false, depthWrite: false, clippingPlanes: [this.flaskPlane] }),
    )
    const mesh = new Mesh(liquid, mat)
    mesh.renderOrder = ORDER_LIQUID
    mesh.frustumCulled = false
    const inner = new Group()
    inner.position.y = -0.5
    inner.add(mesh)
    this.flaskLiquidGroup.add(inner)
    const avg = input.layers.reduce((s, l) => ({ r: s.r + l.color.r * (l.to - l.from), g: s.g + l.color.g * (l.to - l.from), b: s.b + l.color.b * (l.to - l.from) }), { r: 0, g: 0, b: 0 })
    const streamMat = this.track(new MeshBasicMaterial({ color: new Color().setRGB(avg.r, avg.g, avg.b, SRGBColorSpace), transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }))
    this.streamMesh = new Mesh(this.track(new PlaneGeometry(1, 1)), streamMat)
    this.streamMesh.renderOrder = ORDER_LIQUID + 1
    this.streamMesh.frustumCulled = false
    this.scene.add(this.streamMesh)
    this.flaskBuilt = true
  }

  private fit(size: Size) {
    if (size.w === this.size.w && size.h === this.size.h && this.renderer.getPixelRatio() === this.dpr) return
    this.size = size
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.setSize(size.w, size.h, false)
    this.canvas.style.width = `${size.w}px`
    this.canvas.style.height = `${size.h}px`
    Object.assign(this.cam, { left: -size.w / 2, right: size.w / 2, top: size.h / 2, bottom: -size.h / 2 })
    this.cam.updateProjectionMatrix()
  }

  /** 1回描く */
  render(frame: VialFrame) {
    const input = this.input
    if (!input) return
    const { size } = frame
    this.fit(size)
    const shape = vesselShape(input.vessel)
    const b = vesselBounds(shape)

    // 置き場所
    let scale: number
    if (frame.place) {
      scale = frame.place.scale
      this.root.position.set(frame.place.cx - size.w / 2, size.h / 2 - frame.place.bottom, 0)
    } else {
      scale = Math.min((size.w - PAD * 2) / (b.maxX - b.minX), (size.h - PAD * 2) / (b.maxY - b.minY))
      this.root.position.set(-((b.minX + b.maxX) / 2) * scale, -((b.minY + b.maxY) / 2) * scale, 0)
    }
    this.root.scale.setScalar(scale)

    // 液のたまり
    const top = shape.liquidBottom + input.fill * (shape.liquidTop - shape.liquidBottom)
    const level = clamp01(frame.level ?? 1)
    const levelY = shape.liquidBottom + level * (top - shape.liquidBottom)
    this.liquidPlane.constant = this.root.position.y + (level >= 1 ? 1e4 : levelY * scale)

    // 栓・飾り
    this.capGroup.position.y = frame.capLift ?? 0
    const accent = clamp01(frame.accent ?? 1)
    for (const m of this.accentMats) m.opacity = 0.92 * accent

    // 内容物: 順に、口から落ちて入る
    const n = this.solids.length
    const progress = frame.solidsProgress ?? 1
    this.solids.forEach((item, i) => {
      const p = clamp01(progress * n - i)
      item.group.visible = p > 0
      if (p <= 0) return
      const s = item.solid
      const fall = progress >= 1 ? 1 : easeIn(p)
      const x = shape.mouth.x + (s.x - shape.mouth.x) * fall
      const rest = s.y + Math.sin(frame.t * 0.9 + s.phase) * frame.float
      const y = shape.mouth.y + 0.25 + (rest - shape.mouth.y - 0.25) * fall
      item.group.position.set(x, y, 0)
      item.group.scale.setScalar(s.size * (progress >= 1 ? 1 : 0.4 + 0.6 * easeOut(p)))
      item.group.rotation.set(0.35 + 0.15 * Math.sin(s.phase), 0.4 + 0.6 * Math.sin(s.phase * 1.7) + frame.t * frame.spin * (0.8 + 0.4 * (s.phase / (Math.PI * 2))), 0)
    })

    // 色（CSS の変数から。画面モードの色の移り変わりも、毎回読んで追う）
    const text = readColor('--text', '#e6e8f0')
    const red = readColor('--red', '#d8443a')
    this.capMat?.color.setRGB(text.r, text.g, text.b, SRGBColorSpace)
    for (const m of this.accentMats) m.color.setRGB(red.r, red.g, red.b, SRGBColorSpace)
    this.lineObjs.forEach((o, i) => styleLineObject(o, this.lineKinds[i] === 'red' ? { ...red, a: 1 } : { ...text, a: 1 }, size))

    // 注ぐフラスコと流れ
    if (this.flaskBuilt && frame.flask && this.streamMesh) {
      const f = frame.flask
      const fx = f.cx - size.w / 2
      const fy = size.h / 2 - f.cy
      this.flaskPivot.visible = true
      this.flaskLiquidGroup.visible = true
      this.flaskPivot.position.set(fx, fy, 0)
      this.flaskPivot.rotation.z = f.tilt
      this.flaskPivot.scale.setScalar(f.scale)
      this.flaskLiquidGroup.position.set(fx, fy, 0)
      this.flaskLiquidGroup.scale.setScalar(f.scale)
      const round = vesselShape('round')
      const lv = round.liquidBottom + clamp01(f.level) * (round.liquidTop - round.liquidBottom)
      this.flaskPlane.constant = fy + (lv - 0.5) * f.scale
      // 流れ: フラスコの口から、瓶の口へ
      const mx = fx - Math.sin(f.tilt) * 0.6 * f.scale
      const my = fy + Math.cos(f.tilt) * 0.6 * f.scale
      const tx = this.root.position.x + shape.mouth.x * scale
      const ty = this.root.position.y + shape.mouth.y * scale
      const len = Math.hypot(tx - mx, ty - my) * clamp01(f.stream)
      const ang = Math.atan2(ty - my, tx - mx)
      this.streamMesh.visible = f.stream > 0
      this.streamMesh.position.set(mx + (Math.cos(ang) * len) / 2, my + (Math.sin(ang) * len) / 2, 0)
      this.streamMesh.rotation.z = ang
      this.streamMesh.scale.set(Math.max(len, 0.001), 3, 1)
    } else {
      this.flaskPivot.visible = false
      this.flaskLiquidGroup.visible = false
      if (this.streamMesh) this.streamMesh.visible = false
    }

    this.renderer.render(this.scene, this.cam)
  }

  dispose() {
    this.clear()
    this.cache.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

/** 小瓶の絵を、入力ごとに1枚の画像（PNG の data URL）にする。描画は1つだけ作って使い回す（棚のカードなど）。WebGL が使えないときは null */
export function renderVials(items: { input: VialInput; size: Size }[], dpr = 2): string[] | null {
  if (items.length === 0) return []
  let view: VialView
  try {
    view = new VialView(undefined, { preserve: true, dpr })
  } catch {
    return null
  }
  try {
    return items.map(({ input, size }) => {
      view.setVial(input)
      view.render({ size, t: 0, spin: 0, float: 0 })
      return view.canvas.toDataURL('image/png')
    })
  } finally {
    view.dispose()
  }
}
