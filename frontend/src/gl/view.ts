// Three.js の描画の入れ物。React は知らない（描くだけ）。
// 2つの層を重ねて描く: 世界の層（線と金属の立体。カメラの拡大縮小・移動に従う）と、画面の層（文字と点。拡大率によらず同じ大きさ）。
// 画面の層は、いつも OrthographicCamera。世界の層は、三人称では真上から見る OrthographicCamera、一人称（Frame の view3）では
// PerspectiveCamera と霧（Fog）。座標は、世界も画面も y が下向き。three の y は上向きなので、符号を逆にして置く。
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  OrthographicCamera,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  Shape,
  ShapeGeometry,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { needsHalo, type AttrTuning, type Rgb } from '../attrColor'
import type { ParticleDraw } from '../effects'
import { fanFaces, mix, regularPolygon, splitFlames, toneColor, WHITE, type Poly, type Pt, type Tone } from '../facets'
import { pixelsPerUnit, type FirstView } from '../first'
import { SELL_FILL_PATH } from '../icons'
import { FILE_TUNING } from '../tuning'
import type { GlLook } from '../stage'
import { DOT_RADIUS, ETCH_RING, TAG_H, TAG_STRING, TAG_W, toScreen, wordSize, type Camera, type DotDraw, type LabelDraw, type Point, type Size, type TagDraw } from '../layout'
import { readColor, type Rgba } from './color'
import { disposeFillObject, makeFillObject, styleFillObject, type FillBatch, type FillObject } from './fills'
import { brightness, eraseBlend, horizonY, lightBlend } from './light'
import { disposeLineObject, makeLineObject, makeShadow, styleLineObject, type LightLine, type LineBatch, type LineColor, type LineObject } from './lines'
import { PolyLayer } from './polys'
import { MetalLayer, makeEnvironment, metalMaterial } from './metal'
import { TextImages } from './text'
import type { Solid } from '../wire'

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
  current: ['--current', '#ffffff'],
  gold: ['--yellow', '#f2c230'],
  goldglow: ['--yellow', '#f2c230'],
}
const DOT_VAR: [string, string] = ['--trail', '#5d6073']
const TAG_VAR: [string, string] = ['--fav', '#d9b97a']

// 描く順（大きいほど上）
const ORDER_LINES = 1
const ORDER_FLAT = 20000 // 平らな輪と道は、網の線・補助線の上
const ORDER_METAL = 21000 // 金属の立体
const ORDER_LIVE_METAL = 22000 // 毎コマ作る立体。ここまでが、炎より下
const ORDER_FILLS = 40000 // 辿った線の炎（塗りつぶし）は、止めた線の上
const ORDER_GROW = 50000 // 動いている線（ランタンで灯る線）は、立体・炎より上
const ORDER_AURA = 80000 // 光（light）の、現在地の光・地平線の光は、いちばん下
const ORDER_GLOW = 90000 // ピックした語のまわりの光は、点の下
const ORDER_EDGE = 95000 // 光（light）の文字の縁は、線・にじみ・まわりの光の上、点・文字の下
const ORDER_DOT_HALO = 99999 // 背景に沈む点の淡い輪
const ORDER_DOTS = 100000
const ORDER_PARTICLES = 120000 // 粒子は、点の上・荷札の下
const ORDER_FX = 130000 // 一人称のカテゴリの演出は、粒子の上・荷札の下
const ORDER_TAGS = 150000 // お気に入りの荷札は、点の上・文字の下（2.5D の明るい面・暗い面は、その上に重ねる）
const ORDER_TEXT = 200000

export type Frame = {
  size: Size
  camera: Camera // 世界の層のカメラ（線）。三人称。view3 があるときは使わない
  view3?: FirstView // 一人称の視点（省くと、camera の真上のカメラ）。あれば、世界の層を PerspectiveCamera と霧で描く
  labels: LabelDraw[] // 強い言葉が先。弱い言葉を先に描いて、強い言葉を上にする
  dots: DotDraw[]
  tags?: TagDraw[] // お気に入りの荷札（省くと無し）
  attr?: AttrTuning // 属性の色の数（省くと、輪郭光もまわりの光も無し）
  particles?: ParticleDraw[] // 粒子（省くと無し）
  fx?: Poly[] // 一人称のカテゴリの演出の多角形（画面の px。y は下向き。省くと無し。粒子の上・文字の下に描く。光のときは足し合わせ）
  fxGlows?: FxGlowItem[] // 光のときの、演出の後ろ・まわりのやわらかい光（多角形の下。足し合わせ。色に強さを掛けてある）
  fxRings?: FxGlowItem[] // 光のときの、演出の光の輪（もののりんごが落ちたところ。足し合わせ）
  fxFronts?: FxGlowItem[] // 光のときの、形の手前の光（時計の針の先の火花。多角形の上。足し合わせ）
  light?: LightFrame // 光（look.style が light）のときだけ使う（省くと、現在地の光も遠くの暗さもランタンも無し）
  lineFade?: number // 網の線（--line の線と、止めた平らな輪と道。辿った道は含まない）の濃さの倍率 0〜1（省くと 1。削るへ進む前の「蒸発」）
  metal?: { rough: number; shine: number } // 金属のざらつきと、映り込みの強さ（立体を置くときに渡す）
}

/** 演出の光の1つ。中心（画面の px）・大きさ・色（強さを掛けてある） */
export type FxGlowItem = { sx: number; sy: number; w: number; h: number; color: Rgb }

/** 光の、その場その場の値（つまみは look.lumen） */
export type LightFrame = {
  at: Point | null // 現在地の世界の座標（三人称の光源。遠い言葉・線を暗くする中心）。無ければ光も暗さも無し。一人称では使わない
  length: number // 線の長さ（遠さの目安）
  arrive: number // 現在地に着いてからの落ち着き具合（0＝着いた瞬間・1＝落ち着いた）
  lit: ReadonlySet<string> | null // ランタンで灯る言葉（当てた言葉と、線でつながる言葉）。それ以外の文字・点を沈める。無ければ沈めない
}

