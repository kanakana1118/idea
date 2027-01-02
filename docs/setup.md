# 準備と起動

アプリを動かすための準備・起動のしかた・DB の作り直し・フォルダ構成・CI（自動のテスト）をまとめたファイル。画面の使い方は [usage.md](usage.md)。

## 準備

### Mac

- Homebrew で `git`・`gh`・`uv` を入れる。Node 24 は nvm で入れる
- `gh auth login`

### Windows

WSL2 の Ubuntu の中で動かし、ブラウザだけ Windows 側（Chrome）で開く。

- 全体のチェックリストは [docs/onboarding.md](onboarding.md)（招待を受ける所から、開発のループに入るまで）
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

語彙表（`vocab_common.csv` のよく使う語 19,167語と、`vocab.csv` の517語。合わせて19,293語）の読み込み（embedder を起動してから。何度やっても同じ結果になり、ベクトルが無い言葉だけ作る）。時間の目安は、Mac で約1分14秒、Windows で約5分（4分57秒。記録は [docs/machines.md](machines.md)）:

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

## DB の作り直し

DB の形の版（`backend/app/db.py` の `SCHEMA_VERSION`）は、DB の中の `PRAGMA user_version` に持つ。

- **表の足し引きだけの変更は、自動で移る**: 起動（とseed）のときに、古い版を `MIGRATIONS` の手順で新しい版に書き換える（言葉とベクトルはそのまま。seed はやり直さない）。003 では、版 1 → 2 で `works`・`tree_edges` を足し、`links`・`stock` を消した（001 のストックは消える）。004 では、版 2 → 3 で `picks` を足し、`works.cut_words` の列を足す。005 では、版 3 → 4 で `results`・`result_words` を足し、`works.memo` の列を足す。013 では、版 4 → 5 で `favorites` を足す。014 では、版 5 → 6 で `word_attrs` を足し、`words.attrs` の属性の値をそこへ移す。016 では、版 6 → 7 で `results.bottle`（詰めた瓶の形）の列を足す（今までの完成品は「角ばった小瓶」になる）
- **作り直しが要る**のは、次のとき:
  - 語彙表（`backend/data/vocab_common.csv`・`vocab.csv`）を入れ替えたとき（読み込みは足すだけなので、古い言葉が残るため）
  - 版 0（000・001 のころの DB）や、アプリより新しい版の DB。バックエンドの起動と seed が止まり、同じコマンドが案内として出る

```sh
rm backend/data/idea.db && cd backend && uv run python -m app.seed
```

- **020 をマージしたら**、語を足しただけ（`stage1.csv` の317語を `vocab.csv` にまとめた）なので、`rm` せずに `cd backend && uv run python -m app.seed` をやり直す（embedder を起動しておく。新しい76語のベクトルを作る。作りかけの網・完成品は残る）
- **016 をマージしたら**、015 までの DB（版 6）は、バックエンドを起動すれば自動で版 7 になる（作り直さなくてよい）。版は 7 でも、`results` に `bottle` の列が無い DB（開発の途中の形で作ったもの）は、移せないので、`rm` して作り直す（上のコマンド）
- **014 をマージしたら**、013 までの DB（版 5）は、バックエンドを起動すれば自動で版 6 になる（`words.attrs` の属性が `word_attrs` に移る。作り直さなくてよい）
- **013 をマージしたら**、012 までの DB（版 4）は、バックエンドを起動すれば自動で版 5 になる（作り直さなくてよい。完成品・作りかけの網はそのまま残る）
- **005 をマージしたら**、004 までの DB（版 3）は、バックエンドを起動すれば自動で版 4 になる（作り直さなくてよい。版 2 でも、版 3 を通って自動で版 4 になる）。作りかけの網もそのまま残る
- 002 のマージ後は、古い DB ではバックエンドが起動しない（Mac・Windows とも 003 までに作り直し済み。以後の表の足し引きだけの変更は自動で移り、語彙表やモデルを替えるときだけ作り直す）
- ブランチを行き来するなど、作り直したくないときは、環境変数 `DB_PATH` で DB を分ける（例 `DB_PATH=data/other.db`。seed とバックエンドの両方に付ける）
- Windows で新しく作り直したり時間を測ったりするときは、AI に `docs/rebuild-db-windows.md` を読ませる（embedder の起動・作り直し・時間の計測・記録まで、AI が進める）

## フォルダ構成

