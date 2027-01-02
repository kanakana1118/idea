// 文字の絵。言葉ごとに、Canvas に描いて three の板に貼る。絵は「形（濃さ）」だけを持ち、色は素材の色で付ける。
// 文字の縁のなめらかさは、文字の色の明るさで変わる（暗い文字は細く、明るい文字は太く見える）ので、
// 暗い色の文字は黒、明るい色の文字は白で描いてから、色の部分だけを白にそろえる。
import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three'

/** 網・星座の文字のフォント（OS の明朝体。index.css の --font-body と同じ並びにする） */
export const FONT_FAMILY = "'Hiragino Mincho ProN', 'Yu Mincho', 'YuMincho', 'Noto Serif JP', serif"

const PAD = 4 // 文字のまわりの余白（px）
const HALO_WIDTH = 3 // 輪郭光の太さ（px。文字の縁から、外へ半分ずつ）
// 光（light）の文字の縁: 文字の縁から外への広がり（px。文字の大きさ 14 のとき）と、その濃さ。外から内へ重ねる（外ほど淡い）
const EDGE_STEPS: [number, number][] = [
  [3, 0.3],
  [2, 0.65],
  [1, 1],
]
const EDGE_PAD = 6 // 縁の絵の余白（px。文字の絵の余白に足す）

export type TextImage = { texture: CanvasTexture; w: number; h: number } // w, h は CSS の px

/** 同じ言葉・大きさ・太さの文字の絵を、使い回す */
export class TextImages {
  private cache = new Map<string, TextImage>()
  private measure = document.createElement('canvas').getContext('2d')

  /**
   * dark は、文字の色が暗いか（暗い色なら、黒で描いて形をとる）。halo は、文字のまわりの細い縁だけの絵（文字の中は抜く。大きさは同じ）。
   * family は書体（CSS の font-family の並び。省くと FONT_FAMILY。lumen の線刻は --font-display を渡す）。キャッシュのキーにも入れる
   */
  get(text: string, font: number, bold: boolean, dpr: number, dark: boolean, halo = false, family?: string): TextImage {
    const key = `${dpr}|${halo ? 'h' : dark ? 'd' : 'l'}|${bold ? 'b' : 'n'}|${font}|${family ?? ''}|${text}`
    const hit = this.cache.get(key)
    if (hit) return hit
    const css = `${bold ? '700 ' : ''}${font}px ${family ?? FONT_FAMILY}`
    let width = font * [...text].length
    if (this.measure) {
      this.measure.font = css
      width = this.measure.measureText(text).width
    }
    // 画面の画素にぴったり合うように、描く大きさは、画素で偶数にする
    const evenPx = (cssPx: number) => Math.ceil(cssPx * dpr / 2) * 2
    const wPx = evenPx(width + PAD * 2)
    const hPx = evenPx(font * 1.4 + PAD)
    const canvas = document.createElement('canvas')
    canvas.width = wPx
    canvas.height = hPx
    const ctx = canvas.getContext('2d', { willReadFrequently: dark && !halo })
    if (ctx && halo) {
      ctx.scale(dpr, dpr)
      ctx.font = css
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = HALO_WIDTH
      ctx.strokeStyle = '#fff'
      ctx.filter = 'blur(0.6px)' // 使えないブラウザでは、ぼかさない
      ctx.strokeText(text, wPx / dpr / 2, hPx / dpr / 2)
      ctx.filter = 'none'
      ctx.globalCompositeOperation = 'destination-out' // 文字の中を抜いて、外側の縁だけ残す
      ctx.fillStyle = '#000'
      ctx.fillText(text, wPx / dpr / 2, hPx / dpr / 2)
    } else if (ctx) {
      ctx.scale(dpr, dpr)
      ctx.font = css
      ctx.fillStyle = dark ? '#000' : '#fff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, wPx / dpr / 2, hPx / dpr / 2)
      if (dark) {
        // 色を白にそろえる（濃さ＝alpha はそのまま）
        const img = ctx.getImageData(0, 0, wPx, hPx)
        for (let i = 0; i < img.data.length; i += 4) {
          img.data[i] = 255
          img.data[i + 1] = 255
          img.data[i + 2] = 255
        }
        ctx.putImageData(img, 0, 0)
      }
    }
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.minFilter = LinearFilter
    texture.generateMipmaps = false
    const image = { texture, w: wPx / dpr, h: hPx / dpr }
    this.cache.set(key, image)
    return image
  }

  /**
   * 光（light）の文字の縁の絵: 文字を少し太らせて、外へやわらかく薄れる形（文字の中も塗る）。地図の地名の縁のように、
   * 文字の下に敷いて、重なる線から字の形を守る。絵は、文字の絵より一回り大きい（中心は同じ）。言葉ごとに1回だけ作る
   */
  edge(text: string, font: number, bold: boolean, dpr: number): TextImage {
    const key = `${dpr}|e|${bold ? 'b' : 'n'}|${font}|${text}`
    const hit = this.cache.get(key)
    if (hit) return hit
    const css = `${bold ? '700 ' : ''}${font}px ${FONT_FAMILY}`
    let width = font * [...text].length
    if (this.measure) {
      this.measure.font = css
      width = this.measure.measureText(text).width
    }
    const evenPx = (cssPx: number) => Math.ceil(cssPx * dpr / 2) * 2
    const wPx = evenPx(width + (PAD + EDGE_PAD) * 2)
    const hPx = evenPx(font * 1.4 + PAD + EDGE_PAD * 2)
    const canvas = document.createElement('canvas')
    canvas.width = wPx
    canvas.height = hPx
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (ctx) {
      // 黒の地に、広い縁（淡い灰）から狭い縁（白）へ、塗りつぶして重ねる（重なった所は、内側の濃さになる）。最後に、明るさを濃さ（alpha）にする
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, wPx, hPx)
      ctx.scale(dpr, dpr)
      ctx.font = css
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      const k = Math.min(1.5, Math.max(1, font / 14)) // 大きい文字（現在地・始まりの言葉）は、縁も少し広い
      const x = wPx / dpr / 2
      const y = hPx / dpr / 2
      for (const [reach, alpha] of EDGE_STEPS) {
        const v = Math.round(alpha * 255)
        ctx.strokeStyle = `rgb(${v}, ${v}, ${v})`
        ctx.lineWidth = reach * 2 * k
        ctx.strokeText(text, x, y)
      }
      ctx.fillStyle = '#fff'
      ctx.fillText(text, x, y)
      const img = ctx.getImageData(0, 0, wPx, hPx)
      for (let i = 0; i < img.data.length; i += 4) {
        img.data[i + 3] = img.data[i]
        img.data[i] = 255
        img.data[i + 1] = 255
        img.data[i + 2] = 255
      }
      ctx.putImageData(img, 0, 0)
    }
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.minFilter = LinearFilter
    texture.generateMipmaps = false
    const image = { texture, w: wPx / dpr, h: hPx / dpr }
    this.cache.set(key, image)
    return image
  }

  dispose() {
    for (const { texture } of this.cache.values()) texture.dispose()
    this.cache.clear()
  }
}