const ALPHA_STEPS = 20 // 点・荷札の濃さを、1/20 の刻みにそろえる（InstanceLayer）
const DOT_HALO_RADIUS = DOT_RADIUS * 2.4 // 背景に沈む点の淡い輪の半径（px）
const DOT_HALO_ALPHA = 0.6 // 輪の濃さ（輪郭光の濃さに掛ける）

// 光（light）の数
const LIGHT_DOT_SCALE = 0.7 // 点の半径（今の 0.7 倍）
const LIGHT_DOT_WHITE = 0.35 // 点の芯の色に混ぜる白
const LIGHT_BLEED_SIZE = 18 // 点のにじみの直径（px）
const LIGHT_BLEED_ALPHA = 0.55 // 点のにじみの強さ（× glow）
const LIGHT_AURA_SIZE = 520 // 現在地の光の直径（px）
const LIGHT_AURA_ALPHA = 0.1 // 現在地の光の強さ（× glow）
const LIGHT_ARRIVE_SIZE = 0.6 // 着いたとき、大きさが 1.6 倍から落ち着く
const LIGHT_ARRIVE_ALPHA = 1 // 着いたとき、強さが 2 倍から落ち着く
const LIGHT_HORIZON_W = 1.4 // 地平線の光の幅（画面の幅の倍）
const LIGHT_HORIZON_H = 160 // 地平線の光の高さ（px）
const LIGHT_HORIZON_ALPHA = 0.18 // 地平線の光の強さ（× horizon。初期値の 0.5 で「言われれば分かる」くらい）
const LIGHT_EDGE_ALPHA = 1 // 文字の縁の濃さ（いちばん内側。下の線を消す量）
const LIGHT_TEXT_MIN = 0.75 // 暗くした文字の濃さの下限（地の色との差を保つ。読めること。0.45 では、遠い言葉の地との比が 1.9:1 まで落ちた。0.75 で約 3.3:1。遠さは、主に線と点で見せる）
const LIGHT_DOT_MIN = 0.2 // 暗くした点の濃さの下限

// 線刻（etch）の数
const ETCH_RING_WIDTH = 1 // 外した語の輪の線の太さ（px）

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

const FIRST_LOOK: GlLook = { style: 'facet', shade: 0.25, tag: 'tag', lumen: FILE_TUNING.lumen } // setLook の前の見た目
const SYMBOL_SIZE = 14 // お気に入りの印（sell）の大きさ（px）
const SYMBOL_CENTER: Pt = [4, -12] // 印の中心の、言葉の右下の付け根からのずれ（px。three の y は上向き）

/** 正八角形（2.5D の点の形。上の辺が水平） */
const octagon = (r: number): Pt[] => regularPolygon(8, r, Math.PI / 8)

/** 外形を中心から扇形の面に分け、濃さが tone の面だけを三角形にする（tone を省くと全部）。three の座標（y は上向き）。面が無ければ null */
function fanGeometry(outline: Pt[], tone?: Tone): BufferGeometry | null {
  const faces = fanFaces(outline, [0, 0]).filter((f) => tone === undefined || f.tone === tone)
  if (faces.length === 0) return null
  const pos: number[] = []
  for (const f of faces) for (const p of f.pts) pos.push(p[0], -p[1], 0)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  return g
}

/** 荷札の札の半分（side が -1 なら左・1 なら右）。真ん中の穴は半円で欠く。2.5D で、左＝明るい面・右＝暗い面を重ねる */
function makeTagHalf(side: 1 | -1): BufferGeometry {
  const tx = 2
  const w = TAG_W / 2
  const top = -TAG_STRING
  const holeY = top - 3.4
  const half = new Shape()
  half.moveTo(tx, top)
  half.lineTo(tx + side * 2.5, top)
  half.lineTo(tx + side * w, top - 3.5)
  half.lineTo(tx + side * w, top - TAG_H)
  half.lineTo(tx, top - TAG_H)
  half.lineTo(tx, holeY - 1.1)
  for (let i = 1; i <= 8; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 8 // 穴の下から上へ、札の中心側とは反対向きの半円
    half.lineTo(tx + side * 1.1 * Math.cos(a), holeY + 1.1 * Math.sin(a))
  }
  half.closePath()
  return new ShapeGeometry(half)
}

/** お気に入りの印（sell の塗り）の絵。白（色は、描くときに付ける） */
function makeSymbolTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.scale(64 / 960, 64 / 960)
    ctx.translate(0, 960) // path は viewBox「0 -960 960 960」の座標
    ctx.fillStyle = '#fff'
    ctx.fill(new Path2D(SELL_FILL_PATH))
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 炎を、明るい面・暗い面の2つの塗りに分ける（2.5D） */
function facetFills(batches: FillBatch[]): FillBatch[] {
  return batches.flatMap((b) => {
    const { bright, dark } = splitFlames(b.tris, b.dim === 3 ? 3 : 2)
    return [
      { ...b, tris: bright, tone: 1 as Tone },
      { ...b, tris: dark, tone: -1 as Tone },
    ]
  })
}

/** 同じ形を、位置と濃さだけ変えて、たくさん描く層（画面の層）。濃さごとに1つの InstancedMesh */
class InstanceLayer {
  private meshes = new Map<number, InstancedMesh<BufferGeometry, MeshBasicMaterial>>()
  private capacity = new Map<number, number>()
  private matrix = new Matrix4()
  private color = new Color()

  private scene: Scene
  private geometry: BufferGeometry
  private order: number
  private map: CanvasTexture | null

  /** map は、貼る絵（省くと、色だけ。絵の形は、白い所が色になる） */
  constructor(scene: Scene, geometry: BufferGeometry, order: number, map: CanvasTexture | null = null) {
    this.scene = scene
    this.geometry = geometry
    this.order = order
    this.map = map
  }

