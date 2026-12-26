# Windows のPCでの DB の作り直しと、seed の計測（AI への指示書）

Windows のPCで、DB を作り直して、時間を測るときの手順。**このファイルを読んだ AI（Antigravity など）が、PCの持ち主と話しながら進める**。セットアップ（[setup-windows.md](setup-windows.md)）が済んでいるPC向け。

ゴール: ① embedder（言葉をベクトルにするサーバー）を起動する ② DB を作り直す（語彙表の約1.9万語を読み込み、ベクトルを作る） ③ 時間などを測る ④ 測った値を `docs/machines.md` などに書いて、PR を出す

## いつ使うか

- **MVP 003（網）がマージされたあとに、1回やる。** 003 で DB の形が変わり、版が上がる。003 より前に作り直すと、003 のあとにもう一度（約17分）作り直すことになる。003 がマージされるまでは、始めない（手順1で確かめる）。持ち主が「いま作り直したい」と言っても、「003 のマージ後にしたほうが、1回で済みます」と伝えて、確かめる
- 003 のマージまでの間にアプリを動かしたくなったら、別の DB で動かす案を伝える（`docs/setup.md` の「DB の作り直し」の `DB_PATH=data/other.db`。消さない DB を作る。seed に約17分かかり、003 のあとにまた作り直す）。200語に属性を付けるだけなら、アプリを動かさなくてよい（`vocab.csv` を編集するだけ）
- あとで DB の形の版（`backend/app/db.py` の `SCHEMA_VERSION`）が変わったときや、語彙表を入れ替えたときも、同じ手順で作り直す
- やり方は2つ。持ち主に聞いて、手順1で決める
  - **計測する**（この回の既定）: 全部の手順を行う
  - **作り直すだけ**: 手順7の計測と、手順8の `docs/machines.md`・`docs/setup.md`・`docs/mvp.md` の時間の書き換えを飛ばす。worklog と計画のファイルは、毎回書く

## 大事な決まり

- **計画**: 手順1で003のマージを確かめたあと、この手順書を持ち主に見せて、承認をもらってから始める（AGENTS.md の「計画」。Antigravity では、この手順書の内容を計画（Implementation Plan）として見せればよい）。承認をもらったら、作業ブランチの最初のコミットで、計画のファイル `docs/plan/YYYYMMDD-HHMM_概要.md`（時刻は日本時間。中身は、この回にやることの要約）を入れる。概要は、計測するなら `seed-time-windows`、作り直すだけなら `rebuild-db-run`（`docs/plan/` に、この手順書を作ったときの `*_rebuild-db-windows.md` があるが、別のもの）。途中で計画を変えるときは、もう一度承認をもらい、そのファイルの末尾に「変更」として書き足す。途中でやめるときは、末尾に「作業メモ」（どこまでやったか・次にやること）を書いてコミットする。続きの作業なら、最初にその計画のファイルを読む
- **持ち主の了承が要るとき**: 計画の承認／`rm`（古い DB と、001 のストックが消える）／約17分かかるので、始めてよいか（PCを閉じない。電源設定で、スリープしないようにしてもらう）／サンドボックスの外での実行（ホーム直下の `~/seed.log` などを作るときも）／使用中のポートや、取り残された seed のプロセスを止める／サーバーを止める・ログや計測用の DB を消す／版が同じときに、計測のためだけにやり直すか（付録）／持ち主の DB に書き込みが入る確認（網を作る API など）を行うとき／push・PR。**ファイルを消すときは、持ち主への問いに、ファイル名を入れる**（「`idea.db` を消してよいですか」）
- push・PR・マージは、AGENTS.md のとおり（push と PR は「push してもいいですか？」「PR を出してもいいですか？」と問いかけてから。マージは指示があったときだけ。push は最後に1回）
- PC名・ユーザー名・メールアドレス・フォルダの場所は、ファイルにもコミットにも書かない。コマンドの出力を書き写すときも、確かめる（`ls -la` はユーザー名が出るので使わない。DB の大きさは `du -h` で見る）

## 道具の約束

- コマンドは WSL の中で、**bash** で実行する（`time` は bash の機能。`sh` では動かない。AI のツールが `sh` で実行するときは、`bash -c '...'` で包む）
- Antigravity の標準のサンドボックスでは、ネットワーク・`127.0.0.1`・`~/.local/bin`（uv）・`.git/config` への書き込みが使えない。`git switch`・`git pull`・`git commit`、`gh`、`uv`、`npm install`、サーバーの起動、`curl` は、持ち主の承認を得て、サンドボックスの外で実行する。入れたばかりの `uv` が PATH に無いときは、`~/.local/bin/uv` で呼ぶ
- **ターミナルは全部、リポジトリ直下で開き、いつもそこに置く。** フォルダに入るコマンドは、サーバーも含めて、`( cd backend && ... )` のように**かっこで包む**（かっこの中の `cd` は、終わると元に戻る。`cd` したまま次を打つと、`rm` が別の場所を見て、消えないのに成功したように見える）

