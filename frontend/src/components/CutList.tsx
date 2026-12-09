import type { PickItem } from '../api'
import { useLumen } from '../lumen'
import { CountPips, Hex } from './CountPips'
import { FavoriteButton } from './TagIcon'

type Props = {
  targets: PickItem[] // 削る対象（最初にピックした順。同じ言葉は1つ）
  cut: string[] // 外した語
  remaining: number // 今残っている語数
  maxWords: number // 残せる語数の上限
  onToggle: (word: string) => void // 外す ⇄ 戻す
  favorites: ReadonlySet<string> // お気に入りの言葉
  onFavorite: (word: string) => void // お気に入りに足す ⇄ 外す
  hint?: string | null // いま手がかりを出している言葉（C7）。同じ言葉の行の地を var(--hair) にする
  onHint?: (word: string | null) => void // 行に当てた・焦点を置いた（言葉）／外れた（null）ことを知らせる（C7）
}

/**
 * 削る画面の左: 残っている語数「N / 10語」と、言葉の一覧（押すと外す ⇄ 戻す。星座の言葉を押すのと同じ）。
 * lumen では、語数を大きい数字と六角形の粒 10個で（R4）、行の頭に小さな六角形（残す＝塗り・外した＝輪郭だけ）を付け、行に当てると星座のその言葉に手がかりを出す（C7）
 */
export function CutList({ targets, cut, remaining, maxWords, onToggle, favorites, onFavorite, hint, onHint }: Props) {
  const lumen = useLumen()
  const cutSet = new Set(cut)
  return (
    <aside className="side-panel panel cut-list" aria-label="削る言葉の一覧">
      {lumen ? (
        <>
          <p className="cut-count" role="status">
            <strong>{remaining}</strong>
            <span className="cut-max"> / {maxWords}語</span>
          </p>
          <CountPips remaining={remaining} max={maxWords} />
        </>
      ) : (
        <>
          <p className="cut-count" role="status">
            <strong>
              {remaining} / {maxWords}
            </strong>
            語
          </p>
          {remaining > maxWords && <p className="warn">{maxWords}語までにしてください</p>}
        </>
      )}
      <h2>言葉</h2>
      <ol>
        {targets.map((p) => {
          const off = cutSet.has(p.word)
          return (
            <li
              key={p.word}
              className={[off ? 'off' : '', lumen && hint === p.word ? 'hinted' : ''].filter(Boolean).join(' ') || undefined}
              onPointerEnter={lumen ? () => onHint?.(p.word) : undefined}
              onPointerLeave={lumen ? () => onHint?.(null) : undefined}
              onFocus={lumen ? () => onHint?.(p.word) : undefined}
              onBlur={lumen ? () => onHint?.(null) : undefined}
            >
              <button type="button" aria-label={`「${p.word}」を${off ? '戻す' : '外す'}`} onClick={() => onToggle(p.word)}>
                {lumen && <Hex filled={!off} size={9} />}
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