  /**
   * items は、位置・濃さ・（あれば）大きさの倍率・（あれば）その1つだけの色。base は、色の無い item の色と、全体の濃さ（base.a）。
   * 濃さは 1/ALPHA_STEPS の刻みにそろえて、同じ濃さのものを1つの InstancedMesh にまとめる（一人称で、濃さがばらばらでも、数が増えすぎないように）
   */
  draw(items: { sx: number; sy: number; alpha: number; scale?: number; color?: Rgb | null }[], base: Rgba) {
    const byAlpha = new Map<number, typeof items>()
    for (const d of items) {
      const alpha = Math.round(d.alpha * ALPHA_STEPS) / ALPHA_STEPS
      if (alpha <= 0) continue
      const list = byAlpha.get(alpha)
      if (list) list.push(d)
      else byAlpha.set(alpha, [d])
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
          new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, map: this.map }),
          capacity,
        )
        mesh.frustumCulled = false
        mesh.renderOrder = this.order
        this.scene.add(mesh)
        this.meshes.set(alpha, mesh)
        this.capacity.set(alpha, capacity)
      }
      list.forEach((d, i) => {
        const c = d.color ?? base
        const k = d.scale ?? 1
        mesh.setMatrixAt(i, this.matrix.makeScale(k, k, 1).setPosition(d.sx, -d.sy, 0))
        mesh.setColorAt(i, this.color.setRGB(c.r, c.g, c.b, SRGBColorSpace)) // 色は1つずつ（素材の色は白のまま）
      })
      mesh.count = list.length
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.material.opacity = base.a * alpha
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

type GlowVariant = 'soft' | 'steps' | 'diamond' | 'aura' | 'ring'
/** 重ね方。normal＝普通に重ねる・add＝足し合わせ（粒子。色に濃さを掛けておく）・light＝光の足し合わせ（キャンバスの透明度を変えない。gl/light.ts） */
type GlowBlend = 'normal' | 'add' | 'light'

/** 素材の重ね方を決める */
function applyBlend(m: MeshBasicMaterial, blend: GlowBlend) {
  if (blend === 'light') lightBlend(m)
  else m.blending = blend === 'add' ? AdditiveBlending : NormalBlending
}

/** 属性の色の、やわらかいまわりの光（中心が濃く、外へ薄くなる丸い絵を、1つずつ色と大きさを変えて重ねる）。画面の層 */
class GlowLayer {
  private mesh: InstancedMesh<PlaneGeometry, MeshBasicMaterial> | null = null
  private capacity = 0
  private texture: CanvasTexture | null = null
  private plane = new PlaneGeometry(1, 1)
  private matrix = new Matrix4()
  private color = new Color()

  private scene: Scene
  private order: number
  private blend: GlowBlend
  private variant: GlowVariant = 'soft'

  /** blend が add なら、背景に足し合わせて描く（粒子。色に濃さを掛けておく）。normal は、普通に重ねる（まわりの光） */
  constructor(scene: Scene, order = ORDER_GLOW, blend: GlowBlend = 'normal') {
    this.scene = scene
    this.order = order
    this.blend = blend
  }

  /** 重ね方を替える（変わったときだけ） */
  setBlend(blend: GlowBlend) {
    if (blend === this.blend) return
    this.blend = blend
    if (this.mesh) applyBlend(this.mesh.material, blend)
  }

  /** 絵の種類を替える（soft＝今の、やわらかい丸。steps＝入れ子の八角形の段。diamond＝菱形を明るい面・暗い面の2つに分けた形） */
  setVariant(variant: GlowVariant) {
    if (variant === this.variant) return
    this.variant = variant
    if (!this.texture) return
    this.texture.dispose()
    this.texture = this.makeTexture()
    if (this.mesh) {
      this.mesh.material.map = this.texture
      this.mesh.material.needsUpdate = true
    }
  }

