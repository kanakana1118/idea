import { formatDate, type WorkResult } from '../api'
import { FavoriteButton } from './TagIcon'

type Props = {
  result: WorkResult
  favorites: ReadonlySet<string> // お気に入りの言葉
  onFavorite: (word: string) => void // お気に入りに足す ⇄ 外す
}

/** 完成品のページの左: 削った後の語（外した語は出さない。各語にお気に入りの荷札）・メモ・日付 */
export function ResultPanel({ result, favorites, onFavorite }: Props) {
  return (
    <aside className="side-panel panel result-panel" aria-label="完成品">
      <h2>削った後の語</h2>
      <ol>
        {result.words.map((w, i) => (
          <li key={i}>
            <span>
              {i + 1}. {w}
            </span>
            <FavoriteButton word={w} on={favorites.has(w)} onToggle={onFavorite} />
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
