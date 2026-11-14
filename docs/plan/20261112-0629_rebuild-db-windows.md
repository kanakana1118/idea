# Windows の DB の作り直しと seed の計測の手順書（`docs/rebuild-db-windows.md`）を作る

## Context

- MVP 002（#11）をマージしたので、sii-nph の Windows PC も、DB を1回作り直す必要がある（DB の形と語彙表が変わったため）。あわせて、約1.9万語の seed に Windows で何分かかるかを測って、記録に残したい（今は「約17分の見込み」のまま）
- ユーザー（kanakana1118）は自分の Mac を自分で作り直し、sii-nph には、**sii-nph の AI（Antigravity）に読ませれば、そのとおりにやってくれる手順書**を渡したい。作り直しと計測は、**003 のマージ後**にする（003 で DB の形が変わり、作り直しがもう1回要るのを避けるため）
- 既存の `docs/setup-windows.md`（AI への指示書）と同じ作り・同じ口調で、**別のファイル**にする。中身は、embedder の起動・DB の作り直し・計測・記録の4つ
- コードは変えない（md だけの作業）
- **条件（ユーザーの指示）**: この作業を待たずに、別のセッションで 003 以降の実装を進められるようにする。マージのときのコンフリクトも、できるだけ避ける。この PR は、sii-nph に渡す前に**先にマージする**（マージは会議で、ユーザーの指示があったときだけ）

## 並行して作業するための決まり（コンフリクトの避け方）

- この作業も 003 も、**main から別々にブランチを切る**（この作業のブランチの上に 003 を載せない）。そうすれば、この PR が未マージでも、003 はそのまま進められる
- **同じ作業フォルダで2つのセッションが同時にブランチを切り替えると、お互いのファイルが入れ替わって壊れる**。この作業は短い（コードなし）ので、先にこの作業を終えて main に戻してから、別のセッションが 003 を始める。同時に動かすなら、どちらかを `git worktree`（別のフォルダに、同じリポジトリの別ブランチを取り出す機能）で動かす（その場合は、`uv sync`・`npm install` と、DB（`backend/data/idea.db`）・元のデータ（`backend/data/raw/`）がそのフォルダには無い点に注意）
- 直すファイルを最小にする。新しいファイルは2つ（手順書と計画）。既存の md は、README（2か所）・GEMINI.md（1行）・tasks.md（1行）・worklog.md（先頭）だけ。3つ（README・tasks・GEMINI）は、003 が直す行（README の「進み具合」とメモ、tasks.md の MVP の節）から離れた行にだけ書く。離れていれば、git は自動で混ぜられる
- 避けられないのは `docs/worklog.md` の先頭（どちらの作業も先頭に書き足す）。AGENTS.md の決まりどおり、あとからマージする側が `git merge origin/main` して、両方の回を残し、新しい順に並べて解消する（この PR を先にマージするので、003 側が解消する。数行）
- **注意（DB の作り直しの回数）**: 003 は `links`・`stock` を消し、`works`・`tree_edges` を作るので、DB の形の版（`SCHEMA_VERSION`）が上がり、003 のマージ後にまた作り直しになる。作り直しのたびにベクトルを作り直すので、Windows では約17分かかる。そのため、**sii-nph の作り直しと計測は、003 がマージされたあとにする**（ユーザーの指示）。手順書の冒頭と手順1に、このことをはっきり書く（下の「1.」）

## 進め方

- 計画を承認してもらったら、main から `docs/rebuild-db-windows` を切り、最初のコミットでこの計画を `docs/plan/20261112-0629_rebuild-db-windows.md` に入れる（計画にも、本名やPCのフォルダの場所は書かない）
- コミットは、計画 → 手順書 → 案内（README など）の区切りで行う
- 終わったら、`git switch main` で main に戻す（別のセッションが main から 003 を切れるように）

## 1. 新しいファイル `docs/rebuild-db-windows.md`（中身の案）

見出しは「Windows のPCでの DB の作り直しと、seed の計測（AI への指示書）」。`setup-windows.md` と同じく、「このファイルを読んだ AI（Antigravity など）が、PCの持ち主と話しながら進める」と書く。

### 先頭

- ゴール: ① embedder を起動する ② DB を作り直す ③ 約1.9万語の seed の時間などを測る ④ 測った値を `docs/machines.md` などに書いて PR を出す
- **いつ使うか: MVP 003（網）がマージされたあとに、1回やる**。003 で DB の形が変わり、版が上がるため、003 より前に作り直すと、003 のあとにもう一度（約17分）作り直すことになる。そのため、003 がマージされるまでは、この手順書を始めない（持ち主が「いま作り直したい」と言っても、一度、「003 のマージ後にしたほうが、1回で済みます」と伝えて、確かめる）
- あとで DB の形の版（`backend/app/db.py` の `SCHEMA_VERSION`）が変わったときや、語彙表を入れ替えたときも、同じ手順（計測は、必要なときだけ）
- 所要: 約17分の見込み（seed の分）。終わるまで、持ち主に、PCを閉じない・スリープさせないよう伝える
- 大事な決まり（`setup-windows.md` と同じ）
  - `rm` の前に、持ち主に説明して了承をもらう（古い DB と、001 のストックが消える）
  - push・PR・マージは AGENTS.md のとおり（push と PR は問いかけてから。マージは指示があったときだけ）
  - PC名・ユーザー名・フォルダの場所は書かない
  - この手順書を、AGENTS.md の「計画」にあたるものとして持ち主に見せ、承認をもらってから始める（`docs/plan/` へ写す）

