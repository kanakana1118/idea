import { useEffect, useMemo, useState } from 'react'
import type { Vessel, WordAttrs } from '../api'
import { whenSettled } from '../gl/thumbs'
import { renderVials } from '../gl/vial'
import { VESSELS, VESSEL_LABELS, vialScene, type VialTuning } from '../vial'

export const VIAL_PICK_W = 150 // 見本の絵の大きさ（CSS の px）
export const VIAL_PICK_H = 198

type Props = {
  sample: { startWords: string[]; words: string[]; attrsByWord: ReadonlyMap<string, WordAttrs> }
  vialTuning: VialTuning
  chroma: number // 属性の色の鮮やかさ（tuning.attr.chroma）
  threshold: number // 元素とみなす大きさ（tuning.effect.threshold）
  colorsKey: string // 色を変えたら変わる値（変わったら絵を描き直す）
  busy: boolean
  onChoose: (vessel: Vessel) => void
  onBack: () => void
}

/** 瓶を選ぶ画面（完成の確認の後）。3つの瓶を、今の残す語で詰めた見本の絵（止まった絵）で並べ、押して選ぶ。「戻る」で削る画面へ */
export function VesselPicker({ sample, vialTuning, chroma, threshold, colorsKey, busy, onChoose, onBack }: Props) {
  const scenes = useMemo(
    () => VESSELS.map((vessel) => vialScene({ vessel, ...sample, tuning: vialTuning, chroma, threshold })),
    [sample, vialTuning, chroma, threshold],
  )
  const [images, setImages] = useState<string[] | null>(null)

  useEffect(() => {
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      setImages(renderVials(scenes, { w: VIAL_PICK_W, h: VIAL_PICK_H }))
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [scenes, colorsKey])

  return (
    <section className="vessel-screen" aria-label="瓶を選ぶ">
      <div className="vessel-picker panel">
        <h1>瓶を選ぶ</h1>
        <ul className="vessel-list">
          {VESSELS.map((vessel, i) => (
            <li key={vessel}>
              <button type="button" className="vessel-choice" disabled={busy} onClick={() => onChoose(vessel)}>
                <span className="vessel-thumb">
                  {images?.[i] ? <img src={images[i]} width={VIAL_PICK_W} height={VIAL_PICK_H} alt="" /> : null}
                </span>
                <span>{VESSEL_LABELS[vessel]}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onBack} disabled={busy}>
          戻る
        </button>
      </div>
    </section>
  )
}
