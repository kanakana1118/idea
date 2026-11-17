# 作業ログ

いつ・誰が・どの PC の AI で・何をしたかの記録。作業を終えるたびに、AI が先頭（この説明のすぐ下）に1回分を書き足す。時刻は日本時間。

- 見出し: `## 日付 時間　誰（どの PC・どの AI）`。2人で進めたときは、2人の名前を書く
- 中身: やったこと・PR・決まったこと・つまずいた点・次（無い項目は省く）。1回分は10行くらいまでにして、細かいことは PR と仕様書に任せる

---

## 2026-11-18 00:40〜00:50　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- やったこと: MVP 004 ピックと削るを実装した（仕様書 `docs/specs/004-picks.md`）。DB は版 3（`picks` の表と `works.cut_words`。版 2 からは起動で自動で移る）。API は `GET /api/works/draft`・`DELETE /api/works/{id}`・`PUT /api/works/{id}/picks`・`PUT .../cut`。画面は、続きから／初めから・ピック（重ねて押せる・始まりの言葉も数える）・星座の線・左のピックの一覧（1つずつ ×・全部外す・元に戻す）・削る（外す ⇄ 戻す・10語まで）。ピックと外した語は、変わるたびに順番に保存する
- 確かめたこと: `uv run pytest`（58件）・`npm run lint`・`npm run build` が通る。本物の DB のコピー（版 2）で、ヘッドレス Chrome から、続きから → ピック → 重ねてピック → × → 読み直して続きから → 削る → 全部外す → 元に戻す → 初めから → 新しい網、まで動かした
- 次: PR（push の了承をもらってから）。そのあと 005 完成品（仕様書から）。触って感想を集める

## 2026-11-18 00:32〜00:38　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- やったこと: MVP 004 ピックと削るの仕様書 `docs/specs/004-picks.md` を書いた（`picks` の表と `works.cut_words`・DB の版 3・`GET /api/works/draft`・`DELETE`・`PUT picks`・`PUT cut`・続きから／網／削るの画面）。`docs/decisions.md`・`docs/mvp.md` に決まったことを書き足した。計画は `docs/plan/20261118-0032_mvp-004-spec.md`
- 決まったこと: ピック済みの言葉をもう一度押すと、もう一度ピックに足す・ピックを1つ外すと、その言葉の印と線だけ消して前後をつなぐ（ほかの言葉は動かさないため、ピックの位置を保存する）・始まりの言葉も押したらピックに数える・削るは外す語を押す・削った後の語は10語まで。あわせて、現在地を押しても何もしない・最初はピックが空・ピックの印は文字を水色、も決めた
- 次: 004 の実装の計画を立てて承認をもらい、同じブランチ `feat/004-picks` で実装する（PR は実装まで終えてから1つ）

## 2026-11-17 21:15〜22:26　sii-nph（sii-nph の PC・Antigravity）

- やったこと: `docs/rebuild-db-windows.md` に沿って Windows（WSL2・CPU）の `idea.db`（版 0）を削除して版 2（`main` `ead0a60`）へ作り直し、時間と DB サイズを計測した。結果を `docs/machines.md`・`README.md`・`docs/mvp.md`・`docs/tasks.md`・`GEMINI.md` に反映した。計画は `docs/plan/20261117-2136_seed-time-windows.md`
- 測った値: seed 1回目 4分57秒（見込み約17分より速く完了・19,217語）、2回目 0.6秒、DB 79MB、`POST /api/works`（`["夜", "海"]`、2〜5回目）約0.21〜0.28秒（device: `cpu`）
- 確かめたこと: Windows の Chrome で `http://127.0.0.1:5173` を開き、網の作成と動作を確認した
- 次: push・PR を出して確認後、ツールを触りながら今後の案を検討する

## 2026-11-15 02:30〜02:40　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- 決まったこと: 004 のピックは、003 の辿った言葉（`trail`）と同じものにする。現在地はピックの最後。別のピックの操作は作らない（もともとの「ピック＝足跡」の決まりどおり）
- やったこと: `docs/decisions.md`（「2.」）・`docs/tasks.md`・`docs/mvp.md`（「7.」）に書き足した。計画は `docs/plan/20261115-0234_pick-is-trail.md`
- 次: 004 の仕様書で、ピック済みの言葉をもう一度押したときの動き・外したときの線と先の言葉・始まりの言葉を数えるかを決める

