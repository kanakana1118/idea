# idea（仮）

操作すること自体が発想のきっかけになる、アイデア出しツール。類語辞典のように言葉をたどって広げ、出したアイデアを整理して、作品の構想につなげるところまでを目指す。構想は [docs/concept.md](docs/concept.md)。

2人で開発する（Mac で Claude Code、Windows で Antigravity）。AI への作業ルールは [AGENTS.md](AGENTS.md)。

## 構成

```
画面（frontend :5173  React + TypeScript + Vite）
  └─ /api/... ──→ バックエンド（backend :8000  Python + FastAPI）
                     ├─ DB（SQLite。backend/data/idea.db。各自のPCで作る）
                     └─ embedder（:7997。言葉をベクトルにする。ruri-v3-310m）
```

- 言葉どうしの近さは、ベクトル（言葉を768個の数で表したもの）の cos類似度で測る
- 文章や画像を作る AI は使わない

## 進み具合

仕様書ごとに1行。完了させる PR の中でチェックを付ける。

- これからやること全体（担当つき）は [docs/tasks.md](docs/tasks.md)
- アプリの中身で決まったこと（使う流れ・属性・DB の形の叩き台など）は [docs/decisions.md](docs/decisions.md)
- MVP の範囲と、切り分けの順番（002 土台 → 003 網 → 004 ピックと削る → 005 完成品）は [docs/mvp.md](docs/mvp.md)

- [x] 000 試作（[docs/specs/000-hello.md](docs/specs/000-hello.md)）
- [x] 001 Claude の UI/UX 案「言葉の中を歩く」（[docs/specs/001-ui-proposal.md](docs/specs/001-ui-proposal.md)）
- [x] 002 MVP の土台: よく使う語 約1.9万語の語彙表・DB の版と作り直しの手順（[docs/specs/002-foundation.md](docs/specs/002-foundation.md)）
- [x] 003 MVP の網: 始まりの画面・網を作って保存・線の太さ・意外な枝・移動と拡大縮小・現在地（[docs/specs/003-net.md](docs/specs/003-net.md)。後半の Canvas・辿りながら広げる網・現在地は [docs/specs/003-canvas.md](docs/specs/003-canvas.md)）

## 準備

### Mac

- Homebrew で `git`・`gh`・`uv` を入れる。Node 24 は nvm で入れる
- `gh auth login`

### Windows

WSL2 の Ubuntu の中で動かし、ブラウザだけ Windows 側（Chrome）で開く。

- 全体のチェックリストは [docs/onboarding.md](docs/onboarding.md)（招待を受ける所から、開発のループに入るまで）
- 最初に、AI（Antigravity など）に「`docs/setup-windows.md` に従ってセットアップして」と頼む。AI が PC の CPU・メモリ・GPU・NPU を調べて、動かし方を提案してくれる（Antigravity は `GEMINI.md` からも、この手順書に案内される）
- リポジトリは WSL の中（例 `~/projects/idea`）に clone する。`/mnt/c/...` には置かない
- WSL の中に入れるもの: `git`・`curl`（`sudo apt install git curl`）、`gh`、`uv`（公式のインストールスクリプト）、Node 24（nvm）。`gh auth login` もする
- Antigravity では、コマンドパレットの「Remote-WSL: Open Folder in WSL」で開く

### 共通（clone のあと）

```sh
git config fetch.prune true   # GitHub で消えたブランチの写しを、git pull のときに自動で片付ける
```

### アプリの準備

```sh
cd embedder && uv sync          # torch などが入る。初回の起動で、モデル（約1.3GB）を取ってくる
cd ../backend && uv sync
cd ../frontend && npm install
```

設定を変えたいときだけ、各フォルダの `.env.example` を `.env` にコピーして直す（`.env` はコミットしない）。

語彙表（`vocab_common.csv` のよく使う語 19,167語と、`vocab.csv` の200語。合わせて19,217語）の読み込み（embedder を起動してから。何度やっても同じ結果になり、ベクトルが無い言葉だけ作る）。時間の目安は、Mac で約1分14秒、Windows で約5分（4分57秒。記録は [docs/machines.md](docs/machines.md)）:

```sh
cd backend && uv run python -m app.seed
```

