import { useLumen } from '../lumen'
import { StageGlyph } from './StageGlyph'

type Props = {
  memo: string
  maxLength: number
  remaining: number // 削った後の残りの語数
  maxWords: number
  busy: boolean
  onChange: (memo: string) => void
  onComplete: () => void
}

/**
 * 削る画面の右: メモと「完成」。メモは書くたびに保存する。完成は、残りが1語以上・上限以下のときだけ押せる。
 * lumen では、「完成」の上に押せない理由を1行出し（R4）、「完成」は欄の幅いっぱいで、文字の前に完成の形（ひし形）の印を付ける（C5）
 */
export function MemoPanel({ memo, maxLength, remaining, maxWords, busy, onChange, onComplete }: Props) {
  const lumen = useLumen()
  const ok = remaining >= 1 && remaining <= maxWords
  const reason = remaining > maxWords ? `あと ${remaining - maxWords} 語外すと完成できます` : remaining < 1 ? '言葉を1つ以上残してください' : null
  return (
    <aside className="side-panel right panel memo-panel" aria-label="メモ">
      <h2>メモ</h2>
      <md-outlined-text-field
        className="memo-field"
        type="textarea"
        rows={9}
        label="メモ"
        value={memo}
        maxLength={maxLength}
        placeholder="思いついたこと"
        oninput={(e) => onChange((e.currentTarget as unknown as { value: string }).value)}
      />
      {lumen && reason && (
        <p className="complete-reason" role="status">
          {reason}
        </p>
      )}
      <md-filled-button disabled={!ok || busy} onClick={onComplete}>
        {lumen && (
          <md-icon slot="icon">
            <StageGlyph stage="done" size={12} />
          </md-icon>
        )}
        完成
      </md-filled-button>
    </aside>
  )
}
