// 小瓶の描画（Three.js）。React は知らない（描くだけ）。計算は vial.ts（純粋な関数）が作った描く部品（DrawList）を、三角形にして描く。
// 瓶の形は、stencil（切り抜き）で切る: 外形の中にだけガラスの帯を、内側の中にだけ液体と粒を描く。明かりの計算は使わない（2.5D の面の塗り分けは facets.ts）。
// 座標は画面の px で、y が下向き。three の y は上向きなので、符号を逆にして置く。
import {
  AlwaysStencilFunc,
  DoubleSide,
  EqualStencilFunc,
  KeepStencilOp,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  ReplaceStencilOp,
  Scene,
  WebGLRenderer,
} from 'three'
import type { Rgb } from '../attrColor'
import { RESTING, composeVial, placeDrawList, type DrawList, type VialColors, type VialPose, type VialScene, type VialTuning } from '../vial'
import type { Poly, Pt } from '../facets'
import { readColor } from './color'
import { geometryOf } from './polys'
import { whenSettled } from './thumbs'

type Size = { w: number; h: number }

/** 1つの瓶（置く場所と向きは、画面の px） */
export type VialDraw = { list: DrawList }
export type VialFrame = {
  size: Size
  pixelRatio: number
  vials: VialDraw[]
  extra?: Poly[] // 切り抜きなしで、最後に重ねる多角形（注ぎの流れなど）
}

/** 切り抜きを書く素材（色は書かない） */
const writeStencil = (ref: number) =>
  new MeshBasicMaterial({
    colorWrite: false,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    side: DoubleSide,
    stencilWrite: true,
    stencilRef: ref,
    stencilFunc: AlwaysStencilFunc,
    stencilZPass: ReplaceStencilOp,
  })

/** 切り抜き（ref と同じ所）の中にだけ描く素材 */
const insideStencil = (ref: number) =>
  new MeshBasicMaterial({
    vertexColors: true,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    side: DoubleSide,
    stencilWrite: true,
    stencilRef: ref,
    stencilFunc: EqualStencilFunc,
    stencilFail: KeepStencilOp,
    stencilZFail: KeepStencilOp,
    stencilZPass: KeepStencilOp,
  })

const plain = () => new MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true, side: DoubleSide })

export class VialView {
  private canvas: HTMLCanvasElement
  private renderer: WebGLRenderer
  private camera = new OrthographicCamera(0, 1, 0, -1, -1, 1)
  private size: Size = { w: 0, h: 0 }
  private pixelRatio = 0
  private outerWrite = writeStencil(1)
  private glassInside = insideStencil(1)
  private innerWrite = writeStencil(2)
  private contentsInside = insideStencil(2)
  private linesPlain = plain()

