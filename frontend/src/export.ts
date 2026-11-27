// 016 書き出し: PNG（小瓶＋星座＋言葉。1080×1080）の保存と、文章のコピー。描く絵は gl/thumbs.ts・gl/vial.ts、文章とファイル名は vial.ts。
import { formatDate, type PickItem } from './api'
import { renderThumbs } from './gl/thumbs'
import { FONT_FAMILY } from './gl/text'
import { renderVials } from './gl/vial'
import { thumbScene } from './layout'
import { pngName, type VialScene } from './vial'

export const PNG_SIZE = 1080 // PNG の一辺（px）
const DPR = 2 // 星座と小瓶は、半分の大きさで描いて倍の画素にする（線・点・文字の太さが、大きな絵でも細くなりすぎない）
const STARS = { x: 40, y: 72, w: 640, h: 600, font: 13 } // 星座（px。font は描くときの大きさで、画素ではその倍）
const VIAL = { x: 690, y: 112, w: 360, h: 476 } // 小瓶（瓶の座標の見せる範囲と同じ縦横の比）
const TEXT_X = 60
const TEXT_W = PNG_SIZE - TEXT_X * 2

export type PngInput = {
  startWords: string[]
  words: string[] // 残した語
  createdAt: string
  picks: PickItem[]
  vial: VialScene
  dotAlpha: number // 外した語の点の濃さ（tuning.cut.dotAlpha）
  colors: { bg: string; text: string; sub: string } // 完成「赤」の画面モードの背景・文字・補助の色
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('絵を読み込めませんでした'))
    img.src = src
  })
}

/** 文字を、幅 maxW に収まるように行に分ける（区切りの「・」の後で折る。1語が長すぎるときは字で折る） */
function wrap(ctx: CanvasRenderingContext2D, words: string[], maxW: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const [i, w] of words.entries()) {
    const piece = i < words.length - 1 ? `${w}・` : w
    if (line && ctx.measureText(line + piece).width > maxW) {
      lines.push(line)
      line = ''
    }
    if (ctx.measureText(piece).width > maxW) {
      for (const ch of piece) {
        if (line && ctx.measureText(line + ch).width > maxW) {
          lines.push(line)
          line = ''
        }
        line += ch
      }
    } else {
      line += piece
    }
  }
  if (line) lines.push(line)
  return lines
}

/** PNG の Blob を作る。WebGL が使えないなど、絵が描けないときは例外 */
export async function makePng(input: PngInput): Promise<Blob> {
  const stars = renderThumbs(
    [
      thumbScene({
        picks: input.picks,
        startWords: input.startWords,
        words: input.words,
        dotAlpha: input.dotAlpha,
        size: { w: STARS.w / DPR, h: STARS.h / DPR },
        font: STARS.font,
      }),
    ],
    DPR,
  )
  const vial = renderVials([input.vial], { w: VIAL.w / DPR, h: VIAL.h / DPR }, DPR)
  if (!stars || !vial) throw new Error('この環境では絵を描けません（WebGL が使えません）')
  const [starsImg, vialImg] = await Promise.all([loadImage(stars[0]), loadImage(vial[0])])

  const canvas = document.createElement('canvas')
  canvas.width = PNG_SIZE
  canvas.height = PNG_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('絵を作れませんでした')
  ctx.fillStyle = input.colors.bg
  ctx.fillRect(0, 0, PNG_SIZE, PNG_SIZE)
  ctx.drawImage(starsImg, STARS.x, STARS.y, STARS.w, STARS.h)
  ctx.drawImage(vialImg, VIAL.x, VIAL.y, VIAL.w, VIAL.h)

  // 下に言葉: 始まりの言葉（太く）・残した言葉・日付
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = input.colors.text
  ctx.font = `700 44px ${FONT_FAMILY}`
  let y = 760
  for (const line of wrap(ctx, input.startWords, TEXT_W).slice(0, 2)) {
    ctx.fillText(line, TEXT_X, y)
    y += 56
  }
  // 残した言葉は、日付の上（下から 96px まで）に収まるように、行が多ければ文字を小さくする
  y += 8
  const room = PNG_SIZE - 96 - y
  let size = 30
  let lines: string[] = []
  for (size of [30, 26, 22, 18]) {
    ctx.font = `${size}px ${FONT_FAMILY}`
    lines = wrap(ctx, input.words, TEXT_W)
    if (lines.length * size * 1.45 <= room) break
  }
  for (const line of lines.slice(0, Math.max(1, Math.floor(room / (size * 1.45))))) {
    ctx.fillText(line, TEXT_X, y + size * 0.4)
    y += size * 1.45
  }
  ctx.fillStyle = input.colors.sub
  ctx.font = `24px ${FONT_FAMILY}`
  ctx.fillText(formatDate(input.createdAt), TEXT_X, PNG_SIZE - 48)

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG を作れませんでした'))), 'image/png'),
  )
}

/** PNG を作って、ファイルとして保存する（ファイル名は完成した日時） */
export async function savePng(input: PngInput): Promise<string> {
  const blob = await makePng(input)
  const url = URL.createObjectURL(blob)
  const name = pngName(input.createdAt)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return name
}

/** 文章をクリップボードにコピーする */
export async function copyText(text: string): Promise<void> {
  if (!navigator.clipboard) throw new Error('この環境ではコピーできません')
  await navigator.clipboard.writeText(text)
}
