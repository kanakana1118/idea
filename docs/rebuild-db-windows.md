# Windows のPCでの DB の作り直しと、seed の計測（AI への指示書）

Windows のPCで、DB を作り直して、時間を測るときの手順。**このファイルを読んだ AI（Antigravity など）が、PCの持ち主と話しながら進める**。セットアップ（[setup-windows.md](setup-windows.md)）が済んでいるPC向け。

ゴール:

1. embedder（言葉をベクトルにするサーバー）を起動する
2. DB を作り直す（語彙表の約1.9万語を読み込み、ベクトルを作る）
3. 時間などを測る
4. 測った値を `docs/machines.md` などに書いて、PR を出す

## いつ使うか

- **MVP 003（網）がマージされたあとに、1回やる。** 003 で DB の形が変わり、版が上がる。003 より前に作り直すと、003 のあとにもう一度作り直すことになる（作り直しのたびに、全部の言葉のベクトルを作り直すので、約17分かかる）
- 003 がマージされるまでは、この手順書を始めない。持ち主が「いま作り直したい」と言っても、「003 のマージ後にしたほうが、1回で済みます」と伝えて、確かめる
- あとで DB の形の版（`backend/app/db.py` の `SCHEMA_VERSION`）が変わったときや、語彙表を入れ替えたときも、同じ手順で作り直す（計測は、必要なときだけ）

## 大事な決まり

- 手順の最初に、この手順書を持ち主に見せ、承認をもらってから始める（AGENTS.md の「計画」。承認をもらったら、ブランチの最初のコミットで、計画のファイルを `docs/plan/` に入れる）
- `rm`（古い DB を消す）の前に、持ち主に説明して了承をもらう。古い DB と、001 のストックが消える
- push・PR・マージは、AGENTS.md のとおり（push と PR は「push してもいいですか？」「PR を出してもいいですか？」と問いかけてから。マージは指示があったときだけ）
- PC名・ユーザー名・メールアドレス・フォルダの場所は、ファイルにもコミットにも書かない
- 所要は、約17分の見込み（seed の分。ここで測る）。終わるまで、持ち主に、PCを閉じない・スリープさせないよう伝える

## 手順

コマンドは、WSL の中で実行する。ターミナルは、2つ以上使う。

### 1. 前提を整える

```sh
git switch main && git pull
```

- マージ済みの手元のブランチがあれば消す（AGENTS.md の「ブランチを消す」）
- **003 がマージ済みか確かめる**。次のどれでも分かる
  - `docs/tasks.md` の「MVP 003 網」にチェックが付いている
  - README の「進み具合」に 003 の行がある
  - `git log --oneline -10` に 003 の PR がある
  - **マージ済みでなければ、ここで止める。** 持ち主に「003 のマージ後に作り直しましょう」と伝える
- いまの DB の形の版を、持ち主に伝える: `grep SCHEMA_VERSION backend/app/db.py`
- 語彙表があること: `wc -l backend/data/vocab_common.csv` が `19168`（見出し1行＋19,167語）
- 作業用のブランチを、main から切る（記録を書くため）: `git switch -c docs/machines-seed-time`

### 2. embedder を起動する

ターミナル1で。止めずに開いておく（seed が終わるまで使う）。

```sh
cd embedder && uv run uvicorn main:app --host 127.0.0.1 --port 7997
```

- `--reload` は付けない
- 初回は、モデルの読み込みに20秒ほどかかる。`Application startup complete.` が出るまで待つ
- 別のターミナルで確かめる: `curl http://127.0.0.1:7997/health` が `"ok":true` と、`"device":"cpu"` を返せばよい
- Antigravity の標準のサンドボックスでは、ネットワーク・`127.0.0.1`・`~/.local/bin`（uv）が使えない。サーバーの起動や `curl` は、持ち主の承認を得て、サンドボックスの外で実行する。入れたばかりの `uv` が PATH に無いときは、`~/.local/bin/uv` で呼ぶ

### 3. いまの DB の古さを確かめる（読むだけ）

```sh
cd backend && test -f data/idea.db && uv run python -c "import sqlite3; print(sqlite3.connect('file:data/idea.db?mode=ro', uri=True).execute('PRAGMA user_version').fetchone()[0])"
```

- 手順1で伝えた版と違う数が出れば（例: 古い DB は `0`）、作り直しが要る。同じなら、作り直さなくてよい（持ち主に伝えて、ここで終わる）
- 何も出なければ、DB が無い。手順4の `rm` は要らない（`rm -f` なので、そのまま動かしてよい）

### 4. DB を作り直して、時間を測る

持ち主の了承を得てから、ターミナル2で。

```sh
rm -f backend/data/idea.db
cd backend && time uv run python -m app.seed
```

- 約17分かかる。`ベクトル: 64/19217` のように、進みが出る
- AI のコマンドが時間切れになるときは、背景で動かして、ログで進みを見る。ログは、リポジトリの外に置く（`~/seed.log`）

  ```sh
  cd backend && nohup bash -c 'time uv run python -m app.seed' > ~/seed.log 2>&1 &
  tail -n 3 ~/seed.log        # 進みを見る。終わると、最後に time の結果（real）が出る
  ```

