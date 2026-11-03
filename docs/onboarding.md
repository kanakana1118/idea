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

- [ ] 計画を出してから実装するようにする（作業のモードを「Planning」にし、計画を見せて OK を待つ設定（Review Policy の「Request Review」など）にする）
- [ ] ターミナルのコマンドの守りを付ける（確認つき: `git push`・`gh pr create`・`gh pr merge`。禁止: main への直接の push）

## E. 最初の1周を、練習として回す

セットアップの記録を、そのまま最初の PR にする（setup-windows.md の8）。

- [ ] AI が `docs/machines.md` に Windows の記録を書き、ブランチ（例 `docs/machines-windows`）でコミットする
- [ ] AI の「push してもいいですか？」「PR を出してもいいですか？」に OK → PR の画面で、CI に ✓ が付くのを見る
- [ ] 「マージして」と指示 → AI が AGENTS.md の「マージ」の手順でマージし、ブランチを消す

ここまでできれば、ループの道具はそろっている。

## F. 2人で決めておくこと

- [ ] 作業の分け方。push は作業の最後だけなので、作業中のことは GitHub に出ない。同じファイルを同時に触らないよう、始める前に声をかけ合う
- [ ] マージの前に、もう1人が PR を見るかどうか（決めたら AGENTS.md に足す）
- [ ] 誰が仕様書（`docs/specs/NNN-名前.md`）を書くか

## ループの1周

1. 仕様書 `docs/specs/NNN-名前.md` を書く（数や形の決まりは、はっきり書く）
2. Antigravity に「この仕様書の実装計画を出して」→ 計画を読んで OK
3. AI がブランチ（`feat/NNN-名前`）を切って実装し、こまめにコミットする。README とルールファイルも直す
4. Chrome で触って確かめる
5. AI の「push してもいいですか？」「PR を出してもいいですか？」に OK → CI ✓
6. 「マージして」→ AI がマージして、ブランチを消す
7. 次の機能へ
