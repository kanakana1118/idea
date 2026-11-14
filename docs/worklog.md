# 作業ログ

いつ・誰が・どの PC の AI で・何をしたかの記録。作業を終えるたびに、AI が先頭（この説明のすぐ下）に1回分を書き足す。時刻は日本時間。

- 見出し: `## 日付 時間　誰（どの PC・どの AI）`。2人で進めたときは、2人の名前を書く
- 中身: やったこと・PR・決まったこと・つまずいた点・次（無い項目は省く）。1回分は10行くらいまでにして、細かいことは PR と仕様書に任せる

---

## 2026-11-15 00:08〜01:30　kanakana1118（kanakana1118 の PC・Claude Code）

- やったこと: sii-nph のフィードバックを、試作 `feat/003-canvas` に入れた。現在地（1つだけ。言葉を押すと移り、カメラが寄る）・現在地から3段目まで（木の線）の表示と、1段目は濃く2・3段目は薄い強さ・複数の始まりの言葉に関連する言葉（近い順の上位300語で数える。API は `nodes[].related`）の強調と、始まりの言葉の重心からの線。仕様書は `docs/specs/003-canvas.md` の「8.」、計画は `docs/plan/20261115-0008_current-location.md`
- 決まったこと: 作るのは現在地だけ（ピックは 004）。段は木の線だけで数える。関連は近さで数える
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
