import { useMemo, useState } from 'react'
import type { Work } from '../api'
import { downloadBlob, exportPng } from '../export'
import type { Tuning } from '../tuning'
import { asVessel, buildVialInput, exportFileName, exportText, type AttrsOf } from '../vial'
import { VialCanvas } from './VialCanvas'

type Props = {
  work: Work // 完成品のページの作業（result あり）
  attrs: AttrsOf // 言葉ごとの属性
  tuning: Tuning
  colorsKey: string
  notify: (text: string) => void
}

const VIAL_SIZE = { w: 184, h: 260 }

/** 完成品のページの右の欄: 小瓶（内容物がゆっくり回る）と、書き出し（PNG を保存・文章をコピー） */
export function VialPanel({ work, attrs, tuning, colorsKey, notify }: Props) {
  const result = work.result
  const [saving, setSaving] = useState(false)
  const input = useMemo(
    () => (result ? buildVialInput(asVessel(result.vessel), work.start_words, result.words, attrs, tuning.vial, tuning.attr.chroma, tuning.effect.threshold) : null),
    [result, work.start_words, attrs, tuning.vial, tuning.attr.chroma, tuning.effect.threshold],
  )
  if (!result || !input) return null

  const savePng = async () => {
    setSaving(true)
    try {
      const blob = await exportPng(work, input, tuning.cut.dotAlpha)
      if (!blob) throw new Error('絵を作れませんでした（WebGL が使えません）')
      downloadBlob(blob, exportFileName(result.created_at))
      notify('PNG を保存しました')
    } catch (e) {
      notify(`PNG を保存できませんでした: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setSaving(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exportText(work.start_words, result.words, result.memo, result.created_at))
      notify('文章をコピーしました')
    } catch (e) {
      notify(`コピーできませんでした: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <aside className="side-panel panel right vial-panel" aria-label="小瓶">
      <h2>小瓶</h2>
      <VialCanvas input={input} size={VIAL_SIZE} tuning={tuning.vial} colorsKey={colorsKey} label="残した語を詰めた小瓶" />
      <h2>書き出し</h2>
      <button type="button" disabled={saving} onClick={() => void savePng()}>
        PNG を保存
      </button>
      <button type="button" onClick={() => void copy()}>
        文章をコピー
      </button>
    </aside>
  )
}
