import { useEffect, useRef, useState } from 'react'

type Props = {
  memo: string
  maxLength: number
  onChange: (memo: string) => void
}

// 入力欄の1行の高さと、文字の上下の余白の合計（px。Material Web の text field の既定）
const LINE_H = 24
const FIELD_SPACE = 32

/** 削る画面の左の欄の下: メモ。書くたびに保存する。入力欄は、下の段の高さいっぱい */
export function MemoPanel({ memo, maxLength, onChange }: Props) {
  // Material Web の textarea は、欄の高さを変えても行の数が変わらない（欄が低いと下が切れる）ので、欄の高さから行の数を決める
  const fieldRef = useRef<HTMLElement>(null)
  const [rows, setRows] = useState(2)
  useEffect(() => {
    const el = fieldRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setRows(Math.max(1, Math.floor((el.clientHeight - FIELD_SPACE) / LINE_H))))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <aside className="memo-panel" aria-label="メモ">
      <h2>メモ</h2>
      <md-outlined-text-field
        ref={fieldRef}
        className="memo-field"
        type="textarea"
        rows={rows}
        label="メモ"
        value={memo}
        maxLength={maxLength}
        placeholder="思いついたこと"
        oninput={(e) => onChange((e.currentTarget as unknown as { value: string }).value)}
      />
    </aside>
  )
}
