# Windows のPCでのセットアップ（AI への指示書）

Windows のPCで、このリポジトリを初めて動かすときの手順。**このファイルを読んだ AI（Antigravity など）が、PCの持ち主と話しながら進める**。

ゴール: そのPCの CPU・メモリ・GPU・NPU を調べて、embedder をどう動かすかを決め、アプリ全体（embedder・backend・frontend）を動かして、記録を残す。

大事な決まり:

- PCの設定やファイルを変える前に、持ち主に説明して了承をもらう
- push・PR・マージは、AGENTS.md のとおり（push と PR は「push してもいいですか？」「PR を出してもいいですか？」と問いかけてから。マージは指示があったときだけ）
- PC名・ユーザー名・製造番号・メールアドレス・フォルダの場所は、集めない・書かない

## 1. 前提を読む

- `AGENTS.md`（共通のルール）、`docs/setup.md`（準備と起動）
- `docs/machines.md`（Mac の記録。速さを比べる基準になる）

## 2. 置き場所と開き方を確かめる

- アプリは、WSL2 の Ubuntu の中で動かす。ブラウザだけ Windows 側（Chrome）で開く
- リポジトリは WSL の中（例 `~/projects/idea`）にあること。`/mnt/c/...` にあったら、WSL の中に clone し直すよう持ち主に提案する（遅いうえに、ファイルを直しても自動で読み込み直されないため）
- Antigravity では、コマンドパレットの「Remote-WSL: Open Folder in WSL」で開く。`\\wsl.localhost\...` のパスで開くと、ファイルが見つからない不具合の報告がある

## 3. PCの情報を集める（読むだけのコマンド）

WSL の中から実行する。Windows 側の情報は `powershell.exe` で取れる。

```sh
# WSL（Ubuntu）の中
cat /etc/os-release | head -3        # Ubuntu の版
uname -m                             # x86_64 か aarch64（ARM）か
nproc                                # WSL から使える CPU の数
free -h                              # WSL に割り当てられたメモリ（標準で Windows の半分）
df -h ~                              # 空き容量（embedder の準備で約2〜3GB使う）
command -v nvidia-smi && nvidia-smi  # NVIDIA の GPU が WSL から使えるか（無ければ何も出ない）
wsl.exe --version                    # WSL の版

# Windows 側
powershell.exe -NoProfile -Command "Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,OSArchitecture"
powershell.exe -NoProfile -Command "Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors"
powershell.exe -NoProfile -Command "(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB"
powershell.exe -NoProfile -Command "Get-CimInstance Win32_VideoController | Select-Object Name"
powershell.exe -NoProfile -Command "Get-PnpDevice -Class ComputeAccelerator -ErrorAction SilentlyContinue | Select-Object FriendlyName,Status"   # NPU（デバイスマネージャーの「ニューラル プロセッサ」）
```

- コマンドが使えないときは（`powershell.exe`・`wsl.exe` が WSL の中から呼べないことがある）、持ち主に、Windows の「設定 → システム → バージョン情報」とタスクマネージャーの「パフォーマンス」を見てもらう
- 分かったことを、短い表にまとめて持ち主に見せる

## 4. 動かし方を決める

**基本: WSL の中で、CPU で動かす。** ruri-v3-310m は、1回に数語なら CPU で十分なはず（Mac の CPU で1語約0.076秒）。

- 目安: 1語が1秒以内、約200語の読み込みが1分以内なら十分。測ってから決める（5.）
- **NVIDIA の GPU が付いていて、WSL の中で `nvidia-smi` が動く**とき: GPU を使う案も出してよい。ただし CPU で目安を満たすなら、CPU のままでよい（準備が簡単なため）
  - GPU を使うには、CUDA 版の torch と、`embedder/.env` の `EMBED_DEVICE=cuda` が要る
  - 共通の設定（Linux では CPU 版の torch）は壊さない。例えば `embedder/pyproject.toml` に、CUDA 版を選べる extra（`uv sync --extra cu128` のように選ぶもの）を足す。足すなら、別のブランチで、持ち主の了承を得てから
- **NPU は、WSL の中からは使えない。** NPU を使うなら、embedder だけを Windows 側で直接動かす案になる（ONNX Runtime と、Intel なら OpenVINO、AMD なら Ryzen AI（Vitis AI）、Qualcomm なら QNN）
  - 手間が大きいので、CPU で目安を満たさないときだけ考える
  - そのときは、ベクトルを作る部分だけを別のファイル（例 `embedder/engine_onnx.py`）にして、`EMBED_ENGINE` で選べるようにする。通信の入口（`/v1/embeddings`）は同じにする
  - WSL の backend から、Windows 側の embedder（127.0.0.1:7997）に届くかも確かめる（WSL のネットワークの設定による）
