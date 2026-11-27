import { useEffect, useState } from 'react'
import type { WordAttrs } from '../api'
import { whenSettled } from '../gl/thumbs'
import { renderVials } from '../gl/vial'
import { VESSELS, VESSEL_LABELS, vialScene, type Vessel, type VialTuning } from '../vial'

type Props = {
  startWords: string[]
  keptWords: string[]
  attrsByWord: ReadonlyMap<string, WordAttrs>
  vialTuning: VialTuning
  chroma: number
  threshold: number
  busy: boolean
  colorsKey: string
  onChoose: (vessel: Vessel) => void
  onCancel: () => void
}

const PREVIEW_W = 168
const PREVIEW_H = 236

/** 完成を押して確認した後の「瓶を選ぶ」画面。今の残す語を詰めた3つの瓶の見本から選ぶ */
export function VesselPicker({
  startWords,
  keptWords,
  attrsByWord,
  vialTuning,
  chroma,
  threshold,
  busy,
  colorsKey,
  onChoose,
  onCancel,
}: Props) {
  const [images, setImages] = useState<Map<Vessel, string>>(() => new Map())

  useEffect(() => {
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const items = VESSELS.map((vessel) => ({
        scene: vialScene({ vessel, startWords, words: keptWords, attrsByWord, tuning: vialTuning, chroma, threshold }),
        size: { w: PREVIEW_W, h: PREVIEW_H },
      }))
      const urls = renderVials(items)
      if (urls) setImages(new Map(VESSELS.map((v, i) => [v, urls[i]])))
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [startWords, keptWords, attrsByWord, vialTuning, chroma, threshold, colorsKey])

  return (
    <section className="vessel-picker" aria-label="瓶を選ぶ">
      <div className="vessel-picker-head">
        <h1>詰める小瓶を選ぶ</h1>
        <p className="hint">残した言葉をどの小瓶に密閉するか選んでください</p>
      </div>
      <div className="vessel-grid">
        {VESSELS.map((v) => (
          <button
            key={v}
            type="button"
            className="vessel-option panel"
            disabled={busy}
            onClick={() => onChoose(v)}
          >
            <span className="vessel-preview">
              {images.get(v) ? <img src={images.get(v)} width={PREVIEW_W} height={PREVIEW_H} alt="" /> : null}
            </span>
            <span className="vessel-name">{VESSEL_LABELS[v]}</span>
          </button>
        ))}
      </div>
      <div className="vessel-actions">
        <button type="button" disabled={busy} onClick={onCancel}>
          戻る
        </button>
      </div>
    </section>
  )
}
