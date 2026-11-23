import { useEffect, useState } from 'react'
import { formatDate, type ResultSummary } from '../api'
import { renderThumbs, whenSettled } from '../gl/thumbs'
import { renderVials } from '../gl/vial'
import { THUMB_H, THUMB_W, thumbScene } from '../layout'
import { asVessel, buildVialInput, type VialTuning } from '../vial'

export const VIAL_W = 96 // カードの小瓶の絵の大きさ（CSS の px）
export const VIAL_H = THUMB_H

type Props = {
  results: ResultSummary[] | null // null は、読み込み中
  dotAlpha: number // 外した語の点の濃さ（tuning.cut.dotAlpha）
  vialTuning: VialTuning // 小瓶の数（tuning.vial）
  chroma: number // 属性の色の鮮やかさ（tuning.attr.chroma）
  threshold: number // 元素とみなす大きさ（tuning.effect.threshold）
  colorsKey: string // 色を変えたら変わる値（変わったら絵を描き直す）
  onOpen: (workId: number) => void
  onBack: () => void
}

/**
 * 完成品の棚（新しい順）。錬金術師の棚のように、角ばったカード（星座の絵・始まりの言葉・日付）を棚板の上に並べる。
 * 1件を押すと、そのページを開く。星座の絵と小瓶の絵は、Three.js で1つの描画から全部描いて画像にして貼る（gl/thumbs.ts・gl/vial.ts）
 */
export function ResultList({ results, dotAlpha, vialTuning, chroma, threshold, colorsKey, onOpen, onBack }: Props) {
  const [images, setImages] = useState<Map<number, string>>(() => new Map())
  const [vials, setVials] = useState<Map<number, string>>(() => new Map())

  useEffect(() => {
    if (!results || results.length === 0) return
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const scenes = results.map((r) =>
        thumbScene({ picks: r.picks, startWords: r.start_words, words: r.words, dotAlpha }),
      )
      const urls = renderThumbs(scenes)
      if (urls) setImages(new Map(results.map((r, i) => [r.id, urls[i]])))
      const vialUrls = renderVials(
        results.map((r) => ({
          input: buildVialInput(asVessel(r.vessel), r.start_words, r.words, r.attrs, vialTuning, chroma, threshold),
          size: { w: VIAL_W, h: VIAL_H },
        })),
      )
      if (vialUrls) setVials(new Map(results.map((r, i) => [r.id, vialUrls[i]])))
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [results, dotAlpha, vialTuning, chroma, threshold, colorsKey])

  return (
    <section className="results-screen">
      <header className="results-head">
        <h1>完成品</h1>
        <button type="button" onClick={onBack}>
          戻る
        </button>
      </header>
      {results === null ? (
        <p className="hint">読み込み中…</p>
      ) : (
        <>
          {results.length === 0 && <p className="hint">完成品はまだありません</p>}
          <ul className="shelf" aria-label="完成品の棚">
            {results.map((r) => (
              <li key={r.id}>
                <button type="button" className="shelf-card panel" onClick={() => onOpen(r.work_id)}>
                  <span className="shelf-thumb">
                    {vials.get(r.id) ? <img src={vials.get(r.id)} width={VIAL_W} height={VIAL_H} alt="" /> : <span style={{ width: VIAL_W }} />}
                    {images.get(r.id) ? (
                      <img src={images.get(r.id)} width={THUMB_W} height={THUMB_H} alt="" />
                    ) : null}
                  </span>
                  <span className="shelf-starts">{r.start_words.join('・')}</span>
                  <span className="shelf-date">{formatDate(r.created_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
