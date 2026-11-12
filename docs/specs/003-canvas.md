# 003 の試作: Canvas で全部の言葉を網にする

- 担当: kanakana1118
- ブランチ: `feat/003-canvas`（`feat/003-net` から切った試作。採用が決まったら清書する）
- 計画: [docs/plan/20261112-1812_canvas-all-words.md](../plan/20261112-1812_canvas-all-words.md)
- 目的: 語彙表の全部の言葉（約1.9万語）を網にして、Canvas で描く。今の版（生成した網だけ・DOM）と、sii-nph に見比べてもらう

## 決まっていること

- 網のつなぎ方: 今と同じ枝の広げ方を、新しい言葉が出なくなるまで続ける。届かなかった語彙の言葉は、網の中でいちばん近い言葉に1本つなぐ。段の数の設定は使わない
- 配置は、放射状と UMAP の地図を、ボタンで切り替える
- DB の版は上げない（2 のまま。版3は 004 で使う見込み）。`word_positions` を、起動のときに足す

## 1. DB

```sql
CREATE TABLE IF NOT EXISTS word_positions (
    layout TEXT NOT NULL,   -- 地図の種類の名前（今は 'umap'）
    word_id INTEGER NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    model TEXT NOT NULL,
    PRIMARY KEY (layout, word_id)
);
```

## 2. 地図（UMAP）

- embedder: `POST /v1/umap`。入力 `{"vectors": base64（float32）, "n", "dim", "seed"}`、出力 `{"positions": [[x, y], …]}`。`n_neighbors=15`・`min_dist=0.1`・`metric="cosine"`・`random_state=seed`
- `cd backend && uv run python -m app.make_map`: 語彙の言葉（`origin = 'vocab'`）のベクトルから、`word_positions`（`layout = 'umap'`）を作り直す。時間切れ30分。かかった時間を表示する
- 語彙に無い言葉の場所: 生成のときに、近い語彙の言葉5語の場所を、点数で重み付けして平均する（保存しない）

## 3. API

- `POST /api/works`: `depth` は受け取るが使わない。作業の形の `nodes` に `maps`（`{"umap": [x, y]}`。無ければ `{}`）を足す
- つなぎ方:
  1. 始まりの言葉どうしは、全部の組に線を引く（今のまま）
  2. 枝を広げる（親1つにつき B 本・意外な枝・線のある言葉は飛ばす）。新しい言葉が出なくなるまで。近い順は、上位 B＋32 語だけを `argpartition` で選ぶ（足りなければ全部を並べ替える）。掛け算は親1,000語ずつ
  3. 届かなかったベクトルのある語彙の言葉を、id の順に、2. が終わった時点の網でいちばん近い言葉に1本つなぐ（点数は cos類似度、意外な枝ではない）
- `nodes` の `depth` は、始まりの言葉から線をたどった数

## 4. 画面

- `NetView` を `<canvas>` で描く。見える線だけを、太さの段ごとにまとめて描く。間引き・色・太さは今のまま
- 操作（ドラッグ・ホイール・指2本・「＋」「−」「文字全部」「全体」）は今のまま。ボタンの動きは JS で少しずつ動かす（`prefers-reduced-motion` のときは動かさない）
- 上に「配置: 放射状 ⇄ 地図」の切り替え。切り替えたら最初のカメラに戻す。地図が無いときは押せず、作り方を知らせる
- 放射状の重なり押し離しは、マス目で近くの言葉だけ比べる。地図は、座標を言葉の四角の面積の約2倍に広げ、同じ押し離しをかける

## 完成の条件

- [ ] 1〜5語から、語彙表の全部の言葉が入った網ができる
- [ ] `make_map` で地図が DB に入り、放射状と地図を切り替えられる
- [ ] 1.9万語で、移動・拡大縮小がカクつかない（かかった時間を README のメモに書く）
- [ ] `uv run pytest`・`npm run lint`・`npm run build` が通る
- [ ] README・仕様書・tasks.md・worklog を直した
