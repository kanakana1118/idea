// 016 書き出し: 1080×1080 の正方形 PNG（完成モード背景・小瓶＋星座＋言葉）を作って保存する。
import { formatDate, type PickItem, type WordAttrs, type WorkResult } from './api'
import { FONT_FAMILY } from './gl/text'
import { renderThumbs } from './gl/thumbs'
import { renderVials } from './gl/vial'
import { thumbScene } from './layout'
import type { Tuning } from './tuning'
import { VESSEL_LABELS, pngName, vialScene } from './vial'

export type ExportPngInput = {
  result: WorkResult
  startWords: string[]
  picks: PickItem[]
  attrsByWord: ReadonlyMap<string, WordAttrs>
  tuning: Tuning
}

const SIZE = 1080
const PAD = 48
const STARS_W = 584
const VIAL_W = 376
const TOP_H = 616
const DIV_Y = 688

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('画像の読み込みに失敗しました'))
    img.src = src
  })
}

/** 1文字単位で幅に収まるように行へ折り返す（日本語の区切りなしでもはみ出さない） */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    if (para === '') {
      out.push('')
      continue
    }
    let line = ''
    for (const ch of para) {
      const next = line + ch
      if (line !== '' && ctx.measureText(next).width > maxW) {
        out.push(line)
        line = ch
      } else {
        line = next
      }
    }
    if (line !== '') out.push(line)
  }
  return out
}

/** 小瓶＋星座＋言葉の 1080×1080 PNG を作り、ダウンロードさせる */
export async function exportVialPng(input: ExportPngInput): Promise<void> {
  const { result, startWords, picks, attrsByWord, tuning } = input
  const doneColors = tuning.colors.stages.done

  const starsUrl = renderThumbs([
    thumbScene({
      picks,
      startWords,
      words: result.words,
      dotAlpha: tuning.cut.dotAlpha,
      size: { w: STARS_W, h: TOP_H },
      font: 22,
      trailWidth: 3,
      boneWidth: 1.5,
      pad: 24,
    }),
  ])?.[0]
  const vialUrl = renderVials([
    {
      scene: vialScene({
        vessel: result.vessel,
        startWords,
        words: result.words,
        attrsByWord,
        tuning: tuning.vial,
        chroma: tuning.attr.chroma,
        threshold: tuning.effect.threshold,
      }),
      size: { w: VIAL_W, h: TOP_H },
    },
  ])?.[0]

  if (!starsUrl || !vialUrl) {
    throw new Error('この環境では画像を作れません（WebGL が使えません）')
  }

  const [starsImg, vialImg] = await Promise.all([loadImage(starsUrl), loadImage(vialUrl)])

  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('画像を生成できませんでした')

  // 背景と外枠（完成「赤」モードの色）
  ctx.fillStyle = doneColors.bg ?? '#0e0b0d'
  ctx.fillRect(0, 0, SIZE, SIZE)

  ctx.strokeStyle = doneColors.lineFaint ?? '#ece6e638'
  ctx.lineWidth = 1.5
  ctx.strokeRect(32, 32, SIZE - 64, SIZE - 64)

  // 仕切り線
  ctx.beginPath()
  ctx.moveTo(56, DIV_Y)
  ctx.lineTo(SIZE - 56, DIV_Y)
  ctx.stroke()

  // 上段: 左に星座・右に小瓶（dpr で拡大された PNG も明示サイズで正確に描く）
  ctx.drawImage(starsImg, PAD, PAD, STARS_W, TOP_H)
  ctx.drawImage(vialImg, PAD + STARS_W + 24, PAD, VIAL_W, TOP_H)

  // 下段: 始まりの言葉・残した言葉・メモ・日時
  const textX = 56
  const maxW = SIZE - textX * 2
  let y = DIV_Y + 42

  ctx.textBaseline = 'top'
  ctx.fillStyle = doneColors.text ?? '#ece6e6'
  ctx.font = `700 28px ${FONT_FAMILY}`
  ctx.fillText(startWords.join('・'), textX, y, maxW)
  y += 42

  ctx.fillStyle = doneColors.accent ?? '#d6cfcf'
  ctx.font = `22px ${FONT_FAMILY}`
  const wordLines = wrapText(ctx, result.words.join('・'), maxW).slice(0, 2)
  for (const line of wordLines) {
    ctx.fillText(line, textX, y)
    y += 32
  }

  if (result.memo.trim() !== '') {
    y += 10
    ctx.fillStyle = doneColors.text ?? '#ece6e6'
    ctx.font = `18px ${FONT_FAMILY}`
    const allMemo = wrapText(ctx, result.memo.trim(), maxW)
    const maxLines = 4
    const shown = allMemo.slice(0, maxLines)
    if (allMemo.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1].slice(0, -1)}…`
    for (const line of shown) {
      ctx.fillText(line, textX, y)
      y += 26
    }
  }

  ctx.fillStyle = doneColors.trail ?? '#6e6567'
  ctx.font = `16px ${FONT_FAMILY}`
  ctx.textAlign = 'right'
  ctx.fillText(`${VESSEL_LABELS[result.vessel]}  ${formatDate(result.created_at)}`, SIZE - 56, SIZE - 62)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG の書き出しに失敗しました'))), 'image/png')
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = pngName(result.created_at)
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
