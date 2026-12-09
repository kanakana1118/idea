// 書き出し（016）: 小瓶＋星座＋言葉の PNG（1080×1080）と、文章のテキスト。置き方と文章は純粋な関数、保存は savePng だけが DOM を触る。
import { formatDate } from './api'
import { readColor } from './gl/color'
import { renderThumbs } from './gl/thumbs'
import { renderVials } from './gl/vial'
import { FONT_FAMILY } from './gl/text'
import { thumbScene, type Size } from './layout'
import { glLook } from './stage'
import { lumenOf, type Tuning } from './tuning'
import { vialScene, type VialItem } from './vial'
import type { Bottle } from './bottles'
import { BOTTLE_LABEL } from './bottles'
import type { PickItem } from './api'

export const EXPORT_SIZE = 1080
const MARGIN = 64
const TOP_H = 540 // 上段（小瓶と星座）の高さ
const BOTTLE_W = 360 // 小瓶の絵の幅（高さは 1.5 倍＝540）
const GAP = 32

export type Box = { x: number; y: number; w: number; h: number }
/** PNG の置き方: 上段の左に小瓶・右に星座、下段に始まりの言葉・残した言葉・日付（文字は、左端 x から。y は文字の基線） */
export type ExportLayout = {
  size: number
  bottle: Box
  star: Box
  text: { x: number; maxW: number; startY: number; startFont: number; wordsY: number; wordsFont: number; wordsLine: number; wordsMaxLines: number; dateY: number; dateFont: number }
}

export function exportLayout(): ExportLayout {
  const starX = MARGIN + BOTTLE_W + GAP
  return {
    size: EXPORT_SIZE,
    bottle: { x: MARGIN, y: MARGIN, w: BOTTLE_W, h: TOP_H },
    star: { x: starX, y: MARGIN, w: EXPORT_SIZE - MARGIN - starX, h: TOP_H },
    text: {
      x: MARGIN,
      maxW: EXPORT_SIZE - MARGIN * 2,
      startY: MARGIN + TOP_H + 76,
      startFont: 44,
      wordsY: MARGIN + TOP_H + 136,
      wordsFont: 28,
      wordsLine: 40,
      wordsMaxLines: 3,
      dateY: EXPORT_SIZE - MARGIN,
      dateFont: 22,
    },
  }
}

/** 文字を、幅 maxW に収まるように折り返す（最大 maxLines 行。入らない分は最後の行の終わりを「…」に）。measure は、文字の幅（px）を返す関数 */
export function wrapLines(text: string, maxW: number, maxLines: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  let cur = ''
  for (const ch of [...text]) {
    if (measure(cur + ch) > maxW && cur !== '') {
      lines.push(cur)
      cur = ''
      if (lines.length === maxLines) break
    }
    cur += ch
  }
  if (lines.length < maxLines && cur !== '') lines.push(cur)
  const used = lines.join('').length
  if (used < [...text].length && lines.length > 0) {
    let last = lines[lines.length - 1]
    while (last.length > 0 && measure(last + '…') > maxW) last = last.slice(0, -1)
    lines[lines.length - 1] = last + '…'
  }
  return lines
}

/** 文章のコピー（始まりの言葉・残した言葉・メモ（空なら省く）・小瓶・日付） */
export function resultText(r: { startWords: string[]; words: string[]; memo: string; bottle: Bottle; createdAt: string }): string {
  const lines = [`始まりの言葉: ${r.startWords.join('・')}`, `残した言葉: ${r.words.join('・')}`]
  if (r.memo.trim() !== '') lines.push('メモ:', r.memo)
  lines.push(`小瓶: ${BOTTLE_LABEL[r.bottle]}`, formatDate(r.createdAt))
  return lines.join('\n')
}

/** 保存する名前（完成した日時から）: idea-YYYYMMDD-HHmm.png */
export const exportFileName = (createdAt: string): string => `idea-${createdAt.slice(0, 10).replaceAll('-', '')}-${createdAt.slice(11, 16).replace(':', '')}.png`

export type ExportInput = {
  startWords: string[]
  words: string[]
  memo: string
  bottle: Bottle
  createdAt: string
  picks: PickItem[]
  items: VialItem[]
}

const css = (name: string, fallback: string): string => {
  const c = readColor(name, fallback)
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${c.a})`
}

const load = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('画像を作れませんでした'))
    img.src = src
  })

/** PNG を作る（1080×1080）。WebGL が使えないときは、小瓶と星座を抜いた画像になる */
export async function renderExport(input: ExportInput, tuning: Tuning): Promise<HTMLCanvasElement> {
  const L = exportLayout()
  const canvas = document.createElement('canvas')
  canvas.width = L.size
  canvas.height = L.size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('画像を作れませんでした')
  ctx.fillStyle = css('--bg', '#0e0b0d')
  ctx.fillRect(0, 0, L.size, L.size)

  const t = { attr: tuning.attr, effect: tuning.effect, vial: tuning.vial }
  const bottle = renderVials([{ scene: vialScene(input.items, input.bottle, t), w: L.bottle.w }], tuning.vial, 1)
  if (bottle) ctx.drawImage(await load(bottle[0]), L.bottle.x, L.bottle.y, L.bottle.w, L.bottle.h)

  const size: Size = { w: L.star.w, h: L.star.h }
  const star = renderThumbs([
    thumbScene({
      picks: input.picks,
      startWords: input.startWords,
      words: input.words,
      dotAlpha: tuning.cut.dotAlpha,
      look: { size, pad: 24, font: 18, lineScale: 2 },
    }),
  ], glLook(tuning.look, lumenOf(tuning), 'done'))
  if (star) ctx.drawImage(await load(star[0]), L.star.x, L.star.y, L.star.w, L.star.h)

  const T = L.text
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = css('--text', '#ece6e6')
  ctx.font = `700 ${T.startFont}px ${FONT_FAMILY}`
  ctx.fillText(wrapLines(input.startWords.join('・'), T.maxW, 1, (s) => ctx.measureText(s).width)[0] ?? '', T.x, T.startY)
  ctx.font = `400 ${T.wordsFont}px ${FONT_FAMILY}`
  wrapLines(input.words.join('・'), T.maxW, T.wordsMaxLines, (s) => ctx.measureText(s).width).forEach((line, i) => ctx.fillText(line, T.x, T.wordsY + i * T.wordsLine))
  ctx.fillStyle = css('--trail', '#8a8284')
  ctx.font = `400 ${T.dateFont}px ${FONT_FAMILY}`
  ctx.fillText(formatDate(input.createdAt), T.x, T.dateY)
  return canvas
}

/** PNG を作って、ダウンロードさせる */
export async function savePng(input: ExportInput, tuning: Tuning): Promise<void> {
  const canvas = await renderExport(input, tuning)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('画像を作れませんでした')
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = exportFileName(input.createdAt)
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
