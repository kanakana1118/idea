import type { Stage } from '../stage'

// 形は 20×20 の中。輪郭の 1px がはみ出さないよう、0.5 ずつ内側に置く
const HEX = Array.from({ length: 6 }, (_, i) => {
  const a = (-90 + i * 60) * (Math.PI / 180)
  return `${(10 + 9.5 * Math.cos(a)).toFixed(2)},${(10 + 9.5 * Math.sin(a)).toFixed(2)}`
}).join(' ')

/**
 * 段階の形。準備＝円（黒）・探索＝角丸の四角（白。丸みは一辺の 28%）・純化＝六角形（黄。頂点が上）・完成＝ひし形（赤）。
 * 細い輪郭（var(--text) の 45%）は design/base.css。size は 1辺（px）
 */
export function StageGlyph({ stage, size }: { stage: Stage; size: number }) {
  let shape
  switch (stage) {
    case 'prep':
      shape = <circle cx="10" cy="10" r="9.5" fill="#07070a" />
      break
    case 'explore':
      shape = <rect x="0.5" y="0.5" width="19" height="19" rx={19 * 0.28} fill="#ffffff" />
      break
    case 'refine':
      shape = <polygon points={HEX} fill="var(--yellow)" />
      break
    case 'done':
      shape = <polygon points="10,0.5 19.5,10 10,19.5 0.5,10" fill="var(--red)" />
      break
  }
  return (
    <svg className="stage-glyph" viewBox="0 0 20 20" style={{ width: size, height: size }} aria-hidden="true" focusable="false">
      {shape}
    </svg>
  )
}
