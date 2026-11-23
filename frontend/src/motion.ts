/** 動きの数（1か所にまとめる） */

/** 画面モードが変わるときの、色と丸みの移り変わり（ms）。index.css の --dur-stage と同じ値にする */
export const STAGE_MS = 600

/** ボタンでカメラを動かす時間（ms） */
export const MOVE_MS = 400

/** OS の「動きを減らす」設定がオンか。オンのときは、全部の演出をすぐ終わらせる */
export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches
