# 014 属性の色（言葉の文字の色・輪郭光・ピックした語のまわりの光）

- 担当: kanakana1118
- ブランチ: `feat/014-attr-color`
- [docs/ui-plan.md](../ui-plan.md) の 014。網の言葉の文字を、その語の属性（色相・彩度・明度）の色にし、ピックした語は属性の色をまわりの光に引き継ぐ。属性を `word_attrs` の表に移し、網の言葉と完成品に付けて返す
- 計画: [docs/plan/20261123-2040_014-attr-color.md](../plan/20261123-2040_014-attr-color.md)
- 作らないもの: 辿った線・伸びる線の色（三人称の線は無彩色のまま。前の語 → 次の語の色のグラデーションは 017 の一人称）、4元素の線の形・季節の粒子（015）、小瓶の色（016）、絞り込み（018）、属性の推定の取り込み・直す画面。棚のカードの絵は変えない。新しいライブラリは入れない

## 決まっていること（2026-11-23、計画の承認で決めた）

- ピックしていない語: **文字の色を属性の色にする**。背景との明るさの差が小さい語（暗い紺・黒など）にだけ、**細い輪郭光**（文字の外側の細い縁）を付ける
- ピックした語・現在地: **文字は今の読みやすい色のまま**、後ろに属性の色の**まわりの光**（やわらかい丸い光）を敷く
- **三人称の線は今の無彩色のまま**（網の線・辿った線・伸びる線）。※辿った線だけは、015 で行き先の語の色を薄く混ぜるように改めた（[015-grow-effects.md](015-grow-effects.md)）
- 範囲: 網（探索）と、詳細ページの「当時の網」、**星座**（削る画面・詳細ページ。残す語にまわりの光。外した語の点・骨組みには付けない）。棚のカードの絵は変えない
- 属性は `word_attrs` の表に置く（速さのためではなく、複数の値と値の出どころ（語彙表・推定・編集）を持てる形にするため）
- 属性の無い語（今は `vocab.csv` の約200語以外）は、色・光を付けず、今までの中立の色のまま

## 1. DB（版 5 → 6）

- 表 `word_attrs`: `id INTEGER PRIMARY KEY`・`word_id INTEGER NOT NULL`（`words.id`）・`attr TEXT NOT NULL`・`value_text TEXT`・`value_num REAL`・`origin TEXT NOT NULL`（今は `vocab` だけ。あとで `estimate`・`edit`）。索引 `word_attrs_word (word_id)`・`word_attrs_value (attr, value_text)`
- 属性の名前（語彙表の列名のまま）と値（[decisions.md](../decisions.md) の「5.」の値だけ通す。`backend/app/attrs.py`）
  - 文字・1つ: `hue`（赤・黄赤・黄・黄緑・緑・青緑・青・青紫・紫・赤紫・無彩色）・`season`（春夏秋冬・季節なし）・`category`（9種）
  - 文字・複数（語彙表では `|` 区切り。1値1行）: `senses`（味覚・聴覚・視覚・触覚・嗅覚）・`emotions`（喜怒哀楽・感情なし）
  - 数: `saturation`・`lightness`（0〜10 の整数）・`hot_cold`・`wet_dry`（-1〜1）
  - 空の値は行を作らない。読めない値（一覧に無い・範囲の外・整数でない）は行を作らず、seed のときに個数を出す
- `load_vocab`: 語彙表の列を、属性の列と、そうでない列に分ける。属性の列は、`origin = 'vocab'` の行を消して入れ直す（何度やっても同じ。推定・編集の行は触らない）。`words.attrs`（JSON）には、**属性ではない列**（読み・品詞・語釈・JMdict の番号・メモなど）だけを残す
- `SCHEMA_VERSION = 6`、`MIGRATIONS[5]` で表と索引を足す。移すとき、`words.attrs` にある属性の値を `word_attrs` へ移し、`words.attrs` から取り除く（`attrs.backfill_from_words`）。語彙表は読み直さず、言葉・ベクトルは変えない。起動のときに自動で移る（作り直しは要らない）
- 複数の行がある属性の使い方（`attrs.get_attrs`）: 編集 > 推定 > 語彙表 の順に、いちばん強い出どころの値を使う

## 2. API

