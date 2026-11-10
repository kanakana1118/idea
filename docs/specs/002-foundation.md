# 002 土台（よく使う語 約1.9万語の語彙表・DB の版と作り直しの手順）

- 担当: kanakana1118
- ブランチ: `feat/002-foundation`
- [docs/mvp.md](../mvp.md) の「6.」の最初の段階。003（網）で網の質を試すため、JMdict の「よく使う語」を全部入れる。あわせて、003 以降で DB の表を変えていくための「DB の版」と、作り直しの手順を作る
- 画面と API の入出力は変えない（001 のまま動き、近い言葉が1.9万語の中から出る）

## 1. 語彙表 `backend/data/vocab_common.csv` と、作るスクリプト

- 新しいスクリプト `backend/scripts/build_common_vocab.py`
  - 動かし方: `cd backend && uv run python scripts/build_common_vocab.py`（引数 `--zip`・`--out` は省略できる）
  - 整え方は `sample_jmdict.py` の `candidates()` と `find_zip()` を import して、そのまま使う。`sample_jmdict.py` は変えない
  - `common == "1"` の語を**全部**（無作為には選ばない）、`candidates()` の順（`jmdict_id` の小さい順）で書く
  - 列: `word`・`reading`・`pos`・`common`・`gloss`・`jmdict_id`（属性の列は持たない）。UTF-8・LF・1行目が列名
  - 終わったら、元のデータの名前・JMdict の日付・書き出した語の数を表示する
- 出来上がり: 19,167語（JMdict 2026-11-02）。同じ元のデータなら、何度作っても同じファイルになる

## 2. 読み込み（`backend/app/db.py` の `load_vocab`）

- 読むファイル: `vocab_common.csv` → `vocab.csv` の順。`vocab_common.csv` は無くてもよい（無ければ `vocab.csv` だけ。`backend/tests/data/` は、このファイルを置かない）
- 先に2つのファイルを1つにまとめてから、DB に書く（同じ言葉は1行）
  - `attrs`（JSON）: 今と同じく「`word` 以外の全部の列」。両方にある言葉は、`vocab.csv` の行を使う
  - `common`: どちらかのファイルで `common` 列が `1` なら 1、それ以外（列が無い・空・0）は 0
- 戻り値の `words_added`・`words_updated` は、まとめた後の言葉の数で数える（1回目: 19,217語の追加、2回目: 19,217語の更新）。links の読み込みは今のまま（003 で消す）
- 何度やっても同じ結果になる（今と同じ）

## 3. DB の形と版

- `words` に列を足す: `common INTEGER NOT NULL DEFAULT 0`。その場で足した言葉（`origin = 'user'`）は 0。索引は付けない（1.9万行なので要らない）
- ほかの表（`links`・`embeddings`・`stock`）は変えない
- 版: `db.py` に `SCHEMA_VERSION = 1`（000・001 の DB は、版の番号を持たない＝0）。DB の形を変えるたびに1つ上げる
- 開くとき（`init_db()` と seed の両方。共通の関数にまとめる）
  - 表が1つも無い新しい DB: 表を作り、`PRAGMA user_version = SCHEMA_VERSION` を書く
  - 版が `SCHEMA_VERSION` と同じ: 今までどおり
  - 版が違う: 何も書き換えずに止める。例外 `db.SchemaVersionError` に、案内を入れる
    - 案内: 「DB の形が古いか新しいため、使えません（この DB の版 0・いまの版 1）。DB を作り直してください: rm <DB の場所> && cd backend && uv run python -m app.seed」（DB の場所は `config.db_path()`。画面には出ず、ターミナルに出るだけ）
  - バックエンドの起動（`fastapi dev`）は、この例外で止まる。seed は案内を表示して、終了コード 1 で終わる
- API の入出力は変えない（`/api/health` にも足さない）

## 4. seed（`backend/app/seed.py`）

- 1行目の表示に、よく使う語の数を足す（例「言葉: 追加 19217・更新 0（よく使う語 19167）/ つながり: …」）
- 戻り値に `common`（`words.common = 1` の数）を足す: `{"words", "links", "vectors", "common"}`
- 時間の目安: Mac 約1.5分・Windows 約17分（Mac は実際に測って書き直す）

## 5. テスト

- 2つのファイルのまとめ: 両方にある語は1行・`attrs` は vocab.csv の値・`common` が正しい・件数（tmp_path に小さな CSV を2つ作る）
- 2回読んでも同じ（追加 0・更新が全部）
- `vocab_common.csv` が無くても読める（テスト用の200語。`common` は全部 0）
- その場で足した言葉は `common = 0`
- 新しい DB は `user_version == SCHEMA_VERSION`
- 古い形の DB（`common` の無い `words` を作っただけ、版 0）で、`init_db()` が `SchemaVersionError` を投げ、DB を書き換えない。`seed.run()` は案内を表示して `SystemExit(1)`。`TestClient(app)` の起動も止まる
- 今のテストの件数の確かめ（`{"words": 200, "links": 80, "vectors": 200}`）に `common: 0` を足す

## 完成の条件

- [ ] スクリプトで `vocab_common.csv`（19,167語）ができ、もう一度作っても差分が出ない
- [ ] 新しい DB に seed すると、言葉 19,217（よく使う語 19,167 ＋ vocab.csv のそれ以外の50語）・ベクトル 19,217 になる。2回目は何も増えない
- [ ] 001 の DB（版 0）のままバックエンドを起動すると、止まって作り直しの案内が出る
- [ ] 001 の画面で「夜」などを広げると、1.9万語の中から近い言葉が出る
- [ ] `uv run pytest`・`npm run lint`・`npm run build` が通る
- [ ] README・AGENTS.md・NOTICE.md・tasks.md を直した