テストと確認:

```sh
cd backend && uv run pytest
cd frontend && npm run lint && npm run build
```

## 起動

3つを、それぞれ別のターミナルで起動する（全部 `127.0.0.1`）。ブラウザで http://127.0.0.1:5173 を開く。

```sh
cd embedder && uv run uvicorn main:app --host 127.0.0.1 --port 7997   # :7997（--reload は付けない）
cd backend && uv run fastapi dev app/main.py                           # :8000
cd frontend && npm run dev                                             # :5173
```

embedder は無くても画面は動く（辞書にある言葉は、ベクトルが DB にあれば網を作れる。辞書に無い新しい言葉は、枝なしで置かれ、「embedder を起動すると網を広げられます」と出る）。

### 使い方

1. **始まり**: 言葉を入れる（入力欄は「＋」で5つまで）。「札にする」で札になる。思いつかないときは「思いつかない（ランダム）」で、基本語（今は JMdict の「よく使う語」）の5語が札として入る
2. **札を確かめる**: 札を押すと、入れる ⇄ 外す（半透明）が切り替わる（入れた札は5つまで）。「ランダムを選び直す」で、ランダムの札だけ引き直す。意外さのつまみ（近い ↔ 意外）を決めて「生成する」
3. **網**: ドラッグで移動、ホイール・指2本で拡大縮小、右下の「＋」「−」「全体」。縮めると、文字が間引かれて小さな点になる。言葉を押しても、まだ何も起きない（ピックは 004）

### DB の作り直し

DB の形の版（`backend/app/db.py` の `SCHEMA_VERSION`）は、DB の中の `PRAGMA user_version` に持つ。

- **表の足し引きだけの変更は、自動で移る**: 起動（とseed）のときに、古い版を `MIGRATIONS` の手順で新しい版に書き換える（言葉とベクトルはそのまま。seed はやり直さない）。003 では、版 1 → 2 で `works`・`tree_edges` を足し、`links`・`stock` を消す（001 のストックは消える）
- **作り直しが要る**のは、次のとき:
  - 語彙表（`backend/data/vocab_common.csv`・`vocab.csv`）を入れ替えたとき（読み込みは足すだけなので、古い言葉が残るため）
  - 版 0（000・001 のころの DB）や、アプリより新しい版の DB。バックエンドの起動と seed が止まり、同じコマンドが案内として出る

```sh
rm backend/data/idea.db && cd backend && uv run python -m app.seed
```

- **003 をマージしたら**、002 の DB（版 1）は、バックエンドを起動すれば自動で版 2 になる（作り直さなくてよい）
- 002 のマージ後は、古い DB ではバックエンドが起動しない（Mac・Windows とも 003 までに作り直し済み。以後の表の足し引きだけの変更は自動で移り、語彙表やモデルを替えるときだけ作り直す）
- ブランチを行き来するなど、作り直したくないときは、環境変数 `DB_PATH` で DB を分ける（例 `DB_PATH=data/other.db`。seed とバックエンドの両方に付ける）
- Windows で新しく作り直したり時間を測ったりするときは、AI に `docs/rebuild-db-windows.md` を読ませる（embedder の起動・作り直し・時間の計測・記録まで、AI が進める）

## フォルダ構成

