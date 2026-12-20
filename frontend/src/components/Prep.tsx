import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { AddIcon, CloseIcon, ExpandLessIcon, ExpandMoreIcon, ShuffleIcon } from '../icons'
import { FILTER_OPTIONS, filterSize, type WordFilter } from '../api'
import { MAX_START, typedWords } from '../useIdea'
import { useLumen } from '../lumen'
import { ratioOf } from '../dial'
import { PrepDial } from './PrepDial'
import { StageGlyph } from './StageGlyph'

type Props = {
  inputs: string[]
  candidates: string[] | null // 候補（null は取ってくる途中）
  candidatesFailed: boolean
  homeIndex: number // 歩き始める言葉の欄の番号
  homeReady: boolean // 歩き始める欄に言葉が入っているか
  level: number
  levels: number
  busy: boolean
  onChange: (index: number, value: string) => void
  onAdd: () => void
  onRemove: (index: number) => void
  onHome: (index: number) => void
  onCandidate: (word: string) => void
  favorites: string[] // お気に入り（新しい順。この画面からは外せない。誤タップを避けるため）
  onReroll: () => void
  onLevel: (level: number) => void
  filter: WordFilter // 絞り込みの条件
  filterCount: { count: number; total: number } | null // 残る語数（null は数えている途中）
  onFilter: (key: keyof WordFilter, value: string) => void
  onFilterClear: () => void
  onGenerate: () => void
}

