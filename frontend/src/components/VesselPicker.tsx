import { useEffect, useState } from 'react'
import { renderVials } from '../gl/vial'
import { whenSettled } from '../gl/thumbs'
import { VESSELS, VESSEL_LABELS, type Vessel, type VialInput } from '../vial'

type Props = {
  inputOf: (vessel: Vessel) => VialInput // 今の残す語で詰めた、その瓶の見本
  colorsKey: string // 色を変えたら変わる値（変わったら描き直す）
  busy: boolean
  onChoose: (vessel: Vessel) => void
  onBack: () => void
}

export const PICK_W = 180
export const PICK_H = 240

/** 完成の前に、詰める瓶の形を選ぶ画面。3つの瓶を、今の残す語で詰めた見本で並べる。押すと、その瓶で完成にする */
export function VesselPicker({ inputOf, colorsKey, busy, onChoose, onBack }: Props) {
  const [images, setImages] = useState<Map<Vessel, string>>(() => new Map())

  useEffect(() => {
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const urls = renderVials(VESSELS.map((v) => ({ input: inputOf(v), size: { w: PICK_W, h: PICK_H } })))
      if (urls) setImages(new Map(VESSELS.map((v, i) => [v, urls[i]])))
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [inputOf, colorsKey])

  return (
    <section className="vessel-screen">
      <h1>詰める瓶を選ぶ</h1>
      <p className="hint">選んだ瓶に詰めて、栓をします</p>
      <ul className="vessel-list">
        {VESSELS.map((v) => (
          <li key={v}>
            <button type="button" className="vessel-card panel" disabled={busy} onClick={() => onChoose(v)}>
              <span className="vessel-thumb">
                {images.get(v) ? <img src={images.get(v)} width={PICK_W} height={PICK_H} alt="" /> : null}
              </span>
              <span className="vessel-name">{VESSEL_LABELS[v]}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" disabled={busy} onClick={onBack}>
          戻る
        </button>
      </div>
    </section>
  )
}
