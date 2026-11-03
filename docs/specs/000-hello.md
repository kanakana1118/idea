# 000 試作（Hello）: 言葉を広げる最小のアプリ

- ブランチ: `feat/000-hello`
- 状態は、末尾の「完成の条件」と README の「進み具合」で分かるようにする

## 目的

「画面 → バックエンド（FastAPI）→ SQLite / embedder」の道が、端から端まで通ることを確かめる、最小のアプリを作る。

ここで作る骨組み（フォルダ構成、`index.html`、`App.tsx` の骨組み、通信の `api.ts`、バックエンド、DB、embedder）は、本番でもそのまま使う。**画面の見た目と操作は、すべて仮**で、後で作り替える。

## 全体の形

```
画面（frontend :5173）
  └─ /api/... ──→ バックエンド（backend :8000）
                     ├─ SQLite（backend/data/idea.db）
                     └─ POST /v1/embeddings ──→ embedder（:7997。ruri-v3-310m）
```

- 下に挙げるファイルは最低限のもの。分けたほうが読みやすければ、ファイルを足してよい（例: 設定の読み取り）
- Python は 3.12（`embedder/` と `backend/` にそれぞれ `.python-version`）。どちらも uv で管理する
- 画面は Node 24。`npm create vite@latest frontend -- --template react-ts` で作る
- サーバーは全部 `127.0.0.1` で待ち受ける（Mac と WSL の両方で同じにするため）

## 1. embedder（`embedder/`）

言葉をベクトルにする、小さなサーバー。

- ファイル: `pyproject.toml`、`.python-version`、`main.py`、`.env.example`
- 依存: `torch`、`sentence-transformers`、`transformers>=4.48`、`sentencepiece`、`fastapi`、`uvicorn`、`python-dotenv`
- Linux（WSL）では、torch を CPU 版の置き場から入れる（GPU 用だと数GBになるため）。`pyproject.toml` に次を書く:

  ```toml
  [tool.uv.sources]
  torch = [{ index = "pytorch-cpu", marker = "sys_platform == 'linux'" }]

  [[tool.uv.index]]
  name = "pytorch-cpu"
  url = "https://download.pytorch.org/whl/cpu"
  explicit = true
  ```

- 起動: `cd embedder && uv run uvicorn main:app --host 127.0.0.1 --port 7997`
  - `--reload` は使わない（コードを直すたびに、モデルを読み込み直さないため）
  - 起動時にモデルを1回だけ読み込む。初回は Hugging Face からモデル（約1.3GB）を取ってくる
- 環境変数（`.env` があれば読む）:
  - `EMBED_MODEL`（既定 `cl-nagoya/ruri-v3-310m`）
  - `EMBED_DEVICE`（既定は自動: Apple の GPU（mps）が使えれば `mps`、無ければ `cpu`）
- 「モデルの読み込み」と「ベクトル作り」は、1つの部品（例: `load_engine()` が返す、`encode(texts) -> list[list[float]]` を持つもの）にまとめる。後で別の仕組み（ONNX Runtime など）に差し替えやすくするため
- ベクトルは前置き（prefix）なし（空文字）で作り、`normalize_embeddings=True` で長さを1にそろえる
- API（OpenAI と同じ形。後で Infinity や TEI に替えても、バックエンドを直さずに済むように）:
  - `GET /health` → `{"ok": true, "model": "cl-nagoya/ruri-v3-310m", "device": "mps"}`
  - `POST /v1/embeddings`
    - 入力: `{"input": "夜"}` または `{"input": ["夜", "月"]}`（`model` は付いていても無視してよい）
    - 出力: `{"object": "list", "model": "...", "data": [{"object": "embedding", "index": 0, "embedding": [768個の数]}]}`
    - `input` が空なら 400

## 2. バックエンド（`backend/`）

- ファイル:
  - `pyproject.toml`、`.python-version`、`.env.example`
  - `app/main.py`（ルート）、`app/db.py`（SQLite）、`app/embed.py`（embedder の呼び出し）、`app/vectors.py`（cos類似度）、`app/seed.py`（語彙表の読み込み）
  - `data/vocab.csv`、`data/links.csv`
  - `tests/`
