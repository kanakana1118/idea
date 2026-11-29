import type { PickItem } from '../api'
import { FavoriteButton } from './TagIcon'

type Props = {
  targets: PickItem[] // 削る対象（最初にピックした順。同じ言葉は1つ）
  cut: string[] // 外した語
  remaining: number // 今残っている語数
  maxWords: number // 残せる語数の上限
  onToggle: (word: string) => void // 外す ⇄ 戻す
  favorites: ReadonlySet<string> // お気に入りの言葉
  onFavorite: (word: string) => void // お気に入りに足す ⇄ 外す
}

/** 削る画面の左: 残っている語数「N / 10語」と、言葉の一覧（押すと外す ⇄ 戻す。星座の言葉を押すのと同じ） */
export function CutList({ targets, cut, remaining, maxWords, onToggle, favorites, onFavorite }: Props) {
  const cutSet = new Set(cut)
  return (
    <aside className="side-panel panel cut-list" aria-label="削る言葉の一覧">
      <p className="cut-count" role="status">
        <strong>
          {remaining} / {maxWords}
        </strong>
        語
      </p>
      {remaining > maxWords && <p className="warn">{maxWords}語までにしてください</p>}
      <h2>言葉</h2>
      <ol>
        {targets.map((p) => {
          const off = cutSet.has(p.word)
          return (
            <li key={p.word} className={off ? 'off' : undefined}>
              <button type="button" aria-label={`「${p.word}」を${off ? '戻す' : '外す'}`} onClick={() => onToggle(p.word)}>
                {p.word}
                <md-ripple />
                <md-focus-ring />
              </button>
              <FavoriteButton word={p.word} on={favorites.has(p.word)} onToggle={onFavorite} />
            </li>
          )
        })}
      </ol>
    </aside>
  )
}
