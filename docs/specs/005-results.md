# 005 完成品（メモ・完成・完成品の一覧と1つのページ）

- 担当: kanakana1118
- ブランチ: `feat/005-results`
- [docs/mvp.md](../mvp.md) の「6.」の4つ目（MVP の最後）の段階。削る画面でメモを書き、「完成」で完成品にして、完成品の一覧と、1つのページ（星座をもう一度見る）を作る
- 計画: [docs/plan/20261118-0104_mvp-005-results.md](../plan/20261118-0104_mvp-005-results.md)
- 003・004 のこと（網・ピック・星座・削る）は、[003-net.md](003-net.md)・[003-canvas.md](003-canvas.md)・[004-picks.md](004-picks.md) のまま。この仕様書は、そこから変えるところだけ書く

## 決まっていること（2026-11-18、計画の承認で決めた）

- 完成品のページを開くと、始まりの言葉・星座・削った後の語の一覧・メモを出す。網の選択肢の言葉は出さない（`docs/mvp.md` の「網をもう一度出す」から変えた。網は `tree_edges` に残るので、あとで出せる）
- 星座は、**削る直前の形**で描く（ピックした言葉を全部・ピックの順の線）。外した語も、半透明にしない。外した語を除くのは、「削った後の語」の一覧だけ
- 完成品のページの星座は、移動と拡大縮小ができる（網の画面と同じ操作）。言葉を押しても何も起きない
- メモは、削る画面で書く。**書くたびに、作りかけと一緒に保存する**（読み直しても残る）
- 「完成」の前に、確認を出す。完成したら、その完成品のページへ行く（022 で変えた: 完成したら棚へ移る。[022-stage-next.md](022-stage-next.md)）
- 完成品の一覧へは、どの画面からも行ける（上の欄の「完成品」ボタン）
- 完成品は、MVP では消せない・直せない

## 1. DB（`backend/app/db.py`）

`SCHEMA_VERSION = 4`。版 3 → 4 は、起動時に自動で移す（表を足す・列を足すだけ。言葉とベクトルはそのまま。seed はやり直さない）。

```sql
ALTER TABLE works ADD COLUMN memo TEXT NOT NULL DEFAULT '';  -- 作りかけのメモ
CREATE TABLE IF NOT EXISTS results (
    id INTEGER PRIMARY KEY,
    work_id INTEGER NOT NULL UNIQUE,  -- 1つの作業から、完成品は1つ
    memo TEXT NOT NULL,               -- 完成のときの works.memo の写し
    created_at TEXT NOT NULL          -- 完成した日時（日本時間の ISO 形式。works.created_at と同じ書き方）
);
CREATE TABLE IF NOT EXISTS result_words (
    result_id INTEGER NOT NULL,
    ord INTEGER NOT NULL,             -- 0 始まり。削る対象の順（最初にピックした順）
    word_id INTEGER NOT NULL,
    PRIMARY KEY (result_id, ord)
);
```

- `MIGRATIONS[3]` に、上の `ALTER` と2つの `CREATE`（新しい DB と同じ文を使い回す。004 の `PICKS_TABLE`・`CUT_WORDS_COLUMN` と同じやり方）
- 新しい DB の `works` の `CREATE TABLE` にも、`cut_words` の次に `memo TEXT NOT NULL DEFAULT ''` を**最後の列**として足す（移した DB と新しい DB で、列の並びまで同じにするため。`test_db.py` が確かめる）
- 完成品 ＝ `works.status = 'done'` ＋ `results` の1行。完成した作業の `tree_edges`・`picks`・`cut_words` は、消さずに残す（星座を描き直すため）

## 2. API（`backend/app/results.py`（新）・`backend/app/main.py`）

定数（`results.py`）: `MAX_RESULT_WORDS = 10`（画面の `useIdea.ts` の同じ名前の定数と同じ値）・`MAX_MEMO = 1000`（メモの字数）

### 作業の形（004 に2つのキーを足す）