- 依存: `fastapi[standard]`、`httpx`、`numpy`、`python-dotenv`。テスト用に `pytest`（dev の依存）
- torch は入れない
- 起動: `cd backend && uv run fastapi dev app/main.py`（`127.0.0.1:8000`）
- 環境変数（`.env` があれば読む）:
  - `EMBED_URL`（既定 `http://127.0.0.1:7997`）
  - `EMBED_MODEL`（既定 `cl-nagoya/ruri-v3-310m`。DB に入れるベクトルに付ける名前）
  - `DB_PATH`（既定 `backend/data/idea.db`。`pathlib` で、`backend/` からの場所として組み立てる）

### embedder の呼び出し（`app/embed.py`）

- `POST {EMBED_URL}/v1/embeddings` を httpx で呼ぶ。時間切れは10秒
- embedder が止まっている・時間切れ・エラーのときは、例外を外に投げず「使えない」と分かる形で返す（画面を止めないため）
- 受け取ったベクトルは、念のため長さを1にそろえ直す

### DB（`app/db.py`）

- SQLite（Python 標準の `sqlite3`）。リクエストごとに接続を開いて閉じる
- テーブル:
  - `words(id INTEGER PRIMARY KEY, text TEXT UNIQUE NOT NULL, attrs TEXT NOT NULL DEFAULT '{}', origin TEXT NOT NULL)`
    - `attrs`: vocab.csv の `word` 以外の列を JSON にしたもの（属性の種類が決まるまでの仮の形）
    - `origin`: `vocab`（語彙表から）または `user`（ユーザーが入力した言葉）
  - `links(from_id INTEGER, to_id INTEGER, PRIMARY KEY(from_id, to_id))`（向きなしとして扱い、両方向から引く）
  - `embeddings(word_id INTEGER PRIMARY KEY, model TEXT NOT NULL, vector BLOB NOT NULL)`（長さを1にそろえた float32 をバイト列にしたもの）
  - `stock(id INTEGER PRIMARY KEY, text TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL)`
- バックエンドの起動時: テーブルが無ければ作る。`words` が空なら、vocab.csv と links.csv を読み込む（ベクトルは作らない。作るのは `app.seed`）

### 語彙表（`data/vocab.csv`・`data/links.csv`）

- 形式: UTF-8・BOMなし・LF、1行目が列名。将来の5〜10万語の語彙表と同じ形式（`docs/vocab-plan.md`）
- `vocab.csv`: 列は `word,category`。創作でよく使う言葉（季節・天気・気持ち・場所・時間・生き物・もの など）を、全部で約200語。`category` には仮の分類を入れる
- `links.csv`: 列は `from,to`。中心の10語（夜・海・月・旅・雨・猫・夢・森・手紙・星）に、それぞれ8つの関連語をつなぐ。つなぐ言葉は、全部 vocab.csv にも入れる
  - つながりは向きなしなので、`夜,月` と `月,夜` は同じ1本。中心の語どうしのつながりは、片方の向きだけ書く（全部で80本にする）

### 読み込み（`app/seed.py`）

- 実行: `cd backend && uv run python -m app.seed`（embedder を起動してから）
- 何度やり直しても同じ結果になるようにする
  - vocab.csv の言葉は、あれば `attrs` を更新し、無ければ足す
  - links.csv のつながりは、重複を飛ばす。vocab.csv に無い言葉が links.csv にあったら、その行を知らせて飛ばす
  - ベクトルが無い言葉（または `EMBED_MODEL` と違うモデルのベクトルしか無い言葉）だけ、64語ずつ embedder に送り、進み具合を表示する（10万語のとき、途中から再開できるように）
- embedder が止まっていたら、言葉とつながりだけ読み込み、「ベクトルは作れませんでした。embedder を起動して、もう一度実行してください」と表示して終わる（エラーで止めない）

### cos類似度（`app/vectors.py`）

- `EMBED_MODEL` のベクトルを全部読み込み、numpy の行列にして持っておく（言葉が増えたら作り直す）
- ベクトルは長さ1なので、cos類似度は内積で求める
- 注意: ruri-v3 の点数は、どの言葉どうしでも 0.85〜0.95 あたりに固まる（Mac で確認: 夜-月 0.923、夜-コーヒー 0.860）。順位は自然。今は点数をそのまま返す

### API

- `GET /api/health` → `{"ok": true, "embed": true, "embed_model": "cl-nagoya/ruri-v3-310m", "words": 200, "vectors": 200}`
  - `embed` は、embedder の `/health` が返ってくるかで決める
