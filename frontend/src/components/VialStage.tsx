import { useMemo, useState } from 'react'
import type { PickItem, WordAttrs, WorkResult } from '../api'
import { exportVialPng } from '../export'
import type { Size } from '../layout'
import { PANEL_W } from '../layout'
import type { Tuning } from '../tuning'
import { VESSEL_LABELS, exportText, vialScene } from '../vial'
import { VialCanvas } from './VialCanvas'

type Props = {
  result: WorkResult
  startWords: string[]
  picks: PickItem[]
  attrsByWord: ReadonlyMap<string, WordAttrs>
  tuning: Tuning
  size: Size
  colorsKey: string
  onNotify: (msg: string) => void
}

/** 詳細ページの中央メイン: 動く小瓶と、その下に瓶の名・書き出しボタン（PNG 保存・文章コピー） */
export function VialStage({ result, startWords, picks, attrsByWord, tuning, size, colorsKey, onNotify }: Props) {
  const [exporting, setExporting] = useState(false)

  const scene = useMemo(
    () =>
      vialScene({
        vessel: result.vessel,
        startWords,
        words: result.words,
        attrsByWord,
        tuning: tuning.vial,
        chroma: tuning.attr.chroma,
        threshold: tuning.effect.threshold,
      }),
    [result.vessel, result.words, startWords, attrsByWord, tuning.vial, tuning.attr.chroma, tuning.effect.threshold],
  )

  // 左パネルと右下ミニ星座を避けて中央に大きく置く
  const boxSize = useMemo<Size>(() => {
    const availW = Math.max(200, size.w - PANEL_W * 2 - 48)
    const availH = Math.max(240, size.h - 210)
    return { w: Math.min(340, availW), h: Math.min(430, availH) }
  }, [size.w, size.h])

  const onSavePng = async () => {
    if (exporting) return
    setExporting(true)
    try {
      await exportVialPng({ result, startWords, picks, attrsByWord, tuning })
      onNotify('PNG を保存しました')
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'PNG を保存できませんでした')
    } finally {
      setExporting(false)
    }
  }

  const onCopyText = async () => {
    try {
      await navigator.clipboard.writeText(exportText(result, startWords))
      onNotify('文章をコピーしました')
    } catch {
      onNotify('文章をコピーできませんでした')
    }
  }

  return (
    <section className="vial-stage" aria-label="小瓶">
      <VialCanvas scene={scene} size={boxSize} animate={true} colorsKey={colorsKey} />
      <p className="vial-stage-name">{VESSEL_LABELS[result.vessel]}</p>
      <div className="vial-export-actions">
        <button type="button" className="primary" disabled={exporting} onClick={() => void onSavePng()}>
          {exporting ? '保存中…' : 'PNG を保存'}
        </button>
        <button type="button" onClick={() => void onCopyText()}>
          文章をコピー
        </button>
      </div>
    </section>
  )
}
