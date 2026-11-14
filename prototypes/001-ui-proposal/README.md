# 試作001バージョン（写し）

試作001「言葉の中を歩く」（[docs/specs/001-ui-proposal.md](../../docs/specs/001-ui-proposal.md)）が完成した時点の、embedder・backend・frontend の丸ごとの写し（2026-11-12、コミット `5a971bf` から）。

本体（リポジトリ直下の `embedder/`・`backend/`・`frontend/`）は、MVP 003 の作業（[docs/specs/003-net.md](../../docs/specs/003-net.md)）で、網の画面に置き換わった。ここは、そのとき作ったものを残しておく場所。

**このフォルダの中は直さない**（読むだけ。直すのは本体）。

## 動かし方

本体と同じ手順を、このフォルダの中で行う。DB（`backend/data/idea.db`）も、このフォルダの中に別にできる。語彙表は、当時の手書きの200語（`backend/data/vocab.csv`）と、つながり（`links.csv`）。

```sh
cd prototypes/001-ui-proposal/embedder && uv sync && uv run uvicorn main:app --host 127.0.0.1 --port 7997
cd prototypes/001-ui-proposal/backend && uv sync && uv run python -m app.seed && uv run fastapi dev app/main.py
cd prototypes/001-ui-proposal/frontend && npm install && npm run dev
```

Chrome で http://127.0.0.1:5173 を開く。

- 本体と同じポート（7997・8000・5173）を使うので、本体のサーバーを止めてから動かす
- embedder は本体のものと同じ形なので、本体の embedder が動いていれば、それを使ってもよい（このフォルダで `uv sync` すると、torch などがもう1組入って、約1GB増えるため）