### 手順（番号つき。コマンドは WSL の中で実行）

1. **前提を整える**: `git switch main && git pull`。マージ済みの手元のブランチがあれば消す（AGENTS.md）
   - **003 がマージ済みか確かめる**: `docs/tasks.md` の「MVP 003 網」にチェックが付いている／`git log --oneline` に 003 の PR がある／README の「進み具合」に 003 の行がある。**マージ済みでなければ、ここで止めて、持ち主に「003 のマージ後に作り直しましょう」と伝える**
   - いまの `SCHEMA_VERSION`（`grep SCHEMA_VERSION backend/app/db.py`）を、持ち主に伝える
   - `backend/data/vocab_common.csv` があること（`wc -l` が 19168）
   - ブランチ `docs/machines-seed-time` を main から切る
2. **embedder を起動する**（ターミナル1。止めずに開いておく）
   - `cd embedder && uv run uvicorn main:app --host 127.0.0.1 --port 7997`（`--reload` は付けない）
   - `Application startup complete.` が出るまで待つ。別のターミナルで `curl http://127.0.0.1:7997/health` が `"ok":true` と `"device":"cpu"` を返すこと
   - Antigravity のサンドボックスでは、ネットワーク・`127.0.0.1`・`~/.local/bin` が使えない。サーバーの起動や `curl` は、持ち主の承認を得て、サンドボックスの外で実行する。`uv` は `~/.local/bin/uv` で呼ぶ
3. **DB の古さを確かめる**: `sqlite3 backend/data/idea.db "pragma user_version;"` が 0 なら古い版（`sqlite3` が無ければ、手順4のあとの案内で分かる）。DB が無ければ、手順4の `rm` は要らない
4. **DB を作り直して、時間を測る**（ターミナル2）
   - 持ち主の了承を得てから: `rm -f backend/data/idea.db && cd backend && time uv run python -m app.seed`
   - 約17分かかる。AI のコマンドが時間切れになるときは、背景で動かして、ログを見る（例 `nohup bash -c 'time uv run python -m app.seed' > ~/seed.log 2>&1 &`、`tail -f` で進みを見る。ログはリポジトリの外に置く）
   - 途中で止まったら（embedder が止まった・PCが寝た等）、**`rm` はせずに**同じ seed をもう一度動かす（ベクトルが無い言葉だけ作り直して、続きから進む）。ただし、計測は最初からの値だけを使う（続きからの時間は、全体の時間ではない。やり直すなら、`rm` からもう一度）
   - 成功の見方: 最後の行が `いま: 言葉 19217・つながり 0・ベクトル 19217`
5. **2回目の seed**（何も増えないこと）: `time uv run python -m app.seed` が数秒で終わり、「追加 0・更新 19217（よく使う語 19167）」と出る
6. **アプリで確かめる**
   - backend を起動（`cd backend && uv run fastapi dev app/main.py`）。`curl http://127.0.0.1:8000/api/health` が `"words":19217,"vectors":19217`
   - `curl -s -G --data-urlencode "word=夜" http://127.0.0.1:8000/api/expand` の `similar` に「夜間」「夜中」「深夜」などが出る（日本語を URL にそのまま書かない）。時間は `-w "%{time_total}"` で測る（1回目は遅いので、2〜5回目を見る）
   - 持ち主に、frontend も起動してもらい、Chrome で http://127.0.0.1:5173 を開いて「夜」を広げる、を見てもらう（001 の画面のまま。001 のストックは消えている）
7. **古い DB の案内を確かめる（任意）**: 作り直す前の版 0 の DB で起動すると止まって案内が出る、は Mac で確認済みなので、Windows では省いてよい

### 計測して記録するもの（表）

| 測るもの | どうやって | Mac の値（比べる基準） |
|---|---|---|
| seed 1回目（`rm` から全部） | `time` の `real` | 約1分14秒 |
| seed 2回目（何も増えない） | `time` の `real` | 約0.5秒 |
| `/api/expand` 1回の応答（2〜5回目） | `curl -w "%{time_total}"` | 約0.065〜0.075秒 |
| DB の大きさ | `ls -la backend/data/idea.db` | 約82MB |
| embedder の device | `/health` | mps（Windows は cpu のはず） |
| 言葉・ベクトルの数 | seed の最後の行 | 19,217・19,217 |

