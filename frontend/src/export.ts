// 書き出し（016）: 小瓶＋星座＋言葉の PNG（1080×1080）と、文章のテキスト。置き方と文章は純粋な関数、保存は savePng だけが DOM を触る。
import { formatDate } from './api'
import { readColor } from './gl/color'
import { renderThumbs } from './gl/thumbs'
import { renderVials } from './gl/vial'
import { FONT_FAMILY, setLetterSpacing, STRONG_WEIGHT } from './gl/text'
import { thumbScene, type Size } from './layout'
import { glLook } from './stage'
import type { Tuning } from './tuning'
import { glowRgb, vialScene, type VialItem } from './vial'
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

/** 書き出しの飾り（lumen の D5）の位置。内側 28px と 36px に細い二重の枠、下のまん中に赤いひし形（14px） */
const FRAME_OUTER = 28
const FRAME_INNER = 36
const DIAMOND = 14

/** 明朝体の並び（画面の --font-display と同じ。読めなければ FONT_FAMILY） */
const displayFont = (): string => getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || FONT_FAMILY

/** 小瓶の後ろの、瓶の色のやわらかい光（lumen の D5）。瓶の灯りのつまみ（bottleGlow）が 0 なら無し */
function paintGlow(ctx: CanvasRenderingContext2D, box: Box, input: ExportInput, tuning: Tuning, strength: number): void {
  if (strength <= 0) return
  const c = glowRgb(input.items, tuning.attr.chroma)
  const rgb = [c.r, c.g, c.b].map((v) => Math.round(v * 255)).join(', ')
  const cx = box.x + box.w / 2
  const cy = box.y + box.h * 0.58 // 液体のまん中あたり
  const r = box.w * 1.05
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
  g.addColorStop(0, `rgba(${rgb}, ${(0.5 * strength).toFixed(3)})`)
  g.addColorStop(0.55, `rgba(${rgb}, ${(0.16 * strength).toFixed(3)})`)
  g.addColorStop(1, `rgba(${rgb}, 0)`)
  ctx.fillStyle = g
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
}

/** 絵の内側の二重の枠と、下のまん中の赤いひし形（lumen の D5）。ひし形のあたりは、枠の線を切って空ける */
function paintFrame(ctx: CanvasRenderingContext2D, size: number): void {
  const half = DIAMOND / 2 + 10 // 枠の線を切って空ける、ひし形のまわりの半分の幅
  const mid = size / 2
  ctx.lineWidth = 1
  for (const [inset, alpha] of [[FRAME_OUTER, 0.34], [FRAME_INNER, 0.16]] as const) {
    const c = readColor('--text', '#ece6e6')
    ctx.strokeStyle = `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`
    const a = inset + 0.5 // 1px の線を、画素の真ん中に置く
    const b = size - inset - 0.5
    ctx.beginPath()
    ctx.moveTo(mid - half, b)
    ctx.lineTo(a, b)
    ctx.lineTo(a, a)
    ctx.lineTo(b, a)
    ctx.lineTo(b, b)
    ctx.lineTo(mid + half, b)
    ctx.stroke()
  }
  const cy = size - (FRAME_OUTER + FRAME_INNER) / 2 - 0.5
  const d = DIAMOND / 2
  ctx.fillStyle = css('--red', '#d8443a')
  ctx.beginPath()
  ctx.moveTo(mid, cy - d)
  ctx.lineTo(mid + d, cy)
  ctx.lineTo(mid, cy + d)
  ctx.lineTo(mid - d, cy)
  ctx.closePath()
  ctx.fill()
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
  const { lumen } = tuning // 瓶の照り・後ろの光（D1・D5）
  paintGlow(ctx, L.bottle, input, tuning, lumen.bottleGlow)
  const bottle = renderVials([{ scene: vialScene(input.items, input.bottle, t, lumen.settle > 0), w: L.bottle.w }], tuning.vial, 1, lumen.gloss)
  if (bottle) ctx.drawImage(await load(bottle[0]), L.bottle.x, L.bottle.y, L.bottle.w, L.bottle.h)

  const size: Size = { w: L.star.w, h: L.star.h }
  const star = renderThumbs([
    thumbScene({
      picks: input.picks,
      startWords: input.startWords,
      words: input.words,
      dotAlpha: tuning.cut.dotAlpha,
      spacing: tuning.text.wordSpacing,
      look: { size, pad: 24, font: 18, lineScale: 2 },
    }),
  ], glLook(tuning.look, lumen, 'done'))
  if (star) ctx.drawImage(await load(star[0]), L.star.x, L.star.y, L.star.w, L.star.h)

  const T = L.text
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = css('--text', '#ece6e6')
  // 下の3行の文字には、画面の文字の字間を付ける（折り返し・省略も、字間こみの幅で測る）
  const spacing = tuning.text.uiSpacing
  ctx.font = `${STRONG_WEIGHT} ${T.startFont}px ${displayFont()}`
  setLetterSpacing(ctx, T.startFont * spacing)
  ctx.fillText(wrapLines(input.startWords.join('・'), T.maxW, 1, (s) => ctx.measureText(s).width)[0] ?? '', T.x, T.startY)
  ctx.font = `400 ${T.wordsFont}px ${FONT_FAMILY}`
  setLetterSpacing(ctx, T.wordsFont * spacing)
  wrapLines(input.words.join('・'), T.maxW, T.wordsMaxLines, (s) => ctx.measureText(s).width).forEach((line, i) => ctx.fillText(line, T.x, T.wordsY + i * T.wordsLine))
  ctx.fillStyle = css('--trail', '#8a8284')
  ctx.font = `400 ${T.dateFont}px ${FONT_FAMILY}`
  setLetterSpacing(ctx, T.dateFont * spacing)
  ctx.fillText(formatDate(input.createdAt), T.x, T.dateY)
  paintFrame(ctx, L.size)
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