| 番号 | 使い道 |
|---|---|
| 0 | 作業用（git・seed・`curl`・確認） |
| 1 | embedder（動かしっぱなし） |
| 2 | backend（手順6で動かしっぱなし） |
| 3 | frontend（手順6で、持ち主が確かめるとき） |

AI がターミナルを開けないときは、持ち主に開いてもらうか、サーバーを背景で動かす（`( cd ... && nohup ... > ~/ログ名 2>&1 & )`。ログは、リポジトリの外に置く）。背景で動かしたものは、手順9で止められるように、動かしたことを覚えておく。

## 手順

### 1. 前提を整える（ターミナル0）

```sh
git switch main && git pull
gh pr list
gh pr list --state merged --limit 10
```

- マージ済みの手元のブランチがあれば消す（AGENTS.md の「ブランチを消す」）
- **003 がマージ済みか確かめる。** 次の3つが**全部**そろえば、マージ済み。1つでも欠ければ、**ここで止める**（ブランチも切らない）。持ち主に「003 のマージ後に作り直しましょう」と伝えて、終わる。迷ったら、持ち主に聞く
  1. `docs/tasks.md` の「MVP 003 網」に、チェック（`[x]`）が付いている（`docs/progress.md` の「進み具合」に 003 の行があれば、そこもチェック付き。行が無いときは、この確かめには使わない）
  2. `gh pr list --state merged --limit 10` に、003 の実装の PR（タイトルに「網」「003」など）がある
  3. `gh pr list` に、003 の PR が残っていない
- 分かったことを、持ち主に短く伝える: 003 がマージ済みなこと、アプリが求める DB の形の版（`grep "^SCHEMA_VERSION" backend/app/db.py`）
- 語彙表の数を確かめる: `wc -l backend/data/vocab_common.csv` が `19168`（見出し1行＋19,167語。語彙表を入れ替えたときだけ、数が変わる）
- `DB_PATH` が設定されていないか確かめる: `echo "${DB_PATH:-なし}"` と `grep DB_PATH backend/.env`（`.env` が無ければ、何も出ない）。設定されていたら、**ここで止めて、持ち主に相談する**（この手順書の `backend/data/idea.db` が別のファイルを指さなくなり、`rm` が別のファイルを消す・seed が別の DB に足す、という食い違いが起きる）。持ち主が、その DB を使う／設定を外す、のどちらかを決めるまで、手順2以降に進まない
- 持ち主に、やり方（計測する／作り直すだけ）を聞く。この手順書を見せて、承認をもらう（上の「計画」）。そのあと、作業ブランチを切り、計画のファイルを入れてコミットする。ブランチ名は、計測するなら `docs/machines-seed-time`、作り直すだけなら `docs/rebuild-db`

  ```sh
  git config user.name && git config user.email    # コミットの前に確かめる（AGENTS.md の「プライバシー」）。本名やふだんのメールアドレスなら、止めて持ち主に伝える
  git switch -c docs/machines-seed-time
  # docs/plan/YYYYMMDD-HHMM_seed-time-windows.md を作る（時刻は `TZ=Asia/Tokyo date "+%Y%m%d-%H%M"`）
  git add docs/plan && git commit -m "DB の作り直しと seed の計測の計画を追加"
  ```

- 依存を入れておく（seed の時間に、ダウンロードの時間が混ざらないように）: `( cd backend && uv sync )` と `( cd frontend && npm install )`

### 2. embedder を起動する（ターミナル1）

```sh
( cd embedder && uv run uvicorn main:app --host 127.0.0.1 --port 7997 )
```

- `--reload` は付けない。初回は、モデルの読み込みに20秒ほどかかる。`Application startup complete.` が出るまで待つ
- ターミナル0で確かめる: `curl http://127.0.0.1:7997/health` が `"ok":true` と、`"device":"cpu"` を返せばよい
- 動かしっぱなしにする。背景で動かすときは `( cd embedder && nohup uv run uvicorn main:app --host 127.0.0.1 --port 7997 > ~/embedder.log 2>&1 & )`

### 3. いまの DB の古さを確かめる（ターミナル0。読むだけ）

```sh
test -f backend/data/idea.db && ( cd backend && uv run python -c "import sqlite3; print(sqlite3.connect('file:data/idea.db?mode=ro', uri=True).execute('PRAGMA user_version').fetchone()[0])" )
```

