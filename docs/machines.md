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

- 約1.9万語（19,217語）の読み込み（2026-11-10、MVP 002、mps）: 約1分14秒。2回目（何も増えない）は約0.5秒。DB は約82MB

## Windows（もう1人）

- 機械（持ち主の申告）: Intel Core Ultra 5 134U（4.40 GHz）・メモリ16GB・Intel Graphics（128MB）・NPU は Intel AI Boost
- Windows: 11 25H2（ビルド 26200.9711）
- WSL: WSL 3.0.3.0（カーネル 6.18.54.1-1、WSLg 1.0.79）・Ubuntu 24.04.5・x86_64・WSL から使える CPU は14スレッド・メモリは約7.5GB（標準の割り当て）。Windows と WSL の版は、持ち主が `winver` と `wsl --version` で調べた（WSL の中からは呼べなかった）
- 道具: Python 3.12.3・uv 0.13.7・Node 24.22.2（npm 11）。uv は公式のスクリプト、Node は nvm で入れた
- 動かし方: WSL の中で、CPU のまま（`.env` の設定なし。`/health` は `"device":"cpu"`）
  - GPU: `nvidia-smi` が無く、WSL からは使えない（Intel の GPU なので、そもそも CUDA は対象外）
  - NPU: WSL からは使えない。CPU で目安を満たしたので、Windows 側で動かす案は考えていない
- 速さ（2026-11-04、ruri-v3-310m、CPU）

  | device | 1語 | 約200語の読み込み |
  |---|---|---|
  | cpu（いつもの） | 約0.13〜0.19秒（2〜5回目。1回目は約0.37秒） | 約10.5秒 |

  - 目安（1語が1秒以内、約200語が1分以内）を満たす。Mac の cpu（約0.076秒・約1.3秒）と比べると、1語は約2倍、200語の読み込みは約8倍かかる
  - 画面の動作は、ユーザーが Windows の Chrome で確認した
  - 約1.9万語（19,217語）の読み込み（2026-11-17、`main` `ead0a60`・`SCHEMA_VERSION = 2`、cpu）: 4分57秒（2回目・何も増えない は 0.6秒）。網を作る API（`POST /api/works`・`["夜", "海"]`、2〜5回目）は約0.21〜0.28秒（1回目 0.27秒）。DB は 79MB（`du -h`）
- つまずいた点
  - `powershell.exe`・`wsl.exe` が WSL の中から呼べず、Windows 側の型番は持ち主に聞いて集めた
  - `gh` のログインが切れていた（`gh auth status` で「token が無効」）。`gh auth login -h github.com` で入り直した
  - Antigravity の標準のサンドボックスでは、ネットワーク・`.git/config` への書き込み・`~/.local/bin`（uv）・`127.0.0.1` への接続が使えない。インストール、`git switch`、起動したサーバーへの `curl` などは、サンドボックスの外で実行する承認が要る
  - `uv` と `nvm` は、入れたあとに新しいターミナルを開くまで PATH に入らない。AI がコマンドを実行するときは、`~/.local/bin/uv` のように場所を指定して呼ぶか、`bash -c "source ~/.nvm/nvm.sh && ..."` で呼ぶ
