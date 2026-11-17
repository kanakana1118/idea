# Windows 環境での DB 作り直しと seed の計測

[docs/rebuild-db-windows.md](../rebuild-db-windows.md) の手順に従って、古い DB（版 `0`）を最新の版 `2` へ作り直し、各処理時間を計測して記録に残す。

## 前提の確認

- MVP 003（網）はマージ済み（`docs/tasks.md` と `README.md` に `[x]`、PR `#14` がマージ済み、未マージの 003 PR なし）
- アプリが求める DB の版: `SCHEMA_VERSION = 2`（`backend/app/db.py`）
- 既存の `backend/data/idea.db` の版: `0`（約 896KB）
- `backend/data/vocab_common.csv`: `19,168` 行（19,167 語）、`DB_PATH` 設定なし
- やり方: 「計測する」（既定）。作業ブランチ: `docs/machines-seed-time`

## 作業手順

1. 計画ファイルをコミットし、`backend`・`embedder` の依存同期（`uv sync`）と `frontend` の依存同期（`npm install`）を済ませる
2. `embedder` を `127.0.0.1:7997` で起動し、`/health` で `"ok": true` と `"device": "cpu"` を確認する
3. 古い `backend/data/idea.db` を削除し、`time uv run python -u -m app.seed` で DB を作り直して 1 回目の時間を計測する（約 17 分見込み）
4. 2 回目の `app.seed`（追加 0 件の確認・時間計測）と `du -h backend/data/idea.db` を行う
5. `backend` を起動し、`/api/health` と 003 の網を作る API（`POST /api/works`）の応答（5 回実行し 2〜5 回目の時間を計測）を確認する。その後 `frontend` を起動し、ブラウザで画面動作を確認してもらう
6. 計測結果を `docs/machines.md`・`README.md`・`docs/mvp.md` に反映し、`docs/tasks.md`・`GEMINI.md`・`docs/worklog.md` を更新してコミットする
7. 持ち主の了承を得て、push・PR 作成およびサーバー・ログの後片付けを行う