  private makeTexture(): CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')
    if (ctx) {
      if (this.variant === 'soft') {
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
        g.addColorStop(0, 'rgba(255, 255, 255, 1)')
        g.addColorStop(0.4, 'rgba(255, 255, 255, 0.45)')
        g.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 64, 64)
      } else if (this.variant === 'aura') {
        // 光の源: 中心から外へ、なめらかに消える（縁が見えない）
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
        g.addColorStop(0, 'rgba(255, 255, 255, 1)')
        g.addColorStop(0.2, 'rgba(255, 255, 255, 0.62)')
        g.addColorStop(0.4, 'rgba(255, 255, 255, 0.3)')
        g.addColorStop(0.6, 'rgba(255, 255, 255, 0.12)')
        g.addColorStop(0.8, 'rgba(255, 255, 255, 0.03)')
        g.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 64, 64)
      } else if (this.variant === 'ring') {
        // 輪: 外の縁（半径の 0.78 あたり）がいちばん明るく、内へも外へも薄れる
        const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
        g.addColorStop(0, 'rgba(255, 255, 255, 0)')
        g.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)')
        g.addColorStop(0.7, 'rgba(255, 255, 255, 0.6)')
        g.addColorStop(0.8, 'rgba(255, 255, 255, 0.9)')
        g.addColorStop(0.9, 'rgba(255, 255, 255, 0.3)')
        g.addColorStop(1, 'rgba(255, 255, 255, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 64, 64)
      } else if (this.variant === 'steps') {
        // 外から内へ、八角形を重ねる。濃さは、外 0.25・中 0.55・内 1（段で変える。滑らかにはしない）
        const octagon = (r: number) => {
          ctx.beginPath()
          for (let i = 0; i < 8; i++) {
            const a = Math.PI / 8 + (i * Math.PI) / 4
            const x = 32 + r * Math.cos(a)
            const y = 32 + r * Math.sin(a)
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.closePath()
          ctx.fill()
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)'
        octagon(31)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)' // 重ねて 0.55
        octagon(21)
        ctx.fillStyle = 'rgba(255, 255, 255, 1)'
        octagon(11)
      } else {
        // 菱形。光の側（左上）の面は白、反対側（右下）の面は灰（色に掛けるので、暗い面になる）
        ctx.fillStyle = 'rgb(255, 255, 255)'
        ctx.beginPath()
        ctx.moveTo(32, 2)
        ctx.lineTo(2, 32)
        ctx.lineTo(32, 62)
        ctx.lineTo(32, 2)
        ctx.fill()
        ctx.beginPath()
        ctx.moveTo(32, 2)
        ctx.lineTo(62, 32)
        ctx.lineTo(32, 62)
        ctx.lineTo(32, 2)
        ctx.fillStyle = 'rgb(150, 150, 150)'
        ctx.fill()
      }
    }
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return texture
  }

  /** items は、中心（画面の px）・大きさ・色。alpha は全体の濃さ */
  draw(items: { sx: number; sy: number; w: number; h: number; color: Rgb }[], alpha: number) {
    if (items.length === 0) {
      if (this.mesh) this.mesh.count = 0
      return
    }
    if (!this.mesh || this.capacity < items.length) {
      if (this.mesh) {
        this.scene.remove(this.mesh)
        this.mesh.material.dispose()
        this.mesh.dispose()
      }
      this.texture ??= this.makeTexture()
      this.capacity = Math.max(64, items.length * 2)
      this.mesh = new InstancedMesh(
        this.plane,
        new MeshBasicMaterial({
          map: this.texture,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
        this.capacity,
      )
      applyBlend(this.mesh.material, this.blend)
      this.mesh.frustumCulled = false
      this.mesh.renderOrder = this.order
      this.scene.add(this.mesh)
    }
    const mesh = this.mesh
    items.forEach((d, i) => {
      mesh.setMatrixAt(i, this.matrix.makeScale(d.w, d.h, 1).setPosition(d.sx, -d.sy, 0))
      mesh.setColorAt(i, this.color.setRGB(d.color.r, d.color.g, d.color.b, SRGBColorSpace))
    })
    mesh.count = items.length
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.material.opacity = alpha
  }

  dispose() {
    if (this.mesh) {
      this.mesh.material.dispose()
      this.mesh.dispose()
      this.mesh = null
    }
    this.texture?.dispose()
    this.texture = null
    this.plane.dispose()
  }
}

/** 金のしずくの芯の色: --yellow に --text を 15% 混ぜる（紙の地で沈まないように少し濃く） */
function goldColor(): Rgba {
  const y = readColor(...LINE_VARS.gold)
  const t = readColor(...WORD_VARS.text)
  const k = 0.15
  return { r: y.r * (1 - k) + t.r * k, g: y.g * (1 - k) + t.g * k, b: y.b * (1 - k) + t.b * k, a: y.a }
}

/** 線刻の文字の書体: CSS の --font-display（lumen の明朝体）。読めなければ serif */
function readDisplayFont(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim()
  return v || 'serif'
}

type TextMesh = { mesh: Mesh<PlaneGeometry, MeshBasicMaterial> }

export class GlView {
  readonly canvas: HTMLCanvasElement
  private renderer: WebGLRenderer
  private world = new Scene()
  private screen = new Scene()
  private worldCam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
  private perspCam = new PerspectiveCamera(60, 1, 1, 1000) // 一人称の世界のカメラ
  private fog = new Fog(0x000000, 1, 2) // 一人称の霧（色は背景）
  private screenCam = new OrthographicCamera(0, 1, 0, -1, 0.1, 100)
  private lines: LineObject[] = []
  private batches: LineBatch[] | null = null
  private fills: FillObject[] = [] // 止めた炎（塗りつぶし）
  private fillSource: FillBatch[] | null = null // 置かれた炎（2.5D に分ける前）
  private look: GlLook = FIRST_LOOK // 見た目（描き方・明暗の差・お気に入りの印・lumen の数）。setLook で替える
  private liveFills: FillObject[] = [] // 動いている炎。毎回作り直す
  private live: LineObject[] = [] // 動いている線（ランタンで灯る線）。毎回作り直す
  // 金属の立体（023）: 平らな分（止めた）・金属（止めた）・毎コマの分。映り込みの絵は、立体が初めて渡されたときに作る
  private flatMaterial = metalMaterial(false)
  private solidMaterial = metalMaterial(true)
  private liveMaterial = metalMaterial(true)
  private flatLayer = new MetalLayer(this.world, this.flatMaterial, ORDER_FLAT)
  private solidLayer = new MetalLayer(this.world, this.solidMaterial, ORDER_METAL)
  private liveLayer = new MetalLayer(this.world, this.liveMaterial, ORDER_LIVE_METAL)
  private wireSource: { solid: Solid; flat: Solid } | null = null // 置かれた止めた立体
  private environment: WebGLRenderTarget | null = null
  private texts = new TextImages()
  private textMeshes = new Map<string, TextMesh>()
  private plane = new PlaneGeometry(1, 1)
  private tagGeometry = makeTagGeometry()
  private glowLayer = new GlowLayer(this.screen) // 光のときは、足し合わせ（にじみも、ここ）
  private particleLayer = new GlowLayer(this.screen, ORDER_PARTICLES, 'add')
  private auraLayer = new GlowLayer(this.screen, ORDER_AURA, 'light') // 光: 現在地の光・地平線の光
  private fxLayer = new PolyLayer(this.screen, ORDER_FX)
  private fxGlowLayer = new GlowLayer(this.screen, ORDER_FX - 2, 'light') // 光: 演出の後ろ・まわりのやわらかい光
  private fxRingLayer = new GlowLayer(this.screen, ORDER_FX - 1, 'light') // 光: 演出の光の輪
  private fxFrontLayer = new GlowLayer(this.screen, ORDER_FX + 1, 'light') // 光: 形の手前の光（針の先の火花）
  private lightDotGeometry = new CircleGeometry(DOT_RADIUS * LIGHT_DOT_SCALE, 16) // 光の粒の芯
  private lightDotLayer = new InstanceLayer(this.screen, this.lightDotGeometry, ORDER_DOTS)
  private etchRingGeometry = new RingGeometry(ETCH_RING - ETCH_RING_WIDTH / 2, ETCH_RING + ETCH_RING_WIDTH / 2, 24) // 線刻: 外した語の中抜きの輪
  private etchRingLayer = new InstanceLayer(this.screen, this.etchRingGeometry, ORDER_DOTS)
  private displayFont: string | null = null // 線刻の文字の書体（CSS の --font-display）。描くたびに読み直す
  private tagLayer = new InstanceLayer(this.screen, this.tagGeometry, ORDER_TAGS)
  // 2.5D: 点は3段の面（八角形を扇形に分ける）・点の輪は八角形・荷札は左右の面を重ねる・お気に入りの印（sell）は絵
  private dotTones = ([1, 0, -1] as Tone[]).flatMap((tone) => {
    const geometry = fanGeometry(octagon(DOT_RADIUS), tone)
    return geometry ? [{ tone, geometry, layer: new InstanceLayer(this.screen, geometry, ORDER_DOTS) }] : []
  })
  private dotHaloOctGeometry = fanGeometry(octagon(DOT_HALO_RADIUS)) ?? new BufferGeometry()
  private dotHaloOctLayer = new InstanceLayer(this.screen, this.dotHaloOctGeometry, ORDER_DOT_HALO)
  private tagBrightGeometry = makeTagHalf(-1)
  private tagDarkGeometry = makeTagHalf(1)
  private tagBrightLayer = new InstanceLayer(this.screen, this.tagBrightGeometry, ORDER_TAGS + 1)
  private tagDarkLayer = new InstanceLayer(this.screen, this.tagDarkGeometry, ORDER_TAGS + 1)
  private symbolTexture = makeSymbolTexture()
  private symbolGeometry = new PlaneGeometry(SYMBOL_SIZE, SYMBOL_SIZE).translate(SYMBOL_CENTER[0], SYMBOL_CENTER[1], 0)
  private symbolLayer = new InstanceLayer(this.screen, this.symbolGeometry, ORDER_TAGS, this.symbolTexture)
  private size: Size = { w: 0, h: 0 }
  private dpr = 0

  /** WebGL が使えないときは、例外を投げる。preserveDrawingBuffer は、描いた絵を toDataURL で読むとき（gl/thumbs.ts）に true */
  constructor(canvas: HTMLCanvasElement, preserveDrawingBuffer = false) {
    this.canvas = canvas
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, stencil: true, preserveDrawingBuffer }) // stencil は、光の折れ線のつなぎ目を1回だけ描くため（gl/lines.ts）
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.autoClear = false
    // 世界の層は、立体が手前・奥で切れないよう、z の見える範囲を広く取る（真上からなので、絵は変わらない）
    this.worldCam.position.z = 1000
    this.worldCam.near = 1
    this.worldCam.far = 2000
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
        const o = makeLineObject(b, ORDER_LINES + i, this.look.style === 'light')
        this.world.add(o.mesh)
        return o
      })
  }

  /** 見た目を決める（描き方・明暗の差・お気に入りの印・lumen の数）。描く前に、毎回渡してよい（変わったときだけ作り直す）。light は探索の網の光。etch は線刻（削る画面）。点は中抜きの輪・文字は明朝体 */
  setLook(look: GlLook) {
    const restyled = look.style !== this.look.style
    const relit = (look.style === 'light') !== (this.look.style === 'light')
    this.look = look
    if (restyled && this.fillSource) {
      const source = this.fillSource
      this.fillSource = null
      this.setFills(source) // 炎の分け方・重ね方が変わるので、作り直す
    }
    if (relit && this.batches) {
      const source = this.batches
      this.batches = null
      this.setLines(source) // 光の線は、足し合わせ・頂点ごとの色なので、作り直す
    }
  }

  /** 炎（塗りつぶし）を置き換える（前のは捨てる）。同じ配列（同じ入れ物）なら、何もしない */
  setFills(batches: FillBatch[]) {
    if (batches === this.fillSource) return
    this.fillSource = batches
    for (const o of this.fills) {
      this.world.remove(o.mesh)
      disposeFillObject(o)
    }
    this.fills = (this.look.style === 'facet' ? facetFills(batches) : batches)
      .filter((b) => b.tris.length > 0)
      .map((b, i) => {
        const o = makeFillObject(b, ORDER_FILLS + i)
        if (this.look.style === 'light') lightBlend(o.mesh.material)
        this.world.add(o.mesh)
        return o
      })
  }

  /** 動いている炎を置き換える（前のは捨てる）。空なら、無しにする */
  setLiveFills(batches: FillBatch[]) {
    for (const o of this.liveFills) {
      this.world.remove(o.mesh)
      disposeFillObject(o)
    }
    this.liveFills = (this.look.style === 'facet' ? facetFills(batches) : batches)
      .filter((b) => b.tris.length > 0)
      .map((b, i) => {
        const o = makeFillObject(b, ORDER_GROW - 1 - i)
        if (this.look.style === 'light') lightBlend(o.mesh.material)
        this.world.add(o.mesh)
        return o
      })
  }

  /** 動いている線を置き換える（前のは捨てる）。空なら、無しにする */
  setLiveLines(batches: LineBatch[]) {
    for (const o of this.live) {
      this.world.remove(o.mesh)
      disposeLineObject(o)
    }
    this.live = batches
      .filter((b) => b.coords.length > 0)
      .map((b, i) => {
        const o = makeLineObject(b, ORDER_GROW + i, this.look.style === 'light')
        this.world.add(o.mesh)
        return o
      })
  }

  /** 止めた立体を置き換える（null は無し）。同じ入れ物なら、何もしない。solid は金属・flat は平らな輪と道（濃さは lineFade が掛かる） */
  setWire(wire: { solid: Solid; flat: Solid } | null) {
    if (wire === this.wireSource) return
    this.wireSource = wire
    if (wire && (wire.solid.pos.length > 0 || wire.flat.pos.length > 0)) this.ensureEnvironment()
    this.solidLayer.set(wire?.solid ?? null)
    this.flatLayer.set(wire?.flat ?? null)
  }

  /** 毎コマ作る立体を置き換える（null は無し） */
  setLiveWire(solid: Solid | null) {
    if (solid && solid.pos.length > 0) this.ensureEnvironment()
    this.liveLayer.set(solid)
  }

  /** 金属の映り込みの絵を、まだ無ければ作る（立体を描かない棚・小瓶の絵では作らない） */
  private ensureEnvironment() {
    if (this.environment) return
    this.environment = makeEnvironment(this.renderer)
    for (const m of [this.flatMaterial, this.solidMaterial, this.liveMaterial]) {
      m.envMap = this.environment.texture
      m.needsUpdate = true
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
    const { size, camera, labels, dots, view3 } = frame
    this.fit(size)
    const bg = readColor('--bg', '#0b0d14')
    if (view3) {
      // 一人称: 世界のカメラは、目の位置から前を見る PerspectiveCamera（向きの上は view3.u）。遠くは霧で背景の色へ消す
      const cam = this.perspCam
      cam.fov = view3.fovDeg
      cam.aspect = size.w / Math.max(1, size.h)
      cam.near = view3.near
      cam.far = view3.far
      cam.position.set(...view3.eye)
      cam.up.set(...view3.u)
      cam.lookAt(view3.eye[0] + view3.f[0], view3.eye[1] + view3.f[1], view3.eye[2] + view3.f[2])
      cam.updateProjectionMatrix()
      if (this.look.style === 'light') this.fog.color.setRGB(0, 0, 0, SRGBColorSpace) // 足し合わせの光は、遠くを黒（＝何も足さない）へ消す
      else this.fog.color.setRGB(bg.r, bg.g, bg.b, SRGBColorSpace)
      this.fog.near = view3.fogNear
      this.fog.far = view3.fogFar
      this.world.fog = this.fog
    } else {
      // 世界のカメラ: 見える範囲を、カメラの中心と拡大率から決める
      const hw = size.w / 2 / camera.scale
      const hh = size.h / 2 / camera.scale
      Object.assign(this.worldCam, { left: -hw, right: hw, top: hh, bottom: -hh })
      this.worldCam.position.x = camera.cx
      this.worldCam.position.y = -camera.cy
      this.worldCam.updateProjectionMatrix()
      this.world.fog = null
    }
    const worldScale = view3 ? pixelsPerUnit(view3) : camera.scale // 世界の座標 1 あたりの画面の px（現在地の奥行きで）

    const facet = this.look.style === 'facet'
    const light = this.look.style === 'light'
    const etch = this.look.style === 'etch'
    const lm = this.look.lumen
    const lf = frame.light
    const shade = this.look.shade
    // 光: 現在地（三人称）から遠い言葉・線を暗くする。center は現在地の画面の位置（無ければ暗くしない）
    const center = light && !view3 && lf?.at ? toScreen(lf.at, camera, size) : null
    const fall = center && lm.falloff > 0 ? lm.falloff : 0
    const lanternSet = light && !view3 && lm.lantern > 0 ? (lf?.lit ?? null) : null
    /** 光の明るさ（遠くを暗く・ランタンで沈める）。三人称の画面の位置と、言葉から */
    const dimOf = (sx: number, sy: number, text?: string): number => {
      let f = 1
      if (center && fall > 0) f *= brightness(Math.hypot(sx - center.x, sy - center.y) / camera.scale, lf?.length ?? 1, fall)
      if (lanternSet && text !== undefined && !lanternSet.has(text)) f *= 1 - lm.lantern
      return f
    }
    const fade = Math.min(1, Math.max(0, frame.lineFade ?? 1))
    const lightLine: LightLine | null = light
      ? { glow: lm.glow, dim: fall > 0 && lf?.at ? { x: lf.at.x, y: lf.at.y, length: lf.length, falloff: fall } : null }
      : null
    for (const o of [...this.lines, ...this.live]) {
      if (facet && !o.shadow) {
        o.shadow = makeShadow(o, o.mesh.renderOrder - 0.5) // 影の線は、本体の線のすぐ下
        this.world.add(o.shadow)
      }
      styleLineObject(o, o.batch.color === 'gold' ? goldColor() : readColor(...LINE_VARS[o.batch.color]), size, facet ? shade : null, worldScale, lightLine)
      if (fade < 1 && o.batch.color === 'line') {
        o.mesh.material.opacity *= fade // 網の線だけ、薄くする（辿った線・金の線は、そのまま）
        if (o.halo) o.halo.material.opacity *= fade
      }
    }
    if (frame.metal) {
      for (const m of [this.flatMaterial, this.solidMaterial, this.liveMaterial]) {
        m.roughness = frame.metal.rough
        m.envMapIntensity = frame.metal.shine
      }
    }
    this.flatMaterial.opacity = fade // 蒸発は、平らな輪と道だけ薄くする
    const fillColor = readColor(...LINE_VARS.accent)
    for (const o of [...this.fills, ...this.liveFills]) styleFillObject(o, fillColor, shade)
    const attr = frame.attr
    const sinks = (c: Rgb | null | undefined): c is Rgb => !!c && !!attr && attr.haloAlpha > 0 && needsHalo(c, bg, attr.haloContrast)
    const dotColor = readColor(...DOT_VAR)
    // 線刻: 点の代わりに、中抜きの小さな輪
    this.etchRingLayer.draw(etch ? dots.map((d) => ({ sx: d.sx, sy: d.sy, alpha: d.alpha, scale: d.scale, color: d.tint })) : [], dotColor)
    // 2.5D の点: 八角形を扇形に分けた面を、明るい・中・暗いの3段の濃さで塗る（光の点は、下の lightDotLayer）
    for (const t of this.dotTones) {
      t.layer.draw(
        facet ? dots.map((d) => ({ sx: d.sx, sy: d.sy, alpha: d.alpha, scale: d.scale, color: toneColor(d.tint ?? dotColor, t.tone, shade) })) : [],
        dotColor,
      )
    }
    // 2.5D: 背景に沈む色の点には、淡い八角形の輪を下に敷く
    const haloBase = readColor(...WORD_VARS.text)
    const haloColor = { ...haloBase, a: haloBase.a * (attr?.haloAlpha ?? 0) * DOT_HALO_ALPHA }
    const sinking = dots.filter((d) => sinks(d.tint))
    this.dotHaloOctLayer.draw(facet ? sinking : [], haloColor)
    // お気に入りの印: 荷札（2.5D は左＝明るい面・右＝暗い面を重ねる）か、sell
    const tagColor = readColor(...TAG_VAR)
    const tags = frame.tags ?? []
    const symbol = this.look.tag === 'symbol'
    this.tagLayer.draw(symbol ? [] : tags, tagColor)
    this.symbolLayer.draw(symbol ? tags : [], tagColor)
    const lit = toneColor(tagColor, 1, shade)
    const shaded = toneColor(tagColor, -1, shade)
    this.tagBrightLayer.draw(facet && !symbol ? tags : [], { ...lit, a: tagColor.a })
    this.tagDarkLayer.draw(facet && !symbol ? tags : [], { ...shaded, a: tagColor.a })
    // 光: 言葉の濃さに、遠さ・ランタンの明るさを掛ける（文字・点は、読めるように下限つき）。元の配列は変えない
    const shownLabels = light ? labels.map((l) => ({ ...l, alpha: l.alpha * Math.max(LIGHT_TEXT_MIN, dimOf(l.sx, l.sy, l.text)) })) : labels
    const shownDots = light ? dots.map((d) => ({ ...d, alpha: d.alpha * Math.max(LIGHT_DOT_MIN, dimOf(d.sx, d.sy, d.text)) })) : dots
    // 光: 文字の縁（下の線・にじみを消して、地を見せる）。濃さは、暗くする前の言葉の濃さ（遠さ・ランタンでは落とさない。一人称の地平線のフェードには従う）
    this.displayFont = etch ? readDisplayFont() : null
    this.drawLabels(shownLabels, attr, sinks, light ? labels.map((l) => l.alpha * LIGHT_EDGE_ALPHA) : null)
    // ピックした語（文字・点）のまわりの光
    const glows: { sx: number; sy: number; w: number; h: number; color: Rgb }[] = []
    if (light) {
      // 光の粒: 白い芯（小さい丸）と、属性の色のにじみ（足し合わせ。色に強さを掛けておく）
      const word = readColor(...WORD_VARS.word)
      const whiten = (c: Rgb): Rgb => mix(c, WHITE, LIGHT_DOT_WHITE)
      const base = { ...word, ...whiten(word) }
      this.lightDotLayer.draw(
        shownDots.map((d) => ({ sx: d.sx, sy: d.sy, alpha: d.alpha, scale: d.scale, color: d.tint ? whiten(d.tint) : base })),
        base,
      )
      const bleed = LIGHT_BLEED_ALPHA * lm.glow
      if (bleed > 0) {
        for (const d of shownDots) {
          const c = d.tint ?? word
          const g = bleed * d.alpha
          const k = (d.scale ?? 1) * LIGHT_BLEED_SIZE
          glows.push({ sx: d.sx, sy: d.sy, w: k, h: k, color: { r: c.r * g, g: c.g * g, b: c.b * g } })
        }
      }
      // ピックした語のまわりの光（やわらかい形。足し合わせ）
      if (attr && attr.glowRadius > 0) {
        const r = attr.glowRadius
        const put = (c: Rgb, sx: number, sy: number, w: number, h: number, alpha: number) => {
          const g = attr.glowAlpha * alpha
          glows.push({ sx, sy, w, h, color: { r: c.r * g, g: c.g * g, b: c.b * g } })
        }
        for (const l of shownLabels) {
          if (!l.glow) continue
          const box = wordSize(l.text, l.font, l.spacing)
          const k = l.scale ?? 1
          put(l.glow, l.sx, l.sy, (box.w + r * 2) * k, (box.h + r * 2) * k, l.alpha)
        }
        for (const d of shownDots) {
          if (!d.glow) continue
          const k = d.scale ?? 1
          put(d.glow, d.sx, d.sy, r * 2 * k, r * 2 * k, d.alpha)
        }
      }
    } else if (attr && attr.glowRadius > 0) {
      const r = attr.glowRadius
      for (const l of labels) {
        if (!l.glow) continue
        const box = wordSize(l.text, l.font, l.spacing)
        const k = l.scale ?? 1
        glows.push({ sx: l.sx, sy: l.sy, w: (box.w + r * 2) * k, h: (box.h + r * 2) * k, color: l.glow })
      }
      for (const d of dots) {
        if (!d.glow) continue
        const k = d.scale ?? 1
        glows.push({ sx: d.sx, sy: d.sy, w: r * 2 * k, h: r * 2 * k, color: d.glow })
      }
    }
    if (!light) this.lightDotLayer.draw([], dotColor)
    this.glowLayer.setBlend(light ? 'light' : 'normal')
    this.glowLayer.setVariant(facet ? 'steps' : 'soft')
    this.glowLayer.draw(glows, light ? 1 : (attr?.glowAlpha ?? 0))
    // 光: 現在地の光（三人称）と、地平線の光（一人称）。--current に強さを掛けた色
    const auras: { sx: number; sy: number; w: number; h: number; color: Rgb }[] = []
    if (light) {
      const cc = readColor(...WORD_VARS.current)
      const tint = (g: number): Rgb => ({ r: cc.r * g, g: cc.g * g, b: cc.b * g })
      if (center && lm.glow > 0) {
        const e = lf?.arrive ?? 1
        const s = LIGHT_AURA_SIZE * (1 + LIGHT_ARRIVE_SIZE * (1 - e))
        auras.push({ sx: center.x, sy: center.y, w: s, h: s, color: tint(LIGHT_AURA_ALPHA * lm.glow * (1 + LIGHT_ARRIVE_ALPHA * (1 - e))) })
      }
      const hy = view3 && lm.horizon > 0 ? horizonY(view3) : null
      if (hy !== null && hy > -LIGHT_HORIZON_H && hy < size.h + LIGHT_HORIZON_H) {
        auras.push({ sx: size.w / 2, sy: hy, w: size.w * LIGHT_HORIZON_W, h: LIGHT_HORIZON_H, color: tint(LIGHT_HORIZON_ALPHA * lm.horizon) })
      }
    }
    this.auraLayer.setVariant('aura')
    this.auraLayer.draw(auras, 1)
    // 粒子: 色に濃さを掛けて、足し合わせて描く（2.5D は菱形の2面）
    this.particleLayer.setBlend(light ? 'light' : 'add')
    this.particleLayer.setVariant(facet ? 'diamond' : 'soft')
    this.particleLayer.draw(
      (frame.particles ?? []).map((p) => ({
        sx: p.sx,
        sy: p.sy,
        w: p.size * 2,
        h: p.size * 2,
        color: { r: p.color.r * p.alpha, g: p.color.g * p.alpha, b: p.color.b * p.alpha },
      })),
      1,
    )
    // 光: 演出は足し合わせで描き、後ろにやわらかい光・輪を置く（光でないときは、これまでどおり普通に重ね、光の層は空）
    this.fxLayer.setLight(light)
    this.fxGlowLayer.draw(light ? (frame.fxGlows ?? []) : [], 1)
    this.fxRingLayer.setVariant('ring')
    this.fxRingLayer.draw(light ? (frame.fxRings ?? []) : [], 1)
    this.fxFrontLayer.draw(light ? (frame.fxFronts ?? []) : [], 1)
    this.fxLayer.set(frame.fx ?? [])

    this.renderer.clear()
    this.renderer.render(this.world, view3 ? this.perspCam : this.worldCam)
    this.renderer.render(this.screen, this.screenCam)
  }

  /** edges は、文字の縁の濃さ（labels と同じ順。光のときだけ。null なら縁は無し） */
  private drawLabels(labels: LabelDraw[], attr: AttrTuning | undefined, sinks: (c: Rgb | null | undefined) => c is Rgb, edges: number[] | null = null) {
    for (const t of this.textMeshes.values()) t.mesh.visible = false
    const colors = new Map<WordColor, Rgba>()
    const n = labels.length
    const haloColor = readColor(...WORD_VARS.text)
    const family = this.displayFont ?? undefined // 線刻は明朝体（それ以外は今の書体）
    const fk = family ? 's|' : ''
    labels.forEach((l, i) => {
      let c: Rgba | undefined = l.tint ? { ...l.tint, a: 1 } : colors.get(l.color) // 属性の色の文字は、その色
      if (!c) {
        c = readColor(...WORD_VARS[l.color])
        colors.set(l.color, c)
      }
      const dark = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.5
      const x = Math.round(l.sx * this.dpr) / this.dpr // 画面の画素に合わせる（文字がにじまないように）
      const y = -Math.round(l.sy * this.dpr) / this.dpr
      const k = l.scale ?? 1 // 大きさの倍率（一人称）
      if (edges && edges[i] > 0) {
        const edge = this.texts.edge(l.text, l.font, l.spacing, l.bold, this.dpr)
        const mesh = this.textMesh(`e|${l.bold ? 'b' : 'n'}|${l.font}|${l.spacing}|${l.text}`, edge, true)
        mesh.visible = true
        mesh.renderOrder = ORDER_EDGE
        mesh.position.set(x, y, 0)
        mesh.scale.set(edge.w * k, edge.h * k, 1)
        mesh.material.opacity = Math.min(1, edges[i])
      }
      // 背景に沈む色の文字には、細い輪郭光を後ろに付ける
      if (attr && sinks(l.tint)) {
        const halo = this.texts.get(l.text, l.font, l.spacing, l.bold, this.dpr, false, true, family)
        const mesh = this.textMesh(`h|${fk}${l.bold ? 'b' : 'n'}|${l.font}|${l.spacing}|${l.text}`, halo)
        mesh.visible = true
        mesh.renderOrder = ORDER_TEXT + (n - i) * 2 - 1
        mesh.position.set(x, y, 0)
        mesh.scale.set(halo.w * k, halo.h * k, 1)
        this.setColor(mesh.material, haloColor, l.alpha * attr.haloAlpha)
      }
      const image = this.texts.get(l.text, l.font, l.spacing, l.bold, this.dpr, dark, false, family)
      const mesh = this.textMesh(`${dark ? 'd' : 'l'}|${fk}${l.bold ? 'b' : 'n'}|${l.font}|${l.spacing}|${l.text}`, image)
      mesh.visible = true
      mesh.renderOrder = ORDER_TEXT + (n - i) * 2 // 強い言葉（先頭）を上に
      mesh.position.set(x, y, 0)
      mesh.scale.set(image.w * k, image.h * k, 1)
      this.setColor(mesh.material, c, l.alpha)
    })
  }

  /** 文字の絵の板（キーごとに作って使い回す）。erase は、下に描いたものを消す重ね方（光の文字の縁） */
  private textMesh(key: string, image: { texture: CanvasTexture; w: number; h: number }, erase = false): Mesh<PlaneGeometry, MeshBasicMaterial> {
    let t = this.textMeshes.get(key)
    if (!t) {
      const material = new MeshBasicMaterial({ map: image.texture, transparent: true, depthTest: false, depthWrite: false })
      if (erase) eraseBlend(material)
      const mesh = new Mesh(this.plane, material)
      mesh.frustumCulled = false
      mesh.scale.set(image.w, image.h, 1)
      this.screen.add(mesh)
      t = { mesh }
      this.textMeshes.set(key, t)
    }
    return t.mesh
  }

  dispose() {
    this.setLines([])
    this.setLiveLines([])
    this.setFills([])
    this.setLiveFills([])
    for (const layer of [this.flatLayer, this.solidLayer, this.liveLayer]) layer.dispose()
    for (const m of [this.flatMaterial, this.solidMaterial, this.liveMaterial]) m.dispose()
    this.environment?.dispose()
    this.environment = null
    this.clearTexts()
    this.glowLayer.dispose()
    this.auraLayer.dispose()
    this.lightDotLayer.dispose()
    this.lightDotGeometry.dispose()
    this.etchRingLayer.dispose()
    this.etchRingGeometry.dispose()
    this.particleLayer.dispose()
    this.fxLayer.dispose()
    this.fxGlowLayer.dispose()
    this.fxRingLayer.dispose()
    this.fxFrontLayer.dispose()
    this.tagLayer.dispose()
    this.tagBrightLayer.dispose()
    this.tagDarkLayer.dispose()
    this.symbolLayer.dispose()
    this.dotHaloOctLayer.dispose()
    for (const t of this.dotTones) {
      t.layer.dispose()
      t.geometry.dispose()
    }
    this.dotHaloOctGeometry.dispose()
    this.tagBrightGeometry.dispose()
    this.tagDarkGeometry.dispose()
    this.symbolGeometry.dispose()
    this.symbolTexture.dispose()
    this.plane.dispose()
    this.tagGeometry.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
