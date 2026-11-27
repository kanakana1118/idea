// 016 小瓶の Three.js 描画。液体グラデーション層・回転/浮遊する 3D 内容物・瓶輪郭/栓/ガラス光沢・赤飾り・密閉演出を描く。
// 3 つの層（背面液体 → 奥行きありの 3D 内容物 → 前面輪郭と飾り）に分けて描き、重なりの破綻を防ぐ。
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
  MeshStandardMaterial,
  OrthographicCamera,
  SRGBColorSpace,
  Scene,
  Shape,
  ShapeGeometry,
  WebGLRenderer,
} from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Rgb } from '../attrColor'
import type { Size } from '../layout'
import {
  clipBand,
  flaskShape,
  innerSpanAt,
  layerColorAt,
  type Pt,
  type SealState,
  type VesselShape,
  type VialLayer,
  type VialScene,
} from '../vial'
import { readColor, type Rgba } from './color'
import { SolidGeometries } from './solids'

const ORDER_BACK_LIQUID = 10
const ORDER_MENISCUS = 20
const ORDER_FRONT_OUTLINE = 30
const ORDER_FRONT_HIGHLIGHT = 35
const ORDER_FRONT_ACCENT = 40

type SolidActor = {
  root: Group
  outer?: LineSegments
  word: string
  x: number
  y: number
  size: number
  isStart: boolean
  phase: number
}

export type VialRenderColors = {
  outline: Rgba
  text: Rgba
  red: Rgba
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => ({
  r: a.r + (b.r - a.r) * k,
  g: a.g + (b.g - a.g) * k,
  b: a.b + (b.b - a.b) * k,
})

function pointsToLineCoords(pts: Pt[], closed: boolean): number[] {
  if (pts.length < 2) return []
  const out: number[] = []
  const limit = closed ? pts.length : pts.length - 1
  for (let i = 0; i < limit; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    out.push(a.x, a.y, b.x, b.y)
  }
  return out
}

function makeLineSegments2(coords: number[], width: number, order: number): LineSegments2 {
  const pos = new Float32Array((coords.length / 4) * 6)
  for (let i = 0, o = 0; i < coords.length; i += 4, o += 6) {
    pos[o] = coords[i]
    pos[o + 1] = coords[i + 1]
    pos[o + 3] = coords[i + 2]
    pos[o + 4] = coords[i + 3]
  }
  const geo = new LineSegmentsGeometry()
  geo.setPositions(pos)
  const mat = new LineMaterial({
    linewidth: width,
    worldUnits: false,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new LineSegments2(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return mesh
}

function makeFillPoly(pts: Pt[], order: number): Mesh<ShapeGeometry, MeshBasicMaterial> {
  const s = new Shape()
  pts.forEach((p, i) => {
    if (i === 0) s.moveTo(p.x, p.y)
    else s.lineTo(p.x, p.y)
  })
  s.closePath()
  const mesh = new Mesh(
    new ShapeGeometry(s),
    new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: DoubleSide }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return mesh
}

/** 水平帯ごとに clipBand で切り出した液体グラデーションの Mesh を作る */
function buildLiquidMesh(
  shape: VesselShape,
  layers: VialLayer[],
  fillY: number,
  blur: number,
  opacity = 0.72,
): Mesh<BufferGeometry, MeshBasicMaterial> | null {
  const minY = shape.innerMinY
  const span = fillY - minY
  if (span <= 1e-4) return null

  const ysSet = new Set<number>()
  const steps = 36
  for (let i = 0; i <= steps; i++) ysSet.add(minY + (span * i) / steps)
  for (const l of layers) {
    ysSet.add(minY + span * l.from)
    ysSet.add(minY + span * l.to)
  }
  const ys = [...ysSet].sort((a, b) => a - b)

  const positions: number[] = []
  const colors: number[] = []
  const tmp = new Color()
  const colorAtY = (y: number) => {
    const c = layerColorAt(layers, (y - minY) / span, blur)
    tmp.setRGB(c.r, c.g, c.b, SRGBColorSpace)
    return [tmp.r, tmp.g, tmp.b] as const
  }

  for (let i = 0; i < ys.length - 1; i++) {
    const y0 = ys[i]
    const y1 = ys[i + 1]
    if (y1 - y0 < 1e-5) continue
    const poly = clipBand(shape.inner, y0, y1)
    if (poly.length < 3) continue
    const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length
    const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length
    const cc = colorAtY(cy)
    const vc = poly.map((p) => colorAtY(p.y))
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k]
      const b = poly[(k + 1) % poly.length]
      const ca = vc[k]
      const cb = vc[(k + 1) % poly.length]
      positions.push(cx, cy, 0, a.x, a.y, 0, b.x, b.y, 0)
      colors.push(cc[0], cc[1], cc[2], ca[0], ca[1], ca[2], cb[0], cb[1], cb[2])
    }
  }
  if (positions.length === 0) return null
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3))
  geo.setAttribute('color', new BufferAttribute(Float32Array.from(colors), 3))
  const mat = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  })
  const mesh = new Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = ORDER_BACK_LIQUID
  return mesh
}

