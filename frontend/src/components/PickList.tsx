import type { PickItem } from '../api'

type Props = {
  picks: PickItem[]
  onRemove: (index: number) => void // 1つ（その1回分）だけ外す
  onClear: () => void // 全部外す
}

/** 画面の左: ピックの一覧（押した順。同じ言葉も1行ずつ）。1つずつ ×、下に「全部外す」 */
export function PickList({ picks, onRemove, onClear }: Props) {
  return (
    <aside className="pick-list" aria-label="ピックの一覧">
      {picks.length === 0 ? (
        <p className="pick-empty panel">言葉を押すと、ピックになります</p>
      ) : (
        <ol className="panel">
          {picks.map((p, i) => (
            <li key={i}>
              <span className="pick-word">
                {i + 1}. {p.word}
              </span>
              <button type="button" className="icon" aria-label={`${i + 1}番目の「${p.word}」を外す`} onClick={() => onRemove(i)}>
                ×
              </button>
            </li>
          ))}
        </ol>
      )}
      <button type="button" disabled={picks.length === 0} onClick={onClear}>
        全部外す
      </button>
    </aside>
  )
}
