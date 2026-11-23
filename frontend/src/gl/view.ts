// Three.js の描画の入れ物。React は知らない（描くだけ）。
// 2つの層を重ねて描く: 世界の層（線。カメラの拡大縮小・移動に従う）と、画面の層（文字と点。拡大率によらず同じ大きさ）。
// どちらも真上から見る OrthographicCamera。座標は、世界も画面も y が下向き。three の y は上向きなので、符号を逆にして置く。
import {
  BufferGeometry,
  CircleGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Path,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  Shape,
  ShapeGeometry,
  WebGLRenderer,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { DOT_RADIUS, TAG_H, TAG_STRING, TAG_W, type Camera, type DotDraw, type LabelDraw, type Size, type TagDraw } from '../layout'
import { readColor, type Rgba } from './color'
import { disposeLineObject, makeLineObject, styleLineObject, type LineBatch, type LineColor, type LineObject } from './lines'
import { TextImages } from './text'

/** 言葉の色の名前（CSS の変数に対応する） */
export type WordColor = LabelDraw['color']
const WORD_VARS: Record<WordColor, [string, string]> = {
  accent: ['--accent', '#aab0c8'],
  text: ['--text', '#e6e8f0'],
  word: ['--word', '#7e8196'],
  current: ['--current', '#ffffff'],
}
const LINE_VARS: Record<LineColor, [string, string]> = {
  line: ['--line', 'rgba(230, 232, 240, 0.3)'],
  accent: ['--accent', '#aab0c8'],
}
const DOT_VAR: [string, string] = ['--trail', '#5d6073']
const TAG_VAR: [string, string] = ['--fav', '#d9b97a']

// 描く順（大きいほど上）
const ORDER_LINES = 1
const ORDER_GROW = 50000 // 伸びている線は、ほかの線より上
const ORDER_DOTS = 100000
const ORDER_TAGS = 150000 // お気に入りの荷札は、点の上・文字の下
const ORDER_TEXT = 200000

export type Frame = {
  size: Size
  camera: Camera // 世界の層のカメラ（線）
  labels: LabelDraw[] // 強い言葉が先。弱い言葉を先に描いて、強い言葉を上にする
  dots: DotDraw[]
  tags?: TagDraw[] // お気に入りの荷札（省くと無し）
}

/** お気に入りの荷札の形: 紐の付け根（0, 0）から細い紐が右下へ垂れ、その先に、上の角を落とした札（穴つき）がぶら下がる。画面の px（y は three の向きに合わせて上向き） */
function makeTagGeometry(): BufferGeometry {
  const tx = 2 // 札の上の真ん中の、付け根から右へのずれ
  const w = TAG_W / 2
  const card = new Shape()
  card.moveTo(tx - 2.5, -TAG_STRING)
  card.lineTo(tx + 2.5, -TAG_STRING)
  card.lineTo(tx + w, -TAG_STRING - 3.5)
  card.lineTo(tx + w, -TAG_STRING - TAG_H)
  card.lineTo(tx - w, -TAG_STRING - TAG_H)
  card.lineTo(tx - w, -TAG_STRING - 3.5)
  card.closePath()
  const hole = new Path()
  hole.absarc(tx, -TAG_STRING - 3.4, 1.1, 0, Math.PI * 2, true)
  card.holes.push(hole)
  // 紐: 付け根から札の上の真ん中までの、細い四角
  const string = new Shape()
  string.moveTo(-0.45, 0)
  string.lineTo(0.45, 0)
  string.lineTo(tx + 0.45, -TAG_STRING)
  string.lineTo(tx - 0.45, -TAG_STRING)
  string.closePath()
  const parts = [new ShapeGeometry(card), new ShapeGeometry(string)]
  const merged = mergeGeometries(parts)
  for (const g of parts) g.dispose()
  return merged
}

/** 同じ形を、位置と濃さだけ変えて、たくさん描く層（画面の層）。濃さごとに1つの InstancedMesh */
class InstanceLayer {
  private meshes = new Map<number, InstancedMesh<BufferGeometry, MeshBasicMaterial>>()
  private capacity = new Map<number, number>()
  private matrix = new Matrix4()

  private scene: Scene
  private geometry: BufferGeometry
  private order: number

  constructor(scene: Scene, geometry: BufferGeometry, order: number) {
    this.scene = scene
    this.geometry = geometry
    this.order = order
  }

  draw(items: { sx: number; sy: number; alpha: number }[], paint: (m: MeshBasicMaterial, alpha: number) => void) {
    const byAlpha = new Map<number, typeof items>()
    for (const d of items) {
      const list = byAlpha.get(d.alpha)
      if (list) list.push(d)
      else byAlpha.set(d.alpha, [d])
    }
    for (const [alpha, mesh] of this.meshes) if (!byAlpha.has(alpha)) mesh.count = 0
    for (const [alpha, list] of byAlpha) {
      let mesh = this.meshes.get(alpha)
      if (!mesh || (this.capacity.get(alpha) ?? 0) < list.length) {
        if (mesh) {
          this.scene.remove(mesh)
          mesh.material.dispose()
          mesh.dispose()
        }
        const capacity = Math.max(256, list.length * 2)
        mesh = new InstancedMesh(
          this.geometry,
          new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }),
          capacity,
        )
        mesh.frustumCulled = false
        mesh.renderOrder = this.order
        this.scene.add(mesh)
        this.meshes.set(alpha, mesh)
        this.capacity.set(alpha, capacity)
      }
      list.forEach((d, i) => mesh.setMatrixAt(i, this.matrix.makeTranslation(d.sx, -d.sy, 0)))
      mesh.count = list.length
      mesh.instanceMatrix.needsUpdate = true
      paint(mesh.material, alpha)
    }
  }

  dispose() {
    for (const m of this.meshes.values()) {
      m.material.dispose()
      m.dispose()
    }
    this.meshes.clear()
  }
}

