// 棚のカードの星座の絵。Three.js の描画（GlView）を1つだけ作って、カードごとに描いて画像（data URL）にする。
// カードごとに描画を作ると、ブラウザの WebGL の上限（16個ほど）にかかるため。
import { segmentGroups, type ThumbScene } from '../layout'
import type { LookTuning } from '../tuning'
import type { LineBatch } from './lines'
import { GlView } from './view'

/** 星座の絵を、場面（thumbScene）ごとに1枚の画像（PNG の data URL）にする。WebGL が使えないときは null */
export function renderThumbs(scenes: ThumbScene[], look?: LookTuning): string[] | null {
  if (scenes.length === 0) return []
  const canvas = document.createElement('canvas')
  let view: GlView
  try {
    view = new GlView(canvas, true)
  } catch {
    return null
  }
  try {
    return scenes.map((sc) => {
      const batches: LineBatch[] = [
        ...segmentGroups(sc.bone).map((g) => ({ ...g, color: 'line' as const })),
        ...segmentGroups(sc.trail).map((g) => ({ ...g, color: 'accent' as const })),
      ]
      if (look) view.setLook(look)
      view.setLines(batches)
      // 世界の座標を、そのまま絵の px にする（カメラは、絵の真ん中・拡大率 1）
      view.render({
        size: sc.size,
        camera: { cx: sc.size.w / 2, cy: sc.size.h / 2, scale: 1 },
        labels: sc.labels,
        dots: sc.dots,
      })
      return canvas.toDataURL('image/png')
    })
  } finally {
    view.dispose()
  }
}

/**
 * 画面モードの色の移り変わり（<html> の data-switching が付いている間）が終わってから fn を呼ぶ。
 * 色が途中の値のまま絵にしないため。最初に1回、次の周りまで待つのは、親（App.tsx）の effect が data-stage を直してから見るため。
 * 返す関数で取りやめる
 */
export function whenSettled(fn: () => void): () => void {
  const root = document.documentElement
  let observer: MutationObserver | undefined
  const timer = window.setTimeout(() => {
    if (root.dataset.switching === undefined) {
      fn()
      return
    }
    observer = new MutationObserver(() => {
      if (root.dataset.switching !== undefined) return
      observer?.disconnect()
      observer = undefined
      fn()
    })
    observer.observe(root, { attributes: true, attributeFilter: ['data-switching'] })
  }, 0)
  return () => {
    window.clearTimeout(timer)
    observer?.disconnect()
  }
}
