// 線。太さ（画面の px）・濃さが同じ線を、1つの LineSegments2 にまとめる。
import { Color, NotEqualStencilFunc, ReplaceStencilOp, SRGBColorSpace } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { Rgb } from '../attrColor'
import { toneColor } from '../facets'
import type { LineGroup } from '../layout'
import type { Rgba } from './color'
import { brightness, glowBlend, lightBlend } from './light'

/** 線の色の名前（CSS の変数に対応する）。current は、ランタンで灯る線（光のとき）。gold は、線刻の「金が走る」のしずくの芯（--yellow を --text と少し混ぜた色）・goldglow はそのにじみ（--yellow） */
export type LineColor = 'line' | 'accent' | 'current' | 'gold' | 'goldglow'
/**
 * tint は、混ぜる属性の色。tintMix（0〜1）は、その混ぜる強さ（省くと、色は変えない）。
 * worldWidth は、太さを世界の座標の長さで決める（省くと、width を画面の px で。一人称の光の道は、奥ほど細く見える）。
 * soft は、縁へ向かって薄れるやわらかい線（ふつうの重ね。線刻の金のにじみ）。
 * tints は、線ごとの両端の色（1本につき [r, g, b, k, r, g, b, k]。r, g, b は sRGB の 0〜1、k は混ぜるか 0〜1。
 * 基本の色に、k × tintMix だけ混ぜる。端から端へのグラデーションになる）。tint とは一緒に使わない
 */
export type LineBatch = LineGroup & { color: LineColor; tint?: Rgb; tintMix?: number; worldWidth?: number; tints?: Float32Array; soft?: boolean }

/**
 * halo は光（light）のにじみ（同じ形の、太く、外へやわらかく薄れる線を、全部の芯の下に敷く。作るのは、光にしたときだけ）。
 * 光の線は、mesh が細く明るい芯・halo が元の太さに比例した広さのにじみ（太い線ほど、にじみが広い）。
 * shadow は 2.5D の影の線（同じ形の線を、右下に 1px ずらして、暗い色で下に敷く。作るのは、2.5D にしたときだけ）。
 * colorKey は、頂点の色を作ったときの基本の色（tints のある線だけ。変わったときだけ作り直す）
 */
export type LineObject = { mesh: LineSegments2; batch: LineBatch; shadow?: LineSegments2; halo?: LineSegments2; colorKey?: string }

/** 光の線の描き方。glow はにじみの強さ（0 でにじみ無し）。dim は、現在地（世界の座標）から遠い端を暗くする（省くと暗くしない） */
export type LightLine = { glow: number; dim: { x: number; y: number; length: number; falloff: number } | null }

const SHADOW_ALPHA = 0.6 // 影の線の濃さ（線の濃さに掛ける）

// ---- 光（light）の線の数 ----
const CORE_WIDTH = 1.5 // 芯の太さの上限（px）。元の太さがこれ以下の線は、元の太さのまま
/** 芯の濃さの倍率（元の太さ w px。太い＝近い線ほど、芯が明るい） */
const coreGain = (w: number): number => 1 + Math.min(0.8, 0.2 * Math.max(0, w - CORE_WIDTH))
/** にじみの広さ（px。元の太さ w px に比例。縁へ向かって山なりに薄れるので、半分の濃さになる幅は、この半分強＝元の太さくらい） */
const glowWidth = (w: number): number => w * 2 + 4
/** にじみのいちばん濃い所（芯のすぐ脇）の濃さの倍率（元の太さ w px。太い線ほど、にじみが濃い。× 色ごとの倍率 × glow） */
const glowPeak = (w: number): number => Math.min(0.9, 0.4 + 0.065 * w)
// 色ごとのにじみの倍率。辿った線・ランタンの線は、芯が明るいので、にじみは控えめにする
const GLOW_GAIN: Record<LineColor, number> = { line: 1, accent: 0.6, current: 0.8, gold: 1, goldglow: 1 }
const WORLD_GLOW_WIDTH = 2 // 世界の座標の太さの線（一人称の光の道）のにじみの広さ（元の太さの倍。手前で画面を覆わないよう、控えめ）
const WORLD_GLOW_MIN = 3 // その下限に足す px（遠くでも、にじみが消えないように）
const WORLD_GLOW_PEAK = 0.36 // そのいちばん濃い所の濃さの倍率（× glow）
// 光（足し合わせ）で、にじみを出さないとき（glow が 0）の線の濃さの倍率。辿った線は重なりやすく、白くつぶれるので、控えめにする
const PLAIN_GAIN: Record<LineColor, number> = { line: 1, accent: 0.6, current: 1, gold: 1, goldglow: 1 }
let stencilRef = 0