```
README.md        外の人向けの説明（公開用）
AGENTS.md        AI への共通ルール（Claude Code と Antigravity の両方が読む）
CLAUDE.md        Claude Code 用（AGENTS.md を読み込む）
GEMINI.md        Antigravity 用（計画の写し方と、Windows のセットアップへの案内）
embedder/        言葉をベクトルにするサーバー（main.py。OpenAI 互換の /v1/embeddings）
backend/         FastAPI（app/ ルート・DB（版と自動の移し方）・embedder 呼び出し・cos類似度・網を作る tree.py・ピックと削る picks.py・seed、data/ 語彙表と出典（NOTICE.md・licenses/ ライセンスの写し）、scripts/ 語彙表を作るスクリプトと属性の推定を比べる attr_eval.py、tests/（data/ はテスト用の語彙表））
frontend/        React + TypeScript + Vite（src/api.ts 通信、layout.ts 網の配置・線の太さ・カメラの計算（虫眼鏡の置き場所・線の伸びの計算も）、stage.ts 画面モード、motion.ts 動きの数、tuning.json・tuning.ts 調整できる数と画面モードの色（デバッグ画面で変える）、useIdea.ts 状態と操作、effects.ts 辿った線の4元素の形（土の結晶・火の炎も）と季節の粒子の計算、wire.ts 金属のワイヤーと輪・候補の道の立体の計算、first.ts 一人称のカメラと写し方（道の色のグラデーションも）、firstFx.ts 一人称のカテゴリの演出（金属の立体と光）、senseFx.ts 五感の動きの時間割と道の形、entry.ts フラスコに入る演出、index.css 画面モードごとの角の丸み、gl/ Three.js で描く道具（view.ts が2つの層（線・金属の立体と、文字・点・お気に入りの荷札）、metal.ts が金属の素材・映り込み・立体の層、text.ts が文字の絵、lines.ts が線（補助線・ランタン・星座）、color.ts が CSS の変数の色、thumbs.ts が棚のポップアップの星座の絵（描画1つで全部）、vial.ts が小瓶（renderVials が描画1つで全部の小瓶の絵）、seal.ts が密閉の演出の1コマ、polys.ts が多角形を三角形にする部品（小瓶）、fills.ts が炎の塗り、light.ts が光の重ね方、useGlView.ts が React との橋）、vial.ts 小瓶の計算（液体・粒・密閉の時間割）、facets.ts 2.5D の面、bottles.ts 瓶14種類、figures.ts カテゴリの形、settle.ts 粒を積む計算、shelf.ts・decor.ts 棚、export.ts 書き出し、md.ts・md-jsx.d.ts・icons.tsx Material Web、NOTICE.md・licenses/ frontend のライセンス、design/（index.css の上に重ねる CSS）・lumen.ts・wipe.ts・dial.ts・dialDots.ts・backdrop.ts 見た目 lumen、components/ 部品（StageNext.tsx は、次の段階へ進む右端の「>」））
local/           このPCだけに置くもの（デザインのイメージ図など。`.gitignore` で共有しない。無くても動く）
prototypes/      過去の試作の丸ごとの写し（000-hello/・001-ui-proposal/。直さない。動かし方は中の README）
docs/
  concept.md     アプリの構想
  progress.md    仕様書ごとの進み具合
  setup.md       準備・起動・DB の作り直し・フォルダ構成・CI
  usage.md       画面ごとの使い方
  notes.md       分かったこと・つまずいた点
  images/        README に載せる画面の絵
  decisions.md   アプリの中身で決まったこと（仕様書はここから書く）
  mvp.md         MVP の実装計画書（範囲・DB・API・画面と、切り分けの順番。MVP の仕様書はここから書く）
  tasks.md       これからやること全体（担当つき）とバグ
  ideas/         アイデアの話し合いの材料（決まったことではない）
  labeling-200.md  200語に属性を付ける手引き
  labeling-stage1.md  追加の語（段1a・段1b）に属性を付ける手引き
  attr-eval.md   属性の推定を比べた結果（200語・517語 → 約1.9万語）
  attr-improvement-flow.md  属性の推定の、改善の進め方（案）
  finetune-research.md  ruri のファインチューニングの調査
  ruri-strengths.md  ruri はどんな属性分けが得意かの調査
  references.md  見た論文と文書の一覧（属性の推定・ruri のファインチューニング）
  ui-plan.md     UI/UX の実装計画書（006〜019 の順番と共通の決まり）
  vocab-plan.md  語彙表と DB の作り方の方針（将来の 5〜10万語）
  onboarding.md  もう1人の人が、開発のループに入るまでのチェックリスト
  setup-windows.md  Windows のPCでのセットアップ（AI への指示書）
  rebuild-db-windows.md  Windows のPCでの DB の作り直しと、seed の計測（AI への指示書）
  machines.md    それぞれのPCの情報・動かし方・速さの記録
  material-design.md  Material Web と Material Design 3 の使い方（ライセンス・M3 の決まり・色と丸みの対応づけ）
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
- 費用: Public のリポジトリは無料。Private の間は、無料プランで月2,000分まで無料（1回2〜3分の見込み。超えても、無料プランは追加の支払いの上限が0円なので請求されず、次の月まで止まるだけ）。使った時間は GitHub の Settings → Billing で見られる（数えられるのは持ち主のアカウント）

## DB を共有しない理由

語彙表の CSV（`backend/data/*.csv`）が「レシピ」、DB は各自のPCで作る「料理」。

- DB はテキストではないので、Git で2人の変更を混ぜられない（片方の変更が消える）
- ベクトルは、語彙表とモデルがあれば、いつでも同じものを作り直せる
- 10万語になると、ベクトルだけで約300MB。GitHub は1ファイル100MBまで

共有したい言葉は、vocab.csv に足して PR を出す。
