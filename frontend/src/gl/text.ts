// 文字の絵。言葉ごとに、白い文字を Canvas に描いて three の板に貼る（色は素材の色で付ける）。
import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three'

/** 網・星座の文字のフォント。替えるときは、ここだけ直す（今は OS の標準） */
export const FONT_FAMILY = 'system-ui, sans-serif'

const PAD = 4 // 文字のまわりの余白（px）

export type TextImage = { texture: CanvasTexture; w: number; h: number } // w, h は CSS の px

/** 同じ言葉・大きさ・太さの文字の絵を、使い回す */
export class TextImages {
  private cache = new Map<string, TextImage>()
  private measure = document.createElement('canvas').getContext('2d')

  get(text: string, font: number, bold: boolean, dpr: number): TextImage {
    const key = `${dpr}|${bold ? 'b' : 'n'}|${font}|${text}`
    const hit = this.cache.get(key)
    if (hit) return hit
    const css = `${bold ? '700 ' : ''}${font}px ${FONT_FAMILY}`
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
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.scale(dpr, dpr)
      ctx.font = css
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, wPx / dpr / 2, hPx / dpr / 2)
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