- 数が出れば、それがいまの DB の版。手順1で伝えた、アプリが求める版と**違えば**、作り直しが要る（例: 古い DB は `0`）
- 何も出なければ、`idea.db` が無い（`uv` が見つからないときは、別のエラーが出る）。無ければ、手順4の `rm` は要らない（`rm -f` なので、そのまま動かしてよい）
- **版が同じとき**: DB の形は同じなので、作り直さなくてよい（ただし、**語彙表を入れ替えたときは、版が同じでも作り直す**。入れ替えたかは、`git log -3 --format="%h %s" -- backend/data/vocab_common.csv backend/data/vocab.csv` で最近の語彙表の変更を見て、持ち主に聞く。分からなければ、作り直すほうを選ぶ）。持ち主に、「計測のためだけにやり直すか」を聞く。やるなら、**持ち主の `idea.db` は消さずに、別の DB に作って測る**。そのときは、下の手順4〜9を、**付録のコマンドに置き換えて**行う

### 4. DB を作り直して、時間を測る（ターミナル0）

持ち主の了承（`idea.db` を消す。001 のストックも消える。約17分かかる）を得てから。次の2つの**どちらか一方**を打つ（両方は打たない）。

前景（ふつう）:

```sh
rm -f backend/data/idea.db
( cd backend && time uv run python -u -m app.seed )
```

背景（AI のコマンドが時間切れになるとき。ログは `~/seed.log`）:

```sh
rm -f backend/data/idea.db
( cd backend && nohup bash -c 'time uv run python -u -m app.seed' > ~/seed.log 2>&1 & )
tail -n 8 ~/seed.log        # 5分おきくらいに見る。終わると、最後に time の結果（real）が出る
```

- `-u` は、出力をためずに、すぐ出すため。約17分かかる。`ベクトル: 64/19217` のように、進みが出る
- **成功の見方**: 最後の方に `いま: 言葉 19217・つながり 0・ベクトル 19217` が出る（言葉とベクトルが同じ数であることを見る。003 のあとで表示や `つながり` の項目が変わっていることがある。語彙表を入れ替えていれば、数も変わる）

#### 途中で止まったとき・時間切れのとき

止まる理由: embedder が止まった／PCが寝た／PCが重くて embedder の返事が10秒を超えた／AI のツールが時間切れになった／ログが進まなくなった。`ベクトルは作れませんでした。embedder を起動して、もう一度実行してください` と出ることもある。

1. **先に、seed が残っていないか確かめる**: `pgrep -af 'python.* -m app.seed'`。残っていれば、持ち主に聞いて止める（2つ同時に動くと、DB が `locked` になり、embedder の取り合いにもなり、時間の計測も無効になる）
2. embedder が動いているか確かめる（手順2）。止まっていれば、起動し直す
3. 次のどちらかを、持ち主に確かめて選ぶ

| やり方 | 何をする | 計測 |
|---|---|---|
| **作り直すだけ** | `rm` せずに、**続きから**進める。ベクトルが無い言葉だけ作り直す | しない |
| **計測する** | 持ち主の了承（途中の `idea.db` を消す。計画の変更）を得て、手順4の `rm` から、**最初から**やり直す | 最初から最後まで通した1回だけを使う |

続きから進めるコマンド（`rm` は入れない）:

```sh
( cd backend && time uv run python -u -m app.seed )                                                  # 前景
( cd backend && nohup bash -c 'time uv run python -u -m app.seed' >> ~/seed.log 2>&1 & )             # 背景（>> でログに足す）
```

続きの `time` は続きの分だけで、全体の時間ではない。`ベクトルは作れませんでした` と出た回の `real` も、使わない。

### 5. 2回目の seed（何も増えないことを確かめる）（ターミナル0）

```sh
( cd backend && time uv run python -m app.seed )
du -h backend/data/idea.db        # 大きさをメモする（手順6で書き込みが入る前）
```

- 数秒で終わり、`追加 0・更新 19217（よく使う語 19167）` のように、追加が 0 で出る。ベクトルは `全部の言葉に作ってあります` と出る

### 6. アプリで確かめる