/** 準備の画面: 言葉を入れる・候補から入れる・意外さを決める・生成する、を1画面で行う */
export function Prep(p: Props) {
  const lumen = useLumen()
  type Field = HTMLElement & { updateComplete?: Promise<unknown> }
  const fields = useRef<(Field | null)[]>([])
  const focusAfterAdd = useRef<number | null>(null) // Shift+Enter で足したあと、カーソルを移す欄の番号
  /** 欄を描き終えてから、焦点を移す（Material Web の部品は、つながった直後だと、中の入力がまだ無い） */
  const focusField = (index: number) => {
    const el = fields.current[index]
    if (!el) return
    void (el.updateComplete ?? Promise.resolve()).then(() => el.focus())
  }
  useEffect(() => {
    focusField(0) // 開いたとき、最初の欄へ（Material Web の部品には autoFocus が効かない）
  }, [])
  useEffect(() => {
    if (focusAfterAdd.current === null) return
    focusField(focusAfterAdd.current)
    focusAfterAdd.current = null
  }, [p.inputs.length])

  /** Shift+Enter: 一番下に欄を足して、そこへカーソルを移す。5つのときと、日本語の変換中は何もしない */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || !e.shiftKey || e.nativeEvent.isComposing) return
    if (p.inputs.length >= MAX_START) return
    e.preventDefault()
    focusAfterAdd.current = p.inputs.length
    p.onAdd()
  }

  const typed = typedWords(p.inputs)
  const [filterOpen, setFilterOpen] = useState(false) // 絞り込みの欄（ふだんは閉じている）
  const chosen = filterSize(p.filter)
  const empty = p.filterCount !== null && p.filterCount.count === 0 // 0語のときは生成できない
  const [favOpen, setFavOpen] = useState(false) // お気に入りの一覧（ふだんは閉じている。この画面を離れたら忘れる）

  // 中身。classic は section.start にそのまま、lumen は円と並べる（2列）ので div.prep-form に入れる
  const body = (
    <>
      <h1>始まりの言葉</h1>
      <p className="hint">言葉を入れてください（{MAX_START}つまで。Shift+Enter で足せます）。選んだ言葉から歩き始めます</p>
      <div className="inputs">
        {p.inputs.map((value, i) => (
          <div className="input-row" key={i}>
            <md-radio
              name="home"
              value={String(i)}
              checked={i === p.homeIndex}
              aria-label={`言葉 ${i + 1} から歩き始める`}
              disabled={p.busy}
              onchange={() => p.onHome(i)}
            />
            <md-outlined-text-field
              ref={(el) => {
                fields.current[i] = el
              }}
              label={`言葉 ${i + 1}`}
              value={value}
              oninput={(e) => p.onChange(i, (e.currentTarget as unknown as { value: string }).value)}
              onKeyDown={onKeyDown}
              placeholder="言葉を入れる…"
              aria-label={`始まりの言葉 ${i + 1}`}
              maxLength={50}
              disabled={p.busy}
            />
            {p.inputs.length > 1 && (
              <md-icon-button aria-label={`入力欄 ${i + 1} を消す`} disabled={p.busy} onClick={() => p.onRemove(i)}>
                <md-icon>
                  <CloseIcon />
                </md-icon>
              </md-icon-button>
            )}
          </div>
        ))}
        {p.inputs.length < MAX_START && (
          <md-text-button className="add" disabled={p.busy} onClick={p.onAdd}>
            <md-icon slot="icon">
              <AddIcon />
            </md-icon>
            入力欄を足す
          </md-text-button>
        )}
      </div>
      <div className="candidates">
        <span className="candidates-label">候補</span>
        {p.candidates === null && !p.candidatesFailed && <span className="hint">候補を探しています…</span>}
        {p.candidatesFailed && <span className="hint">候補を取れませんでした</span>}
        {p.candidates && p.candidates.length > 0 && (
          <md-chip-set className="cards" aria-label="候補">
            {p.candidates.map((word) => (
              <md-suggestion-chip key={word} label={word} disabled={p.busy || typed.includes(word)} onClick={() => p.onCandidate(word)} />
            ))}
          </md-chip-set>
        )}
        <md-text-button disabled={p.busy || (p.candidates === null && !p.candidatesFailed)} onClick={p.onReroll}>
          <md-icon slot="icon">
            <ShuffleIcon />
          </md-icon>
          選び直す
        </md-text-button>
      </div>
      <div className="favorites">
        <md-text-button aria-expanded={favOpen} onClick={() => setFavOpen((v) => !v)}>
          <md-icon slot="icon">{favOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}</md-icon>
          お気に入りから入れる（{p.favorites.length}）
        </md-text-button>
        {favOpen &&
          (p.favorites.length === 0 ? (
            <p className="hint">お気に入りはまだありません（網の言葉のそばの荷札で足せます）</p>
          ) : (
            <md-chip-set className="fav-list" aria-label="お気に入り">
              {p.favorites.map((word) => (
                <md-assist-chip key={word} label={word} disabled={p.busy || typed.includes(word)} onClick={() => p.onCandidate(word)} />
              ))}
            </md-chip-set>
          ))}
      </div>
      <div className="filter">
        <md-text-button aria-expanded={filterOpen} onClick={() => setFilterOpen((v) => !v)}>
          <md-icon slot="icon">{filterOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />}</md-icon>
          絞り込み{chosen > 0 ? `（${chosen}）` : ''}
        </md-text-button>
        <span className="filter-count" aria-live="polite">
          {p.filterCount ? `残る語数 ${p.filterCount.count} / ${p.filterCount.total}語` : '残る語数を数えています…'}
        </span>
        {filterOpen && (
          <div className="filter-body">
            {FILTER_OPTIONS.map((group) => (
              <div className="filter-group" key={group.key}>
                <span className="filter-label">{group.label}</span>
                <md-chip-set aria-label={group.label}>
                  {group.values.map((value) => (
                    <md-filter-chip
                      key={value}
                      label={value}
                      selected={p.filter[group.key].includes(value)}
                      disabled={p.busy}
                      onClick={() => p.onFilter(group.key, value)}
                    />
                  ))}
                </md-chip-set>
              </div>
            ))}
            <md-text-button disabled={p.busy || chosen === 0} onClick={p.onFilterClear}>
              条件を外す
            </md-text-button>
          </div>
        )}
        {empty && <p className="hint">絞り込むと0語です。条件をゆるめてください</p>}
      </div>
      <div className="slider">
        <span>近い</span>
        <md-slider
          min={0}
          max={p.levels - 1}
          step={1}
          value={p.level}
          ticks
          disabled={p.busy}
          oninput={(e) => p.onLevel((e.currentTarget as unknown as { value: number }).value)}
          aria-label="近い ↔ 意外"
        />
        <span>意外</span>
      </div>
      {!p.homeReady && !p.busy && <p className="hint">歩き始める言葉の欄に、言葉を入れてください</p>}
      <div className="actions">
        <md-filled-button disabled={!p.homeReady || p.busy || empty} onClick={p.onGenerate}>
          {lumen && !p.busy && (
            <md-icon slot="icon">
              <StageGlyph stage="explore" size={12} />
            </md-icon>
          )}
          {p.busy ? '網を作っています…' : '生成する'}
        </md-filled-button>
      </div>
    </>
  )

  if (!lumen) return <section className="start">{body}</section>
  return (
    <section className="start start-lumen">
      <PrepDial inputs={p.inputs} homeIndex={p.homeIndex} level={p.level} ratio={ratioOf(p.filterCount)} busy={p.busy} onHome={p.onHome} />
      <div className="prep-form">{body}</div>
    </section>
  )
}
