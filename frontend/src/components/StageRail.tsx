import { STAGE_NAMES, type Stage } from '../stage'
import { STAGES } from '../tuning'
import { StageGlyph } from './StageGlyph'

const SMALL = 9 // ふだんの形の大きさ（px）
const BIG = 15 // 今の段階の形の大きさ（px）

/** 上の帯のまん中の道しるべ（C2。lumen）。4つの形を細い線でつなぎ、今の段階だけ大きく、右に名前を出す。押せない */
export function StageRail({ stage }: { stage: Stage }) {
  return (
    <ol className="stage-rail" aria-label="段階">
      {STAGES.map((s) => (
        <li key={s} aria-current={s === stage ? 'step' : undefined}>
          <StageGlyph stage={s} size={s === stage ? BIG : SMALL} />
          {s === stage && <span className="stage-rail-name">{STAGE_NAMES[s]}</span>}
        </li>
      ))}
    </ol>
  )
}