function disposeGroupMeshes(group: Group) {
  group.traverse((obj) => {
    const anyObj = obj as { geometry?: BufferGeometry; material?: { dispose: () => void } | { dispose: () => void }[] }
    anyObj.geometry?.dispose()
    if (Array.isArray(anyObj.material)) anyObj.material.forEach((m) => m.dispose())
    else anyObj.material?.dispose()
  })
}

export class VialView {
  readonly canvas: HTMLCanvasElement
  private renderer: WebGLRenderer
  private backScene = new Scene()
  private solidScene = new Scene()
  private frontScene = new Scene()
  private cam = new OrthographicCamera(-0.6, 0.6, 0.8, -0.8, 0.1, 20)
  private solidsLib = new SolidGeometries()

  private sceneData: VialScene | null = null
  private backGroup = new Group()
  private solidActors: SolidActor[] = []
  private frontOutline: LineSegments2[] = []
  private frontHighlight: LineSegments2[] = []
  private frontCap: LineSegments2[] = []
  private frontAccentFills: Mesh<ShapeGeometry, MeshBasicMaterial>[] = []
  private frontAccentLines: LineSegments2[] = []
  private meniscus: LineSegments2 | null = null

  // 密閉演出用の要素
  private sealGroup = new Group()
  private flaskGroup = new Group()
  private flaskLines: LineSegments2[] = []
  private flaskLiquid: Mesh<BufferGeometry, MeshBasicMaterial> | null = null
  private streamLines: LineSegments2[] = []
  private lastLiquidFrac = -1

  private size: Size = { w: 0, h: 0 }
  private dpr = 0

  constructor(canvas: HTMLCanvasElement, preserveDrawingBuffer = false) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.autoClear = false
    this.cam.position.z = 6

    this.solidScene.add(new AmbientLight(0xffffff, 1.35))
    const key = new DirectionalLight(0xffffff, 2.2)
    key.position.set(1.8, 2.6, 3.4)
    const rim = new DirectionalLight(0xdbe8ff, 0.9)
    rim.position.set(-2.0, -1.2, 2.2)
    this.solidScene.add(key, rim)