// にじみの線の、縁へ向かって薄れる形: LineMaterial の描き方に、線の中心からの距離（0〜1）で濃さを山なり（(1 − d²)²）に落とす数行を足す
const SOFT_MARK = '#include <logdepthbuf_fragment>'
const SOFT_GLSL = /* glsl */ `
			#ifdef WORLD_UNITS
				float softD = clamp( norm * 2.0, 0.0, 1.0 );
			#else
				float softB = ( vUv.y > 1.0 ) ? vUv.y - 1.0 : ( ( vUv.y < - 1.0 ) ? vUv.y + 1.0 : 0.0 );
				float softD = clamp( sqrt( vUv.x * vUv.x + softB * softB ), 0.0, 1.0 );
			#endif
			float softK = 1.0 - softD * softD;
			alpha *= softK * softK;
`
let softFragment: string | null = null // 足したあとの描き方（最初の1回だけ作る。足せない three の版では空＝縁の硬いにじみのまま）

/** 世界の座標（y は下向き）の線を、three の座標（y は上向き）の1本の線の束にする。light は、光の線（足し合わせ・頂点ごとの色） */
export function makeLineObject(batch: LineBatch, order: number, light = false): LineObject {
  const c = batch.coords
  const pos = new Float32Array((c.length / 4) * 6) // 1本 = [x1, y1, 0, x2, y2, 0]
  for (let i = 0, o = 0; i < c.length; i += 4, o += 6) {
    pos[o] = c[i]
    pos[o + 1] = -c[i + 1]
    pos[o + 3] = c[i + 2]
    pos[o + 4] = -c[i + 3]
  }
  const geometry = new LineSegmentsGeometry()
  geometry.setPositions(pos)
  const material = batch.soft ? softMaterial(batch) : lineMaterial(batch, !light && batch.worldWidth !== undefined, light) // 光の芯は、画面の px（太さは styleLightLine が決める）
  const mesh = new LineSegments2(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return { mesh, batch }
}

/** 線の素材。fog は、一人称で scene.fog があるときに、遠くを背景の色へ消す（三人称は scene.fog が無いので、何も起きない）。light は足し合わせ（霧の色は黒） */
function lineMaterial(batch: LineBatch, worldUnits: boolean, light = false): LineMaterial {
  const material = new LineMaterial({
    linewidth: batch.worldWidth ?? batch.width,
    worldUnits,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexColors: light || batch.tints !== undefined, // グラデーション（頂点ごとの色）。光は、遠くを暗くするので、いつも頂点ごと
  })
  material.fog = true
  if (!light) return material
  if (batch.color === 'accent') {
    // 辿った線は折れ線（短い線分の丸い端が重なる）なので、足し合わせで、つなぎ目が玉のように明るくならないよう、同じ線の中では1回だけ描く（ステンシル）
    material.stencilWrite = true
    material.stencilRef = (stencilRef++ % 255) + 1
    material.stencilFunc = NotEqualStencilFunc
    material.stencilZPass = ReplaceStencilOp
  }
  return lightBlend(material)
}

/** 縁へ向かって薄れる描き方に替える（足せない three の版では、替えない） */
function makeSoft(material: LineMaterial) {
  if (softFragment === null) softFragment = material.fragmentShader.includes(SOFT_MARK) ? material.fragmentShader.replace(SOFT_MARK, SOFT_GLSL + SOFT_MARK) : ''
  if (softFragment) material.fragmentShader = softFragment
}

/** やわらかい線の素材（ふつうの重ね。色は素材の色）。線刻の金のにじみ */
function softMaterial(batch: LineBatch): LineMaterial {
  const material = new LineMaterial({ linewidth: batch.width, transparent: true, depthTest: false, depthWrite: false })
  material.fog = true
  makeSoft(material)
  return material
}

/** にじみの線の素材: 縁へ向かって薄れ、明るい方を残す重ね方（つなぎ目・集まる所が、玉にならない） */
function glowMaterial(batch: LineBatch): LineMaterial {
  const material = new LineMaterial({
    linewidth: batch.worldWidth ?? batch.width,
    worldUnits: batch.worldWidth !== undefined,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexColors: true,
  })
  material.fog = true
  makeSoft(material)
  return glowBlend(material)
}

/** 影の線を作る（形は、本体の線と同じものを使い回す） */
export function makeShadow(obj: LineObject, order: number): LineSegments2 {
  const material = lineMaterial(obj.batch, obj.batch.worldWidth !== undefined)
  const mesh = new LineSegments2(obj.mesh.geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return mesh
}

/**
 * 色・濃さ・画面の大きさ（線の太さの px を、画面の px にそろえる）を直す。
 * shade が数のときは、影の線も直す（右下へ 1 画面 px ずらす。scale は世界の拡大率）。null のときは、影を隠す
 */
export function styleLineObject(
  obj: LineObject,
  rgba: Rgba,
  resolution: { w: number; h: number },
  shade: number | null = null,
  scale = 1,
  light: LightLine | null = null,
) {
  if (light) return styleLightLine(obj, rgba, resolution, scale, light)
  const m = obj.mesh.material
  const { tint, tintMix, tints } = obj.batch
  const k = tint && tintMix ? Math.min(1, Math.max(0, tintMix)) : 0
  const color = {
    r: rgba.r + ((tint?.r ?? 0) - rgba.r) * k,
    g: rgba.g + ((tint?.g ?? 0) - rgba.g) * k,
    b: rgba.b + ((tint?.b ?? 0) - rgba.b) * k,
  }
  if (tints) {
    // 頂点ごとの色（基本の色に、属性の色を混ぜたもの）。素材の色は白にして、頂点の色をそのまま出す。基本の色か線が変わったときだけ作る
    const mix = Math.min(1, Math.max(0, tintMix ?? 1))
    const key = `${rgba.r}|${rgba.g}|${rgba.b}|${mix}`
    if (obj.colorKey !== key) {
      obj.colorKey = key
      obj.mesh.geometry.setColors(vertexColors(tints, rgba, mix))
    }
    m.color.setRGB(1, 1, 1)
  } else {
    m.color.setRGB(color.r, color.g, color.b, SRGBColorSpace)
  }
  m.opacity = rgba.a * obj.batch.alpha
  m.resolution.set(resolution.w, resolution.h)
  const sh = obj.shadow
  if (!sh) return
  sh.visible = shade !== null
  if (shade === null) return
  if (tints) {
    // 影の線は、同じ頂点の色に、暗さを掛ける（toneColor の暗い面は、黒へ寄せる＝色を (1 - shade × 1.1) 倍にするのと同じ）
    const dark = 1 - Math.min(1, shade * 1.1)
    sh.material.color.setRGB(dark, dark, dark, SRGBColorSpace)
  } else {
    const dark = toneColor(color, -1, shade)
    sh.material.color.setRGB(dark.r, dark.g, dark.b, SRGBColorSpace)
  }
  sh.material.opacity = m.opacity * SHADOW_ALPHA
  sh.material.resolution.set(resolution.w, resolution.h)
  sh.position.set(1 / scale, -1 / scale, 0) // 画面の右下へ 1px（three の y は上向き）
}

/** 光のにじみの線を作る（形は、本体の線と同じものを使い回す。どの線の芯よりも下） */
function makeHalo(obj: LineObject): LineSegments2 {
  const mesh = new LineSegments2(obj.mesh.geometry, glowMaterial(obj.batch))
  mesh.frustumCulled = false
  mesh.renderOrder = obj.mesh.renderOrder * 1e-5 // 芯の順は 1 以上なので、にじみは全部その下（にじみどうしは、明るい方が残るので、順によらない）
  return mesh
}

/** 光の線の色・濃さ・芯とにじみの太さを直す。頂点の色は、基本の色か線か現在地が変わったときだけ作る。scale は、世界の座標 1 あたりの画面の px */
function styleLightLine(obj: LineObject, rgba: Rgba, resolution: { w: number; h: number }, scale: number, light: LightLine) {
  const m = obj.mesh.material
  const { tint, tintMix, tints, worldWidth, width } = obj.batch
  const mix = Math.min(1, Math.max(0, tints ? (tintMix ?? 1) : tint && tintMix ? tintMix : 0))
  const d = light.dim
  const key = `${rgba.r}|${rgba.g}|${rgba.b}|${mix}|${d ? `${d.x}|${d.y}|${d.length}|${d.falloff}` : '-'}`
  if (obj.colorKey !== key) {
    obj.colorKey = key
    obj.mesh.geometry.setColors(lightColors(obj.batch, rgba, mix, d))
  }
  m.color.setRGB(1, 1, 1)
  m.resolution.set(resolution.w, resolution.h)
  const base = rgba.a * obj.batch.alpha
  const world = worldWidth !== undefined
  if (light.glow <= 0) {
    // にじみ無し: 元の太さの線を、そのまま足し合わせで（太さの決まりを保つ）
    m.worldUnits = world
    m.linewidth = worldWidth ?? width
    m.opacity = base * PLAIN_GAIN[obj.batch.color]
    if (obj.halo) obj.halo.visible = false
    return
  }
  // 芯: 細く明るい線（画面の px。世界の座標の太さの線も、芯は px）。太さは、にじみの広さで見せる
  m.worldUnits = false
  m.linewidth = world ? CORE_WIDTH : Math.min(width, CORE_WIDTH)
  m.opacity = Math.min(1, base * (world ? 1 : coreGain(width)))
  const halo = (obj.halo ??= makeHalo(obj))
  if (!halo.parent) obj.mesh.parent?.add(halo)
  halo.visible = true
  halo.material.color.setRGB(1, 1, 1)
  halo.material.linewidth = world ? worldWidth * WORLD_GLOW_WIDTH + WORLD_GLOW_MIN / scale : glowWidth(width)
  halo.material.opacity = Math.min(1, base * (world ? WORLD_GLOW_PEAK : glowPeak(width) * GLOW_GAIN[obj.batch.color]) * light.glow)
  halo.material.resolution.set(resolution.w, resolution.h)
}

/** 光の線の頂点の色（線ごとに rgb, rgb）。基本の色に属性の色を混ぜ、現在地から遠い端を、距離に応じて暗くする（足し合わせなので、暗い＝消える） */
function lightColors(batch: LineBatch, base: Rgba, mix: number, dim: LightLine['dim']): Float32Array {
  const { coords, tint, tints } = batch
  const n = coords.length / 4
  const out = new Float32Array(n * 6)
  for (let i = 0; i < n; i++) {
    for (let end = 0; end < 2; end++) {
      let r = tint ? tint.r : 0
      let g = tint ? tint.g : 0
      let b = tint ? tint.b : 0
      let w = mix
      if (tints) {
        const t = i * 8 + end * 4
        r = tints[t]
        g = tints[t + 1]
        b = tints[t + 2]
        w = tints[t + 3] * mix
      }
      const k = dim ? brightness(Math.hypot(coords[i * 4 + end * 2] - dim.x, coords[i * 4 + end * 2 + 1] - dim.y), dim.length, dim.falloff) : 1
      tmpColor.setRGB((base.r + (r - base.r) * w) * k, (base.g + (g - base.g) * w) * k, (base.b + (b - base.b) * w) * k, SRGBColorSpace)
      const o = i * 6 + end * 3
      out[o] = tmpColor.r
      out[o + 1] = tmpColor.g
      out[o + 2] = tmpColor.b
    }
  }
  return out
}

const tmpColor = new Color()

/** tints（線ごとに [r, g, b, k, r, g, b, k]）から、頂点の色（線ごとに rgb, rgb。three の作業用の色空間）を作る */
function vertexColors(tints: Float32Array, base: Rgba, mix: number): Float32Array {
  const out = new Float32Array((tints.length / 8) * 6)
  for (let i = 0, o = 0; i < tints.length; i += 8, o += 6) {
    for (let end = 0; end < 2; end++) {
      const t = i + end * 4
      const w = tints[t + 3] * mix // 属性の色を混ぜる強さ
      tmpColor.setRGB(
        base.r + (tints[t] - base.r) * w,
        base.g + (tints[t + 1] - base.g) * w,
        base.b + (tints[t + 2] - base.b) * w,
        SRGBColorSpace,
      )
      out[o + end * 3] = tmpColor.r
      out[o + end * 3 + 1] = tmpColor.g
      out[o + end * 3 + 2] = tmpColor.b
    }
  }
  return out
}

export function disposeLineObject(obj: LineObject) {
  if (obj.halo) {
    obj.halo.removeFromParent()
    obj.halo.material.dispose()
  }
  if (obj.shadow) {
    obj.shadow.removeFromParent()
    obj.shadow.material.dispose()
  }
  obj.mesh.geometry.dispose()
  obj.mesh.material.dispose()
}
