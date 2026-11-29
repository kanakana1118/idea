# 010 デバッグ画面（網と線・文字とカメラ・画面モードの色を、触りながら変えて、コードに書き込む）

- 担当: kanakana1118
- ブランチ: `feat/010-debug`
- [docs/ui-plan.md](../ui-plan.md) の 010。デザイン案（[docs/ideas/20261123-ui-design.md](../ideas/20261123-ui-design.md) の「5.」）の 1・2 の数と、4つの画面モードの色を、画面を触りながら変えられるようにする
- 計画: [docs/plan/20261123-1720_010-debug.md](../plan/20261123-1720_010-debug.md)
- 作らないもの: エフェクト（粒子・揺らぎ）と属性の色の効き具合（014・015）・角の丸み・地平線のフェード距離（017 の一人称視点で足す）。新しいライブラリは入れない。DB の形は変えない

## 決まっていること（2026-11-23、計画の承認で決まった）

- 開き方はキー操作（Ctrl+Alt+Shift+D。最初は Ctrl+Shift+D にしたが、Chrome の「すべてのタブをブックマーク」と重なり、Windows で開けないため、2026-11-23 に変えた）。ふだんの画面には何も増やさない
- 決めた数と色は、ボタンでコードに書き込む（`frontend/src/tuning.json` の1か所。開発用のサーバーが書き換える）。書き込まずに読み直すと、ファイルの値に戻る
- 網を作るときの数は、次の「生成する」と「この数で作り直す」で効く
- 色も変えられる（ユーザーの指示）


## 1. 調整できる数（`frontend/src/tuning.json`（新）・`tuning.ts`（新））

| まとまり | 数 | 初期値（今の値） | いつ効くか |
|---|---|---|---|
| 網 | 枝の本数 `branches` | 6（1〜8） | 次の生成・作り直し |
| 網 | 意外な枝の確率 `randomRates`（意外さのつまみの5段それぞれ） | 0, 0.05, 0.10, 0.20, 0.30（各 0〜1） | 次の生成・作り直し |
| 網 | 始まりの言葉への補助線の閾値 `nearScore` | 0.9（0.5〜1） | 次の生成・作り直し |
| 線 | 線の長さ `lineLength`（今の `FIRST_LENGTH`） | 130 | その場で |
| 線 | 太さの方式 `widthMethod` | `minmax`（`minmax`／`rank`） | その場で |
| 線 | 太さの最小・最大 `widthMin`・`widthMax`（px） | 1・8 | その場で |
| 文字 | 文字の間引き方式 `labelMode` | `free`（`step`／`free`／`all`＝全部表示。021 の後に足した） | その場で |
| 文字 | フォントの大きさ `startFont`・`wordFont`（px） | 20・14 | その場で（網・削る・完成品のページ） |
| カメラ | ズームの範囲 `minScale`・`maxScale` | 0.05・2 | その場で |

- 範囲（最小・最大・刻み）と、パネルに出す名前は `tuning.ts` の一覧（`TUNING_FIELDS`）に書く。015 から先の段は、ここに自分の数を足す
- `tuning.ts` の純粋な関数 `cleanTuning(raw)`: 足りない数は初期値、範囲の外は範囲に収める（`widthMin ≤ widthMax`・`minScale < maxScale` も守る）
- 今の定数（`layout.ts` の `FIRST_LENGTH`・`WIDTH_METHOD`・`WIDTH_MIN`・`WIDTH_MAX`・`START_FONT`・`WORD_FONT`・`MIN_SCALE`・`MAX_SCALE`）は、`tuning.json` の値を初期値として読むだけにする（数を書くのは json の1か所）

## 1b. 画面モードの色（`tuning.json`・`tuning.ts`・`main.tsx`・`App.tsx`・`index.css`）

- 変えられる色（4つの画面モード `prep`・`explore`・`refine`・`done` それぞれ）: `bg`・`panel`・`text`・`word`・`accent`・`current`・`trail`・`line`・`line-faint`・`ok`・`bad`。全体で1つ: `yellow`・`red`。純化の `accent` は今までどおり「黄と灰色を、外した割合で混ぜる」式のままで、灰色の側（今の `#8d8a80`）を `refine` の `accent-base` として変えられるようにする
- 値は `#rrggbb`、濃さのある色（`line`・`line-faint` など）は `#rrggbbaa`。初期値は今の `index.css` の値を写したもの（`rgba(…, 0.35)` は同じ色の `#rrggbbaa` にする。見た目は変わらない）
- **色の置き場所を `tuning.json` の1か所に移す**: `index.css` の `data-stage` の段から色の値を消し（角の丸み・`accent-text`・純化の混ぜる式は CSS に残す）、`tuning.ts` の純粋な関数 `stageCss(colors)` が `:root[data-stage='…'] { --bg: …; … }` の CSS の文字を作る。`main.tsx` で最初の描画の前に `<style>` として入れ（ちらつかないように）、色を変えたら `App.tsx` がその中身を書き換える。画面モードが変わるときの滑らかな移り変わり（006）は今のまま効く
- Three.js の色は、今までどおり CSS の変数から読む（`gl/color.ts`）。色を変えたら網を描き直す
- パネル: 「色」のまとまりに、画面モードの切り替え（今の画面モードを先に選んでおく）と、色ごとの色見本（`<input type="color">`）＋濃さのスライダー（濃さのある色だけ）。ほかの画面モードの色を変えても、その画面に行ったときに効く
- 書き込みの検査（下の 5）では、色は `#rrggbb`・`#rrggbbaa` の形だけ通す
- AGENTS.md の「画面モードごとの色と角の丸みは `index.css` の `data-stage` の変数」は「色は `tuning.json`、角の丸みは `index.css`」に直す

