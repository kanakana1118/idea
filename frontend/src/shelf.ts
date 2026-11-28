// 棚の計算（016）。純粋な関数だけ。この下は、これから足す。
/** 棚の調整できる数（tuning.json の shelf。範囲と意味は tuning.ts の TUNING_FIELDS） */
export type ShelfTuning = {
  depth: number // 穴の奥行き（口に対する、奥の壁の縮み）
  sideW: number // 左右の飾りの場所の幅（px）
}
