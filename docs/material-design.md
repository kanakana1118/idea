# Material Web と Material Design 3（M3）の使い方

- 担当: kanakana1118
- 016（小瓶と書き出し）から、Google の Material Web（`@material/web`）の部品と、Material Design 3 のガイドラインを使う。この文書は、その調査の結果と、このアプリでの決まりをまとめたもの（2026-11-29）
- 使う範囲は、016 で作る・触る所（瓶を選ぶ窓・密閉の演出・棚・詳細ページ・書き出し・確認の窓・削る画面の「完成」ボタン）だけ。ほかの画面は今のまま。広げるときは、2人で話して決める

## 優先順位（食い違ったとき）

ユーザーの指示（仕様書・計画） ＞ [decisions.md](decisions.md)・[ui-plan.md](ui-plan.md)（4つの画面モードの色・丸み・動きを減らす設定など） ＞ M3 のガイドライン ＞ Material Web の既定の見た目

## ライセンス（2026-11-29 に調べた）

| もの | ライセンス | 入り方 |
|---|---|---|
| `@material/web` 2.5.0（2026-07-15 公開） | Apache-2.0（Copyright Google）。NOTICE ファイルは無い [1] | npm（リポジトリには入らない） |
| lit・lit-html・lit-element・@lit/reactive-element・@lit/context | BSD-3-Clause（Google） | npm（`@material/web` の依存） |
| tslib | 0BSD | npm（同上） |
| Material Symbols の SVG（download・content_copy・arrow_back だけ） | Apache-2.0（Google） [2] | 形のデータを `frontend/src/icons.tsx` に写す → **リポジトリに入る** |
| M3 のガイドライン（m3.material.io） | 「All Material 3 content, guidelines, imagery, and resources are available under the Apache 2.0 or CC BY 4.0 license.」 [3] | 文章や絵は写さない。日本語で要点をまとめ、出典を書く |

- 守ること: ライセンスの写しと著作権の表示を残す（Apache-2.0 第4条(a)(c)）。写した SVG は形を変えない。M3 の文を引くときは出典（Material Design 3、Google、CC BY 4.0、URL）を書く。Google のロゴ・名前で、公式のように見せない
- 置き場所: `frontend/NOTICE.md`（frontend のライブラリと写した SVG の出典・ライセンス）、`frontend/licenses/Apache-2.0.txt`（全文）。ビルドでは `vite.config.ts` の `build.license` が、`dist/.vite/license.md` に全ライブラリのライセンスを書き出す（dist はコミットしない）
- 注意: `@material/web` は 2024-06 から保守モード（新機能・新しい部品は予定なし。最小限の保守）[4]。版は 2.5.0 に決めて使う。カード・ツールチップ・スナックバー・角を切った形・形の変化（shape morph）は無いので、自分で作る。Roboto（日本語を含まない）は読み込まず、フォントは今の `system-ui, sans-serif`

## M3 のガイドラインから使う決まり

- **窓（Dialogs）** [5]: 見出しは短くはっきりした文（あいまいな問い・謝罪・警告は避ける）。ボタンは右下にそろえ、確定は一番右・やめるはその左。2つまで。確定のラベルは、何が起きるかを表す動詞（「OK」「完了」は避ける）。開いたら最初の操作できる要素に焦点。Esc で閉じる。Web では `alertdialog`（`md-dialog type="alert"`）。ボタンは text button を2つ並べる
- **ツールチップ（Tooltips）** [6]: 説明を足すのは rich tooltip（小見出し＋本文）。カーソル・キーボードの焦点で出る。デスクトップでは要素の下の中央に出し、要素を隠さない。はみ出るときは 8px 刻みでずらす（下に入らなければ上）。離れて 1.5 秒で消える。同時に1つ。`role="tooltip"`。大事な情報をツールチップだけに置かない
- **ボタン（Buttons）** [7]: 強さは filled ＞ filled tonal ＞ outlined ＞ text。一番大事な操作だけ強く。ラベルは1〜3語・1行。アイコンはラベルの前
- **タブ（Tabs）** [8]: 同じ階層の関連する中身を分ける。内容の中の切り替えは secondary tabs
- **押したときの見た目（State layers）** [9]: 重ねる層の濃さは hover 8%・focus 10%・press 10%（`md-ripple`・`md-focus-ring` がする）。操作できる大きさは 48px 以上
- **色の差（Color & contrast）** [10]: 小さい文字は 4.5:1 以上、大きい文字と図は 3:1 以上
- **ラベル（Labeling elements）** [11]: 絵だけのボタンには、目的を表すラベル（「ボタン」などの役割の名前は入れない）。飾りの絵は支援技術から隠す（`aria-hidden`）
- **動き（Easing and duration）** [12][13]: 画面の中で動く＝emphasized（500ms）、入る＝emphasized decelerate `cubic-bezier(0.05, 0.7, 0.1, 1)`（400ms）、出る＝emphasized accelerate `cubic-bezier(0.3, 0, 0.8, 0.15)`（200ms）、小さな動き＝standard `cubic-bezier(0.2, 0, 0, 1)`（300ms）。Web に emphasized の曲線そのものは無いので、入る・出るの2つを組み合わせる。M3 Expressive のばねは使わない。**動きを減らす設定では動かさない**（このアプリの決まり）
- **角の丸み（Corner radius scale）** [14]: 10段階（none 0・extra-small 4・small 8・medium 12・large 16・large-increased 20・extra-large 28・extra-large-increased 32・extra-extra-large 48・full）。段階の大きさを変える、部品の段階を差し替える、丸い角を「角を切る（cut）」に替える、のどれも認められている。入れ子は「外の丸み − 余白 ＝ 中の丸み」（optical roundness）
- **形の考え方（Shape）** [15][16]: 形を変えて機能と気持ちをつなぐ（shape morph）。丸い形と鋭い形の対比で緊張（tension）を作る。平らな絵も、層ごとに形と動きを変えると奥行きが出る（2.5D）。変わった形は絵や飾りに控えめに使い、UI の形に決まった意味を持たせない。形の変化の API は Web には無い（自分で作る）

