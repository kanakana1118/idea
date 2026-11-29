/** 動きの数（1か所にまとめる） */

/** 画面モードが変わるときの、色と丸みの移り変わり（ms）。index.css の --dur-stage と同じ値にする */
export const STAGE_MS = 600

/** ボタンでカメラを動かす時間（ms。M3 の「画面の中で動く」emphasized の 500ms） */
export const MOVE_MS = 500

/** OS の「動きを減らす」設定がオンか。オンのときは、全部の演出をすぐ終わらせる */
export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** 言葉を押したときの波紋（ms）。index.css の --dur-ripple と同じ値にする */
export const RIPPLE_MS = 600

/** ピックで、辿った線が伸びる時間（ms） */
export const GROW_MS = 500

/** マウスが言葉から離れてから、虫眼鏡が現在地へ戻るまで待つ時間（ms）。虫眼鏡へ動かす間に消えないため */
export const HOVER_LEAVE_MS = 300

// ---- 動きの曲線（M3 の Easing and duration。docs/material-design.md）。小瓶の演出・カメラ・線が伸びる動きで使う ----

/** 3次ベジェ（cubic-bezier(x1, y1, x2, y2) と同じ）の曲線。t は 0〜1 */
function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sx = (s: number) => ((ax * s + bx) * s + cx) * s
  const sy = (s: number) => ((ay * s + by) * s + cy) * s
  return (t) => {
    if (t <= 0) return 0
    if (t >= 1) return 1
    let lo = 0
    let hi = 1
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2
      if (sx(mid) < t) lo = mid
      else hi = mid
    }
    return sy((lo + hi) / 2)
  }
}

const standard = bezier(0.2, 0, 0, 1)
const decelerate = bezier(0.05, 0.7, 0.1, 1) // emphasized decelerate（入る）
const accelerate = bezier(0.3, 0, 0.8, 0.15) // emphasized accelerate（出る）
// emphasized（画面の中で動く）は、CSS が無いので、Android の path を2つの3次ベジェに分けて作る
const emph1 = bezier(0.05 / 0.1667, 0, 0.1333 / 0.1667, 0.06 / 0.4)
const emph2 = bezier((0.2083 - 0.1667) / 0.8333, (0.82 - 0.4) / 0.6, (0.25 - 0.1667) / 0.8333, 1)
function emphasized(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  // 1つ目は、x が 0〜0.1667 のとき y が 0〜0.4、2つ目は x が 0.1667〜1 のとき y が 0.4〜1
  return t < 0.1667 ? 0.4 * emph1(t / 0.1667) : 0.4 + 0.6 * emph2((t - 0.1667) / 0.8333)
}
export const EASE = { standard, decelerate, accelerate, emphasized }