## 2026-11-15 01:45〜02:20　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- やったこと: sii-nph が属性を付けた200語（彩度の列つき。溶岩の hot_cold「10」は本人に確かめて 1）を `vocab.csv` に入れた。ruri のベクトルの上の推定（値の言葉・説明文・プロトタイプ法・kNN・線形プローブと、その組み合わせ）を、5分割の交差検証を3回で比べた（`backend/scripts/attr_eval.py`）。約1.9万語に振った見本・カテゴリの3つの案の比べ・前置きつきのベクトルの比べも行い、`docs/attr-eval.md` にまとめた。計画は `docs/plan/20261115-0145_attr-estimate-eval.md`
- 決まったこと: 答え合わせは、160語・40語の1回ではなく5分割の交差検証にする（`docs/decisions.md` の「5.」）。前置きは今のまま（なし）
- 分かったこと: カテゴリ・感情・明度・熱い↔冷たい・湿っている↔乾いているは基準よりはっきり良い。色相・彩度はほぼ当たらない。全部の言葉に振るときは、値ごとの割合を200語に合わせないと偏る。カテゴリは、定義をはっきりさせた案のほうが当てやすい（0.53 → 0.65〜0.69。ただし案は Claude が付けた下書き）
- 次: 合格の線・カテゴリの分け方・推定を語彙表に入れるかを2人で決める（`docs/attr-eval.md` の「2人で決めること」）

## 2026-11-15 01:30〜01:40　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- やったこと: PR #14（003）のマージの前に、`feat/003-canvas` に `origin/main` を取り込んだ（#12 の Windows 手順書と #13 の skill が入った）。コンフリクトは `README.md`（「DB の作り直し」の注意書き。002 の DB は自動で版 2 になる、という行と、Windows は 003 のマージ後に1回作り直す、という行の両方を残した）と `docs/worklog.md`（両方の回を残し、新しい順に並べた）の2か所。コードは無関係で、自動で混ざった
- 確かめたこと: `uv run pytest`（46 件）・`npm run lint`・`npm run build` が通る
- 次: push して PR #14 を更新する。マージは、指示があったときに行う

## 2026-11-15 01:06〜01:20　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- やったこと: 003 を終えた。`feat/003-canvas` の最終形を、配置は放射状だけ・線は木だけ・太さは全部の線で比べる（`minmax`）・文字の間引き方は2つとも残す、に決め、使わないものを外した（UMAP の地図と `make_map`・`word_positions` の表・embedder の `umap-learn`・全部の言葉の網の作り方 `full`・全部の言葉の配置 `placeNet`/`placeMap`・組の間の言葉・線と太さと配置の切り替えボタン）。DB の版は 2 のまま（表の変更は無い）。仕様書は `docs/specs/003-canvas.md` に最終形で書き直し、003-net.md には置き換わった点を足した
- 決まったこと: 003 は、最初の網は始まりの言葉の1段目だけ・言葉を選ぶたびに `expand` で広げる・現在地・辿った線・始まりの言葉が複数のときの7本と双方に近い言葉・始まりの言葉への線。sii-nph のフィードバック（2026-11-14）を受けた
- 次: 文字の間引き方・閾値などを sii-nph と決める。004（ピックと削る）と現在地の関係を決める（`docs/tasks.md`）。PR は、`feat/003-net` と `feat/003-canvas` のどちらを先にするか決める

## 2026-11-15 00:08〜01:06　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- やったこと: sii-nph のフィードバックを、試作 `feat/003-canvas` に入れた。現在地（1つだけ。言葉を押すと移り、カメラが寄る）・現在地から3段目まで（木の線）の表示と、1段目は濃く2・3段目は薄い強さ・複数の始まりの言葉に関連する言葉（近い順の上位300語で数える。API は `nodes[].related`）の強調と、始まりの言葉の重心からの線。仕様書は `docs/specs/003-canvas.md` の「8.」、計画は `docs/plan/20261115-0008_current-location.md`
- 決まったこと: 作るのは現在地だけ（ピックは 004）。段は木の線だけで数える。関連は近さで数える
- その後の変更: 辿った言葉・線を残す・選ばれなかった選択肢は消す・辿っても線の長さを保つ（1段目の長さ）・組の間の言葉を3語ずつ出す・網は最初に全部作らず、言葉を選ぶたびに次の段を作る（`expand`）
- 次: sii-nph に見てもらう（強調の色・太さ・濃さは触って直す）。現在地と 004 のピックの関係を決める