- ターミナル2で、backend を起動する: `( cd backend && uv run fastapi dev app/main.py )`
- ターミナル0で確かめる: `curl http://127.0.0.1:8000/api/health` が、`"words":19217`・`"vectors":19217`（言葉とベクトルが同じ数。語彙表を入れ替えていれば、数も変わる）を返す
- **網を作る API の応答の時間を測る**（003 のあと）。`docs/specs/003-*.md`（003 の仕様書）の「完成の条件」にある確かめ方で、網が作れることを確かめる。網を作る API（`POST /api/works`）は、仕様書にある入力の例で5回呼び、`curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" ...` で、`200` であることと、時間を見る（`404` なら、API の名前か入力が違う。仕様書を見直す。例が無ければ、持ち主に聞く）。1回目は、ベクトルの読み込みが入って、遅いことがある
  - 持ち主の `idea.db` に、試しの網が残る（003 では、次に新しい網を作ると置き換わる。004 以降は、「続きから」に出る）。持ち主に伝えて、了承を得る。気になるなら、付録の方法で、別の DB で試す
  - Mac の基準値（手順7の表）は、002 の時点の `/api/expand` のもの（日本語は `--data-urlencode "word=夜"` で渡す）。003 のあとの API とは、そのままは比べられない。何を測ったかを書く
- 持ち主に、ターミナル3で frontend を起動してもらい（`( cd frontend && npm run dev )`）、Windows の Chrome で http://127.0.0.1:5173 を開いて、画面が動くことを確かめてもらう（そのときの main の画面のとおりに。始めの言葉を入れて、網ができれば成功）

### 7. 測った値をそろえる（ターミナル0。作り直すだけのときは飛ばす）

DB の大きさは、手順5でメモした値。どの main で測ったかは、`git rev-parse --short main`（コミットの短い番号）と、`SCHEMA_VERSION` の値で残す。時間は、**秒まで**書く（例 `16分42秒`）。次の表を、持ち主に見せる。Mac の値は、比べる基準（002 の時点・M1・mps）。

| 測るもの | どうやって | Mac の値 |
|---|---|---|
| seed 1回目（`rm` から全部） | `time` の `real` | 約1分14秒 |
| seed 2回目（何も増えない） | `time` の `real` | 約0.5秒 |
| 網を作る API の応答（2〜5回目） | `curl` の `time_total` | 約0.065〜0.075秒（`/api/expand`） |
| DB の大きさ | `du -h` | 約82MB |
| embedder の device | `/health` | mps（Windows は cpu のはず） |
| 言葉・ベクトルの数 | seed の最後の行 | 19,217・19,217（002 の時点） |

約17分の見込みから大きく外れたら（例: 30分以上）、原因の見当を持ち主に伝える（`free -h` で WSL のメモリ、`top` で CPU の使用率、ほかの重いアプリ）。外れた値も、そのまま記録してよい（見込みが外れたことが、記録になる）。PCの型番などは、すでに `docs/machines.md` にある。

### 8. 記録して、PR を出す（手順1で切ったブランチ）

- `docs/machines.md` の「Windows（もう1人）」: 「約1.9万語の読み込みは、まだ測っていない…」の行を、測った値（日付・main の短い番号と `SCHEMA_VERSION`・seed 1回目・2回目・応答・DB の大きさ・device）に置き換える。Mac の節の書き方に合わせる（作り直すだけのときは飛ばす）
- `docs/setup.md`: 「アプリの準備」の seed の時間の目安にある「Windows で約17分（見込み）」を、測った値に直す。`docs/notes.md` の「002 の土台」の項の最後に、「Windows（日付）: …」の行を足す（作り直すだけのときは飛ばす）
- `docs/mvp.md` の「2. 言葉（語彙表）」の seed の時間の目安にある「Windows 約17分（見込み）」も、測った値に直す（作り直すだけのときは飛ばす）
- `docs/tasks.md`: 「Windows で DB を作り直して、seed の時間を測る」にチェックを付ける
- 古くなった文を直す: `docs/setup.md` の「DB の作り直し」の、Windows の「003 のマージ後に1回」の2つの箇条（作り直し済みに）／`GEMINI.md` の「（MVP 003 がマージされるまでは始めない）」／`docs/mvp.md` の「002 のあと、2人とも1回作り直す」（実際は 003 のマージ後に1回。Windows は、この回）。すでに直してあれば、飛ばす
- `docs/worklog.md`: 先頭に、今回の分を書く（日付・作業の時間・誰が・どの PC の AI か・やったこと・決まったこと・次）。PR の番号は、書かなくてよい（出したあとに足すと、2回目の push が要るため。PR の画面で分かる）。見出しは、既にある回の書き方に合わせる（PC名などは入れない）。2人で進めたかは、持ち主に聞く
- コミットの前に、`git config user.name` と `git config user.email` を確かめる。メッセージは、日本語の1行
- 終わったことを伝え、「push してもいいですか？」「PR を出してもいいですか？」と問いかける。「はい」をもらってから行う

### 9. 片付ける

