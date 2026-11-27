import { useState } from 'react'
import type { Work } from '../api'
import { copyText, savePng, type PngInput } from '../export'
import { VESSEL_LABELS, exportText, type VialScene } from '../vial'
import { VialCanvas } from './VialCanvas'

type Props = {
  work: Work // 開いている完成品（result があるもの）
  scene: VialScene
  dotAlpha: number // 外した語の点の濃さ（PNG の星座）
  colors: PngInput['colors'] // PNG の背景・文字・補助の色（完成「赤」の画面モード）
  notify: (text: string) => void
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** 完成品のページの右: 小瓶（立体が回る）と、「PNG を保存」「文章をコピー」 */
export function VialPanel({ work, scene, dotAlpha, colors, notify }: Props) {
  const [saving, setSaving] = useState(false)
  const result = work.result
  if (!result) return null

  const onSave = async () => {
    if (saving) return
    setSaving(true)
    try {
      const name = await savePng({
        startWords: work.start_words,
        words: result.words,
        createdAt: result.created_at,
        picks: work.picks,
        vial: scene,
        dotAlpha,
        colors,
      })
      notify(`PNG を保存しました（${name}）`)
    } catch (e) {
      notify(`PNG を保存できませんでした: ${message(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const onCopy = async () => {
    try {
      await copyText(exportText(result, work.start_words))
      notify('文章をコピーしました')
    } catch (e) {
      notify(`文章をコピーできませんでした: ${message(e)}`)
    }
  }

  return (
    <aside className="side-panel right panel vial-panel" aria-label="小瓶">
      <h2>小瓶</h2>
      <VialCanvas scene={scene} label={`${VESSEL_LABELS[scene.vessel]}の小瓶`} />
      <button type="button" onClick={() => void onSave()} disabled={saving}>
        PNG を保存
      </button>
      <button type="button" onClick={() => void onCopy()}>
        文章をコピー
      </button>
    </aside>
  )
}