## 2026-11-12 17:00〜19:30　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: 003 の上に試作 `feat/003-canvas` を作った。語彙表の全部の言葉（1.9万語）を網に入れ（枝を広げ、届かなかった言葉は一番近い言葉に1本つなぐ）、網の画面を Canvas で描き直し、放射状と UMAP の地図（`app.make_map`・embedder の `/v1/umap`）を切り替えられるようにした。ほかに、始まりの言葉どうしの線と「文字全部」のボタンも 003 に足した。仕様書は `docs/specs/003-canvas.md`、計画は `docs/plan/20261112-1812_canvas-all-words.md`
- 決まったこと: DB の版は上げず、`word_positions` を起動のときに足す（版3は 004 で使う見込み）。段は気にしない
- 次: sii-nph と、生成した網だけの版と見比べて、採用するか決める（push と PR は、まだ決めていない）

## 2026-11-12 09:57〜11:40　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: MVP 003 網を実装した。DB を版 2 にし（`works`・`tree_edges` を足し、`links`・`stock` を消す。版 1 の DB は起動時に自動で移る）、`POST /api/works`（網を作って保存）・`GET /api/works/{id}`・`GET /api/start/random` を作り、001 の API を消した。画面は、始まり（入力 → 札 → 確かめる）と網（移動・拡大縮小・間引き・線の太さ）に置き換え、001 の画面は `prototypes/001-ui-proposal/` に写した。仕様書は `docs/specs/003-net.md`、計画は `docs/plan/20261112-0957_mvp-003-net.md`
- 決まったこと: 表の足し引きだけの版の変更は自動で移す（Windows の seed 約17分を毎回かけないため）。網の言葉を押しても 003 では何も起きない。最初のカメラは、始まりの言葉たちを中心に、全部の文字が見える拡大率 1。縮めたときは、文字を画面で同じ大きさのまま「N 個に1個」に間引き、残りは点
- 分かったこと: 5語・2段・6本で、網は約0.3秒（最初の1回は約1.1秒）。線の太さは rank だと大半が一番細く、minmax だと連続して散らばる（比べた結果は README のメモ）。「全体」では始まりの言葉どうしが重なる
- 次: 線の太さ（rank か minmax か）と間引き方を、sii-nph と相談して決める。004 ピックと削る（仕様書から）

## 2026-11-12 07:38〜08:56　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: 別の人の PC で、その人の AI にやらせる手順書を作る流れを、Claude Code の skill `ai-handoff-doc`（`.claude/skills/ai-handoff-doc/`）にした。中身は、流れ（計画 → 書く → 自分の PC で確かめる → 会話を知らないサブエージェントでの読み合わせ → 整頓 → 仕上げ）と、`docs/rebuild-db-windows.md`（PR #12）の読み合わせ7回で出た落とし穴の一覧、読み合わせの頼み方のひな形。CLAUDE.md と README に案内を1行ずつ足した。計画は `docs/plan/20261112-0738_ai-handoff-skill.md`
- 決まったこと: skill はこのリポジトリに置く（Claude Code だけが読む。Antigravity は読まない）。読み合わせの結果は、手順書を書き直す前にユーザーに報告する。終わる目安は「止まる」が0件
- 確かめたこと: skill そのものを、会話を知らないサブエージェントに1回読ませた（止まる4・迷う15・細かい7）。相手の PC の前提を確かめる手順・ファイルを消す作業を `git worktree` で確かめること・小さい作業の省き方・push と PR のあとで main に戻すこと、などを直した
- 次: PR #12 と、この PR をマージする。次に手順書を作るときに、この skill を使って、足りない所を直す

## 2026-11-12 06:29〜07:35　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: sii-nph の AI（Antigravity）に読ませる、Windows の DB の作り直しと seed の計測の手順書 `docs/rebuild-db-windows.md` を書いた（embedder の起動・作り直し・計測・`docs/machines.md` などへの記録・PR まで）。README・GEMINI.md・tasks.md に案内を足した。計画は `docs/plan/20261112-0629_rebuild-db-windows.md`
- 決まったこと: 作り直しと計測は、**003 のマージ後に1回**にする（003 で DB の形の版が上がり、作り直しがもう1回要るのを避けるため。Windows の seed は約17分の見込み）。手順書は、003 がマージ済みかを最初に確かめ、未マージなら止まる。003 は、この PR を待たず、main から別ブランチで進められる
- 確かめたこと: 手順書のコマンドを Mac で、別の DB で動かした（seed 約1分12秒・2回目 約0.5秒・近い言葉の応答 約0.065〜0.07秒）。この会話を知らないサブエージェントに、手順書を7回読ませた（実行はさせず、AI が迷わず進められるかだけを見た）。`cd` の位置・`time` が `sh` で使えないこと・`ls -la` にユーザー名が出ること・003 のあとは `/api/expand` が無いこと・時間切れで取り残された seed・計測用 DB（`bench.db`）で持ち主の `idea.db` を触らないこと、などの指摘を直した。「止まる」（そのままでは危ない）の指摘は、最後の2回とも0件。5回目の指摘を直した版（6回目にかけた「現行版」）は、ローカルのタグ `backup/rebuild-db-doc-current` に残し、6回目の指摘を取り込んで整頓した版（`bench.db` を付録に分けた）を、7回目にかけて採用した
- 次: この PR を先にマージする。003 のマージ後に、sii-nph が AI に手順書を読ませて、DB の作り直しと計測を行う

