import type { PickItem } from '../api'
import { CloseIcon } from '../icons'

type Props = {
  picks: PickItem[]
  onRemove: (index: number) => void // 1つ（その1回分）だけ外す
  onClear: () => void // 全部外す
  onCut: () => void // 削る画面へ進む
  hint?: string | null // いま手がかりを出している言葉（C7。後の段が使う。今は受け取るだけ）
  onHint?: (word: string | null) => void // 行に当てた・外したことを知らせる（C7。後の段が使う）
}

/** 画面の左の列: ピックの履歴（押した順。同じ言葉も1行ずつ。最後が現在地）→ 全部外す。「削るへ進む」は右下に別に置く */
export function PickList({ picks, onRemove, onClear, onCut }: Props) {
  return (
    <>
      <aside className="pick-list" aria-label="ピックの履歴">
        {picks.length === 0 ? (
          <p className="pick-empty panel">言葉を押すと、ピックになります</p>
        ) : (
          <ol className="panel">
            {picks.map((p, i) => (
              <li key={i} className={i === picks.length - 1 ? 'now' : undefined}>
                <span className="pick-word">
                  {i + 1}. {p.word}
                </span>
                <md-icon-button className="pick-remove" aria-label={`${i + 1}番目の「${p.word}」を外す`} onClick={() => onRemove(i)}>
                  <md-icon>
                    <CloseIcon />
                  </md-icon>
                </md-icon-button>
              </li>
            ))}
          </ol>
        )}
        <md-text-button disabled={picks.length === 0} onClick={onClear}>
          全部外す
        </md-text-button>
      </aside>
      <md-filled-button className="go-cut" disabled={picks.length === 0} onClick={onCut}>
        削るへ進む
      </md-filled-button>
    </>
  )
}
