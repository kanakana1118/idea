# それぞれのPCの記録

PCごとの情報と、選んだ動かし方・速さを書く。新しいPCでセットアップしたら、1つ書き足す。

- 個人を特定できる情報（PC名・ユーザー名・製造番号・フォルダの場所）は書かない
- 速さは、下の「測り方」でそろえて測る（PCどうしで比べられるように）

## 測り方

embedder を起動してから、リポジトリ直下で行う。

```sh
# 1語: 5回測る。1回目は準備で遅いので、2回目以降を見る
for i in 1 2 3 4 5; do curl -s -o /dev/null -w "%{time_total}s\n" -X POST http://127.0.0.1:7997/v1/embeddings -H 'Content-Type: application/json' -d '{"input":["夜"]}'; done

# 約200語: 新しい DB に語彙表を読み込んで、全体の時間を測る（終わったら消す）
cd backend && rm -f data/bench.db && time DB_PATH=data/bench.db uv run python -m app.seed; rm -f data/bench.db
```

どの機械（device）で動いたかは `curl http://127.0.0.1:7997/health` で分かる。

## Mac（ユーザー）

- 機械: Apple M1・メモリ16GB・macOS 27
- 道具: Python 3.12・uv 0.12・Node 24
- 動かし方: そのまま（embedder は自動で Apple の GPU（mps）を使う）。`.env` の設定なし
- 速さ（2026-11-03、ruri-v3-310m）

  | device | 1語 | 約200語の読み込み |
  |---|---|---|
  | mps（いつもの） | 約0.033秒 | 約1.1秒 |
  | cpu（比べる用に `EMBED_DEVICE=cpu`） | 約0.076秒 | 約1.3秒 |

## Windows（もう1人）

まだ。`docs/setup-windows.md` の手順で、ここに書き足す。
