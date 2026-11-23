// 書き出し（016）: 小瓶＋星座＋言葉の PNG（1080×1080）と、文章。画面の中で作る（バックエンドは使わない）。
import type { Work } from './api'
import { readColor, type Rgba } from './gl/color'
import { FONT_FAMILY } from './gl/text'
import { renderThumbs } from './gl/thumbs'
import { renderVials } from './gl/vial'
import { thumbScene } from './layout'
import type { VialInput } from './vial'

export const EXPORT_SIZE = 1080
const MARGIN = 60
const TOP_H = 560 // 上の段（小瓶と星座）の高さ
const VIAL_W = 400
const CONSTELLATION_W = 520
const CONSTELLATION_SCALE = 1.6 // 星座の絵の、文字・線・余白の倍率（棚のカードの絵に対して）

const css = (c: Rgba) => `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${c.a})`

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('絵を読み込めませんでした'))
    img.src = url
  })
}

/** 文字を、幅 maxW に収まるように行に分ける（日本語は1字ずつ区切れる。段落の区切りは「・」の後ろでも切る）。maxLines を超えたら、最後に「…」 */
export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line !== '') {
      lines.push(line)
      line = ch
    } else {
      line += ch
    }
  }
  if (line !== '') lines.push(line)
  if (lines.length <= maxLines) return lines
  const cut = lines.slice(0, maxLines)
  let last = cut[maxLines - 1]
  while (last !== '' && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1)
  cut[maxLines - 1] = `${last}…`
  return cut
}

/** 小瓶（左）・星座（右）・始まりの言葉・残した言葉・日付を、1枚の PNG にする。WebGL が使えないときは null */
export async function exportPng(work: Work, vial: VialInput, dotAlpha: number): Promise<Blob | null> {
  const result = work.result
  if (!result) return null
  const constellationSize = { w: CONSTELLATION_W, h: TOP_H }
  const scene = thumbScene({ picks: work.picks, startWords: work.start_words, words: result.words, dotAlpha, size: constellationSize, scale: CONSTELLATION_SCALE })
  const vialUrls = renderVials([{ input: vial, size: { w: VIAL_W, h: TOP_H } }], 2)
  const starUrls = renderThumbs([scene])
  if (!vialUrls || !starUrls) return null
  const [vialImg, starImg] = await Promise.all([loadImage(vialUrls[0]), loadImage(starUrls[0])])

  const canvas = document.createElement('canvas')
  canvas.width = EXPORT_SIZE
  canvas.height = EXPORT_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const bg = readColor('--bg', '#0b0d14')
  const text = readColor('--text', '#e6e8f0')
  const muted = readColor('--word', '#7e8196')
  const line = readColor('--line', 'rgba(230, 232, 240, 0.3)')
  ctx.fillStyle = css({ ...bg, a: 1 })
  ctx.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE)
  ctx.drawImage(vialImg, MARGIN, MARGIN, VIAL_W, TOP_H)
  ctx.drawImage(starImg, EXPORT_SIZE - MARGIN - CONSTELLATION_W, MARGIN, CONSTELLATION_W, TOP_H)

  const width = EXPORT_SIZE - MARGIN * 2
  ctx.strokeStyle = css(line)
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(MARGIN, 660)
  ctx.lineTo(MARGIN + width, 660)
  ctx.stroke()

  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = css(text)
  let font = 56
  const title = work.start_words.join('・')
  do {
    ctx.font = `700 ${font}px ${FONT_FAMILY}`
    font -= 2
  } while (ctx.measureText(title).width > width && font > 28)
  ctx.fillText(title, MARGIN, 735)

  ctx.font = `400 26px ${FONT_FAMILY}`
  ctx.fillStyle = css(muted)
  ctx.fillText('残した言葉', MARGIN, 790)
  ctx.font = `400 36px ${FONT_FAMILY}`
  ctx.fillStyle = css(text)
  wrapLines(ctx, result.words.join('・'), width, 4).forEach((l, i) => ctx.fillText(l, MARGIN, 845 + i * 54))

  ctx.font = `400 26px ${FONT_FAMILY}`
  ctx.fillStyle = css(muted)
  ctx.fillText(`${result.created_at.slice(0, 10)} ${result.created_at.slice(11, 16)}`, MARGIN, EXPORT_SIZE - 40)

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'))
}

/** ファイルとして保存する（ブラウザのダウンロード） */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