## 2026-11-10 22:56〜23:30　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: MVP 002 土台を実装した。JMdict のよく使う語 19,167語を `backend/data/vocab_common.csv` に書き出すスクリプト（`build_common_vocab.py`）、2つの語彙表をまとめて読み込む処理（合わせて19,217語）、`words.common` 列、DB の形の版（`PRAGMA user_version`）と、版が違う DB で止まって作り直しの案内を出す処理を作った。README・AGENTS.md・NOTICE.md・tasks.md・machines.md を合わせた。仕様書は `docs/specs/002-foundation.md`、計画は `docs/plan/20261110-2300_mvp-002-foundation.md`
- 決まったこと: 版が違う DB は、動かし続けずに起動を止める（古い DB は `common` 列が無く、seed が途中で失敗するため）。`vocab.csv` は人が属性を付けたので、`sample_jmdict.py` は動かし直さない
- 分かったこと: Mac の seed は約1分14秒（ベクトル19,217本）。`/api/expand` は約70ミリ秒。1.9万語で、近い言葉は自然に出る。Windows の seed は未計測（約17分の見込み）
- 次: 002 をマージしたら、2人とも DB を作り直す（README の「DB の作り直し」）。Windows の seed の時間を測る。003（網）の仕様書を書いて始める

## 2026-11-10 17:00〜17:40　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: MVP の実装計画書 `docs/mvp.md` を書いた（範囲・語彙表・DB・API・画面と、切り分けの順番）。`docs/decisions.md` の「7.」、`docs/tasks.md`（MVP の節）、README、AGENTS.md を合わせた。計画は `docs/plan/20261110-1711_mvp-plan.md`
- 決まったこと: MVP に、完成品の保存と一覧・一時ストック・網の移動と拡大縮小を足す。言葉は JMdict のよく使う語 約1.9万語。網は最初に全部作って保存する。画面は仮で、001 は `prototypes/` に写して置き換える。機能ごとに縦に切って 002 土台 → 003 網 → 004 ピックと削る → 005 完成品 の順に進める。線の太さは「順位」と「最小最大」の2つを用意して、003 で比べる。属性の判定役と ruri のファインチューニングは MVP の後
- 次: sii-nph に PR で MVP の範囲を見てもらう。002 の仕様書を書いて始める

## 2026-11-10 04:50〜05:14　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- やったこと: 属性付け用の200語を、JMdict（2026-11-02）から条件つきの無作為で選んだ（よく使う語150＋それ以外50。`backend/scripts/sample_jmdict.py`、種 20261110）。`backend/data/vocab.csv` を入れ替え、出典 `backend/data/NOTICE.md` と付け方の手引き `docs/labeling-200.md` を作った。今までの200語と80組はテスト用に `backend/tests/data/` へ移した
- 決まったこと: 200語は sii-nph が選び直すのではなく、無作為の語に属性を付ける（世界観は付ける中で出てくる）。links はアプリから外す（MVP は links なしで設計）。MVP の実装と200語の属性付けは並行で進める
- 次: sii-nph が200語に属性を付ける。kanakana1118 が MVP の仕様書（002）を書く。マージの前に JMdict のライセンスの本文を2人で確かめる

## 2026-11-09 23:32〜11-10 04:30　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code。論点は Antigravity）

- やったこと
  - 今後のタスク一覧 `docs/tasks.md` と、アイデア案の論点 `docs/ideas/20261109-idea-review.md` を作った（論点は Antigravity が出し、2人が回答を書き込んだ）
  - 回答に Claude が意見を出し、2人で決めたことを `docs/decisions.md` にまとめた（使う流れ・言葉の入れ物・網・線の太さ・属性・エフェクトと成果物・語彙表の元・ER 図の叩き台）
  - 語彙表に使えそうなデータのライセンスを調べた。AGENTS.md・README に `docs/tasks.md`・`docs/decisions.md` への案内を足した
