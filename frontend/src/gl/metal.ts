// 023 金属の立体（ワイヤー・輪・候補の道）を描く。形と色の計算は wire.ts で、ここは描くだけ。
// 素材は MeshStandardMaterial（金属・面ごとの明暗・頂点の色と濃さ）。明かりは置かず、部屋の映り込み（RoomEnvironment）だけで光る。
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  SRGBColorSpace,
  Scene,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Solid } from '../wire'

// 一人称の霧: three の霧は色を霧の色へ混ぜるが、キャンバスが透明なので、代わりに濃さを下げる
const FOG_MARK = '#include <fog_fragment>'
const FOG_GLSL = /* glsl */ `
#ifdef USE_FOG
	gl_FragColor.a *= 1.0 - smoothstep( fogNear, fogFar, vFogDepth );
#endif
`
const ENV_BLUR = 0.04 // 映り込みの絵のぼかし
// 映り込みの向き（x 軸まわり）。部屋の絵は y が上、世界は z が上なので 90° 回し、さらに傾ける
// （天井の明かりが真上の面にそのまま映ると、三人称で属性の色が白く飛ぶため）
const ENV_TILT = Math.PI / 2 + 0.6

/** 金属の素材。depthWrite は、立体どうしを隠し合わせる（半透明の平らな輪と道は false） */
export function metalMaterial(depthWrite: boolean): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    metalness: 1,
    flatShading: true, // 面の向きは描くときに決める（法線の属性は付けない）
    vertexColors: true,
    transparent: true,
    side: DoubleSide,
    depthTest: true,
    depthWrite,
  })
  material.envMapRotation.set(ENV_TILT, 0, 0)
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(FOG_MARK, FOG_GLSL)
  }
  return material
}

/**
 * 映り込みの絵（部屋を1回だけ描いて、ぼかしの段を持つ絵にする）。素材の envMap に入れて使う
 * （scene.environment に置くと、素材の envMapIntensity が効かないため）。使い終わったら dispose する
 */
export function makeEnvironment(renderer: WebGLRenderer): WebGLRenderTarget {
  const pmrem = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const target = pmrem.fromScene(room, ENV_BLUR)
  room.dispose()
  pmrem.dispose()
  return target
}

/** 立体の層: Solid を1つの Mesh にする。毎コマ差し替えても、足りるあいだは同じバッファを使い回す */
export class MetalLayer {
  private mesh: Mesh<BufferGeometry, MeshStandardMaterial>
  private capacity = 0 // バッファに入る頂点の数
  private color = new Color()

  constructor(scene: Scene, material: MeshStandardMaterial, order: number) {
    this.mesh = new Mesh(new BufferGeometry(), material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
    this.mesh.visible = false
    scene.add(this.mesh)
  }

  /** 中身を置き換える（null か空なら、無しにする）。世界の座標（y は下向き）は、three の座標（y は上向き）にする。色は sRGB から作業用の色空間へ */
  set(solid: Solid | null) {
    const count = solid ? solid.pos.length / 3 : 0
    this.mesh.visible = count > 0
    if (!solid || count === 0) return
    if (count > this.capacity) this.grow(count)
    const geometry = this.mesh.geometry
    const position = geometry.getAttribute('position') as BufferAttribute
    const color = geometry.getAttribute('color') as BufferAttribute
    const p = position.array as Float32Array
    const c = color.array as Float32Array
    const { pos, col } = solid
    for (let i = 0; i < pos.length; i += 3) {
      p[i] = pos[i]
      p[i + 1] = -pos[i + 1]
      p[i + 2] = pos[i + 2]
    }
    let r = NaN
    let g = NaN
    let b = NaN
    for (let i = 0; i < col.length; i += 4) {
      if (col[i] !== r || col[i + 1] !== g || col[i + 2] !== b) {
        // 同じ色が続くので、変わったときだけ直す
        r = col[i]
        g = col[i + 1]
        b = col[i + 2]
        this.color.setRGB(r, g, b, SRGBColorSpace)
      }
      c[i] = this.color.r
      c[i + 1] = this.color.g
      c[i + 2] = this.color.b
      c[i + 3] = col[i + 3]
    }
    for (const [attribute, size] of [[position, 3], [color, 4]] as const) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, count * size)
      attribute.needsUpdate = true
    }
    geometry.setDrawRange(0, count)
  }

  /** バッファを、頂点 count 個より少し大きく作り直す */
  private grow(count: number) {
    this.capacity = Math.max(768, Math.ceil(count / 2) * 3)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.capacity * 3), 3).setUsage(DynamicDrawUsage))
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.capacity * 4), 4).setUsage(DynamicDrawUsage))
    this.mesh.geometry.dispose()
    this.mesh.geometry = geometry
  }

  /** 形を捨てる（素材は、作った側が捨てる） */
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
  }
}
