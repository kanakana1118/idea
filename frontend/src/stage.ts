import { MAX_RESULT_WORDS, type Screen } from './useIdea'

/** 画面モード（4段階）。準備＝黒・探索＝白・純化（削る）＝黄・完成＝赤。色と角の丸みは index.css の data-stage で切り替える */
export type Stage = 'prep' | 'explore' | 'refine' | 'done'

/** 今の画面が、どの画面モードか。sealed は、密閉の演出で栓をした後か（瓶を選ぶ画面は、栓をするまで純化のまま） */
export function stageOf(screen: Screen, sealed = false): Stage {
  switch (screen) {
    case 'net':
      return 'explore'
    case 'cut':
      return 'refine'
    case 'vessel':
      return sealed ? 'done' : 'refine'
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
