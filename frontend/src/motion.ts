/** 動きの数（1か所にまとめる） */

/** 画面モードが変わるときの、色と丸みの移り変わり（ms）。index.css の --dur-stage と同じ値にする */
export const STAGE_MS = 600

/** ボタンでカメラを動かす時間（ms） */
export const MOVE_MS = 400

/** OS の「動きを減らす」設定がオンか。オンのときは、全部の演出をすぐ終わらせる */
export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** 言葉を押したときの波紋（ms）。index.css の --dur-ripple と同じ値にする */
export const RIPPLE_MS = 600

/** ピックで、辿った線が伸びる時間（ms） */
export const GROW_MS = 500

/** マウスが言葉から離れてから、虫眼鏡が現在地へ戻るまで待つ時間（ms）。虫眼鏡へ動かす間に消えないため */
export const HOVER_LEAVE_MS = 300