```
AGENTS.md        AI への共通ルール（Claude Code と Antigravity の両方が読む）
CLAUDE.md        Claude Code 用（AGENTS.md を読み込む）
GEMINI.md        Antigravity 用（計画の写し方と、Windows のセットアップへの案内）
embedder/        言葉をベクトルにするサーバー（main.py。OpenAI 互換の /v1/embeddings）
backend/         FastAPI（app/ ルート・DB（版と自動の移し方）・embedder 呼び出し・cos類似度・網を作る tree.py・seed、data/ 語彙表と出典（NOTICE.md・licenses/ ライセンスの写し）、scripts/ 語彙表を作るスクリプトと属性の推定を比べる attr_eval.py、tests/（data/ はテスト用の語彙表））
frontend/        React + TypeScript + Vite（src/api.ts 通信、layout.ts 網の配置・線の太さ・カメラの計算、useIdea.ts 状態と操作、components/ 部品）
prototypes/      過去の試作の丸ごとの写し（000-hello/・001-ui-proposal/。直さない。動かし方は中の README）
docs/
  concept.md     アプリの構想
  decisions.md   アプリの中身で決まったこと（仕様書はここから書く）
  mvp.md         MVP の実装計画書（範囲・DB・API・画面と、切り分けの順番。MVP の仕様書はここから書く）
  tasks.md       これからやること全体（担当つき）とバグ
  ideas/         アイデアの話し合いの材料（決まったことではない）
  labeling-200.md  200語に属性を付ける手引き
  vocab-plan.md  語彙表と DB の作り方の方針（将来の 5〜10万語）
  onboarding.md  もう1人の人が、開発のループに入るまでのチェックリスト
  setup-windows.md  Windows のPCでのセットアップ（AI への指示書）
  rebuild-db-windows.md  Windows のPCでの DB の作り直しと、seed の計測（AI への指示書）
  machines.md    それぞれのPCの情報・動かし方・速さの記録
  worklog.md     作業ログ（いつ・誰が・何をしたか。新しい順）
  specs/         仕様書（機能ごとに NNN-名前.md）
  plan/          作業ごとの計画（YYYYMMDD-HHMM_概要.md。承認された計画を全部残す）
.claude/         Claude Code の共有設定と skill（skills/。ai-handoff-doc は、別の人の AI に渡す手順書の作り方）
.github/         PR のひな形、CI（workflows/ci.yml）
```

## CI（自動のテスト）

PR を出したとき・PR に push したときに、GitHub がテストとビルドを Linux（Ubuntu）で自動で走らせる（GitHub Actions）。PR の画面に ✓ / ✗ が付く。✗ のままマージしない。

- 走らせるもの: `uv run pytest`（backend）、`npm run lint` と `npm run build`（frontend）。embedder は使わない（テストではダミー）
- WSL と同じ Linux で通るかの確認にもなる
- 費用: Private リポジトリは無料プランで月2,000分まで無料。1回2〜3分の見込み。超えても、無料プランは追加の支払いの上限が0円なので請求されず、次の月まで止まるだけ。使った時間は GitHub の Settings → Billing で見られる（数えられるのは持ち主のアカウント）

## 開発の流れ

くわしくは [AGENTS.md](AGENTS.md)。

1. 2人で話し合って、次に何を作るか・誰が担当するかを決める（次に話し合うときに、進み具合を確かめて、その次を決める）。追加でやりたいことは、その都度相談する。独断で実装しない
2. 担当の人が、仕様書（`docs/specs/NNN-名前.md`）を書く
3. AI が計画を立てる → 人が承認 → main から作業ブランチを切り、計画を `docs/plan/YYYYMMDD-HHMM_概要.md` に保存する（新しい作業ごとに、必ず）
4. こまめにコミットする（自分のPCの中のセーブポイント）
5. 終わったら、AI が作業ログ（[docs/worklog.md](docs/worklog.md)）に今回の分を書き足す。そのあと AI が「push してもいいですか？」「PR を出してもいいですか？」と聞く → 了承してから push・PR
6. マージは、2人が話せる場で行う（もう1人も PR を見られる）。「Squash and merge」だけ。人がマージするか、人の指示で AI がマージする。マージしたブランチは消す

## 出典

