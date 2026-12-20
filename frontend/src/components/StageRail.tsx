import { useLayoutEffect, useRef, useState } from 'react'
import { STAGE_NAMES, type Stage } from '../stage'
import { STAGES } from '../tuning'
import { StageGlyph } from './StageGlyph'

const SMALL = 9 // ふだんの形の大きさ（px）
const BIG = 15 // 今の段階の形の大きさ（px）
const ARC_DROP = 14 // 戻る弧が、形の下へ垂れる深さ（px）

/** 戻る弧の両端（道しるべの左端からの x）。完成の形（ひし形）の中心から、準備の形（丸）の中心へ */
type Arc = { from: number; to: number; w: number; top: number }

/**
 * 上の帯のまん中の道しるべ（C2。lumen）。4つの形を細い線でつなぎ、今の段階だけ大きく、右に名前を出す。押せない。
 * loop（019 の選ぶモード）の間は、完成のひし形から準備の丸へ戻る、細い点線の弧を、道しるべの下側に出す（掛け合わせた言葉は、準備へ戻る）
 */
export function StageRail({ stage, loop = false }: { stage: Stage; loop?: boolean }) {
  const rail = useRef<HTMLOListElement>(null)
  const [arc, setArc] = useState<Arc | null>(null)
  useLayoutEffect(() => {
    const el = rail.current
    if (!loop || !el) {
      setArc(null)
      return
    }
    const measure = () => {
      const glyphs = el.querySelectorAll('.stage-glyph')
      const a = glyphs[0]?.getBoundingClientRect()
      const b = glyphs[glyphs.length - 1]?.getBoundingClientRect()
      const box = el.getBoundingClientRect()
      if (!a || !b) return
      setArc({ from: b.left + b.width / 2 - box.left, to: a.left + a.width / 2 - box.left, w: box.width, top: Math.max(a.bottom, b.bottom) - box.top })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [loop, stage])
  return (
    <ol className="stage-rail" aria-label="段階" ref={rail}>
      {STAGES.map((s) => (
        <li key={s} aria-current={s === stage ? 'step' : undefined}>
          <StageGlyph stage={s} size={s === stage ? BIG : SMALL} />
          {s === stage && <span className="stage-rail-name">{STAGE_NAMES[s]}</span>}
        </li>
      ))}
      {loop && arc && (
        <li className="stage-rail-loop" aria-hidden="true">
          <svg width={arc.w} height={arc.top + ARC_DROP + 6} viewBox={`0 0 ${arc.w} ${arc.top + ARC_DROP + 6}`} focusable="false">
            <path d={`M ${arc.from} ${arc.top + 3} C ${arc.from} ${arc.top + ARC_DROP + 4}, ${arc.to} ${arc.top + ARC_DROP + 4}, ${arc.to} ${arc.top + 3}`} />
            <path d={`M ${arc.to - 3} ${arc.top + 7} L ${arc.to} ${arc.top + 3} L ${arc.to + 3} ${arc.top + 7}`} className="stage-rail-loop-tip" />
          </svg>
        </li>
      )}
    </ol>
  )
}
