import { useEffect, useState } from 'react'
import type { WorkResult } from '../api'
import { renderVials, whenSettled } from '../gl/vial'
import { CopyIcon, DownloadIcon } from '../icons'
import { formatDate } from '../api'
import { useLumen } from '../lumen'
import type { Tuning } from '../tuning'
import { BOTTLE_LABEL, vialScene, type VialItem } from '../vial'

type Props = {
  result: WorkResult
  items: VialItem[] // 残した語（選んだ順）と属性
  startWords?: string[] // 始まりの言葉（lumen の標本の札に出す。classic は使わない）
  tuning: Tuning
  colorsKey: string // 色を変えたら変わる値（変わったら絵を描き直す）
  busy: boolean // PNG を作っている間
  onSave: () => void
  onCopy: () => void
  onBlend?: () => void // 「この瓶と掛け合わせる」（019。完成品が2つ以上あるときだけ渡す）
}

const W = 180 // 小瓶の絵の幅（高さは 1.5 倍）

/** 完成品のページの右の欄: 小瓶の絵・瓶の名前・「PNG を保存」（filled tonal）・「文章をコピー」（outlined）・「この瓶と掛け合わせる」（text。019）。ボタンの強さは M3 の Buttons の順 */
export function VialPanel({ result, items, startWords = [], tuning, colorsKey, busy, onSave, onCopy, onBlend }: Props) {
  const [src, setSrc] = useState<string | null>(null)
  const { attr, effect, vial } = tuning
  const label = BOTTLE_LABEL[result.bottle]
  const lumen = useLumen()
  const gloss = lumen?.gloss ?? 0 // lumen の瓶の照り（classic は 0＝今の絵）
  const settle = (lumen?.settle ?? 0) > 0 // lumen の粒を積む置き方（classic は false＝今の絵）

  useEffect(() => {
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const t = { attr, effect, vial }
      const urls = renderVials([{ scene: vialScene(items, result.bottle, t, settle), w: W }], vial, window.devicePixelRatio || 1, gloss)
      setSrc(urls ? urls[0] : null)
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [items, result.bottle, attr, effect, vial, colorsKey, gloss, settle])

  return (
    <aside className="side-panel right panel vial-panel" aria-label="小瓶と書き出し">
      {src ? <img src={src} width={W} height={W * 1.5} alt={`${result.words.join('・')}の小瓶（${label}）`} /> : <span className="vial-blank" style={{ width: W, height: W * 1.5 }} />}
      {lumen ? (
        // 標本の札（D4）: 始まりの言葉・日付・瓶の名前（瓶の名前はここだけに出す）。右上に赤いひし形
        <div className="specimen" aria-label="標本の札">
          <span className="specimen-mark" aria-hidden="true" />
          <p className="specimen-title">
            {startWords.map((w, i) => (
              <span key={i} className="specimen-word">
                {w}
                {i < startWords.length - 1 ? '・' : ''}
              </span>
            ))}
          </p>
          <p className="specimen-date">{formatDate(result.created_at)}</p>
          <p className="specimen-bottle">{label}</p>
        </div>
      ) : (
        <p className="vial-name">{label}</p>
      )}
      <md-filled-tonal-button disabled={busy} onClick={onSave}>
        <md-icon slot="icon">
          <DownloadIcon />
        </md-icon>
        PNG を保存
      </md-filled-tonal-button>
      <md-outlined-button onClick={onCopy}>
        <md-icon slot="icon">
          <CopyIcon />
        </md-icon>
        文章をコピー
      </md-outlined-button>
      {onBlend && <md-text-button onClick={onBlend}>この瓶と掛け合わせる</md-text-button>}
    </aside>
  )
}
