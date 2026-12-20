// 準備の「調合の円」の点の、画面上の位置と色を読む（lumen の P2）。DOM を読む（PrepDial.tsx の circle.dial-dot[data-word]）ので、純粋ではない。
// 「生成する」を押した瞬間に1回だけ読み、フラスコに入る演出（entry.ts の origins・starts）の、粒の出発点にする。
import type { Rgb } from './attrColor'
import { parseColor } from './gl/color'

/** 点1つ: 画面の px での中心と半径、色（読めなければ null） */
export type DialDot = { x: number; y: number; r: number; color: Rgb | null }

/**
 * 言葉 → 円の点。中心が画面の外にある点（狭い幅で円がスクロールで隠れている、など）・大きさが 0 の点（円が出ていない）は入れない。
 * 同じ言葉の点が2つあるときは、最初のもの
 */
export function readDialDots(): Record<string, DialDot> {
  const out: Record<string, DialDot> = {}
  const vw = window.innerWidth
  const vh = window.innerHeight
  for (const el of document.querySelectorAll<SVGCircleElement>('.prep-dial .dial-dot[data-word]')) {
    const word = el.dataset.word
    if (!word || out[word]) continue
    const b = el.getBoundingClientRect()
    if (b.width <= 0 || b.height <= 0) continue
    const x = b.left + b.width / 2
    const y = b.top + b.height / 2
    if (x < 0 || x > vw || y < 0 || y > vh) continue
    const c = parseColor(getComputedStyle(el).fill)
    out[word] = { x, y, r: Math.max(b.width, b.height) / 2, color: c ? { r: c.r, g: c.g, b: c.b } : null }
  }
  return out
}