- 動かしたサーバー（embedder・backend・frontend）を止める。**先に**、持ち主に、止めてよいか聞く。止めるには、そのターミナルで `Ctrl` + `C` を押す。背景で動かしたものは、`pgrep -af 'uvicorn main:app'`・`pgrep -af 'fastapi dev'`・`pgrep -af vite` で見つけて、持ち主に聞いてから `kill` する
- 背景で動かしたときは、ログ（`~/seed.log`・`~/embedder.log`）を消してよいか、持ち主に聞いてから消す
- PR がマージされたあとの、ブランチの片付けは、AGENTS.md の「ブランチを消す」のとおり

## つまずきやすい点

- バックエンドが「DB の形が古いか新しいため、使えません」と止まる → 正常。作り直す（手順4）。案内の文にあるコマンドは、`cd backend` でターミナルの場所が変わってしまうので、そのまま打たず、手順4のコマンドを使う。案内の文には、ユーザー名の入ったパスが出るので、ファイルやコミットに写さない
- seed が「ベクトルは作れませんでした。embedder を起動して…」で終わる → 手順4の「途中で止まったとき」
- ポート 7997・8000・5173 が使用中 → 前のプロセスが残っている。持ち主に確かめてから止める
- ディスクの空き（DB は約82MB。embedder のモデルは約1.3GB）と、WSL のメモリ（標準で約7.5GB）は足りているはず。足りなければ、持ち主に伝える
- `uv`・`nvm` が PATH に無い → `~/.local/bin/uv` のように場所を指定して呼ぶか、`bash -c "source ~/.nvm/nvm.sh && ..."` で呼ぶ（[setup-windows.md](setup-windows.md) の5）
- `gh` が「token が無効」と出る → ログインが切れている。`gh auth login -h github.com` で入り直す（持ち主の操作が要る）
- `time: not found` と出る → `sh` で実行している。bash で実行する（`bash -c '...'` で包む）

## 付録: 別の DB（`bench.db`）で、計測だけする（版が同じとき）

持ち主の `idea.db` は、**消さない・書き込まない**。次のコマンドに置き換える（通常の手順の `idea.db` と `DB_PATH` なしのコマンドは、使わない）。

- 切り替えるときは、計画の変更（`rm` の対象が変わる）として持ち主に伝え、承認をもらい、計画ファイルの末尾に「変更」を書き足す。やらないと決まったときは、`git switch main` してから、切ったブランチと計画のコミットを、持ち主に聞いて消す
- 持ち主への問いには、**ファイル名を入れる**（「`bench.db` を消してよいですか」）。`docs/machines.md` の「測り方」のコマンドは、`cd backend` が残り、終わりに自動で `bench.db` を消すので、そのまま写さない

| 手順 | `bench.db` のときのコマンド |
|---|---|
| 3（版の確認） | 通常と同じ（`idea.db` を読むだけ） |
| 4 前景 | `rm -f backend/data/bench.db` と `( cd backend && export DB_PATH=data/bench.db && time uv run python -u -m app.seed )` |
| 4 背景 | `rm -f backend/data/bench.db` と `( cd backend && export DB_PATH=data/bench.db && nohup bash -c 'time uv run python -u -m app.seed' > ~/seed.log 2>&1 & )` |
| 4 続き | `( cd backend && export DB_PATH=data/bench.db && time uv run python -u -m app.seed )`（背景は、`nohup bash -c '...' >> ~/seed.log 2>&1 &` の形で、同じ `export` を付ける） |
| 5 | `( cd backend && export DB_PATH=data/bench.db && time uv run python -m app.seed )` と `du -h backend/data/bench.db` |
| 6 backend | `( cd backend && DB_PATH=data/bench.db uv run fastapi dev app/main.py )`（前置きの形。`export` はしない） |
| 7 の `du` | `du -h backend/data/bench.db`（手順5でメモした値） |
| 9 | 持ち主に聞いてから `rm -f backend/data/bench.db` |

- `export` は、かっこの中だけに書く（かっこの外に書くと、ターミナルに残って、あとの通常のコマンドも `bench.db` を使ってしまう）
- **backend が `bench.db` を使っているかの確かめ**: 手順6の API を呼ぶ前後で、`du -h backend/data/bench.db` と `du -h backend/data/idea.db` を比べる。`bench.db` だけが大きくなり、`idea.db` が変わらなければよい（`/api/health` の数は、どちらでも同じになるので、確かめにならない）
- `DB_PATH` を付け忘れると、持ち主の `idea.db` を使い、成功したように見える。003 のあとは、`POST /api/works` が持ち主の作業中の網を置き換えてしまう
