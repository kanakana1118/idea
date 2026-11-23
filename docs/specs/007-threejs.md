# 007 Three.js への描き替え（網・星座）

- 担当: kanakana1118
- ブランチ: `feat/007-threejs`
- [docs/ui-plan.md](../ui-plan.md) の 007。網（`NetView.tsx` の Canvas 2D）と、星座（削る画面 `CutView.tsx` の SVG）を、**今と同じ動き・同じ見た目のまま** Three.js で描き替える。008 から先（一人称・光の演出・小瓶）を、Three.js の上で作るための土台
- 計画: [docs/plan/20261123-1607_007-threejs.md](../plan/20261123-1607_007-threejs.md)
- 見た目・操作は変えない。DB・バックエンドは変えない

## 決まっていること（2026-11-23、計画の承認で決めた）

- **React との組み方は、素の three**（@react-three/fiber は使わない）
- **文字は、言葉ごとに Canvas で作った文字の絵を、Three.js の板に貼る**（troika・HTML の重ね描きは使わない）
- **フォントは今のまま OS の標準**（`system-ui, sans-serif`。Mac はヒラギノ角ゴシック、Windows は游ゴシック UI・メイリオ UI など。2人の PC で形が少し違う）。フォントのファイルは入れない。替えるのは sii-nph と決めてから別の段で。指定は `gl/text.ts` の1か所の定数にする
- **入れるライブラリ**: `three@0.187.0`（dependencies）・`@types/three@0.187.0`（devDependencies）。太い線は three に同梱の `three/addons/lines/`（`LineSegments2`・`LineMaterial`）を使う。これ以外は入れない

## 1. 描き方の形

- **2つの層を重ねて描く**（今の Canvas と同じ考え方）
  - 世界の層: 線（網の線・始まりの言葉への線・辿った線）。カメラは真上から見る `OrthographicCamera`。今の `Camera { cx, cy, scale }` から、見える範囲を `cx ± w/2/scale`・`cy ± h/2/scale` にする。世界の座標の y は下向きなので、three に渡すときに上下を逆にする
  - 画面の層: 点（間引いた言葉）と文字。画面の px の `OrthographicCamera` で描く（文字と点は、拡大率によらず同じ大きさ）
- 描くのは、値（カメラ・網・画面の大きさ・文字の方式）が変わったときだけ（`requestAnimationFrame` で1回）。ずっと回し続けない
- 背景は透明（`alpha: true`）。地の色は今までどおり `body` の `--bg`
- 解像度は `devicePixelRatio`。画面の大きさが変わったら、描く大きさと線の解像度を直す
- 部品を外すときに、renderer・形・素材・文字の絵を全部捨てる（`dispose`）
- WebGL が使えないときは、網の場所に「この環境では網を描けません（WebGL が使えません）」と出して、画面は止めない

## 2. 計算（`layout.ts`。純粋な関数）

- `useIdea.ts` の型 `Marker`・`Segment`・`LineGroup` を `layout.ts` へ移す（`useIdea.ts` からは今までどおり export し直す）
- `toScreen(p, cam, size): Point` — 世界の座標 → 画面の px
- `planLabels(markers, cam, size, labelMode): { labels, dots, hits }` — 今の `NetView.tsx` の `draw` の後半（画面の外を落とす・`free` は重ならないものだけ・`step` は N 個に1個・現在地と始まりの言葉の扱い）をそのまま移す。`claim`・`LABEL_CELL_W/H`・`DOT_HIT` も移す
- `hitTest(hits, at): string | null` — 今の `up` の中の「いちばん近い言葉」をそのまま移す
- 当たり判定は今と同じく**画面の座標**で行う（three の Raycaster は使わない）

## 3. three の道具（`frontend/src/gl/`。描くだけ）

- `gl/view.ts`: renderer・2つの層の場面とカメラを作る・カメラを合わせる・描く・捨てる
- `gl/text.ts`: 文字の絵。言葉・大きさ・太字ごとに1枚、白い文字を `devicePixelRatio` 倍で Canvas に描いて `CanvasTexture` にし、使い回す（色は素材の色で付ける）
- `gl/lines.ts`: 太さ（px）・濃さが同じ線を1つの `LineSegments2` にまとめる（今の「太さごとに1本の道」と同じ）。太さは画面の px（`worldUnits: false`）
- `gl/color.ts`: CSS の変数を three の色と濃さにする。見えない要素に `color: var(--x)` を当てて計算後の色を読む（`rgba(...)` の濃さと、純化の `color-mix` も読めるようにするため）。文字列を色に直す関数は純粋な関数にする
- 点は丸い点（半径は `DOT_RADIUS`）で描く

## 4. 網（`components/NetView.tsx`）

- 受け取るもの・ポインターとホイールの扱い（移動・拡大縮小・押したか動かしたかの判定・指2本）は**今のまま**。押したら `hitTest` → `pickWord`
- 色は今と同じ変数: 網の線 `--line`、始まりの言葉への線と辿った線 `--accent`、点 `--trail`、文字 `--accent`・`--text`・`--word`・`--current`。太さ・濃さ・太字・文字の大きさも今の値
- 文字は、弱い言葉を先に描いて強い言葉を上にする
- 完成品のページも、今までどおりこの部品で描く

## 5. 削る画面の星座（`components/CutView.tsx`）

- 受け取るもの・星座の置き方（左の欄と上の欄を除いた所に `fitCamera` で収める）は今のまま
- 線: ピックの順に `--accent`、3px、濃さ 0.9。言葉: `--text`、始まりの言葉は `START_FONT` の太字、ほかは `WORD_FONT`。外した語は濃さ 0.3
- 言葉を押すと 外す ⇄ 戻す（当たり判定は `wordSize` の四角）。言葉の上では指のカーソル
- 純化で `--refine-mix` が変わったとき、線の色を `STAGE_MS` かけて移す（動きを減らす設定ではすぐ）。色は `requestAnimationFrame` の中で読む
- `index.css`: `.cut-view` を div の入れ物にし、`.cut-line`・`.cut-word` を消し、`data-switching` の対象からも外す

## 6. テスト

- 画面の自動テストは無い（今までどおり）。`cd frontend && npm run lint && npm run build` と、ヘッドレス Chrome での目視
- `npm run build` で、three の分だけ大きさの警告（500kB 超）が出ても、警告だけなら通す

## 完成の条件

- [x] 網が Three.js で描かれ、線の太さ・色・文字・点・現在地の白が、今の Canvas と同じに見える
- [x] ドラッグで移動・ホイールとピンチで拡大縮小・ボタンでカメラが滑らかに寄る（動きを減らす設定ではすぐ。この設定での目視は、まだしていない。仕組みは 006 と同じ）
- [x] 言葉を押すとピックになる。ドラッグして離しても、ピックにならない
- [x] 文字の間引きが、2つの方式（N個に1個・重ならないものだけ）とも今と同じに動く
- [x] 削る画面の星座と、完成品のページの星座が Three.js で描かれ、削る画面で言葉を押すと外す ⇄ 戻すができる。外すほど線が黄へ滑らかに移る
- [x] 約200語が出ている網で、ドラッグと拡大縮小が滑らかに動く（GPU の無い環境で、220語・線 600本が1回 10〜20ms。実機での手触りは、触って確かめる）
- [x] `npm run lint`・`npm run build` が通る
