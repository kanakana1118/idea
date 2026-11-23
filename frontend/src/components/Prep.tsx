import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { MAX_START, typedWords } from '../useIdea'

type Props = {
  inputs: string[]
  candidates: string[] | null // 候補（null は取ってくる途中）
  candidatesFailed: boolean
  level: number
  levels: number
  busy: boolean
  onChange: (index: number, value: string) => void
  onAdd: () => void
  onRemove: (index: number) => void
  onCandidate: (word: string) => void
  favorites: string[] // お気に入り（新しい順）
  onRemoveFavorite: (word: string) => void // お気に入りから外す
  onReroll: () => void
  onLevel: (level: number) => void
  onGenerate: () => void
}

/** 準備の画面: 言葉を入れる・候補から入れる・意外さを決める・生成する、を1画面で行う */
export function Prep(p: Props) {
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

  const typed = typedWords(p.inputs)
  const [favOpen, setFavOpen] = useState(false) // お気に入りの一覧（ふだんは閉じている。この画面を離れたら忘れる）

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
              disabled={p.busy}
            />
            {p.inputs.length > 1 && (
              <button
                type="button"
                className="icon"
                aria-label={`入力欄 ${i + 1} を消す`}
                disabled={p.busy}
                onClick={() => p.onRemove(i)}
              >
                ×
              </button>
            )}
          </div>
        ))}
        {p.inputs.length < MAX_START && (
          <button type="button" className="add" disabled={p.busy} onClick={p.onAdd}>
            ＋ 入力欄を足す
          </button>
        )}
      </div>
      <div className="candidates">
        <span className="candidates-label">候補</span>
        <div className="cards">
          {p.candidates === null && !p.candidatesFailed && <span className="hint">候補を探しています…</span>}
          {p.candidatesFailed && <span className="hint">候補を取れませんでした</span>}
          {p.candidates?.map((word) => (
            <button
              type="button"
              key={word}
              className="card"
              disabled={p.busy || typed.includes(word)}
              onClick={() => p.onCandidate(word)}
            >
              {word}
            </button>
          ))}
        </div>
        <button type="button" disabled={p.busy || (p.candidates === null && !p.candidatesFailed)} onClick={p.onReroll}>
          選び直す
        </button>
      </div>
      <div className="favorites">
        <button type="button" aria-expanded={favOpen} onClick={() => setFavOpen((v) => !v)}>
          お気に入りから入れる（{p.favorites.length}）
        </button>
        {favOpen &&
          (p.favorites.length === 0 ? (
            <p className="hint">お気に入りはまだありません（網の言葉のそばの荷札で足せます）</p>
          ) : (
            <ul className="fav-list" aria-label="お気に入り">
              {p.favorites.map((word) => (
                <li key={word} className="fav-chip">
                  <button type="button" disabled={p.busy || typed.includes(word)} onClick={() => p.onCandidate(word)}>
                    {word}
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label={`「${word}」をお気に入りから外す`}
                    onClick={() => p.onRemoveFavorite(word)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ))}
      </div>
      <label className="slider">
        <span>近い</span>
        <input
          type="range"
          min={0}
          max={p.levels - 1}
          step={1}
          value={p.level}
          disabled={p.busy}
          onChange={(e) => p.onLevel(Number(e.target.value))}
          aria-label="近い ↔ 意外"
        />
        <span>意外</span>
      </label>
      <div className="actions">
        <button type="button" className="primary" disabled={typed.length === 0 || p.busy} onClick={p.onGenerate}>
          {p.busy ? '網を作っています…' : '生成する'}
        </button>
      </div>
    </section>
  )
}
