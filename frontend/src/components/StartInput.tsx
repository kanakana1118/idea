import { useEffect, useRef, type KeyboardEvent } from 'react'
import { MAX_START } from '../useIdea'

type Props = {
  inputs: string[]
  canSubmit: boolean // 空でない言葉が1つ以上
  busy: boolean
  onChange: (index: number, value: string) => void
  onAdd: () => void
  onRemove: (index: number) => void
  onSubmit: () => void // 「札にする」
  onRandom: () => void // 「思いつかない」
}

/** 始まりの画面（入力）: 入力欄は1つから、5つまで足せる（「＋」か、入力欄の中で Shift+Enter） */
export function StartInput(p: Props) {
  const fields = useRef<(HTMLInputElement | null)[]>([])
  const focusAfterAdd = useRef<number | null>(null) // Shift+Enter で足したあと、カーソルを移す欄の番号
  useEffect(() => {
    if (focusAfterAdd.current === null) return
    fields.current[focusAfterAdd.current]?.focus()
    focusAfterAdd.current = null
  }, [p.inputs.length])

  /** Shift+Enter: 一番下に欄を足して、そこへカーソルを移す。5つのときと、日本語の変換中は何もしない */
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !e.shiftKey || e.nativeEvent.isComposing) return
    if (p.inputs.length >= MAX_START) return
    e.preventDefault()
    focusAfterAdd.current = p.inputs.length
    p.onAdd()
  }

  return (
    <section className="start">
      <h1>始まりの言葉</h1>
      <p className="hint">言葉を入れてください（{MAX_START}つまで。Shift+Enter で足せます）</p>
      <div className="inputs">
        {p.inputs.map((value, i) => (
          <div className="input-row" key={i}>
            <input
              ref={(el) => {
                fields.current[i] = el
              }}
              value={value}
              onChange={(e) => p.onChange(i, e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="言葉を入れる…"
              aria-label={`始まりの言葉 ${i + 1}`}
              maxLength={50}
              autoFocus={i === 0}
            />
            {p.inputs.length > 1 && (
              <button
                type="button"
                className="icon"
                aria-label={`入力欄 ${i + 1} を消す`}
                onClick={() => p.onRemove(i)}
              >
                ×
              </button>
            )}
          </div>
        ))}
        {p.inputs.length < MAX_START && (
          <button type="button" className="add" onClick={p.onAdd}>
            ＋ 入力欄を足す
          </button>
        )}
      </div>
      <div className="actions">
        <button type="button" className="primary" disabled={!p.canSubmit || p.busy} onClick={p.onSubmit}>
          札にする
        </button>
        <button type="button" disabled={p.busy} onClick={p.onRandom}>
          思いつかない（ランダム）
        </button>
      </div>
    </section>
  )
}