- **成功の見方**: 最後の方に `いま: 言葉 19217・つながり 0・ベクトル 19217` が出る（003 のあとで、表示が変わっていることがある。そのときは、言葉とベクトルが同じ数で、約1.9万であることを見る）
- 途中で止まったとき（embedder が止まった・PCが寝た、など）
  - `ベクトルは作れませんでした。embedder を起動して、もう一度実行してください` と出る。embedder を起動し直して、**`rm` はせずに**、同じ seed をもう一度動かす。ベクトルが無い言葉だけ作り直して、続きから進む
  - ただし、続きからの時間は、全体の時間ではない。**計測に使うのは、`rm` から最後まで通した1回の値だけ**。止まったときは、持ち主に確かめて、`rm` からやり直す

### 5. 2回目の seed（何も増えないことを確かめる）

```sh
cd backend && time uv run python -m app.seed
```

- 数秒で終わり、`追加 0・更新 19217（よく使う語 19167）` のように、追加が 0 で出る。ベクトルは `全部の言葉に作ってあります` と出る

### 6. アプリで確かめる

- ターミナル2で、backend を起動する: `cd backend && uv run fastapi dev app/main.py`
- 別のターミナルで確かめる
  - `curl http://127.0.0.1:8000/api/health` が、`"words":19217`・`"vectors":19217`（003 のあとで数が違っても、言葉とベクトルが同じ数）を返す
  - 近い言葉を引く。日本語を URL にそのまま書かず、`--data-urlencode` を使う。5回くり返して、2〜5回目の時間を見る（1回目は、ベクトルの読み込みが入って遅い）

    ```sh
    for i in 1 2 3 4 5; do curl -s -o /dev/null -w "%{time_total}s\n" -G --data-urlencode "word=夜" http://127.0.0.1:8000/api/expand; done
    curl -s -G --data-urlencode "word=夜" http://127.0.0.1:8000/api/expand   # similar に 夜間・よる・夜中・深夜 などが並ぶ
    ```

- 持ち主に、frontend も起動してもらい（`cd frontend && npm run dev`）、Windows の Chrome で http://127.0.0.1:5173 を開いて、「夜」を広げてもらう。近い言葉が出れば成功（画面は、そのときの main のもの）

### 7. 測った値をそろえる

次の表を、持ち主に見せる。Mac の値は、比べる基準。

| 測るもの | どうやって | Mac の値（M1・mps） |
|---|---|---|
| seed 1回目（`rm` から全部） | `time` の `real` | 約1分14秒 |
| seed 2回目（何も増えない） | `time` の `real` | 約0.5秒 |
| `/api/expand` 1回の応答（2〜5回目） | `curl` の `time_total` | 約0.065〜0.075秒 |
| DB の大きさ | `ls -la backend/data/idea.db` | 約82MB |
| embedder の device | `/health` | mps（Windows は cpu のはず） |
| 言葉・ベクトルの数 | seed の最後の行 | 19,217・19,217（002 の時点） |

- 約17分の見込みから大きく外れたら（例: 30分以上）、原因の見当を持ち主に伝える（WSL のメモリ・CPU の使用率・ほかの重いアプリ）。PCの型番などは、すでに `docs/machines.md` にある

### 8. 記録して、PR を出す

手順1で切った `docs/machines-seed-time` ブランチで、次を書く。

- `docs/machines.md` の「Windows（もう1人）」: 「約1.9万語の読み込みは、まだ測っていない…」の行を、測った値（日付・どの版の main か・seed 1回目・2回目・`/api/expand`・DB の大きさ・device）に置き換える。Mac の節の書き方に合わせる
- `README.md`: 「アプリの準備」の seed の時間の目安にある「Windows で約17分（見込み）」と、「メモ」の 002 の項に、測った値を書く
- `docs/mvp.md` の「2. 言葉（語彙表）」の seed の時間の目安にある「Windows 約17分（見込み）」も、測った値に直す
- `docs/tasks.md`: 「Windows で DB を作り直して、seed の時間を測る」にチェックを付ける
- `docs/worklog.md`: 先頭に今回の分を書く（日付・時間・誰が・Windows の AI・やったこと・測った値・次）。2人で進めたかは、持ち主に聞く
- コミットする（メッセージは日本語の1行）。終わったことを伝え、「push してもいいですか？」「PR を出してもいいですか？」と問いかける。「はい」をもらってから行う

### 9. 片付ける

- 動かしたサーバー（embedder・backend・frontend）を止める。使い終わったら、持ち主に、止めてよいか聞く
- 背景で動かしたときは、ログ（`~/seed.log`）を消してよいか、持ち主に聞く

## つまずきやすい点

- バックエンドが「DB の形が古いか新しいため、使えません」と止まる → 正常。表示された案内のとおり、作り直す（この手順書の4）
- seed が「ベクトルは作れませんでした。embedder を起動して…」で終わる → embedder が止まっている。起動して、同じ seed をもう一度動かす（`rm` はしない）
- ポート 7997・8000・5173 が使用中 → 前のプロセスが残っている。持ち主に確かめてから止める
- ディスクの空き（DB は約82MB。embedder のモデルは約1.3GB）と、WSL のメモリ（標準で約7.5GB）は足りているはず。足りなければ、持ち主に伝える
- `uv`・`nvm` が PATH に無い → `~/.local/bin/uv` のように場所を指定して呼ぶか、`bash -c "source ~/.nvm/nvm.sh && ..."` で呼ぶ（[setup-windows.md](setup-windows.md) の5）