## 2. 数を計算に通す（`layout.ts`・`useIdea.ts`・`CutView.tsx`）

- `layout.ts` の関数に、数を引数で渡せるようにする（省くと初期値）: `revealLayout(…, length)`・`maxEdge(length)`（今の `MAX_EDGE` ＝ 長さ × 2.2）・`edgeLevels(edges, method)`・`edgeWidth(level, min, max)`・`zoomAt` と `fitCamera` のズームの範囲
- `useIdea(size, tuning)`: 配置・線・文字の大きさ・カメラに `tuning` を使う。`labelMode` の状態は `tuning` に移す
- 右下の「文字 N個に1個／重ならないものだけ」の切り替えは消す（009 で「010 でデバッグ画面へ移す」と決めた）
- 生成のとき、`createWork` に `branches`・`random_rate`（＝ `randomRates[level]`）・`near_score` を渡す
- 削る画面（`CutView`）のフォントも `tuning` から渡す

## 3. バックエンド: 補助線の閾値を API で受け取る（`backend/app/main.py`・`tree.py`）

- `POST /api/works` の入力に `near_score`（数、省略可。0〜1。範囲の外は 400）。省くと `tree.NEAR_START_SCORE`（0.9）
- 作業の設定（`works.settings` の JSON）に `near_score` を足して残す。`get_work` の `_add_near_starts` は、その作業の `near_score` で線を引く（古い作業で無ければ 0.9）
- 表・列は変えないので、`SCHEMA_VERSION` は上げない（JSON の中に1つ足すだけ）
- `tree.py` の「デバッグ画面ができるまで、ここで変える」のコメントを直す（画面から渡す数の初期値は `tuning.json`、ここは API で省いたときの値）
- フロントの型 `WorkSettings`・`CreateWorkInput` に `near_score` を足す

## 4. デバッグ画面（`components/DebugPanel.tsx`（新）・`App.tsx`・`index.css`）

- Ctrl+Alt+Shift+D（Mac も Ctrl・Option）で開く・閉じる（どの画面でも。入力欄に文字を入れている間も効く。ブラウザの同じキーの動きは止める）。パネルの × でも閉じる
- 右側のパネル。まとまりごとに見出し（「網（次の生成・作り直しで効く）」「線」「文字とカメラ」）。数はスライダー＋値の表示、方式はボタンの切り替え
- ボタン:
  - 「この数で作り直す」: 網の画面で作業中のときだけ押せる。確認「ピックは消えます。この数で網を作り直しますか」→ 同じ始まりの言葉・同じ seed・同じ意外さの段で `createWork`（前の作業中の網は、今までどおり消える）→ 網の画面のまま
  - 「ファイルの値に戻す」: `tuning.json` の値に戻す
  - 「コードに書き込む」: 下の 5 で `tuning.json` を書き換える。書き込んでいない変更があるときは「書き込んでいない変更があります」と出す。開発用のサーバーでないとき（`npm run build` の後など）は、書き込めない旨を通知
- 見た目は 006 の変数（パネル・ボタン）のまま。網のドラッグ・押す判定に巻き込まないよう、`.net` の外に置く

## 5. コードに書き込む（`frontend/vite.config.ts`）

- `vite.config.ts` に、開発のときだけ動く小さなプラグインを書く（ライブラリは足さない。Node の `fs`・`path` だけ）: `POST /__tuning` で JSON を受け取り、今の `tuning.json` と同じ名前の数がそろい、型が同じときだけ、`src/tuning.json` に書く（2文字の字下げ・末尾に改行・UTF-8）。違えば 400
- 自分で書いた直後は、Vite の読み直し（HMR）でページが読み直されないようにする（`handleHotUpdate` で、その1回だけ止める。人の手や git pull で変わったときは、今までどおり読み直す）
- 待ち受けは今までどおり `127.0.0.1` だけ

## 6. テスト

- `backend/tests/test_works.py`: `near_score` が設定に残る・閾値を 1 にすると近さで引く線が消える（保存した線は残る）・範囲の外は 400・省くと 0.9
- 画面の自動テストは無い（今までどおり）。`cd frontend && npm run lint && npm run build`、`cd backend && uv run pytest`
- 目視: 本物の DB のコピーで、ヘッドレス Chrome（Playwright。リポジトリには入れない）。Ctrl+Alt+Shift+D で開閉・線の長さ／太さの方式／最小最大／フォント／間引き方式を変えると網がその場で変わる・ズームの範囲が効く・色を移した前後で4つの画面モードのスクリーンショットが同じ・色を変えるとその場で変わり、画面モードを替えると移り変わりながら変わる・枝の本数を変えて「作り直す」→ 確認 → 枝の数が変わる・「コードに書き込む」→ `tuning.json` が変わり、ページは読み直されない → 読み直すと書き込んだ値で始まる（確かめたら `git checkout` で json を元に戻す）

## 完成の条件

- [x] Ctrl+Alt+Shift+D でデバッグ画面が開き・閉じ、ふだんの画面には何も増えていない
- [x] 線の長さ・太さの方式と最小最大・文字の間引き方式・フォントの大きさ・ズームの範囲を変えると、網と見た目がその場で変わる
- [x] 4つの画面モードの色を変えると、画面（パネル・ボタン・網の線と文字）の色がその場で変わる
- [x] 枝の本数・意外な枝の確率・補助線の閾値を変えると、次の生成と「この数で作り直す」（確認つき）で網が変わる
- [x] 「コードに書き込む」で `frontend/src/tuning.json` が書き換わり、読み直すとその値で始まる
- [x] `npm run lint`・`npm run build`・`uv run pytest` が通る
