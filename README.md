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
- 文章を作る AI は使わない

## 進み具合

仕様書ごとに1行。完了させる PR の中でチェックを付ける。

- [ ] 000 試作（[docs/specs/000-hello.md](docs/specs/000-hello.md)）

## 準備

### Mac

- Homebrew で `git`・`gh`・`uv` を入れる。Node 24 は nvm で入れる
- `gh auth login`

### Windows

WSL2 の Ubuntu の中で動かす。手順は、別の作業で `docs/setup-windows.md` として足す予定。

### 共通（clone のあと）

```sh
git config fetch.prune true   # GitHub で消えたブランチの写しを、git pull のときに自動で片付ける
```

アプリの準備（`uv sync`・`npm install`・語彙表の読み込み）は、000 の試作ができたら、ここに書く。

## 起動

000 の試作ができたら、ここに書く（embedder・backend・frontend の3つを起動する）。

## フォルダ構成

```
AGENTS.md        AI への共通ルール（Claude Code と Antigravity の両方が読む）
CLAUDE.md        Claude Code 用（AGENTS.md を読み込む）
docs/
  concept.md     アプリの構想
  vocab-plan.md  語彙表と DB の作り方の方針（将来の 5〜10万語）
  specs/         仕様書（機能ごとに NNN-名前.md）
.claude/         Claude Code の共有設定
.github/         PR のひな形
```

## 開発の流れ

くわしくは [AGENTS.md](AGENTS.md)。

1. 仕様書（`docs/specs/NNN-名前.md`）を書く
2. main から作業ブランチを切る（新しい作業ごとに、必ず）
3. こまめにコミットする（自分のPCの中のセーブポイント）
4. 終わったら、AI が「push してもいいですか？」「PR を出してもいいですか？」と聞く → 了承してから push・PR
5. マージは「Squash and merge」だけ。人がマージするか、人の指示で AI がマージする。マージしたブランチは消す

## DB を共有しない理由

語彙表の CSV（`backend/data/*.csv`）が「レシピ」、DB は各自のPCで作る「料理」。

- DB はテキストではないので、Git で2人の変更を混ぜられない（片方の変更が消える）
- ベクトルは、語彙表とモデルがあれば、いつでも同じものを作り直せる
- 10万語になると、ベクトルだけで約300MB。GitHub は1ファイル100MBまで

共有したい言葉は、vocab.csv に足して PR を出す。

## メモ

- ruri-v3-310m を Mac（M1・16GB）で確認した（2026-11-03）
  - 1語: MPS で約30ミリ秒、CPU で約75ミリ秒。200語（64語ずつ）: 約0.8秒。10万語なら約7分の見込み
  - 「夜」に近い順: 月 0.923 ＞ 星 0.917 ＞ 海・朝 0.900 ＞ 灯台 0.887 ＞ 猫 0.877 ＞ コーヒー 0.860。順位は自然だが、点数は 0.85〜0.95 あたりに固まる。画面で距離などに使うときは、順位か、結果の中での相対値に直す
- GitHub の「ブランチの保護」（承認の無いマージを禁止する、など）は、Private の無料プランでは使えない。AI もユーザーの GitHub アカウントで動くので、GitHub からは人と区別できない。そのため、AI 側（AGENTS.md と `.claude/settings.json`）で守っている。GitHub 側でも守りたくなったら、GitHub Pro にして「承認が1人以上要る」設定にする案がある
