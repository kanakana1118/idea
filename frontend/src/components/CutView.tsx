import { useEffect, useMemo, useRef, type MouseEvent } from 'react'
import type { PickItem } from '../api'
import {
  fitCamera,
  hitTest,
  segmentGroups,
  wordSize,
  type Hit,
  type LabelDraw,
  type Segment,
  type Size,
} from '../layout'
import type { LineBatch } from '../gl/lines'
import { useGlView } from '../gl/useGlView'

type Props = {
  picks: PickItem[] // ピックの全部（押した順。星座の線に使う）
  targets: PickItem[] // 削る対象（同じ言葉は1つ）
  cut: string[] // 外した語
  starts: string[]
  size: Size
  left: number // 左の欄の幅（px）。星座は、その右に収める
  startFont: number // 文字の大きさ（px）
  wordFont: number
  colorsKey: string // 色を変えたら変わる値（変わったら描き直す）
  onToggle: (word: string) => void
}

const TOP = 70 // 上の欄の高さ（px）。星座は、その下に収める
const CUT_ALPHA = 0.3 // 外した語の濃さ
const LINE_WIDTH = 3
const LINE_ALPHA = 0.9

/** 削る: 星座だけを Three.js で描く。言葉を押すと 外す ⇄ 戻す（外した語は半透明。線は消さない） */
export function CutView({ picks, targets, cut, starts, size, left, startFont, wordFont, colorsKey, onToggle }: Props) {
  // 星座を、左の欄と上の欄を除いた所に収めたときの、言葉と線の画面の位置
  const scene = useMemo(() => {
    const area = { w: Math.max(1, size.w - left), h: Math.max(1, size.h - TOP) }
    const cam = fitCamera(targets, area)
    const at = (x: number, y: number) => ({
      x: (x - cam.cx) * cam.scale + area.w / 2 + left,
      y: (y - cam.cy) * cam.scale + area.h / 2 + TOP,
    })
    const segments: Segment[] = picks.slice(1).flatMap((b, i) => {
      const a = picks[i]
      if (a.word === b.word) return []
      const p = at(a.x, a.y)
      const q = at(b.x, b.y)
      return [{ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: LINE_WIDTH, alpha: LINE_ALPHA }]
    })
    const batches: LineBatch[] = segmentGroups(segments).map((g) => ({ ...g, color: 'accent' as const }))
    return { at, batches }
  }, [picks, targets, size, left])

  // 言葉（文字）と、押せる四角
  const words = useMemo(() => {
    const cutSet = new Set(cut)
    const startSet = new Set(starts)
    const labels: LabelDraw[] = []
    const hits: Hit[] = []
    for (const p of targets) {
      const pt = scene.at(p.x, p.y)
      const isStart = startSet.has(p.word)
      const font = isStart ? startFont : wordFont
      labels.push({
        text: p.word,
        font,
        bold: isStart,
        color: 'text',
        alpha: cutSet.has(p.word) ? CUT_ALPHA : 1,
        sx: pt.x,
        sy: pt.y,
      })
      const box = wordSize(p.word, font)
      hits.push({ text: p.word, x: pt.x, y: pt.y, w: box.w, h: box.h })
    }
    return { labels, hits }
  }, [scene, targets, cut, starts, startFont, wordFont])

  const { containerRef, redraw, failed } = useGlView((view) => {
    view.setLines(scene.batches)
    // 世界の座標を、そのまま画面の px にする（カメラは、画面の真ん中・拡大率 1）
    view.render({
      size,
      camera: { cx: size.w / 2, cy: size.h / 2, scale: 1 },
      labels: words.labels,
      dots: [],
    })
  })
  useEffect(() => redraw(), [redraw, scene, words, size, colorsKey])

  const hitsRef = useRef(words.hits)
  useEffect(() => {
    hitsRef.current = words.hits
  }, [words])

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const word = hitTest(hitsRef.current, { x: e.clientX, y: e.clientY })
    if (word !== null) onToggle(word)
  }
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const over = hitTest(hitsRef.current, { x: e.clientX, y: e.clientY }) !== null
    e.currentTarget.style.cursor = over ? 'pointer' : ''
  }

  return (
    <div className="cut-view" role="group" aria-label="星座" onClick={onClick} onMouseMove={onMove} ref={containerRef}>
      {failed && <p className="gl-failed">この環境では星座を描けません（WebGL が使えません）</p>}
    </div>
  )
}