- `GET /api/expand?word=夜`
  - 前後の空白を除く。空なら 400、50字を超えたら 400
  - 言葉が DB に無ければ、`origin=user` で足す
  - ベクトルが無く、embedder が使えるなら、作って保存する（ユーザーが入れた言葉も、こうして辞書に増えていく）
  - 返すもの:

    ```json
    {
      "word": "夜",
      "links": [{"text": "月"}, {"text": "星"}],
      "similar": [{"text": "宵", "score": 0.931}],
      "notice": null
    }
    ```

    - `links`: つながり（両方向）
    - `similar`: ほかの全部の言葉との cos類似度の上位8語。自分と、`links` にある言葉は除く。`score` は小数3桁
    - `notice`: 知らせたいことがあるときの文。無ければ `null`
  - embedder が使えず、ベクトルも無いとき: `similar` は空。`notice` は「ベクトルのサーバー（embedder）を起動すると、近い言葉を探せます」
  - embedder が止まっていても、言葉にベクトルが保存済みなら、`similar` は計算して返す（ベクトルは DB にあるため）
- `GET /api/stock` → `[{"id": 1, "text": "月", "created_at": "2026-11-03T12:00:00+09:00"}]`（新しい順）
- `POST /api/stock`（`{"text": "月"}`）→ 足したもの（201）。同じ言葉が既にあれば、それを返す（200）
- `DELETE /api/stock/{id}` → 204。無ければ 404

### テスト（`backend/tests/`）

- embedder は呼ばず、ダミー（決まった言葉に決まったベクトルを返すもの）に差し替える。動いている場合と、止まっている場合の両方を試す
- DB は、テストごとに一時フォルダに作る（`DB_PATH` を変える）
- 少なくとも試すこと: health、expand（つながりと近い言葉が返る／embedder が止まっているとつながりだけ／辞書に無い言葉が足される／空の言葉は 400）、stock（足す・同じ言葉・一覧・消す・無いものを消すと 404）、seed（2回やっても数が変わらない）

## 3. 画面（`frontend/`）— 見た目と操作は、すべて仮

- 本番の UI/UX は、ユーザーがあとで指示する。ここでは、データの流れを確かめられる最低限の画面だけを作る。凝った見た目・配置・演出（アニメーションなど）は作らない
- `vite.config.ts`: `server.host` は `127.0.0.1`、`server.port` は `5173`、`/api` を `http://127.0.0.1:8000` へ転送する
- 通信（`src/api.ts`。型つき）と、画面の部品（`src/components/`）を分ける。使い回すのは `api.ts` と土台（`index.html`・`App.tsx` の骨組み）で、`components/` は作り替える前提
- `index.html` の `lang` は `ja`、タイトルは仮で「idea（試作）」
- 置くもの:
  - 入力欄と「広げる」ボタン（Enter でも広げる）、今の言葉
  - 「つながり」と「近い言葉」（点数つき）の、2つの一覧。言葉を押すと、その言葉で広げ直す
  - たどってきた言葉の道（押すと、その言葉に戻る）
  - ストック: 各言葉の「＋」で入れる。「×」で消す。読み直しても残る（DB に保存）
  - 読み込み中の表示、`notice` の表示、embedder が動いているかの表示（文字だけでよい）
- 確認: `cd frontend && npm run lint && npm run build` が通る

## やらないこと

ログイン、文章を作る AI、整理ボード、ドラッグ、公開（デプロイ）、画面のテスト、CI（別の作業で足す）

## 完成の条件

作りながら、できたものから順にチェックを付ける。

- [x] embedder: `/health` が返り、`/v1/embeddings` で 768個の数のベクトルが返る
- [x] backend: `uv run pytest` が全部通る
- [x] seed: vocab.csv（約200語）と links.csv（10語×8）が読み込める。2回やっても数が変わらない。64語ずつ送り、進み具合が出る
- [x] expand: embedder を動かした状態で、`夜` につながりと近い言葉が返る
- [x] expand: vocab.csv に無い言葉で、近い言葉が返り、DB に言葉が増える
- [x] expand: embedder を止めると、つながりだけが返り、ベクトルの無い言葉では `notice` が出る
- [x] stock: 足す・一覧・消すができ、読み直しても残る
- [x] frontend: `npm run lint && npm run build` が通り、Chrome の `http://127.0.0.1:5173` で、上の流れが画面から動く
- [x] README（準備・起動・フォルダ構成・進み具合・メモ）とルールファイルを、できたものに合わせて直した
- [x] こまめにコミットした（push と PR は、ユーザーの了承を得てから）