- 決まったこと: MVP は網・線の太さ・意外な枝・ピックと削る・ランダムな始まり。属性はベクトルでの推定を基本にし、sii-nph が選び直す200語の付け方に合わせる。JMdict を語彙表の元にする案（ライセンスは人の目でも確かめる）。画像を作る AI は使わない。アプリは各自のPCで動かし、GitHub は Public にする（ポートフォリオにも載せる）
- 次: sii-nph が200語を選び直して属性を付ける。ライセンスを人の目で確かめる。カテゴリと語のレベルの値を決める。コードのライセンスを決めて、Public にする

## 2026-11-05 13:28〜11-06　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: 新しい作業は、必ず計画（plan）を立てて承認をもらってから実装に入る、というルールを AGENTS.md に足した。計画は全部 `docs/plan/YYYYMMDD-HHMM_概要.md` に残す。CLAUDE.md・GEMINI.md に、それぞれの AI の計画の写し方を書いた。最初の1件は `docs/plan/20261105-1328_plan-rule.md`
- PR: #7 計画のルール（#6 のマージ後に main を取り込み、AGENTS.md と onboarding.md のぶつかりは両方の行を残して解消）
- 決まったこと: 計画のファイル名は `YYYYMMDD-HHMM_概要.md`（概要は英小文字とハイフン）。計画を変えたら、同じファイルの末尾に「変更」を書き足す
- つまずいた点: この作業の途中で、Claude Code のシェルから `gh` が見つからなくなった（PATH に `/opt/homebrew/bin` が無かった）。フルパスで動かした

## 2026-11-04 10:40〜　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: この作業ログを作った。11/3〜11/4 の作業を、最初の記録として書いた
- 決まったこと: 作業ログは、このファイル1つに、作業を終えるたびに AI が書き足す。誰が何をしたかも書く（AGENTS.md の「作業を終えるとき」）

## 2026-11-03 23:00〜11-04 3:10　kanakana1118・sii-nph（sii-nph の PC・Antigravity）

※ PR #5 と `docs/machines.md` をもとに、Claude Code が書いた。

- やったこと
  - Windows のセットアップ。WSL に clone して、Antigravity で開いた。つまずいた所（clone の場所、WSL での開き方、ユーザー名の変え方、sudo のパスワード、gh へのログイン）は、Mac の Claude Code にも聞きながら進めた
  - PC は Core Ultra 5・メモリ16GB・NPU あり。WSL の中で CPU のまま動かして、目安を満たした（1語 約0.15秒・約200語 約10.5秒。Mac の約8倍）
  - Antigravity のサンドボックス（中で動かせることを制限する仕組み）の注意点と、守りの設定の場所を、`docs/setup-windows.md` に書き足した
- PR: #5 Windows（WSL2）のセットアップの記録（3:06 マージ）
- 決まったこと: 10万語の読み込みにかかる時間の、Windows での見積もりは、実際に試したときに `docs/vocab-plan.md` に書く

## 2026-11-03 16:20〜11-04 0:30　kanakana1118・sii-nph（kanakana1118 の PC・Claude Code）

- やったこと
  - 相談して、技術を選んだ: React + TypeScript + Vite / FastAPI（uv）/ SQLite。言葉のベクトルは ruri-v3-310m を自前の embedder で動かし、cos類似度で近さを測る。文章を作る AI は使わない。Mac と Windows（WSL）の両方で動かす
  - ruri を Mac で試した。1語 約30ミリ秒（MPS）。順位は自然だが、点数は 0.85〜0.95 に固まる
  - ルールファイル・README・構想・仕様書 000 を書き、Private リポジトリを作った（21:00）
  - 試作000: 会話を知らないサブエージェント（Sonnet・high）が、md だけで約6.5分で作れた。仕様書の穴を3つ直した。CI を足した。`prototypes/000-hello/` に写して残した
  - 試作001「言葉の中を歩く」（Claude の UI/UX 案）: 2人で触って「これはこれでよい」となった
- PR
  - #1 試作000（21:44 マージ）
  - #2 Windows への引き継ぎ書（22:26 マージ）
  - #3 001 Claude の UI/UX 案（22:58 マージ）
  - #4 開発のループに入るまでのチェックリストと、2人の進め方（0:31 マージ）
- 決まったこと
  - 作業ごとにブランチを切る。push と PR は聞いてから行う。マージは指示があったときだけ。マージしたブランチは消す
  - 2人の進め方: 次にやることは話し合って決める。独断で実装しない。マージは2人が話せる場で行う。仕様書は担当者が書く
  - 001 の仕様と UI/UX は、2人でもう少し話し合ってから決める
- つまずいた点: setup-uv の版の指定が間違っていた（`v10` という版は無い）。PR #4 で CI が動かなかったので、PR を開き直した
