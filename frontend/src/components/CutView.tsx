import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import type { PickItem } from '../api'
import type { Rgb } from '../attrColor'
import {
  BONE_WIDTH,
  CUT_BOTTOM,
  CUT_TOP,
  DOT_HIT,
  TRAIL_ALPHA,
  TRAIL_WIDTH,
  cutLayout,
  dotTag,
  hitTest,
  labelTag,
  segmentGroups,
  wordSize,
  type DotDraw,
  type Hit,
  type LabelDraw,
  type Point,
  type Segment,
  type Size,
  type TagDraw,
} from '../layout'
import type { LineBatch } from '../gl/lines'
import { useGlView } from '../gl/useGlView'
import { useLumen } from '../lumen'
import { glLook } from '../stage'
import type { Tuning } from '../tuning'

type Props = {
  picks: PickItem[] // ピックの全部（押した順。星座の線に使う）
  targets: PickItem[] // 削る対象（同じ言葉は1つ）
  cut: string[] // 外した語
  starts: string[]
  size: Size
  left: number // 左の欄の幅（px）。星座は、その右に収める
  right: number // 右の欄の幅（px）。星座は、その左に収める
  startFont: number // 文字の大きさ（px）
  wordFont: number
  cutTuning: Tuning['cut']
  minScale: number // 星座を縮められる下限（camera.minScale）
  colorsKey: string // 色を変えたら変わる値（変わったら描き直す）
  glows: ReadonlyMap<string, Rgb> // 言葉ごとの属性の色（残す語のまわりの光。無い語は光らない）
  attrTuning: Tuning['attr'] // 属性の色の数（光の広がり・濃さ）
  look: Tuning['look'] // 見た目（2.5D か今の見た目か・お気に入りの印）
  favorites: ReadonlySet<string> // お気に入りの言葉（荷札を付ける。外した語の点にも）
  onToggle?: (word: string) => void // 省くと、読むだけ（完成品のページ。押しても変わらず、残した語にカーソルの変化も無い）
  hint?: string | null // いま手がかりを出している言葉（C7。後の段が使う。今は受け取るだけ）
  onHint?: (word: string | null) => void // 絵の上の言葉に当てた・外したことを知らせる（C7。後の段が使う）
}

/**
 * 削る: 星座だけを Three.js で描く。星は、重ならないように押し広げて大きく置く（cutLayout）。
 * 残す語は文字、外した語は淡い点（カーソルを当てたときだけ薄い文字）。外した語につながる線は骨組みの線。
 * 言葉を押すと 外す ⇄ 戻す（onToggle があるとき）。星の位置は、外す・戻すでは動かさない
 */
