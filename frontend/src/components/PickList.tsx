import type { PickItem } from '../api'
import type { Rgb } from '../attrColor'
import { CloseIcon } from '../icons'
import { useLumen } from '../lumen'
import { StageGlyph } from './StageGlyph'

type Props = {
  picks: PickItem[]
  onRemove: (index: number) => void // 1つ（その1回分）だけ外す
  onClear: () => void // 全部外す
  onCut: () => void // 削る画面へ進む
  glows?: ReadonlyMap<string, Rgb> // 言葉ごとの属性の色（lumen の軌跡の点の色。無い語は var(--accent)）
  hint?: string | null // いま手がかりを出している言葉（C7）。同じ言葉の行の地を var(--hair) にする
  onHint?: (word: string | null) => void // 行に当てた・焦点を置いた（言葉）／外れた（null）ことを知らせる（C7）
}

const css = (c: Rgb) => `rgb(${Math.round(c.r * 255)} ${Math.round(c.g * 255)} ${Math.round(c.b * 255)})`

/**
 * 画面の左の列: ピックの履歴（押した順。同じ言葉も1行ずつ。最後が現在地）→ 全部外す。「削るへ進む」は右下に別に置く。
 * lumen では、縦の細い線に点が並ぶ「軌跡」（E6）。行に当てる・焦点を置くと、網のその言葉にランタンが当たる（C7）
 */
export function PickList({ picks, onRemove, onClear, onCut, glows, hint, onHint }: Props) {
  const lumen = useLumen()
  return (
    <>
      <aside className="pick-list" aria-label="ピックの履歴">
        {picks.length === 0 ? (
          <p className="pick-empty panel">言葉を押すと、ピックになります</p>
        ) : (
          <ol className={lumen ? 'panel pick-track' : 'panel'}>
            {picks.map((p, i) => {
              const now = i === picks.length - 1
              const cls = [now ? 'now' : '', lumen && hint === p.word ? 'hinted' : ''].filter(Boolean).join(' ')
              const color = glows?.get(p.word)
              return (
                <li
                  key={i}
                  className={cls || undefined}
                  onPointerEnter={lumen ? () => onHint?.(p.word) : undefined}
                  onPointerLeave={lumen ? () => onHint?.(null) : undefined}
                  onFocus={lumen ? () => onHint?.(p.word) : undefined}
                  onBlur={lumen ? () => onHint?.(null) : undefined}
                >
                  {lumen && (
                    <span className="pick-dot-wrap" aria-hidden="true">
                      <span className="pick-dot" style={color ? { background: css(color) } : undefined} />
                    </span>
                  )}
                  <span className="pick-word">
                    {lumen ? (
                      <>
                        <span className="sr-only">{i + 1}. </span>
                        {p.word}
                      </>
                    ) : (
                      <>
                        {i + 1}. {p.word}
                      </>
                    )}
                  </span>
                  <md-icon-button className="pick-remove" aria-label={`${i + 1}番目の「${p.word}」を外す`} onClick={() => onRemove(i)}>
                    <md-icon>
                      <CloseIcon />
                    </md-icon>
                  </md-icon-button>
                </li>
              )
            })}
          </ol>
        )}
        <md-text-button disabled={picks.length === 0} onClick={onClear}>
          全部外す
        </md-text-button>
      </aside>
      <md-filled-button className="go-cut" disabled={picks.length === 0} onClick={onCut}>
        {lumen && (
          <md-icon slot="icon">
            <StageGlyph stage="refine" size={12} />
          </md-icon>
        )}
        削るへ進む
      </md-filled-button>
    </>
  )
}