- 見積もり（約17分）より大きく外れたら（例: 30分以上）、原因の見当を持ち主に伝える（WSL のメモリ・CPU の使用率・ほかの重いアプリ）。PCの情報（型番など）は、すでに `machines.md` にある

### 記録する場所（手順8: 書き換える箇所）

- `docs/machines.md` の Windows の節: 「約1.9万語の読み込みは、まだ測っていない…」の行を、測った値（日付・1回目・2回目・expand・DB の大きさ・device）に置き換える。Mac の節と同じ書き方
- `README.md`: 「アプリの準備」の seed の時間の目安「Windows で約17分（見込み）」と、メモの 002 の項に、測った値を入れる
- `docs/mvp.md` の2.「語彙表」の時間の目安（「Windows 約17分（見込み）」）も、測った値に直す
- `docs/worklog.md`: 先頭に今回の分を書く（日付・時間・誰が・Windows の AI・やったこと・測った値・次）。2人で進めたかは、持ち主に聞く
- `docs/tasks.md`: sii-nph の節にある「Windows で DB を作り直して、seed の時間を測る」にチェックを付ける
- コミット（日本語1行）→ 「push してもいいですか？」「PR を出してもいいですか？」→ 了承をもらってから行う

### つまずきやすい点（先に書いておく）

- バックエンドが「DB の形が古いか新しいため、使えません」と止まる → 正常。案内のとおり作り直す
- seed が「ベクトルは作れませんでした。embedder を起動して…」で終わる → embedder が止まっている。起動して、同じ seed をもう一度（`rm` はしない）
- ポート 7997・8000・5173 が使用中 → 前のプロセスが残っている。持ち主に確かめてから止める
- ディスクの空き（DB は約82MB、embedder のモデルは約1.3GB）、WSL のメモリ（約7.5GB で足りている）

## 2. 案内を足す（最小に。003 が直す行から離れた所だけ）

- `README.md`（2か所）
  - 「DB の作り直し」の節の末尾に「Windows では、AI に `docs/rebuild-db-windows.md` を読ませる」を1行
  - フォルダ構成の `docs/` の一覧の、`setup-windows.md` の次の行に `rebuild-db-windows.md` を足す
- `GEMINI.md`: 「Windows のPCで開いたとき」の末尾に1行（DB の作り直し・seed の計測を頼まれたら `docs/rebuild-db-windows.md`）。今 508字なので、2,000字以内に収まる。`wc -m` で確かめる
- `docs/tasks.md`: sii-nph の節（「デザイン担当」）の末尾に1行「Windows で DB を作り直して、seed の時間を測る（[docs/rebuild-db-windows.md](rebuild-db-windows.md)。MVP 003 のマージ後に1回）」。チェックは、sii-nph の計測の PR で付ける
- `docs/worklog.md`: 先頭に今回の分（2人で進めたかは、ユーザーに聞く）
- `AGENTS.md`・`docs/mvp.md`・`docs/machines.md`: この PR では変えない（時間の値の書き換えは、sii-nph が測ったあとの PR で行う）

## 確かめ方

- 手順書のコマンドを、**Mac で実際に動かして**確かめる（Windows 固有の部分以外）。ただし、`rm` を含む手順4は、手元の `idea.db` ではなく別の DB で（`DB_PATH=data/doc-check.db` を seed とバックエンドに付ける）。終わったら、その DB を消す
  - `wc -l backend/data/vocab_common.csv` が 19168
  - `curl -s -G --data-urlencode "word=夜" …/api/expand` の書き方で、近い言葉が返る
  - `sqlite3 … "pragma user_version;"` の書き方（Mac に `sqlite3` がある）
- 別の AI が、この手順書だけで迷わず進められるかを確かめる: この会話を知らないサブエージェント（Sonnet・effort high）に、手順書を読ませて、「Mac で、別の DB（`DB_PATH` 指定）で、手順2〜6をやって。`rm` は別の DB だけ」と頼む。迷った所を、手順書に反映する（README の 000 のときと同じ試し方）
- md 内のリンク・パス（`docs/machines.md`・`README.md`・`backend/app/db.py` など）が全部あるか
- `wc -m GEMINI.md`（2,000字以内）。AGENTS.md は変えない
- 本名・PCのフォルダの場所・メールアドレスが入っていないか `grep` で確かめる

## 終わり方

- `git config user.name`・`user.email` を確かめてコミット。worklog に書く（2人で進めたかは聞く）
- 「push してもいいですか？」「PR を出してもいいですか？」を選択肢つきで聞く（マージはしない。会議で、ユーザーの指示があったときに、AGENTS.md の手順で行う）
- 手順書を sii-nph に渡す: この PR を先にマージしておく。**003 がマージされたあとに**、sii-nph が `git switch main && git pull` して、AI に「`docs/rebuild-db-windows.md` に従って DB を作り直して」と頼む（003 より前に頼むと、AI は手順1で止まる）
- `git switch main` に戻して、作業フォルダを別のセッション（003）に空ける
