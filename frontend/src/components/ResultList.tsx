import { useEffect, useState } from 'react'
import type { ResultSummary } from '../api'
import { renderThumbs, whenSettled } from '../gl/thumbs'
import { renderVials } from '../gl/vial'
import { thumbScene } from '../layout'
import { vialScene, type VialTuning } from '../vial'

type Props = {
  results: ResultSummary[] | null // null は、読み込み中
  dotAlpha: number // 外した語の点の濃さ（tuning.cut.dotAlpha）
  vialTuning: VialTuning
  chroma: number
  threshold: number
  colorsKey: string // 色を変えたら変わる値（変わったら絵を描き直す）
  onOpen: (workId: number) => void
  onBack: () => void
}

const VIAL_W = 116
const VIAL_H = 172
const MINI_W = 100
const MINI_H = 54

/**
 * 完成品の棚（新しい順）。カード枠は置かず、小瓶そのものを棚板の上に並べ、
 * すぐ右隣に立てかけた二つ折りの紙（ミニ星座・始まりの言葉・日付）を添える。
 */
export function ResultList({ results, dotAlpha, vialTuning, chroma, threshold, colorsKey, onOpen, onBack }: Props) {
  const [vialUrls, setVialUrls] = useState<Map<number, string>>(() => new Map())
  const [thumbUrls, setThumbUrls] = useState<Map<number, string>>(() => new Map())

  useEffect(() => {
    if (!results || results.length === 0) return
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const vials = renderVials(
        results.map((r) => ({
          scene: vialScene({
            vessel: r.vessel,
            startWords: r.start_words,
            words: r.words,
            attrsByWord: new Map(Object.entries(r.attrs)),
            tuning: vialTuning,
            chroma,
            threshold,
          }),
          size: { w: VIAL_W, h: VIAL_H },
        })),
      )
      const thumbs = renderThumbs(
        results.map((r) =>
          thumbScene({
            picks: r.picks,
            startWords: r.start_words,
            words: r.words,
            dotAlpha,
            size: { w: MINI_W, h: MINI_H },
            font: 7,
            trailWidth: 1.2,
            boneWidth: 0.8,
            pad: 6,
          }),
        ),
      )
      if (!cancelled) {
        if (vials) setVialUrls(new Map(results.map((r, i) => [r.id, vials[i]])))
        if (thumbs) setThumbUrls(new Map(results.map((r, i) => [r.id, thumbs[i]])))
      }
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
                <button
                  type="button"
                  className="shelf-item"
                  aria-label={`${r.start_words.join('・')} の小瓶を開く`}
                  onClick={() => onOpen(r.work_id)}
                >
                  <span className="shelf-vial">
                    {vialUrls.get(r.id) ? <img src={vialUrls.get(r.id)} width={VIAL_W} height={VIAL_H} alt="" /> : null}
                  </span>
                  <span className="folded-note">
                    <span className="folded-note-thumb">
                      {thumbUrls.get(r.id) ? (
                        <img src={thumbUrls.get(r.id)} width={MINI_W} height={MINI_H} alt="" />
                      ) : null}
                    </span>
                    <span className="folded-note-starts">{r.start_words.join('・')}</span>
                    <span className="folded-note-date">{r.created_at.slice(0, 10)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
