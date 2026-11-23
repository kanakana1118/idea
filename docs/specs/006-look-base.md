# 006 見た目の土台（4つの画面モードの色と丸み・共通の部品・動き）

- 担当: kanakana1118・sii-nph
- ブランチ: `feat/006-look-base`
- [docs/ui-plan.md](../ui-plan.md) の 006。UI/UX の作り直し（デザイン案 [docs/ideas/20261123-ui-design.md](../ideas/20261123-ui-design.md)）の最初の段。4つの画面モード（準備・探索・純化・完成）ごとの色と角の丸みを変数にまとめ、画面が変わると切り替わる土台を作る。あわせて、共通の部品（ボタン・パネル・確認）と、動きを減らす設定の仕組みを作る
- 計画: [docs/plan/20261123-1531_006-look-base.md](../plan/20261123-1531_006-look-base.md)
- 画面の並び・中身は今のまま（作り直すのは 008 から）。DB・バックエンドは変えない。新しいライブラリは入れない

## 決まっていること（2026-11-23、計画の承認で決めた）

- **準備＝黒**: 背景は黒。丸みのある UI
- **探索＝白**: 背景は黒のまま。**現在地だけ白**
- **純化＝黄**: **背景は白**。アクセント（星座の線・ボタンの枠など）が、削る画面に入ったときの語数で白寄りの色、**10語以下で黄**。その間は、外した割合で滑らかに混ぜる。初めから10語以下なら、最初から黄。背景は白のまま
- **完成＝赤**: 棚（完成品の一覧と詳細）は**暗い背景に明るい線**。瓶のワンポイント（タグ・リボン）が赤。006 では赤の色の変数だけ用意する（密閉の演出で赤くするのは 016、棚の形は 012）
- 具体的な値は**仮**。`index.css` の1か所にまとめ、あとで sii-nph が直す
- 切り替えは、**色と丸みを 0.6 秒ほどで滑らかに変える**。画面の中身はすぐ入れ替わる。動きを減らす設定（`prefers-reduced-motion`）では、すぐ切り替える
- 瓶を複数の種類から選べるようにする → 016 で作る（006 では作らない。[ui-plan.md](../ui-plan.md) の 016 に書いた）

### 棚のイメージ（012・016 のための記録）

sii-nph の手描きの絵（画像は kanakana1118 の PC の `local/` にだけある。リポジトリには入れない）。

- 横に何段かの棚板が走り、いちばん下の段の板の上に、**形の違う瓶**が並ぶ: 角ばった小さな瓶（肩に段があり、角ばった栓。中に角ばった粒が浮かぶ）・細長い瓶（上が斜めの栓）・丸いフラスコ（丸い胴、細い首に栓）
- どの瓶にも、**ワンポイントの飾り**（タグ・リボン）が付く。これが赤
- 背景は暗く、線は明るい

## 1. 画面モード（`frontend/src/stage.ts`（新）。純粋な関数）

```ts
export type Stage = 'prep' | 'explore' | 'refine' | 'done'
export function stageOf(screen: Screen): Stage
export function refineMix(total: number, remaining: number, max = MAX_RESULT_WORDS): number
```

- `stageOf`: `resume`・`input`・`confirm` → `prep`、`net` → `explore`、`cut` → `refine`、`results`・`result` → `done`
- `refineMix`（0＝白寄り・1＝黄）: `total` は削る画面に入ったときの残りの語数（`useIdea.ts` の `cutTotal`。同じ言葉は1つ、外した語は数えない。`goCut` で決める）。`total <= max` なら 1。それ以外は `clamp((total - remaining) / (total - max), 0, 1)`。例: 25語で入ると、残り 25 で 0（真っ白寄り）、残り 10 で 1（黄）、残り 17 で約 0.53。外した語を戻すと、白の側へ戻る
- `App.tsx` が `document.documentElement` に `data-stage` を付け、純化のときだけ `--refine-mix`（0〜1。数字）も付ける（`useEffect`）。純化でなくなったら `--refine-mix` は外す

## 2. 色と丸みの変数（`index.css`）

`:root` に共通の変数、`:root[data-stage="prep" | "explore" | "refine" | "done"]` で段階ごとに上書きする。

- 今ある `--bg`・`--text`・`--word`・`--accent`・`--trail`・`--line`・`--line-faint` は名前を残し、段階ごとに値を変える
- 足す変数: `--current`（現在地）・`--panel`（パネルの地）・`--accent-text`（アクセント色の文字。純化では黄が読みにくいので墨）・`--radius`（ボタン・入力の角）・`--radius-panel`（パネル・カードの角）・`--yellow`・`--red`・`--dur-stage`（切り替えの時間）

仮の値:

| 段階 | 背景 | 文字 | アクセント | 丸み（ボタン／パネル） |
|---|---|---|---|---|
| 準備 | ほぼ黒 `#07070a` | 淡い灰 `#d8d8de` | 淡い灰 `#b9b9c6` | 999px（丸い）／20px |
| 探索 | 黒 `#0b0d14` | 白に近い灰 `#e6e8f0` | 白に近い灰 `#c9cddb`。`--current` は `#ffffff` | 12px／14px |
| 純化 | 白 `#fbfaf5` | 墨 `#1d1c19` | 灰 `#8d8a80` → 黄 `#d9a400` を `--refine-mix` で混ぜる（`color-mix`） | 4px／6px |
| 完成 | 暗い `#0e0b0d` | 明るい `#ece6e6` | 明るい灰 `#d6cfcf`。`--red` は `#d8443a` | 0／0 |

