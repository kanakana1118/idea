import { FILE_TUNING, type LookTuning, type LumenTuning } from './tuning'
import { MAX_RESULT_WORDS, type Screen } from './useIdea'

/** 画面モード（4段階）。準備＝黒・探索＝白・純化（削る）＝黄・完成＝赤。色と角の丸みは index.css の data-stage で切り替える */
export type Stage = 'prep' | 'explore' | 'refine' | 'done'

/** 段階の名前（道しるべ・ボタンの印・形の窓で共通） */
export const STAGE_NAMES: Record<Stage, string> = { prep: '準備', explore: '探索', refine: '純化', done: '完成' }

/** 今の画面が、どの画面モードか */
export function stageOf(screen: Screen): Stage {
  switch (screen) {
    case 'net':
      return 'explore'
    case 'cut':
      return 'refine'
    case 'results':
    case 'result':
      return 'done'
    default:
      return 'prep' // resume・prep
  }
}

/**
 * 純化の、白寄り（0）→ 黄（1）。total は削る画面に入ったときの残りの語数、remaining は今残っている語数。
 * total が max 以下なら、最初から黄。それ以外は、外した割合で 0〜1 に混ぜる
 */
export function refineMix(total: number, remaining: number, max = MAX_RESULT_WORDS): number {
  if (total <= max) return 1
  return Math.min(1, Math.max(0, (total - remaining) / (total - max)))
}

/** 描き方。facet＝2.5D・flat＝今の平らな見た目・light＝光（探索。lumen）・etch＝線刻（純化。lumen） */
export type GlStyle = 'facet' | 'flat' | 'light' | 'etch'

/**
 * 描き方の選び方。classic は、デバッグ画面の style のまま。
 * lumen は、探索＝light・純化＝etch・準備と完成＝facet
 */
export function glStyle(design: LookTuning['design'], stage: Stage, style: LookTuning['style']): GlStyle {
  if (design === 'classic') return style
  if (stage === 'explore') return 'light'
  if (stage === 'refine') return 'etch'
  return 'facet'
}

/** gl/ に渡す見た目。LookTuning の style を GlStyle に替え、lumen の数も持つ */
export type GlLook = { style: GlStyle; shade: number; tag: LookTuning['tag']; lumen: LumenTuning }

/** lumen が null（classic）のときは、tuning.json の値を入れておく（classic では使わない） */
export function glLook(look: LookTuning, lumen: LumenTuning | null, stage: Stage): GlLook {
  return { style: glStyle(look.design, stage, look.style), shade: look.shade, tag: look.tag, lumen: lumen ?? FILE_TUNING.lumen }
}