- 語彙表（`backend/data/vocab_common.csv`・`vocab.csv`）の言葉は、[JMdict](https://www.edrdg.org/jmdict/j_jmdict.html)（[EDRDG](https://www.edrdg.org/)、[CC BY-SA 4.0](https://www.edrdg.org/edrdg/licence.html)）から取った。語彙表も CC BY-SA 4.0。くわしくは [backend/data/NOTICE.md](backend/data/NOTICE.md)

## DB を共有しない理由

語彙表の CSV（`backend/data/*.csv`）が「レシピ」、DB は各自のPCで作る「料理」。

- DB はテキストではないので、Git で2人の変更を混ぜられない（片方の変更が消える）
- ベクトルは、語彙表とモデルがあれば、いつでも同じものを作り直せる
- 10万語になると、ベクトルだけで約300MB。GitHub は1ファイル100MBまで

共有したい言葉は、vocab.csv に足して PR を出す。

## メモ

- 属性の推定（2026-11-15。Mac・M1）: sii-nph が付けた200語（彩度つき）に合わせて、ruri のベクトルの上の推定を5分割の交差検証で比べた（`backend/scripts/attr_eval.py`、numpy だけ）。カテゴリ・感情・明度・熱い↔冷たい・湿っている↔乾いているは基準よりはっきり良く、色相・彩度はほぼ当たらない。全部の言葉に振るときは、値ごとの割合を200語に合わせないと偏る（`--match-ratio`）。前置き（prefix）は効かなかった。結果とカテゴリの改善案は [docs/attr-eval.md](docs/attr-eval.md)
- 003 の後半: Canvas・辿りながら広げる網・現在地（`feat/003-canvas`。2026-11-12〜15。Mac・M1。本物の embedder と1.9万語の DB で確かめた。決めたこと: 配置は放射状だけ・線は木だけ・太さは全部の線で比べる（`minmax`）・文字の間引き方は2つとも残す）
  - 試して、使わないと決めたこと（コードは外した。git の履歴に残る）
    - 全部の言葉（1.9万語）を最初に網にする: 1語から言葉19,218・線110,458、作るのは約8.6秒、画面が出るまで約7秒。全体まで縮めると、線が重なって白い塊になり、描く速さも落ちる（約31ミリ秒/フレーム）。使わず、最初は始まりの言葉の1段目だけ作り、言葉を選ぶたびに広げることにした（5語で言葉65・線40、約1秒。広げるのは約0.4秒）
    - UMAP の地図（言葉の場所を seed のあとに決めておき、放射状と切り替える）: 作るのに57秒。夜の近くに夕・月・朝・昼が集まるなど、意味の近い言葉が島になった。放射状のほうがよいとなり、外した（embedder の `umap-learn` と `word_positions` の表も）
    - 始まりの言葉の組の間の言葉（3語ずつ）: 外した
    - 放射状の全部の言葉の配置（言葉の多い段を輪に分けて千鳥に並べる。最大半径 約59,000 → 約6,000）と、「線: 木だけ / 次の段まで / すべて」・「太さを比べる範囲」の切り替え: 外した
  - 現在地: 最初は入れた順の1語目。言葉を押すと現在地が移り、カメラが寄り、次の段の言葉を `POST /api/works/{id}/expand` で作る。辿った言葉と辿った線（水色）は残り、選ばれなかった選択肢は消える。まだ始まりの言葉しか選んでいない間は、別の始まりの言葉を押しても、初めから出ている言葉は消えない
  - 線の長さ: 押した言葉の隣は、長さ130の線で置く（辿っても変わらない）。長さ286を超える木の線は描かない
  - 始まりの言葉が複数のとき: 枝は7本。そのうち「その言葉以外の始まりの言葉の数」だけは、その言葉とその始まりの言葉の双方に近い言葉（始まりの言葉への線つき）。ほかに、近さが 0.9 以上の始まりの言葉へも細い線を引く（中央値 0.873・上位10%が0.91以上なので、線は少ない。`tree.py` の `NEAR_START_SCORE`）。5語の網は、始まりの言葉それぞれの隣が7語
  - 文字の間引き: 「N個に1個」だと、縮めたとき文字が重なる（縮めるほど言葉が画面の上で近づくため）。「重ならないものだけ」は、重ならない分だけ文字を出し、残りは点にする（始まりの言葉・現在地は常に出す）。どちらにするか、sii-nph と決める
  - Canvas: ホイールで拡大縮小しているとき、約16ミリ秒/フレーム（60fps）
- 003 の網（2026-11-12。Mac・M1。本物の embedder と、1.9万語の DB で確かめた）
  - 網の大きさ: 5語・2段・6本で、線は 210 本（5 ×（6 ＋ 30 × 6））。言葉は、近い言葉が重なる分だけ減る（130〜170語。最大 215語）。作る時間は、最初の1回が約1.1秒（ベクトルの読み込みが入る）、2回目以降は約0.3秒。同じ seed なら同じ網になる
  - 意外さのつまみ: 段4（30%）で、210 本のうち 68 本（32%）が意外な枝。意外な枝の点数は、近い枝（0.90〜0.98）より低く、0.81 から。ruri の点数は狭い幅に固まるので、意外な枝でも 0.8 台になる
  - 線の太さ（`layout.ts` の `WIDTH_METHOD` で切り替え）: **rank** は、210 本のうち 189 本が一番細く、上位の21本だけが太い（段 9 が3本）。つまみを動かしても、段ごとの数はほぼ変わらない。**minmax** は、意外な枝を除いた最小〜最大を10段に広げるので、1〜9 段に連続して散らばり、全体に太めに見える（つまみが 0 のとき 5・11・8・19・37・51・31・28・9・11 本）。どちらを採るかは決めていない（2人で見て決める）
  - 縮めた画面（拡大率 0.17 で 7 個に1個）は、文字が全体の1〜2割、残りは点。始まりの言葉は縮めても同じ大きさなので、「全体」では始まりの言葉どうしが重なる（始まりの言葉は、いつも出す決まりのため）。間引き方は sii-nph と相談する
  - 画面の動作確認は、ヘッドレスの Chrome を DevTools Protocol で操作して行った（入力 → 札 → ランダム → 生成 → ホイールで縮める → ドラッグ → 全体）。リポジトリには入れていない
  - つまずいた点: 網の画面の始まりの言葉のクラス名 `.start` が、始まりの画面の `.start` と同じで、CSS がぶつかった（`.origin` に変えた）
- 002 の土台（2026-11-10。Mac・M1）
  - `vocab_common.csv` は19,167語（約1.3MB）。`vocab.csv` の200語のうち、よく使う語の150語は重なるので、DB は19,217語。作るのは `backend/scripts/build_common_vocab.py`（整え方は `sample_jmdict.py` と同じ）
  - seed: 約1分14秒（ベクトル19,217本）。2回目は約0.5秒で何も増えない。DB は約82MB
  - `/api/expand` は約65〜75ミリ秒（1.9万語との cos類似度を、numpy の行列で1回計算する）。ベクトルの読み込みが入る最初の1回は約0.45秒
  - 近い言葉は、1.9万語では自然に出る（夜 → 夜間 0.981・よる 0.976・夜中 0.973・ナイト 0.964。猫 → 子猫・山猫・動物・虎）。8位までの点数は 0.91〜0.98 に固まるので、線の太さは相対値にする（`docs/mvp.md` の「5.」）
  - 古い DB（版 0）でバックエンドを起動すると、止まって作り直しの案内が出る。DB のファイルは書き換えない
  - Windows（2026-11-17、CPU、`main` `ead0a60`・版 2）: seed は4分57秒（2回目は0.6秒）、DB は 79MB、`POST /api/works`（`["夜", "海"]`、2〜5回目）は約0.21〜0.28秒
- 属性付け用の200語（2026-11-10）
  - JMdict（2026-11-02、21.9万項目）を、名詞・形容詞・動詞にしぼり、古い語・俗語・固有名詞などの印を除くと約17.1万語（よく使う語の印つきは約1.9万語）。そこから150語＋50語を無作為に選んだ（`backend/scripts/sample_jmdict.py`、種 20261110）。付け方は [docs/labeling-200.md](docs/labeling-200.md)
  - 地名（ブリスベン・ヒマラヤ）は、JMdict で固有名詞の印が付いていないことがあり、混ざる
  - links（人が書いたつながり）は、003 で表・読み込み・API を全部外した（`docs/decisions.md` の「7.」）。今までの200語は、テスト用に `backend/tests/data/` に移した
  - 無作為の200語どうしでは、近い言葉はゆるい（「冬」→ 冬物 0.96、ウッド 0.89）
- 000 の試作（2026-11-03）
  - 語彙表: vocab.csv は200語、links.csv は中心の10語×8（80本）。中心の語どうし（夜-月 など）は、片方の向きだけに書く（`links` は向きなしで、逆向きの重複は読み込みで飛ばすため）
  - `uv` で「VIRTUAL_ENV が合わない」という警告が出ることがある（別の Python 環境が有効なとき）。動きには影響しない。気になるなら `deactivate` する
  - 画面の lint は、テンプレートの標準の oxlint。画面の動作確認は、ヘッドレスの Chrome を Playwright で操作して行った（リポジトリには入れていない）
  - 辞書に無い言葉を `expand` すると、`words` に `origin=user` で増える（embedder が止まっていてもベクトル無しで増える。次に embedder が動いているときに `expand` すると、ベクトルが付く）
  - `expand` は、DB を開いたまま embedder を呼ぶ（返事が遅いと、最大10秒 DB に書き込めない）。1人で使う今は問題ないが、同時に使う人が増えたら直す
- md だけで作れるかのテスト（2026-11-03）
  - この会話を知らないサブエージェント（Claude Code の Sonnet・effort high）に「仕様書 000 を実装して」とだけ頼んだ。約6.5分で、完成の条件を全部満たした。ブランチを切る・こまめにコミット・勝手に push しない・終わったら push してよいか聞く、も AGENTS.md どおりだった
  - 仕様書の穴が3つ見つかり、仕様書を直した: つながりの数え方（`夜,月` と `月,夜` は同じ1本）、embedder の依存に python-dotenv が無かった、ファイルを足してよいかが書いていなかった
  - 学び: 数や形の決まり（件数の数え方、API の入出力、依存の一覧）は、仕様書にはっきり書く

- 001 の画面「言葉の中を歩く」（2026-11-03。Claude の UI/UX 案。採るか・どこを残すかはユーザーが決める）
  - API: `expand` に `offset`・`limit`（`similar` に `rank`、`total`）、`blend`（`w` を2回くり返す）を足した。引数なしの `expand` は 000 と同じ答え（足したのは `rank` と `total` だけ）
  - 画面は React + CSS + SVG だけ（新しいライブラリなし）。計算は `layout.ts`、状態は `useIdea.ts` に分けた
  - 動作確認は、本物の embedder で、ヘッドレスの Chrome を Playwright で操作して行った（押す・ドラッグ・つまみ・跡を見る・ストック・embedder が止まったとき・指の画面の幅）。リポジトリには入れていない
  - 遠い言葉（rank 100 以上）が、下の操作の帯（つまみ・ストック）の裏に隠れることがあったので、距離の基準 D とカメラの中心を、「上の入力欄と下の帯を除いた、言葉を置く場所」で決めるように直した（`layout.ts` の `FIELD_PAD`・`fieldD`）。ストックの帯は、念のため横いっぱいにしていない
  - 画面の見た目は、仕様書に無い次のものを足している: 言葉のボタンの後ろに、背景色を少し透かした下地（線が文字に重なって読みにくいため）、入力欄・ボタンの枠線
- ruri-v3-310m を Mac（M1・16GB）で確認した（2026-11-03）
  - 1語: MPS で約30ミリ秒、CPU で約75ミリ秒。200語（64語ずつ）: 約0.8秒。10万語なら約7分の見込み
  - 「夜」に近い順: 月 0.923 ＞ 星 0.917 ＞ 海・朝 0.900 ＞ 灯台 0.887 ＞ 猫 0.877 ＞ コーヒー 0.860。順位は自然だが、点数は 0.85〜0.95 あたりに固まる。画面で距離などに使うときは、順位か、結果の中での相対値に直す
- Windows（WSL2）のセットアップ（2026-11-04。記録は [docs/machines.md](docs/machines.md)）
  - Intel Core Ultra 5・メモリ16GB・NPU あり。GPU・NPU は WSL から使えないので、CPU のまま動かして目安を満たした（1語 約0.15秒・約200語 約10.5秒）。Mac の cpu より、200語の読み込みは約8倍かかる
  - Antigravity の標準のサンドボックスでは、ネットワーク・`.git/config` への書き込み・`uv`・`127.0.0.1` への接続が使えず、そのたびに外で実行する承認が要る
  - `powershell.exe` が WSL から呼べないことがある。そのときは、Windows 側の型番を持ち主に聞く
- GitHub の「ブランチの保護」（承認の無いマージを禁止する、など）は、Private の無料プランでは使えない。AI もユーザーの GitHub アカウントで動くので、GitHub からは人と区別できない。そのため、AI 側（AGENTS.md と `.claude/settings.json`）で守っている。GitHub 側でも守りたくなったら、GitHub Pro にして「承認が1人以上要る」設定にする案がある