  /** WebGL が使えないときは、例外を投げる。preserveDrawingBuffer は、描いた絵を toDataURL で読むとき（renderVials）に true */
  constructor(canvas: HTMLCanvasElement, preserveDrawingBuffer = false) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, stencil: true, preserveDrawingBuffer })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.autoClear = false
  }

  private fit(size: Size, pixelRatio: number) {
    if (pixelRatio !== this.pixelRatio) {
      this.pixelRatio = pixelRatio
      this.renderer.setPixelRatio(pixelRatio)
      this.size = { w: 0, h: 0 }
    }
    if (size.w !== this.size.w || size.h !== this.size.h) {
      this.size = size
      this.renderer.setSize(size.w, size.h, false)
      this.canvas.style.width = `${size.w}px`
      this.canvas.style.height = `${size.h}px`
      this.camera.right = size.w
      this.camera.bottom = -size.h
      this.camera.updateProjectionMatrix()
    }
  }

  /** 瓶を全部描く（描く前に、前の絵は消す） */
  render(frame: VialFrame) {
    this.fit(frame.size, frame.pixelRatio)
    this.renderer.clear(true, true, true)
    for (const vial of frame.vials) this.drawOne(vial.list)
    if (frame.extra && frame.extra.length > 0) {
      const scene = new Scene()
      this.add(scene, frame.extra, this.linesPlain, 0)
      this.renderer.clearStencil()
      this.renderer.render(scene, this.camera)
      this.disposeScene(scene)
    }
  }

  private add(scene: Scene, polys: { pts: Pt[]; color?: Poly['color']; convex?: boolean }[], material: MeshBasicMaterial, order: number) {
    const g = geometryOf(polys)
    if (!g) return
    const mesh = new Mesh(g, material)
    mesh.renderOrder = order
    mesh.frustumCulled = false
    scene.add(mesh)
  }

  private disposeScene(scene: Scene) {
    for (const child of scene.children) (child as Mesh).geometry?.dispose()
  }

  /** 1つの瓶。外形の切り抜き → ガラスの帯 → 内側の切り抜き → 液体と粒 → 線・栓・飾り（切り抜きなし） */
  private drawOne(list: DrawList) {
    const scene = new Scene()
    this.add(scene, list.outer.map((pts) => ({ pts })), this.outerWrite, 0)
    this.add(scene, list.glass, this.glassInside, 1)
    this.add(scene, list.inner.map((pts) => ({ pts })), this.innerWrite, 2)
    this.add(scene, list.contents, this.contentsInside, 3)
    this.add(scene, list.lines, this.linesPlain, 4)
    this.renderer.clearStencil() // 前の瓶の切り抜きが、残らないように
    this.renderer.render(scene, this.camera)
    this.disposeScene(scene)
  }

  dispose() {
    for (const m of [this.outerWrite, this.glassInside, this.innerWrite, this.contentsInside, this.linesPlain]) m.dispose()
    this.renderer.dispose()
  }
}

// ---- 色と、1枚の絵にする ----

/** 描くときの色（CSS の変数から。画面モードの色の移り変わりの途中でも、いまの色） */
export function readVialColors(): VialColors {
  const rgb = (name: string, fallback: string): Rgb => {
    const c = readColor(name, fallback)
    return { r: c.r, g: c.g, b: c.b }
  }
  return { text: rgb('--text', '#d6cfcf'), red: rgb('--red', '#d8443a'), bg: rgb('--bg', '#0e0b0d') }
}

/** 瓶の絵の大きさ（幅 w px。高さは 1.5 倍） */
export const vialHeight = (w: number) => Math.round(w * 1.5)

/** 1つの瓶を、画面の px の描く部品にする（w は絵の幅。置き場所は (0, 0)）。gloss は lumen の照りの濃さ（省くと出さない） */
export function vialDrawList(scene: VialScene, pose: VialPose, colors: VialColors, tuning: Pick<VialTuning, 'blendSteps' | 'facetShade' | 'pieceScale'>, w: number, gloss = 0): DrawList {
  const px = w / 2
  return placeDrawList(composeVial(scene, pose, colors, tuning, px, gloss), { ox: 0, oy: 0, scale: px })
}

export type VialImageSpec = { scene: VialScene; w: number; pose?: VialPose }

/**
 * 瓶を、1枚ずつの画像（PNG の data URL）にする。画面に出さない canvas を1つだけ作って、順に描く
 * （1つずつ作ると、ブラウザの WebGL の上限（16個ほど）にかかるため。gl/thumbs.ts と同じ）。WebGL が使えないときは null。
 * gloss は lumen の照りの濃さ（省く・0 のときは、照りを出さない）
 */
export function renderVials(specs: VialImageSpec[], tuning: Pick<VialTuning, 'blendSteps' | 'facetShade' | 'pieceScale'>, pixelRatio: number, gloss = 0): string[] | null {
  if (specs.length === 0) return []
  const canvas = document.createElement('canvas')
  let view: VialView
  try {
    view = new VialView(canvas, true)
  } catch {
    return null
  }
  try {
    const colors = readVialColors()
    return specs.map((spec) => {
      const list = vialDrawList(spec.scene, spec.pose ?? RESTING, colors, tuning, spec.w, gloss)
      view.render({ size: { w: spec.w, h: vialHeight(spec.w) }, pixelRatio, vials: [{ list }] })
      return canvas.toDataURL('image/png')
    })
  } finally {
    view.dispose()
  }
}

export { whenSettled }