- 形 `WordAttrs`: `{hue, saturation, lightness, season, hot_cold, wet_dry, category: 値|null, senses: [], emotions: []}`。属性の無い語は、全部 null・空の配列
- 作業（`GET/POST /api/works…` の `nodes` の1件ずつ）に `attrs: WordAttrs`
- `GET /api/results` の1件に `attrs: {語: WordAttrs}`（削った後の語の分。小瓶（016）のため）

## 3. 色の計算（`frontend/src/attrColor.ts`。純粋な関数）

- `attrRgb(attrs, chroma)`: 色相と明度があるときだけ色にする（無ければ null）。CIELAB の LCh: L* = 明度 × 10、C* = 彩度 × `chroma`（彩度が無ければ 5。無彩色は 0）、色相の角度は `HUE_ANGLE`（赤 30・黄赤 65・黄 100・黄緑 125・緑 150・青緑 190・青 250・青紫 285・紫 320・赤紫 350。仮）。sRGB の外に出たら C* を下げて収める
- `contrast(a, b)`（WCAG と同じ明るさの比）・`needsHalo(色, 背景, しきい値)`（比がしきい値より小さければ輪郭光）・`colorByWord(nodes, chroma)`（言葉 → 色）

## 4. 描く

- `layout.ts`: `Marker`・`LabelDraw` に `tint`（ピックしていない語の文字の色）と `glow`（ピックした語・現在地のまわりの光の色）、`DotDraw` にも `tint`・`glow`。`netScene` に `chroma` を渡す。始まりの言葉も、ピックしていなければ `tint`
- `gl/view.ts`: 文字は `tint` の色。背景（`--bg`）に沈む色なら、`gl/text.ts` の縁だけの絵（`get(..., halo = true)`）を `--text` の色で後ろに描く。点は1つずつ色を変えられる（`InstanceLayer`）。沈む色の点には淡い輪を下に敷く。まわりの光は `GlowLayer`（中心が濃い丸い絵を、色と大きさを変えて重ねる。点の下）
- 星座（`CutView.tsx`）: 残す語（文字）に `glow`。色は `App.tsx` が `colorByWord` で作って渡す（削る画面は `work.nodes`・詳細は `resultWork.nodes`）

## 5. 調整できる数（`tuning.json` の `attr`・デバッグ画面の「属性の色」。値は仮。すべてその場で効く）

| 名前 | 初期値 | 範囲 | 意味 |
|---|---|---|---|
| `chroma` | 6 | 0〜10 | 彩度1あたりの鮮やかさ（C*） |
| `haloContrast` | 2.5 | 1〜8 | 背景との明るさの比がこれより小さい語に輪郭光 |
| `haloAlpha` | 0.5 | 0〜1 | 輪郭光の濃さ |
| `glowRadius` | 18 | 0〜60 | まわりの光の広がり（px） |
| `glowAlpha` | 0.35 | 0〜1 | まわりの光の濃さ |

## 6. テスト

- `cd backend && uv run pytest`（`test_attrs.py`: 値の読み方・読めない値・五感の複数行・入れ直し・推定と編集の扱い・作業と完成品に付く形。`test_db.py`: 版 5 → 6 の移し方と、移した DB と新しい DB の形が同じ・索引）
- `cd frontend && npm run lint && npm run build`
- 目視（ヘッドレス Chrome。リポジトリには入れない）: 属性のある語で網を作る → 文字が色で見分けられる・属性の無い語は今の色 → 暗い語（例「最深」「背広」）に輪郭光 → ピックすると文字が読みやすい色になり、まわりに光・線は無彩色のまま → 削る画面の星座の残す語に光 → デバッグ画面の「属性の色」の数がその場で効く

## 完成の条件

- [x] `word_attrs` の表（版 6。版 5 から自動で移り、`words.attrs` の属性が移る）がある
- [x] 作業の `nodes` と完成品の一覧に、属性が付いて返る
- [x] 網で、属性のある語の文字が属性の色になり、背景に沈む語に輪郭光が付く。属性の無い語は今の色
- [x] ピックした語は文字が読みやすい色のまま、まわりに属性の色の光が出る。網の線は今の無彩色のまま
- [x] 削る画面と詳細ページの星座の残す語に、まわりの光が出る
- [x] デバッグ画面で「属性の色」の数を変えられる
- [x] `npm run lint`・`npm run build`・`uv run pytest` が通る
