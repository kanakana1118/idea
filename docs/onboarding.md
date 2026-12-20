# 開発のループに入るまで（もう1人の人向けのチェックリスト）

Windows のPCで、Antigravity と一緒に「計画 → OK → 実装 → 確認 → マージ → 次の機能」のループを回せるようになるまでに、やること。上から順に進める。

細かいセットアップの手順は [setup-windows.md](setup-windows.md)、作業のルールは [AGENTS.md](../AGENTS.md) にある。

## A. リポジトリを使える状態にする

- [ ] 招待を受ける（持ち主が GitHub の Settings → Collaborators から招待を送る。届いたメールか https://github.com/kanakana1118/idea/invitations で「Accept」）
- [ ] WSL の Ubuntu のターミナルで、GitHub にログインする（`gh auth login`）。`gh auth status` で確かめる
- [ ] `~/projects` に clone する（`gh repo clone kanakana1118/idea`）。WSL の中に置く（`/mnt/c/...` には置かない）
- [ ] clone したフォルダで、このリポジトリだけの git の設定をする
  - `git config fetch.prune true`
  - `git config user.name "GitHub のユーザー名"`
  - `git config user.email "番号+ユーザー名@users.noreply.github.com"`（GitHub の Settings → Emails にある。本名やふだんのメールアドレスをコミットに残さないため）
- [ ] Antigravity で開く（コマンドパレット `Ctrl` + `Shift` + `P` →「WSL への接続」→「ファイル」→「フォルダーを開く」→ `/home/ユーザー名/projects/idea`）。左下に「WSL: …」と出ていること

## B. Antigravity がルールを読めているか確かめる

- [ ] 「このリポジトリのルールを要約して」と頼む。日本語で話す・新しい作業ごとにブランチを切る・push と PR の前に聞く・マージは指示があったときだけ、などが返ってくれば、AGENTS.md が読まれている
- [ ] GEMINI.md の案内で、`docs/setup-windows.md` を読もうとするかも見る

## C. セットアップ

Antigravity に「`docs/setup-windows.md` に従ってセットアップして」と頼む。中身は、その手順書の1〜7。

- [ ] 足りない道具（uv・Node 24 など）を入れる。`sudo` のパスワードは、Windows ではなく Ubuntu のユーザーのもの
- [ ] AI が PC の CPU・メモリ・GPU・NPU を調べて、動かし方を提案する → 了承する
- [ ] embedder を準備して、速さを測る（`docs/machines.md` の Mac の記録と比べる）
- [ ] backend（`uv sync` → `uv run python -m app.seed` → `uv run pytest`）と frontend（`npm install` → `npm run lint && npm run build`）
- [ ] 3つを起動して、Windows の Chrome で http://127.0.0.1:5173 を開き、画面が動くかを確かめる

## D. Antigravity の設定

設定の名前は、Antigravity の版によって違うことがある。見つからなければ、AI に探してもらう（setup-windows.md の9）。

- [ ] 計画を出してから実装するようにする（チャットの入力欄で `/` を打って「plan」を選ぶと、AI が計画を作る。計画を見せて OK を待つ設定（Plan Review Policy を「Always Ask」にする。版によって「Review Policy の Request Review」と書かれていることもある）にもする）
- [ ] ターミナルのコマンドの守りを付ける（Settings → General → Global Permissions → Tool Permissions → Terminal Commands の Ask と Deny。確認つき: `git push`・`gh pr create`・`gh pr merge`。禁止: main への直接の push）

## E. 最初の1周を、練習として回す

セットアップの記録を、そのまま最初の PR にする（setup-windows.md の8）。

- [ ] AI が `docs/machines.md` に Windows の記録を書き、ブランチ（例 `docs/machines-windows`）でコミットする
- [ ] AI の「push してもいいですか？」「PR を出してもいいですか？」に OK → PR の画面で、CI に ✓ が付くのを見る
- [ ] 「マージして」と指示 → AI が AGENTS.md の「マージ」の手順でマージし、ブランチを消す

ここまでできれば、ループの道具はそろっている。

## F. 2人の進め方（決まったこと）

AGENTS.md の「2人の進め方」にも書いてあり、AI も守る。

- 次に何を実装するか・誰が担当するかは、2人で話し合って決めてから、作業に入る。次に話し合うときまでに進め、そのときに進み具合を確かめて、終わっていたら、その次に何をするかを決める
- 追加でやりたいことを思いついたら、その都度相談する。**独断で実装しない**（同じ機能を2人が作る事故を防ぐため）
- マージは、2人が話せる場で行う。そのため、PR は自然にもう1人も見ることになる
- 仕様書は、実装を担当する人が書く（先頭に「担当」を書く）

## ループの1周

1. 2人で話し合って、次に作るものと担当を決める
2. 担当の人が、仕様書 `docs/specs/NNN-名前.md` を書く（数や形の決まりは、はっきり書く）。Antigravity に「この仕様書の実装計画を出して」→ 計画を読んで OK
3. AI がブランチ（`feat/NNN-名前`）を切り、計画を `docs/plan/` に保存してから実装し、こまめにコミットする。`docs/progress.md`・`docs/notes.md`・`docs/setup.md` とルールファイルも直し、作業ログ（`docs/worklog.md`）に今回の分を書き足す
4. Chrome で触って確かめる
5. AI の「push してもいいですか？」「PR を出してもいいですか？」に OK → CI ✓
6. 2人が話せる場で、「マージして」→ AI がマージして、ブランチを消す
7. 進み具合を確かめて、次に何をするかを2人で決める