## このアプリでの対応づけ

### 色（`index.css` の `:root`。画面モードの変数から引く）

`--md-sys-color-primary` ← `--accent-text`、`on-primary` ← `--bg`、`surface`・`surface-container`・`surface-container-high` ← `--panel`、`on-surface` ← `--text`、`on-surface-variant` ← `--trail`、`outline`・`outline-variant` ← `--line-faint`、`secondary-container` ← `--accent` を `--panel` に 18% 混ぜた色、`on-secondary-container` ← `--text`、`scrim` ← 黒。フォントは `--md-ref-typeface-brand`・`plain` ← `system-ui, sans-serif`

### 角の丸み（4つの画面モードの「丸 → 角」を、M3 の段階に合わせる）

| | 準備（黒） | 探索（白） | 純化（黄） | 完成（赤） |
|---|---|---|---|---|
| 小さな部品 `--radius`（ボタン・入力） | full（999px） | medium 12 | extra-small 4 | 角を切る 8 |
| 入れ物 `--radius-panel`（欄・カード・窓・ポップアップ） | large-increased 20 | large 16（006 では 14） | small 8（006 では 6） | 角を切る 12 |
| Material Web の部品の中（`--radius-md`・`--radius-panel-md`） | 上と同じ | 上と同じ | 上と同じ | 0（部品の中は角を切れない） |

- 角を切るのは CSS の `corner-shape: bevel`。`@supports (corner-shape: bevel)` のときだけで、使えないブラウザでは完成は 0（四角）
- 006 で決めた角の丸みは仮の値で、sii-nph が直す前提だった。ここで M3 の段階に置き換えた。直すときも段階の中から選ぶ

### 動き

- 窓・棚のポップアップ・密閉の演出は、上の「動き」の曲線と長さを使う。動きを減らす設定（`prefers-reduced-motion`）では、窓は `quick`（動きなし）、波紋とポップアップの現れる動きは無し、密閉の演出は出さない

## 出典

1. `@material/web` のリポジトリ（LICENSE・package.json・README）: https://github.com/material-components/material-web （見た日 2026-11-29。npm の `@material/web` 2.5.0 の license・dependencies も `npm view` で確かめた）
2. Material Symbols のライセンス: https://developers.google.com/fonts/docs/material_symbols （Licensing）・https://github.com/google/material-design-icons （2026-11-29）
3. What's Material?（Get started）: https://m3.material.io/get-started （2026-11-29。ライセンスの文を本文で確認）
4. MWC の保守モードの告知: https://github.com/material-components/material-web/discussions/5642 （2026-11-29。2024-06-10 の投稿、「新機能・新しい部品の予定なし」）
5. Dialogs: https://m3.material.io/components/dialogs/guidelines ・ https://m3.material.io/components/dialogs/accessibility （2026-11-29）
6. Tooltips: https://m3.material.io/components/tooltips/guidelines ・ https://m3.material.io/components/tooltips/accessibility （2026-11-29）
7. Buttons: https://m3.material.io/components/buttons/guidelines （2026-11-29）
8. Tabs: https://m3.material.io/components/tabs/guidelines （2026-11-29）
9. State layers: https://m3.material.io/foundations/interaction/states/state-layers （2026-11-29）
10. Color & contrast: https://m3.material.io/foundations/designing/color-contrast （2026-11-29）
11. Labeling elements: https://m3.material.io/foundations/designing/elements （2026-11-29）
12. Applying easing and duration: https://m3.material.io/styles/motion/easing-and-duration/applying-easing-and-duration （2026-11-29）
13. Easing and duration tokens: https://m3.material.io/styles/motion/easing-and-duration/tokens-specs （2026-11-29）
14. Corner radius scale: https://m3.material.io/styles/shape/corner-radius-scale （2026-11-29）
15. Shape overview and principles: https://m3.material.io/styles/shape/overview-principles （2026-11-29）
16. Shape morph: https://m3.material.io/styles/shape/shape-morph （2026-11-29）

M3 のサイトは、普通の取得では題名しか取れない（JavaScript で描くため）。ヘッドレス Chrome で描かせて、本文を読んだ。
