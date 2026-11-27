import { useEffect, useState } from 'react'
import type { PickItem } from '../api'
import { renderThumbs, whenSettled } from '../gl/thumbs'
import { thumbScene } from '../layout'

type Props = {
  picks: PickItem[]
  startWords: string[]
  words: string[]
  dotAlpha: number
  colorsKey: string
  onExpand: () => void
}

const MINI_W = 204
const MINI_H = 120

/** 詳細ページの右下に置く小さな星座プレビュー。押すと中央に大きくポップアップで開く */
export function ConstellationMini({ picks, startWords, words, dotAlpha, colorsKey, onExpand }: Props) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const sc = thumbScene({
        picks,
        startWords,
        words,
        dotAlpha,
        size: { w: MINI_W, h: MINI_H },
        font: 10,
        trailWidth: 1.5,
        boneWidth: 0.9,
        pad: 8,
      })
      const url = renderThumbs([sc])?.[0] ?? null
      if (!cancelled) setSrc(url)
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [picks, startWords, words, dotAlpha, colorsKey])

  return (
    <aside className="constellation-mini panel" aria-label="星座のプレビュー">
      <div className="constellation-mini-head">
        <span>星座</span>
        <button type="button" onClick={onExpand}>
          拡大
        </button>
      </div>
      <button type="button" className="constellation-mini-body" onClick={onExpand} aria-label="星座を大きく開く">
        {src ? <img src={src} width={MINI_W} height={MINI_H} alt="" /> : null}
      </button>
    </aside>
  )
}
