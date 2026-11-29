type Props = {
  memo: string
  maxLength: number
  remaining: number // 削った後の残りの語数
  maxWords: number
  busy: boolean
  onChange: (memo: string) => void
  onComplete: () => void
}

/** 削る画面の右: メモと「完成」。メモは書くたびに保存する。完成は、残りが1語以上・上限以下のときだけ押せる */
export function MemoPanel({ memo, maxLength, remaining, maxWords, busy, onChange, onComplete }: Props) {
  const ok = remaining >= 1 && remaining <= maxWords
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
      <md-filled-button disabled={!ok || busy} onClick={onComplete}>
        完成
      </md-filled-button>
    </aside>
  )
}
