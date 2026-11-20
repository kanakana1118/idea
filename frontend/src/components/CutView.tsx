import { useMemo } from 'react'
import type { PickItem } from '../api'
import { START_FONT, WORD_FONT, fitCamera, type Size } from '../layout'

type Props = {
  picks: PickItem[] // ピックの全部（押した順。星座の線に使う）
  targets: PickItem[] // 削る対象（同じ言葉は1つ）
  cut: string[] // 外した語
  starts: string[]
  size: Size
  left: number // 左の欄の幅（px）。星座は、その右に収める
  onToggle: (word: string) => void
}

const TOP = 70 // 上の欄の高さ（px）。星座は、その下に収める

/** 削る: 星座だけを描く。言葉を押すと 外す ⇄ 戻す（外した語は半透明。線は消さない） */
export function CutView({ picks, targets, cut, starts, size, left, onToggle }: Props) {
  const view = useMemo(() => {
    const area = { w: Math.max(1, size.w - left), h: Math.max(1, size.h - TOP) }
    const cam = fitCamera(targets, area)
    const at = (x: number, y: number) => ({
      x: (x - cam.cx) * cam.scale + area.w / 2 + left,
      y: (y - cam.cy) * cam.scale + area.h / 2 + TOP,
    })
    return { at }
  }, [targets, size, left])
  const cutSet = new Set(cut)
  const startSet = new Set(starts)
  const segments = picks.slice(1).flatMap((b, i) => {
    const a = picks[i]
    return a.word === b.word ? [] : [{ a: view.at(a.x, a.y), b: view.at(b.x, b.y), key: i }]
  })
  return (
    <svg className="cut-view" width={size.w} height={size.h} role="group" aria-label="星座">
      {segments.map((l) => (
        <line key={l.key} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} stroke="var(--accent)" strokeWidth={3} strokeOpacity={0.9} strokeLinecap="round" />
      ))}
      {targets.map((p) => {
        const pt = view.at(p.x, p.y)
        const isStart = startSet.has(p.word)
        return (
          <text
            key={p.word}
            x={pt.x}
            y={pt.y}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={isStart ? START_FONT : WORD_FONT}
            fontWeight={isStart ? 700 : 400}
            fill="var(--accent)"
            opacity={cutSet.has(p.word) ? 0.3 : 1}
            className="cut-word"
            role="button"
            aria-pressed={cutSet.has(p.word)}
            onClick={() => onToggle(p.word)}
          >
            {p.word}
          </text>
        )
      })}
    </svg>
  )
}