export function CutView({
  picks,
  targets,
  cut,
  starts,
  size,
  left,
  right,
  startFont,
  wordFont,
  cutTuning,
  minScale,
  colorsKey,
  glows,
  attrTuning,
  look: lookTuning,
  favorites,
  onToggle,
}: Props) {
  const { gap, maxScale, dotAlpha, hoverAlpha, boneAlpha } = cutTuning
  // 描き方: 削る画面（onToggle がある）は refine、完成品のページの星座（読むだけ）は done
  const lumen = useLumen()
  const look = useMemo(() => glLook(lookTuning, lumen, onToggle ? 'refine' : 'done'), [lookTuning, lumen, onToggle])

  // 言葉ごとの画面の位置（外す・戻すでは変わらない）
  const places = useMemo(() => {
    const startSet = new Set(starts)
    const area = { w: Math.max(1, size.w - left - right), h: Math.max(1, size.h - CUT_TOP - CUT_BOTTOM) }
    const items = targets.map((p) => ({ word: p.word, x: p.x, y: p.y, font: startSet.has(p.word) ? startFont : wordFont }))
    const at = cutLayout(items, area, { gap, maxScale, minScale })
    const map = new Map<string, Point & { font: number; start: boolean }>()
    targets.forEach((p, i) => {
      map.set(p.word, { x: at[i].x + left, y: at[i].y + CUT_TOP, font: items[i].font, start: startSet.has(p.word) })
    })
    return map
  }, [targets, starts, size, left, right, startFont, wordFont, gap, maxScale, minScale])

  // 線: 両端とも残す語なら星座の線、片方でも外した語なら骨組みの線
  const batches = useMemo(() => {
    const cutSet = new Set(cut)
    const trail: Segment[] = []
    const bone: Segment[] = []
    picks.slice(1).forEach((b, i) => {
      const a = picks[i]
      if (a.word === b.word) return
      const p = places.get(a.word)
      const q = places.get(b.word)
      if (!p || !q) return
      if (cutSet.has(a.word) || cutSet.has(b.word)) {
        bone.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: BONE_WIDTH, alpha: boneAlpha })
      } else {
        trail.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: TRAIL_WIDTH, alpha: TRAIL_ALPHA })
      }
    })
    const out: LineBatch[] = [
      ...segmentGroups(bone).map((g) => ({ ...g, color: 'line' as const })),
      ...segmentGroups(trail).map((g) => ({ ...g, color: 'accent' as const })),
    ]
    return out
  }, [picks, cut, places, boneAlpha])

  // カーソルを当てている、外した語（このときだけ、薄い文字を出す）
  const [hover, setHover] = useState<string | null>(null)
  const cutSet = useMemo(() => new Set(cut), [cut])
  const hoverWord = hover !== null && cutSet.has(hover) ? hover : null

  // 言葉（文字・点）と、押せる四角
  const words = useMemo(() => {
    const labels: LabelDraw[] = []
    const dots: DotDraw[] = []
    const hits: Hit[] = []
    const tags: TagDraw[] = []
    for (const p of targets) {
      const pl = places.get(p.word)
      if (!pl) continue
      const box = wordSize(p.word, pl.font)
      const label = (alpha: number): LabelDraw => ({
        text: p.word,
        font: pl.font,
        bold: pl.start,
        color: 'text',
        alpha,
        sx: pl.x,
        sy: pl.y,
        glow: alpha === 1 ? (glows.get(p.word) ?? null) : null, // 残す語だけ（外した語のカーソルを当てた文字には付けない）
      })
      if (!cutSet.has(p.word)) {
        labels.push(label(1))
        hits.push({ text: p.word, x: pl.x, y: pl.y, w: box.w, h: box.h })
        if (favorites.has(p.word)) tags.push(labelTag({ text: p.word, font: pl.font, sx: pl.x, sy: pl.y, alpha: 1 }))
      } else {
        const dot = { sx: pl.x, sy: pl.y, alpha: dotAlpha }
        dots.push(dot)
        if (favorites.has(p.word)) tags.push(dotTag(dot))
        if (hoverWord === p.word) {
          labels.push(label(hoverAlpha))
          hits.push({ text: p.word, x: pl.x, y: pl.y, w: box.w, h: box.h })
        } else {
          hits.push({ text: p.word, x: pl.x, y: pl.y, w: DOT_HIT * 2, h: DOT_HIT * 2 })
        }
      }
    }
    return { labels, dots, hits, tags }
  }, [targets, places, cutSet, hoverWord, dotAlpha, hoverAlpha, favorites, glows])

  const { containerRef, redraw, failed } = useGlView((view) => {
    view.setLook(look)
    view.setLines(batches)
    // 世界の座標を、そのまま画面の px にする（カメラは、画面の真ん中・拡大率 1）
    view.render({
      size,
      camera: { cx: size.w / 2, cy: size.h / 2, scale: 1 },
      labels: words.labels,
      dots: words.dots,
      tags: words.tags,
      attr: attrTuning,
    })
  })
  useEffect(() => redraw(), [redraw, batches, words, size, colorsKey, attrTuning, look])

  const hitsRef = useRef(words.hits)
  useEffect(() => {
    hitsRef.current = words.hits
  }, [words])

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const word = hitTest(hitsRef.current, { x: e.clientX, y: e.clientY })
    if (word !== null) onToggle?.(word)
  }
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const word = hitTest(hitsRef.current, { x: e.clientX, y: e.clientY })
    e.currentTarget.style.cursor = word !== null && onToggle ? 'pointer' : ''
    setHover(word)
  }

  return (
    <div
      className="cut-view"
      role="group"
      aria-label="星座"
      onClick={onClick}
      onMouseMove={onMove}
      onMouseLeave={() => setHover(null)}
      ref={containerRef}
    >
      {failed && <p className="gl-failed">この環境では星座を描けません（WebGL が使えません）</p>}
    </div>
  )
}