- **WSL のメモリが4GB未満**のとき: Windows 側の `%UserProfile%\.wslconfig` で増やす案を出す。それでも足りなければ、軽いモデル（`cl-nagoya/ruri-v3-130m` など。`EMBED_MODEL` で選ぶ）を考える。ただし、Mac とモデルが違うと、近い言葉の結果が2人で変わることも伝える
- **ARM（aarch64）の Windows**（Snapdragon など）: WSL の Ubuntu も ARM になる。torch の CPU 版は ARM でも入るはずだが、`uv sync` が通るかを先に確かめる

PCごとの違いは、各自の `.env` で切り替える（`.env` はコミットしない）。共通のコードに、特定のPC向けの決め打ちを書かない。

## 5. 準備して、測る

`docs/setup.md` の「準備」のとおりに入れる（WSL の中に git・curl・gh・uv・Node 24（nvm）、`gh auth login`、`git config fetch.prune true`）。

```sh
cd embedder && uv sync && uv run uvicorn main:app --host 127.0.0.1 --port 7997   # 初回はモデル（約1.3GB）を取ってくる
```

Antigravity のサンドボックスでは、ネットワーク・`.git/config`・`~/.local/bin`・`127.0.0.1` が使えない。インストールやサーバーへの `curl` は、持ち主の承認を得て、サンドボックスの外で実行する。入れたばかりの `uv`・`nvm` は PATH に入っていないので、`~/.local/bin/uv` や `bash -c "source ~/.nvm/nvm.sh && ..."` で呼ぶ。

別のターミナルで、`docs/machines.md` の「測り方」のとおりに、1語と約200語の速さを測る。`/health` で、どの device で動いたかも見る。

## 6. 持ち主に提案する

集めた情報・選んだ動かし方・理由・測った速さ（Mac との比べ）を、短く説明する。了承をもらってから、設定（`.env` など）を変える。

## 7. 残りを動かして確かめる

- `docs/setup.md` の「準備」「起動」のとおりに、backend（`uv sync`・`uv run python -m app.seed`・`uv run pytest`）と frontend（`npm install`・`npm run lint && npm run build`）を動かす
- 3つを起動して、Windows の Chrome で http://127.0.0.1:5173 を開く。「夜」を広げる・言葉をたどる・ストックに入れる・読み直しても残る、を持ち主に確かめてもらう
- AGENTS.md の内容を短くまとめて持ち主に見せ、ルールが読まれていることも確かめる

## 8. 記録して、PR を出す

- 新しいブランチ（例 `docs/machines-windows`）を main から切る
- `docs/machines.md` の「Windows（もう1人）」に、次を書く: CPU・メモリ・GPU・NPU の型番、Windows と WSL の版、選んだ動かし方（`.env` で変えた項目）、測った速さ、つまずいた点
- `docs/notes.md` に、Windows ならではの注意点があれば書く。この手順書で分かりにくかった所は、このファイルも直す
- コミットして、終わったことを伝え、「push してもいいですか？」「PR を出してもいいですか？」と問いかける

## 9. Antigravity の守りの設定を提案する

Antigravity の設定に、ターミナルのコマンドを確認つきにする・禁止する一覧があれば、次を持ち主に提案する（Mac の Claude Code は `.claude/settings.json` で同じことをしている）。設定の場所（2026-11 の版）は、Settings → General → Global Permissions → Tool Permissions → Terminal Commands。Ask（確認つき）と Deny（禁止）の一覧に、持ち主が自分で追加する。この設定は全プロジェクトに効く。ルールは先頭の一致で判定され、Deny が最優先。

- 確認つき: `git push`・`gh pr create`・`gh pr merge`
- 禁止: main への直接の push（`git push origin main`・`git push -u origin main`）。`git push origin HEAD:main` のような書き方は、先頭の一致をすり抜ける。ただし `git push` の確認には引っかかるので、承認の画面で行き先が main でないかを見る
- 計画を出してから実装する: チャットの入力欄で `/` を打って「plan」を選ぶと、AI が計画を作る。計画を読んでから OK を出す（onboarding.md の D）

## このあと

セットアップが終わったら、[onboarding.md](onboarding.md) の D〜F（Antigravity の設定・最初の1周・2人で決めること）に進む。
