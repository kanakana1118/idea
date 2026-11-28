import { useEffect, useState } from 'react'
import type { WorkResult } from '../api'
import { renderVials, whenSettled } from '../gl/vial'
import { CopyIcon, DownloadIcon } from '../icons'
import type { Tuning } from '../tuning'
import { BOTTLE_LABEL, vialScene, type VialItem } from '../vial'

type Props = {
  result: WorkResult
  items: VialItem[] // 残した語（選んだ順）と属性
  tuning: Tuning
  colorsKey: string // 色を変えたら変わる値（変わったら絵を描き直す）
  busy: boolean // PNG を作っている間
  onSave: () => void
  onCopy: () => void
}

const W = 180 // 小瓶の絵の幅（高さは 1.5 倍）

/** 完成品のページの右の欄: 小瓶の絵・瓶の名前・「PNG を保存」（filled tonal）・「文章をコピー」（outlined）。ボタンの強さは M3 の Buttons の順 */
export function VialPanel({ result, items, tuning, colorsKey, busy, onSave, onCopy }: Props) {
  const [src, setSrc] = useState<string | null>(null)
  const { attr, effect, vial } = tuning
  const label = BOTTLE_LABEL[result.bottle]

  useEffect(() => {
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const t = { attr, effect, vial }
      const urls = renderVials([{ scene: vialScene(items, result.bottle, t), w: W }], vial, window.devicePixelRatio || 1)
      setSrc(urls ? urls[0] : null)
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [items, result.bottle, attr, effect, vial, colorsKey])

  return (
    <aside className="side-panel right panel vial-panel" aria-label="小瓶と書き出し">
      {src ? <img src={src} width={W} height={W * 1.5} alt={`${result.words.join('・')}の小瓶（${label}）`} /> : <span className="vial-blank" style={{ width: W, height: W * 1.5 }} />}
      <p className="vial-name">{label}</p>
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
    </aside>
  )
}
