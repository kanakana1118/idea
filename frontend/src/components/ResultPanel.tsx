import { formatDate, type WorkResult } from '../api'

/** 完成品のページの左: 削った後の語（外した語は出さない）・メモ・日付 */
export function ResultPanel({ result }: { result: WorkResult }) {
  return (
    <aside className="side-panel panel result-panel" aria-label="完成品">
      <h2>削った後の語</h2>
      <ol>
        {result.words.map((w, i) => (
          <li key={i}>
            {i + 1}. {w}
          </li>
        ))}
      </ol>
      {result.memo ? (
        <>
          <h2>メモ</h2>
          <p className="result-memo-text">{result.memo}</p>
        </>
      ) : null}
      <p className="result-date">{formatDate(result.created_at)}</p>
    </aside>
  )
}
