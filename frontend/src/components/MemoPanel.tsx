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
      <textarea
        value={memo}
        maxLength={maxLength}
        placeholder="思いついたこと"
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" className="primary" disabled={!ok || busy} onClick={onComplete}>
        完成
      </button>
    </aside>
  )
}
