// 線。太さ（画面の px）・濃さが同じ線を、1つの LineSegments2 にまとめる。
import { Color, SRGBColorSpace } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { toneColor } from '../facets'
import type { LineGroup } from '../layout'
import type { Rgba } from './color'
import { brightness, glowBlend, lightBlend } from './light'

/** 線の色の名前（CSS の変数に対応する）。current は、ランタンで灯る線（光のとき）。gold は、線刻の「金が走る」のしずくの芯（--yellow を --text と少し混ぜた色）・goldglow はそのにじみ（--yellow） */
export type LineColor = 'line' | 'accent' | 'current' | 'gold' | 'goldglow'
/** soft は、縁へ向かって薄れるやわらかい線（ふつうの重ね。線刻の金のにじみ） */
export type LineBatch = LineGroup & { color: LineColor; soft?: boolean }

/**
 * halo は光（light）のにじみ（同じ形の、太く、外へやわらかく薄れる線を、全部の芯の下に敷く。作るのは、光にしたときだけ）。
 * 光の線は、mesh が細く明るい芯・halo が元の太さに比例した広さのにじみ（太い線ほど、にじみが広い）。
 * shadow は 2.5D の影の線（同じ形の線を、右下に 1px ずらして、暗い色で下に敷く。作るのは、2.5D にしたときだけ）。
 * colorKey は、頂点の色を作ったときの基本の色と現在地（光の線だけ。変わったときだけ作り直す）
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
// 光（足し合わせ）で、にじみを出さないとき（glow が 0）の線の濃さの倍率。辿った線は重なりやすく、白くつぶれるので、控えめにする
const PLAIN_GAIN: Record<LineColor, number> = { line: 1, accent: 0.6, current: 1, gold: 1, goldglow: 1 }

// にじみの線の、縁へ向かって薄れる形: LineMaterial の描き方に、線の中心からの距離（0〜1）で濃さを山なり（(1 − d²)²）に落とす数行を足す
const SOFT_MARK = '#include <logdepthbuf_fragment>'
const SOFT_GLSL = /* glsl */ `
			float softB = ( vUv.y > 1.0 ) ? vUv.y - 1.0 : ( ( vUv.y < - 1.0 ) ? vUv.y + 1.0 : 0.0 );
			float softD = clamp( sqrt( vUv.x * vUv.x + softB * softB ), 0.0, 1.0 );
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
  const material = batch.soft ? softMaterial(batch) : lineMaterial(batch, light) // 光の線の太さは styleLightLine が決める
  const mesh = new LineSegments2(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = order
  return { mesh, batch }
}

/** 線の素材。fog は、一人称で scene.fog があるときに、遠くを背景の色へ消す（三人称は scene.fog が無いので、何も起きない）。light は足し合わせ（霧の色は黒） */
function lineMaterial(batch: LineBatch, light = false): LineMaterial {
  const material = new LineMaterial({
    linewidth: batch.width,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexColors: light, // 光は、遠くを暗くするので、頂点ごとの色
  })
  material.fog = true
  return light ? lightBlend(material) : material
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
    linewidth: batch.width,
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
  const material = lineMaterial(obj.batch)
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
  if (light) return styleLightLine(obj, rgba, resolution, light)
  const m = obj.mesh.material
  m.color.setRGB(rgba.r, rgba.g, rgba.b, SRGBColorSpace)
  m.opacity = rgba.a * obj.batch.alpha
  m.resolution.set(resolution.w, resolution.h)
  const sh = obj.shadow
  if (!sh) return
  sh.visible = shade !== null
  if (shade === null) return
  const dark = toneColor(rgba, -1, shade)
  sh.material.color.setRGB(dark.r, dark.g, dark.b, SRGBColorSpace)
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

/** 光の線の色・濃さ・芯とにじみの太さを直す。頂点の色は、基本の色か現在地が変わったときだけ作る */
function styleLightLine(obj: LineObject, rgba: Rgba, resolution: { w: number; h: number }, light: LightLine) {
  const m = obj.mesh.material
  const { width } = obj.batch
  const d = light.dim
  const key = `${rgba.r}|${rgba.g}|${rgba.b}|${d ? `${d.x}|${d.y}|${d.length}|${d.falloff}` : '-'}`
  if (obj.colorKey !== key) {
    obj.colorKey = key
    obj.mesh.geometry.setColors(lightColors(obj.batch, rgba, d))
  }
  m.color.setRGB(1, 1, 1)
  m.resolution.set(resolution.w, resolution.h)
  const base = rgba.a * obj.batch.alpha
  if (light.glow <= 0) {
    // にじみ無し: 元の太さの線を、そのまま足し合わせで（太さの決まりを保つ）
    m.linewidth = width
    m.opacity = base * PLAIN_GAIN[obj.batch.color]
    if (obj.halo) obj.halo.visible = false
    return
  }
  // 芯: 細く明るい線。太さは、にじみの広さで見せる
  m.linewidth = Math.min(width, CORE_WIDTH)
  m.opacity = Math.min(1, base * coreGain(width))
  const halo = (obj.halo ??= makeHalo(obj))
  if (!halo.parent) obj.mesh.parent?.add(halo)
  halo.visible = true
  halo.material.color.setRGB(1, 1, 1)
  halo.material.linewidth = glowWidth(width)
  halo.material.opacity = Math.min(1, base * glowPeak(width) * GLOW_GAIN[obj.batch.color] * light.glow)
  halo.material.resolution.set(resolution.w, resolution.h)
}

/** 光の線の頂点の色（線ごとに rgb, rgb）。現在地から遠い端を、距離に応じて暗くする（足し合わせなので、暗い＝消える） */
function lightColors(batch: LineBatch, base: Rgba, dim: LightLine['dim']): Float32Array {
  const { coords } = batch
  const n = coords.length / 4
  const out = new Float32Array(n * 6)
  for (let i = 0; i < n; i++) {
    for (let end = 0; end < 2; end++) {
      const k = dim ? brightness(Math.hypot(coords[i * 4 + end * 2] - dim.x, coords[i * 4 + end * 2 + 1] - dim.y), dim.length, dim.falloff) : 1
      tmpColor.setRGB(base.r * k, base.g * k, base.b * k, SRGBColorSpace)
      const o = i * 6 + end * 3
      out[o] = tmpColor.r
      out[o + 1] = tmpColor.g
      out[o + 2] = tmpColor.b
    }
  }
  return out
}

const tmpColor = new Color()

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