- `--yellow` は `#d9a400`、`--red` は `#d8443a`（全段階で同じ値。使うのは、純化のアクセントと、016 の瓶の飾り）
- 純化の言葉の文字は、読みやすさのため墨（`--text`）のまま。黄に寄るのは、星座の線・ボタンの枠・「残り n 語」の下線（黄は白い背景で文字にすると読みにくいので、文字そのものは墨）
- 今の決め打ちの色（`.dot.up`・`.dot.down`・`.warn`）は、変数 `--ok`・`--bad` にする（純化の白い背景では、濃い色に替える）
- 探索の言葉の色は、`--word`（ピックしていない言葉。暗い灰）・`--accent`（辿った言葉と線。明るい灰）・`--current`（現在地。白）。014 で属性の色にする
- 属性の色（014）は、ここでは作らない

## 3. 切り替えの動きと、動きを減らす設定（`frontend/src/motion.ts`（新））

- 動きの数を1か所に: `STAGE_MS = 600`（色と丸み）・`MOVE_MS = 400`（カメラ。今の `useIdea.ts` から移す）
- `reducedMotion(): boolean`（`matchMedia('(prefers-reduced-motion: reduce)').matches`）。`useIdea.ts` の `moveCameraTo` の中の判定は、これに置き換える
- CSS: `--dur-stage: 600ms`。`@media (prefers-reduced-motion: reduce)` で `0ms`。`body`・`button`・`input`・`textarea`・`.panel`・`.dot`・削る画面の星座の線と文字（`.cut-line`・`.cut-word`）に、`background-color`・`color`・`border-color`・`border-radius`・`stroke`・`fill` の `transition` を `var(--dur-stage)` で付ける。`opacity` は付けない（言葉を外す・戻すは今までどおりすぐ）。`STAGE_MS` と `--dur-stage` の値は、同じにして、両方にコメントで対応を書く
- `transition` は、`<html>` に `data-switching` が付いているあいだだけ効かせる。`App.tsx` が、画面モードか `--refine-mix` が変わるたびに付けて、`STAGE_MS` ＋ 50ms 後に外す（ふだんから付けると、ボタンにマウスを乗せたときの色まで遅くなるため）
- 純化で語を外して `--refine-mix` が変わるときも、同じ仕組みで滑らかに変わる（`--accent` を使う要素の `stroke`・`border-color` などが、`transition` で移る）
- 網（Canvas）は、描くたびに変数を読むので、今のまま（`NetView.tsx` の `cssVar`）。切り替えの途中の色にはならず、段階が変わった時点の色になる。現在地の言葉だけ、`Marker.color` に `'current'` を足して `--current` で描く
- 削る画面（`CutView.tsx`）の `stroke="var(--accent)"`・`fill="var(--accent)"` は、CSS のクラス（`.cut-line`・`.cut-word` の `stroke`・`fill`）に移す

## 4. 共通の部品

- **ボタン**: 今の `button`・`button.primary`・`button.icon`・`button.on` の見た目を、変数（色・`--radius`）だけで決める。React の部品は作らず、CSS のまま
- **パネル**: `.panel` のクラスを作り、地（`--panel`）・丸み（`--radius-panel`）・余白をそろえる。今の `.pick-list ol`・`.pick-empty`・`.side-panel`・`.notice`・`.undo`・`.result-item` が使う
- **確認**: `frontend/src/components/ConfirmDialog.tsx`（新）。HTML の `<dialog>` を `showModal()` で開く。「やめる」と Esc で閉じる（答えは「いいえ」）。見た目は `.panel`。`useIdea.ts` に `ask(message: string, okLabel: string): Promise<boolean>` と、開いている確認の状態（`confirm: { message, okLabel } | null`）を足し、今の `window.confirm` の3か所を置き換える。文言は今のまま。`App.tsx` で1つだけ描く

| 場所 | 文言 | OK のボタン |
|---|---|---|
| `discardDraft`（初めから） | 続きのデータは消えますが、よいですか | 消す |
| `clearPicks`（全部外す） | ピックを全部外しますか | 外す |
| `completeCurrent`（完成） | 完成にすると、この作業はもう変えられません。よいですか | 完成にする |

- 確認が開いている間、同じ確認が重ねて開かない（開いている間に `ask` が呼ばれたら、前の確認を「いいえ」で閉じて、新しい確認に替える）

## 5. テスト

- 画面の自動テストは無い（今までどおり）。`stage.ts` の `stageOf`・`refineMix` は純粋な関数なので、確かめるときは、`npm run build` と、ヘッドレス Chrome での目視（4つの画面モードのスクリーンショット）で行う
- `cd frontend && npm run lint && npm run build`、`cd backend && uv run pytest`（変えていないが、CI と同じものを通す）

## 完成の条件

- [x] 準備・探索・純化・完成で、背景・文字・アクセント・角の丸みが、上の表のとおりに変わる
- [x] 探索で、現在地だけが白で描かれる
- [x] 純化で、言葉を外すほどアクセントが黄に近づき、10語以下で黄になる。背景は白のまま
- [x] 画面が変わると、色と丸みが 0.6 秒ほどで滑らかに変わる。動きを減らす設定では、すぐ変わる（カメラの動きも今までどおり止まる）
- [x] 確認（初めから・全部外す・完成）が、ブラウザの確認ではなく、アプリの確認の部品で出る。Esc で閉じられる
- [x] `npm run lint`・`npm run build` が通る
