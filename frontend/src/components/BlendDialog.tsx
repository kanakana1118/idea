import { useState } from 'react'
import type { BlendWord } from '../api'
import { reducedMotion } from '../motion'

type Props = {
  open: boolean
  status: 'loading' | 'done' | 'error' // 取ってくる途中・できた・失敗
  words: BlendWord[]
  onReroll: () => void // 選び直す（seed を 1 増やして、もう一度）
  onCancel: () => void // やめる・Esc・外を押した（選ぶモードへ戻る）
  onStart: (words: string[]) => void // この言葉で始める（選ばれている言葉を、上から）
}

/**
 * 窓「生まれた言葉」（019。Material Web の md-dialog）。言葉ごとに1行: 選べるチップ（初めは全部選ばれている）と、親の語。
 * いちばん上の、選ばれている言葉が、歩き始める言葉になる。ボタンは右下（選び直すは左）、確定（この言葉で始める）は右端の text button
 */
export function BlendDialog({ open, status, words, onReroll, onCancel, onStart }: Props) {
  // 外した言葉（言葉が入れ替わったら、全部選び直す）
  const [shown, setShown] = useState(words)
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  if (words !== shown) {
    setShown(words)
    setOff(new Set())
  }
  const toggle = (w: string) =>
    setOff((cur) => {
      const next = new Set(cur)
      if (!next.delete(w)) next.add(w)
      return next
    })
  const chosen = words.filter((w) => !off.has(w.word)).map((w) => w.word)
  const lead = chosen[0]
  const ready = status === 'done' && words.length > 0

  return (
    <md-dialog
      className="blend-dialog"
      type="alert"
      open={open}
      quick={reducedMotion()}
      oncancel={(e) => {
        e.preventDefault() // Esc・外を押した。閉じるのは、状態を直したあと（open の変化）
        onCancel()
      }}
    >
      <div slot="headline">生まれた言葉</div>
      <div slot="content">
        {status === 'loading' ? (
          <p className="blend-message" role="status">
            掛け合わせています…
          </p>
        ) : status === 'error' ? (
          <p className="blend-message" role="status">
            掛け合わせられませんでした
          </p>
        ) : words.length === 0 ? (
          <p className="blend-message" role="status">
            掛け合わせられる言葉がありませんでした
          </p>
        ) : (
          <ul className="blend-words" aria-label="生まれた言葉">
            {words.map((w) => {
              const on = !off.has(w.word)
              return (
                <li key={w.word}>
                  <md-filter-chip label={w.word} selected={on} onClick={() => toggle(w.word)} />
                  <span className="blend-parents">
                    {w.parents[0]} × {w.parents[1]}
                  </span>
                  {w.word === lead && <span className="blend-lead">ここから歩く</span>}
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <div slot="actions">
        <md-text-button className="blend-reroll" disabled={status === 'loading'} onClick={onReroll}>
          選び直す
        </md-text-button>
        <md-text-button onClick={onCancel}>やめる</md-text-button>
        <md-text-button disabled={!ready || chosen.length === 0} onClick={() => onStart(chosen)}>
          この言葉で始める
        </md-text-button>
      </div>
    </md-dialog>
  )
}