```json
{
  "id": 1, "status": "done", "...": "004 のまま",
  "memo": "波の音で眠る話を書きたい",
  "result": {"id": 1, "words": ["夜空", "灯台"], "memo": "波の音で眠る話を書きたい", "created_at": "2026-11-18T01:30:00+09:00"}
}
```

- `memo`: `works.memo`（作ったばかりは `""`）
- `result`: 完成していれば上の形、作業中は `null`
- `POST /api/works`・`GET /api/works/{id}`・`GET /api/works/draft`・`expand`・`PUT picks`・`PUT cut` も、この形を返す

### `PUT /api/works/{id}/memo`

- 入力 `{"memo": "..."}`（省略したら `""`）。空白は取らず、そのまま保存する（改行も残す）。`MAX_MEMO` 字を超えたら 400「メモは1000字までです」
- 返す（200）: 作業の形。無ければ 404「作業がありません」・完成は 400「完成した作業は変えられません」

### `POST /api/works/{id}/complete`（完成品にする）

- 入力なし。**バックエンドに保存してあるピック・外した語・メモから作る**（画面は、保存の順番待ちが終わってから呼ぶ）
- 削った後の語 ＝ 削る対象（ピックの言葉を、同じ言葉は1つにして、最初にピックした順）から、外した語を除いたもの
- 0語は 400「残す語を1つ以上にしてください」。`MAX_RESULT_WORDS` を超えたら 400「削った後の語は10語までです」
- `works.status` を `'done'` にし、`results`（`created_at` は今の日本時間。`memo` は `works.memo` の写し）と `result_words` を入れる
- 返す（201）: 作業の形（`result` つき）。無ければ 404「作業がありません」・すでに完成は 400「完成した作業は変えられません」

### `GET /api/results`（完成品の一覧）

- 返す（200）: `{"results": [{"id", "work_id", "start_words", "words", "memo", "created_at"}]}`。新しい順（`results.id` の大きい順）。無ければ `[]`
- 1つを開くときは、`GET /api/works/{work_id}` を使う（星座に要るピックが入っている）

### 変わらないもの

- `DELETE /api/works/{id}` は、完成なら 400（完成品は消せない）。`PUT picks`・`PUT cut` も、完成なら 400（004 のまま）
- `POST /api/works` が消すのは、前の作業中だけ（完成品は残る）

## 3. 画面（`frontend/src/`。新しいライブラリは入れない）

- 画面（`useIdea.ts` の `Screen`）に `results`（一覧）・`result`（1つ）を足す
- 通信は `api.ts` に足す: 型 `ResultSummary`、`Work` に `memo`・`result`、`putMemo`・`completeWork`・`getResults`
- 新しい部品: `components/MemoPanel.tsx`（削る画面の左の欄）・`ResultList.tsx`（一覧）・`ResultPanel.tsx`（完成品のページの左の欄）。描くだけ。状態と操作は `useIdea.ts`

### 上の欄の「完成品」（どの画面からも）

- `resume`・`input`・`confirm`・`net`・`cut` の上の欄に「完成品」ボタン → 一覧へ。網と削るの状態は消さない（保存の順番待ちもそのまま続く）
- 一覧の「戻る」で、一覧に入る前の画面へ戻る（網なら、カメラもピックもそのまま）

### 削る（`cut`。004 に足すもの）

- 左の欄（`MemoPanel`。幅 220px）: 「メモ」の見出し・複数行の入力欄（`maxLength` 1000）・その下に「完成」ボタン。星座は、この欄と重ならないように、左を空けて描く
- メモは、書くたびに `PUT memo` で送る。ピック・外した語と同じ順番待ちに入れる（送っている間に変わったら、終わってから最新を1回送る。失敗は通知「メモを保存できませんでした」と理由）
- 「完成」は、残り N 語が 1〜10 のときだけ押せる
  - `window.confirm('完成にすると、この作業はもう変えられません。よいですか')` → OK なら、保存の順番待ちが終わるのを待ってから `POST complete`
  - 成功したら、作りかけ（網・ピック・外した語・メモ）を画面から片付け、その完成品のページへ。完成品のページの「一覧へ」から一覧へ行き、一覧の「戻る」は入力の画面へ（作業中が無くなったため）
  - 失敗は通知（理由つき）。画面はそのまま