type TextMesh = { mesh: Mesh<PlaneGeometry, MeshBasicMaterial> }

export class GlView {
  readonly canvas: HTMLCanvasElement
  private renderer: WebGLRenderer
  private world = new Scene()
  private screen = new Scene()
  private worldCam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
  private screenCam = new OrthographicCamera(0, 1, 0, -1, 0.1, 100)
  private lines: LineObject[] = []
  private batches: LineBatch[] | null = null
  private grow: LineObject | null = null // 伸びている途中の線（1本）
  private texts = new TextImages()
  private textMeshes = new Map<string, TextMesh>()
  private plane = new PlaneGeometry(1, 1)
  private dotGeometry = new CircleGeometry(DOT_RADIUS, 16)
  private tagGeometry = makeTagGeometry()
  private dotLayer = new InstanceLayer(this.screen, this.dotGeometry, ORDER_DOTS)
  private tagLayer = new InstanceLayer(this.screen, this.tagGeometry, ORDER_TAGS)
  private size: Size = { w: 0, h: 0 }
  private dpr = 0

  /** WebGL が使えないときは、例外を投げる。preserveDrawingBuffer は、描いた絵を toDataURL で読むとき（gl/thumbs.ts）に true */
  constructor(canvas: HTMLCanvasElement, preserveDrawingBuffer = false) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.autoClear = false
    this.worldCam.position.z = 10
    this.screenCam.position.z = 10
  }

  /** 線を置き換える（前の線は捨てる）。世界の座標の線。同じ配列（同じ入れ物）なら、何もしない */
  setLines(batches: LineBatch[]) {
    if (batches === this.batches) return
    this.batches = batches
    for (const o of this.lines) {
      this.world.remove(o.mesh)
      disposeLineObject(o)
    }
    this.lines = batches
      .filter((b) => b.coords.length > 0)
      .map((b, i) => {
        const o = makeLineObject(b, ORDER_LINES + i)
        this.world.add(o.mesh)
        return o
      })
  }

  /** 伸びている途中の線を置き換える（前のは捨てる）。null なら、無しにする */
  setGrowLine(batch: LineBatch | null) {
    if (this.grow) {
      this.world.remove(this.grow.mesh)
      disposeLineObject(this.grow)
      this.grow = null
    }
    if (batch && batch.coords.length > 0) {
      this.grow = makeLineObject(batch, ORDER_GROW)
      this.world.add(this.grow.mesh)
    }
  }

  private fit(size: Size) {
    const dpr = window.devicePixelRatio || 1
    if (dpr !== this.dpr) {
      this.dpr = dpr
      this.clearTexts() // 文字の絵は、画素の数に合わせて作るので、作り直す
      this.renderer.setPixelRatio(dpr)
      this.size = { w: 0, h: 0 }
    }
    if (size.w !== this.size.w || size.h !== this.size.h) {
      this.size = size
      this.renderer.setSize(size.w, size.h, false)
      this.canvas.style.width = `${size.w}px`
      this.canvas.style.height = `${size.h}px`
      this.screenCam.right = size.w
      this.screenCam.bottom = -size.h
      this.screenCam.updateProjectionMatrix()
    }
  }

  private clearTexts() {
    for (const t of this.textMeshes.values()) {
      this.screen.remove(t.mesh)
      t.mesh.material.dispose()
    }
    this.textMeshes.clear()
    this.texts.dispose()
  }

  private setColor(m: MeshBasicMaterial, c: Rgba, alpha: number) {
    m.color.setRGB(c.r, c.g, c.b, SRGBColorSpace)
    m.opacity = c.a * alpha
  }

  /** 1回描く */
  render(frame: Frame) {
    const { size, camera, labels, dots } = frame
    this.fit(size)
    // 世界のカメラ: 見える範囲を、カメラの中心と拡大率から決める
    const hw = size.w / 2 / camera.scale
    const hh = size.h / 2 / camera.scale
    Object.assign(this.worldCam, { left: -hw, right: hw, top: hh, bottom: -hh })
    this.worldCam.position.x = camera.cx
    this.worldCam.position.y = -camera.cy
    this.worldCam.updateProjectionMatrix()

    for (const o of this.grow ? [...this.lines, this.grow] : this.lines) {
      styleLineObject(o, readColor(...LINE_VARS[o.batch.color]), size)
    }
    const dotColor = readColor(...DOT_VAR)
    this.dotLayer.draw(dots, (m, alpha) => this.setColor(m, dotColor, alpha))
    const tagColor = readColor(...TAG_VAR)
    this.tagLayer.draw(frame.tags ?? [], (m, alpha) => this.setColor(m, tagColor, alpha))
    this.drawLabels(labels)

    this.renderer.clear()
    this.renderer.render(this.world, this.worldCam)
    this.renderer.render(this.screen, this.screenCam)
  }

  private drawLabels(labels: LabelDraw[]) {
    for (const t of this.textMeshes.values()) t.mesh.visible = false
    const colors = new Map<WordColor, Rgba>()
    const n = labels.length
    labels.forEach((l, i) => {
      let c = colors.get(l.color)
      if (!c) {
        c = readColor(...WORD_VARS[l.color])
        colors.set(l.color, c)
      }
      const dark = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.5
      const image = this.texts.get(l.text, l.font, l.bold, this.dpr, dark)
      const key = `${dark ? 'd' : 'l'}|${l.bold ? 'b' : 'n'}|${l.font}|${l.text}`
      let t = this.textMeshes.get(key)
      if (!t) {
        const mesh = new Mesh(
          this.plane,
          new MeshBasicMaterial({ map: image.texture, transparent: true, depthTest: false, depthWrite: false }),
        )
        mesh.frustumCulled = false
        mesh.scale.set(image.w, image.h, 1)
        this.screen.add(mesh)
        t = { mesh }
        this.textMeshes.set(key, t)
      }
      const { mesh } = t
      mesh.visible = true
      mesh.renderOrder = ORDER_TEXT + (n - i) // 強い言葉（先頭）を上に
      // 画面の画素に合わせる（文字がにじまないように）
      mesh.position.set(Math.round(l.sx * this.dpr) / this.dpr, -Math.round(l.sy * this.dpr) / this.dpr, 0)
      this.setColor(mesh.material, c, l.alpha)
    })
  }

  dispose() {
    this.setLines([])
    this.setGrowLine(null)
    this.clearTexts()
    this.dotLayer.dispose()
    this.tagLayer.dispose()
    this.plane.dispose()
    this.dotGeometry.dispose()
    this.tagGeometry.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
