import { formatDate, type ResultSummary } from '../api'

type Props = {
  results: ResultSummary[] | null // null は、読み込み中
  onOpen: (workId: number) => void
  onBack: () => void
}

/** 完成品の一覧（新しい順）。1件を押すと、そのページを開く */
export function ResultList({ results, onOpen, onBack }: Props) {
  return (
    <section className="results-screen">
      <header className="results-head">
        <h1>完成品</h1>
        <button type="button" onClick={onBack}>
          戻る
        </button>
      </header>
      {results === null ? (
        <p className="hint">読み込み中…</p>
      ) : results.length === 0 ? (
        <p className="hint">完成品はまだありません</p>
      ) : (
        <ul className="results-items">
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" className="result-item panel" onClick={() => onOpen(r.work_id)}>
                <span className="result-starts">{r.start_words.join('・')}</span>
                <span className="result-date">{formatDate(r.created_at)}</span>
                <span className="result-words">{r.words.join('・')}</span>
                {r.memo ? <span className="result-memo">{r.memo}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