    this.backScene.add(this.backGroup)
    this.frontScene.add(this.sealGroup)
    this.sealGroup.add(this.flaskGroup)
  }

  private clearScene() {
    for (const child of [...this.backGroup.children]) {
      this.backGroup.remove(child)
    }
    disposeGroupMeshes(this.backGroup)
    this.backGroup.clear()

    for (const a of this.solidActors) {
      this.solidScene.remove(a.root)
      a.root.traverse((obj) => {
        const anyObj = obj as { material?: { dispose: () => void } }
        anyObj.material?.dispose()
      })
    }
    this.solidActors = []

    const clearArr = (arr: { geometry: BufferGeometry; material: { dispose: () => void } }[], parent: Group | Scene) => {
      for (const m of arr) {
        parent.remove(m as unknown as Group)
        m.geometry.dispose()
        m.material.dispose()
      }
      arr.length = 0
    }
    clearArr(this.frontOutline, this.frontScene)
    clearArr(this.frontHighlight, this.frontScene)
    clearArr(this.frontCap, this.frontScene)
    clearArr(this.frontAccentFills, this.frontScene)
    clearArr(this.frontAccentLines, this.frontScene)
    if (this.meniscus) {
      this.frontScene.remove(this.meniscus)
      this.meniscus.geometry.dispose()
      this.meniscus.material.dispose()
      this.meniscus = null
    }
    this.clearSealExtras()
    this.lastLiquidFrac = -1
  }

  private clearSealExtras() {
    for (const m of this.flaskLines) {
      this.flaskGroup.remove(m)
      m.geometry.dispose()
      m.material.dispose()
    }
    this.flaskLines = []
    if (this.flaskLiquid) {
      this.flaskGroup.remove(this.flaskLiquid)
      this.flaskLiquid.geometry.dispose()
      this.flaskLiquid.material.dispose()
      this.flaskLiquid = null
    }
    for (const m of this.streamLines) {
      this.sealGroup.remove(m)
      m.geometry.dispose()
      m.material.dispose()
    }
    this.streamLines = []
    for (const c of [...this.flaskGroup.children]) this.flaskGroup.remove(c)
  }

  /** 小瓶データを差し替える */
  setScene(data: VialScene) {
    this.sceneData = data
    this.clearScene()

    const shape = data.shape
    const lineW = clamp((this.size.w || 180) / 85, 1.35, 2.7)

    // 液体（初期は満タン fillY）
    this.rebuildLiquid(data.fillY, 1)

    // 3D 内容物（ソリッドのジオメトリは SolidsLib がキャッシュ・共有するため dispose しない）
    for (const s of data.solids) {
      const geom = this.solidsLib.get(s.kind)
      const root = new Group()
      root.scale.setScalar(s.size)
      root.position.set(s.x, s.y, 0)

      const fillCol = new Color().setRGB(s.color.r, s.color.g, s.color.b, SRGBColorSpace)
      const edgeRgb = mixRgb(s.color, { r: 1, g: 1, b: 1 }, 0.45)
      const edgeCol = new Color().setRGB(edgeRgb.r, edgeRgb.g, edgeRgb.b, SRGBColorSpace)

      if (geom.fill) {
        const mesh = new Mesh(
          geom.fill,
          new MeshStandardMaterial({
            color: fillCol,
            emissive: fillCol,
            emissiveIntensity: 0.24,
            roughness: 0.28,
            metalness: 0.16,
            flatShading: true,
            transparent: true,
            opacity: 0.48,
            depthWrite: false,
            side: DoubleSide,
          }),
        )
        root.add(mesh)
      }
      root.add(
        new LineSegments(
          geom.edges,
          new LineBasicMaterial({ color: edgeCol, transparent: true, opacity: 0.92 }),
        ),
      )
      let outer: LineSegments | undefined
      if (geom.outerEdges) {
        outer = new LineSegments(
          geom.outerEdges,
          new LineBasicMaterial({ color: edgeCol, transparent: true, opacity: 0.85 }),
        )
        root.add(outer)
      }
      if (geom.core) {
        const coreCol = new Color().setRGB(
          mixRgb(s.color, { r: 1, g: 1, b: 1 }, 0.65).r,
          mixRgb(s.color, { r: 1, g: 1, b: 1 }, 0.65).g,
          mixRgb(s.color, { r: 1, g: 1, b: 1 }, 0.65).b,
          SRGBColorSpace,
        )
        root.add(
          new Mesh(geom.core, new MeshBasicMaterial({ color: coreCol, transparent: true, opacity: 0.78 })),
        )
      }

      this.solidScene.add(root)
      this.solidActors.push({ root, outer, word: s.word, x: s.x, y: s.y, size: s.size, isStart: s.isStart, phase: s.phase })
    }

    // 瓶の輪郭・光沢・栓・赤の飾り
    const outline = makeLineSegments2(pointsToLineCoords(shape.outline, true), lineW, ORDER_FRONT_OUTLINE)
    this.frontScene.add(outline)
    this.frontOutline.push(outline)

    for (const hl of shape.highlight) {
      const m = makeLineSegments2(pointsToLineCoords(hl, false), Math.max(1, lineW * 0.65), ORDER_FRONT_HIGHLIGHT)
      this.frontScene.add(m)
      this.frontHighlight.push(m)
    }

    const capOuter = makeLineSegments2(pointsToLineCoords(shape.cap, true), lineW, ORDER_FRONT_OUTLINE + 1)
    this.frontScene.add(capOuter)
    this.frontCap.push(capOuter)
    for (const cl of shape.capLines) {
      const m = makeLineSegments2(pointsToLineCoords(cl, false), Math.max(1, lineW * 0.7), ORDER_FRONT_OUTLINE + 2)
      this.frontScene.add(m)
      this.frontCap.push(m)
    }

    for (const poly of shape.accent.fills) {
      const m = makeFillPoly(poly, ORDER_FRONT_ACCENT)
      this.frontScene.add(m)
      this.frontAccentFills.push(m)
    }
    for (const ln of shape.accent.lines) {
      const m = makeLineSegments2(pointsToLineCoords(ln, false), Math.max(1.2, lineW * 0.85), ORDER_FRONT_ACCENT + 1)
      this.frontScene.add(m)
      this.frontAccentLines.push(m)
    }
  }

  private rebuildLiquid(fillY: number, opacityScale = 1) {
    const data = this.sceneData
    if (!data) return
    for (const child of [...this.backGroup.children]) {
      this.backGroup.remove(child)
    }
    disposeGroupMeshes(this.backGroup)
    this.backGroup.clear()
    if (this.meniscus) {
      this.frontScene.remove(this.meniscus)
      this.meniscus.geometry.dispose()
      this.meniscus.material.dispose()
      this.meniscus = null
    }
    const mesh = buildLiquidMesh(data.shape, data.layers, fillY, data.blur, 0.72 * opacityScale)
    if (mesh) {
      this.backGroup.add(mesh)
      const span = innerSpanAt(data.shape.inner, fillY)
      const lineW = clamp((this.size.w || 180) / 110, 1, 1.8)
      this.meniscus = makeLineSegments2([span.minX, fillY, span.maxX, fillY], lineW, ORDER_MENISCUS)
      this.frontScene.add(this.meniscus)
    }
  }

  private ensureSealObjects(data: VialScene) {
    if (this.flaskLines.length > 0) return
    const flask = flaskShape()
    const lineW = clamp((this.size.w || 320) / 110, 1.6, 2.8)
    const fLine = makeLineSegments2(pointsToLineCoords(flask.outline, true), lineW, ORDER_FRONT_OUTLINE)
    this.flaskGroup.add(fLine)
    this.flaskLines.push(fLine)
    for (const hl of flask.highlight) {
      const m = makeLineSegments2(pointsToLineCoords(hl, false), Math.max(1, lineW * 0.65), ORDER_FRONT_HIGHLIGHT)
      this.flaskGroup.add(m)
      this.flaskLines.push(m)
    }
    const fLiq = buildLiquidMesh(flask, data.layers, flask.innerMinY + (flask.innerMaxY - flask.innerMinY) * 0.65, data.blur, 0.65)
    if (fLiq) {
      this.flaskGroup.add(fLiq)
      this.flaskLiquid = fLiq
    }

    // 注ぐ流れ（小瓶の口へ入る細いグラデーション線）
    const n = Math.min(4, Math.max(1, data.layers.length))
    for (let i = 0; i < n; i++) {
      const ox = (i - (n - 1) / 2) * 0.022
      const s = makeLineSegments2([0.035 + ox, 1.16, ox * 0.6, data.shape.innerMinY + 0.05], 2.4, ORDER_MENISCUS)
      this.sealGroup.add(s)
      this.streamLines.push(s)
    }
  }

  private fit(size: Size) {
    const dpr = window.devicePixelRatio || 1
    if (dpr !== this.dpr) {
      this.dpr = dpr
      this.renderer.setPixelRatio(dpr)
      this.size = { w: 0, h: 0 }
    }
    if (size.w !== this.size.w || size.h !== this.size.h) {
      this.size = size
      this.renderer.setSize(size.w, size.h, false)
      this.canvas.style.width = `${size.w}px`
      this.canvas.style.height = `${size.h}px`
    }
  }

  private updateCamera(size: Size, bounds: VesselShape['bounds'], seal?: SealState) {
    const padX = seal ? 0.48 : 0.12
    const padBot = 0.08
    const padTop = seal ? 0.92 : 0.10
    const minX = bounds.minX - padX
    const maxX = bounds.maxX + padX
    const minY = bounds.minY - padBot
    const maxY = bounds.maxY + padTop
    const bw = maxX - minX
    const bh = maxY - minY
    const aspect = Math.max(1, size.w) / Math.max(1, size.h)
    const boxAspect = bw / bh
    let halfW: number
    let halfH: number
    if (aspect > boxAspect) {
      halfH = bh / 2
      halfW = halfH * aspect
    } else {
      halfW = bw / 2
      halfH = halfW / aspect
    }
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    Object.assign(this.cam, { left: cx - halfW, right: cx + halfW, top: cy + halfH, bottom: cy - halfH })
    this.cam.updateProjectionMatrix()
  }

  /** 1 フレーム描く。t は秒（静止画では 0） */
  render(size: Size, t: number, seal?: SealState, customColors?: VialRenderColors) {
    const data = this.sceneData
    if (!data) return
    this.fit(size)
    this.updateCamera(size, data.shape.bounds, seal)

    const outlineCol = customColors?.outline ?? readColor('--accent', '#d6cfcf')
    const textCol = customColors?.text ?? readColor('--text', '#ece6e6')
    const redCol = customColors?.red ?? readColor('--red', '#d8443a')
    const lineW = clamp(size.w / 85, 1.35, 2.7)

    // 液面の更新（演出中は liquidFrac に応じて変える）
    if (seal) {
      this.ensureSealObjects(data)
      this.sealGroup.visible = true
      if (Math.abs(seal.liquidFrac - this.lastLiquidFrac) > 0.01) {
        this.lastLiquidFrac = seal.liquidFrac
        const y = data.shape.innerMinY + (data.fillY - data.shape.innerMinY) * seal.liquidFrac
        this.rebuildLiquid(y, seal.liquidFrac > 0.02 ? 1 : 0)
      }
      // フラスコ傾き
      this.flaskGroup.position.set(0.45, 1.05, 0)
      this.flaskGroup.rotation.z = (72 * Math.PI * seal.flaskTilt) / 180
      this.flaskLines.forEach((m) => {
        m.material.color.setRGB(outlineCol.r, outlineCol.g, outlineCol.b, SRGBColorSpace)
        m.material.opacity = outlineCol.a * seal.flaskAlpha
        m.material.resolution.set(size.w, size.h)
        m.material.linewidth = lineW
      })
      if (this.flaskLiquid) {
        this.flaskLiquid.material.opacity = 0.65 * seal.flaskAlpha * (1 - seal.liquidFrac * 0.85)
      }
      // 注ぐ流れ
      this.streamLines.forEach((m, i) => {
        const layer = data.layers[i % data.layers.length]
        const c = layer.color
        m.visible = seal.streamAlpha > 0.01 && seal.streamReach > 0.01
        const topY = 1.16
        const botY = data.shape.innerMinY + (data.fillY - data.shape.innerMinY) * seal.liquidFrac
        const curBot = topY - (topY - botY) * seal.streamReach
        const ox = (i - (this.streamLines.length - 1) / 2) * 0.022
        m.geometry.setPositions([0.035 + ox, topY, 0, ox * 0.6, curBot, 0])
        m.material.color.setRGB(c.r, c.g, c.b, SRGBColorSpace)
        m.material.opacity = 0.85 * seal.streamAlpha
        m.material.resolution.set(size.w, size.h)
      })
    } else {
      this.sealGroup.visible = false
      if (this.lastLiquidFrac !== 1) {
        this.lastLiquidFrac = 1
        this.rebuildLiquid(data.fillY, 1)
      }
    }

    // 立体の位置と回転
    this.solidActors.forEach((a, i) => {
      let yTarget = a.y
      let visible = true
      if (seal) {
        const drop = seal.solidDrops[i] ?? 1
        if (drop <= 0.001) visible = false
        const startY = 0.96
        yTarget = startY + (a.y - startY) * drop
      }
      a.root.visible = visible
      const bob = Math.sin(t * 1.35 + a.phase) * data.float
      a.root.position.set(a.x, yTarget + bob, 0)
      a.root.rotation.y = a.phase + t * data.spin * (a.isStart ? 0.72 : 1.0)
      a.root.rotation.x = 0.22 + Math.sin(t * 0.75 + a.phase) * 0.14
      if (a.outer) {
        a.outer.rotation.y = -t * data.spin * 0.55
        a.outer.rotation.z = t * data.spin * 0.3
      }
    })

    // 輪郭・光沢・液面ハイライト
    for (const m of this.frontOutline) {
      m.material.color.setRGB(outlineCol.r, outlineCol.g, outlineCol.b, SRGBColorSpace)
      m.material.opacity = outlineCol.a
      m.material.linewidth = lineW
      m.material.resolution.set(size.w, size.h)
    }
    for (const m of this.frontHighlight) {
      m.material.color.setRGB(textCol.r, textCol.g, textCol.b, SRGBColorSpace)
      m.material.opacity = textCol.a * 0.28
      m.material.linewidth = Math.max(1, lineW * 0.65)
      m.material.resolution.set(size.w, size.h)
    }
    if (this.meniscus) {
      this.meniscus.material.color.setRGB(textCol.r, textCol.g, textCol.b, SRGBColorSpace)
      this.meniscus.material.opacity = textCol.a * 0.35
      this.meniscus.material.resolution.set(size.w, size.h)
    }

    // 栓
    const capOffsetY = seal ? (1 - seal.capDrop) * 0.48 : 0
    const capOpacity = seal ? (seal.capDrop > 0.02 ? outlineCol.a * Math.min(1, seal.capDrop * 2.5) : 0) : outlineCol.a
    for (const m of this.frontCap) {
      m.position.y = capOffsetY
      m.material.color.setRGB(outlineCol.r, outlineCol.g, outlineCol.b, SRGBColorSpace)
      m.material.opacity = capOpacity
      m.material.linewidth = lineW
      m.material.resolution.set(size.w, size.h)
    }

    // 赤の飾り
    const accentAlpha = seal ? seal.accentAlpha : 1
    for (const m of this.frontAccentFills) {
      m.visible = accentAlpha > 0.01
      m.material.color.setRGB(redCol.r, redCol.g, redCol.b, SRGBColorSpace)
      m.material.opacity = redCol.a * accentAlpha
    }
    for (const m of this.frontAccentLines) {
      m.visible = accentAlpha > 0.01
      m.material.color.setRGB(redCol.r, redCol.g, redCol.b, SRGBColorSpace)
      m.material.opacity = redCol.a * accentAlpha
      m.material.resolution.set(size.w, size.h)
    }

    this.renderer.clear()
    this.renderer.render(this.backScene, this.cam)
    this.renderer.clearDepth()
    this.renderer.render(this.solidScene, this.cam)
    this.renderer.render(this.frontScene, this.cam)
  }

  dispose() {
    this.clearScene()
    this.solidsLib.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

/** 複数の小瓶の静止画（PNG data URL）を、WebGL コンテキスト 1 つで順に描いて返す */
export function renderVials(items: { scene: VialScene; size: Size }[]): string[] | null {
  if (items.length === 0) return []
  const canvas = document.createElement('canvas')
  let view: VialView
  try {
    view = new VialView(canvas, true)
  } catch {
    return null
  }
  try {
    return items.map((item) => {
      view.setScene(item.scene)
      view.render(item.size, 0)
      return canvas.toDataURL('image/png')
    })
  } finally {
    view.dispose()
  }
}