- 続きから・「始まりに戻る」では、メモも戻す

### 完成品の一覧（`results`。`ResultList.tsx`）

- 開くたびに `GET /api/results`
- 見出し「完成品」・「戻る」。1件ごとに: 始まりの言葉（「・」でつなぐ）・削った後の語（「・」でつなぐ）・メモ（あれば。改行はそのまま）・日付（`created_at` の `YYYY-MM-DD HH:mm`）。1件を押すと、そのページへ
- 無ければ「完成品はまだありません」。届かないときは通知

### 完成品のページ（`result`）

- 一覧で1件を押したら `GET /api/works/{work_id}` で開く（完成した直後は、`POST complete` の返りで開く）
- 上の欄: 始まりの言葉・「一覧へ」
- 左の欄（`ResultPanel.tsx`。幅 220px）: 「削った後の語」（番号つき。外した語は出さない）・「メモ」（あれば。改行はそのまま）・日付
- 星座（削る直前の形）: ピックした言葉を全部（同じ言葉は1つ）、保存した座標に描く。文字は水色、始まりの言葉は20px太字・その他は14px。線はピックの順に、となりどうしを、水色・太さ3・濃さ0.9でつなぐ（両端が同じ言葉の線は引かない）。外した語も半透明にしない
- 描き方は、網の画面（`NetView.tsx`）を使い回す。網の線と始まりの言葉への線は出さない
- 移動と拡大縮小: 網の画面と同じ（ドラッグ・ホイール・指2本・右下の ＋ − 文字全部 全体）。開いたときのカメラは、ピックした言葉が全部入る形（拡大率は 1 まで）
- 読むだけ: 言葉を押しても何も起きない

## 4. テスト

- `backend/tests/test_results.py`（新）
  - 完成: 201・`status` が `done`・削った後の語が、最初にピックした順で外した語を除いたもの・メモが写る・`GET /api/works/{id}` に `result`・`GET /api/works/draft` が `null` になる
  - 完成の誤り: 0語・11語は 400・無い作業は 404・2回目は 400
  - 完成のあと、`PUT picks`・`PUT cut`・`PUT memo`・`DELETE` は 400
  - 一覧: 無いときは `[]`・新しい順・中身の形・新しい網を作っても完成品は残る
  - メモ: 保存されて返る（空白・改行もそのまま）・`GET /api/works/draft` でも返る・1000字は通り 1001字は 400・無い作業は 404
- `test_db.py`: 版 3 の DB で起動すると版 4 に移り、作業・ピックが残り、`works.memo`・`results`・`result_words` ができる。移した DB と新しい DB で、表と列が同じ
- `test_works.py`・`test_picks.py`: 作業の形に `memo`・`result` が増えたところを直す（`test_picks.py` の `finish()` は、`POST complete` が出来たら使えるが、完成のテストは `test_results.py` に置く）
- 画面の自動テストは無い（lint と build と、ヘッドレス Chrome での目視）

## 完成の条件

- [x] 削る画面でメモを書け、読み直しても残る
- [x] 「完成」で確認が出て、完成品になり、その完成品のページ（始まりの言葉・削る直前の星座・削った後の語・メモ）が出る。0語・10語を超えると押せない
- [x] どの画面からも完成品の一覧へ行け、新しい順に並び、開くと星座をもう一度見られる（移動と拡大縮小ができる）
- [x] 版 3 の DB で起動すると、seed をやり直さずに版 4 に移る
- [x] `uv run pytest`・`npm run lint`・`npm run build` が通る
- [x] README・mvp.md・decisions.md・tasks.md・worklog を直した

## 作業メモ

- 2026-11-18: 実装まで終えた。メモは、README のメモに移した
