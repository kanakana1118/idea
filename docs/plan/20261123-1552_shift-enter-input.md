# 準備の画面: Shift+Enter で入力欄を足す

計画のファイル: `docs/plan/YYYYMMDD-HHMM_shift-enter-input.md`（作るときの日本時間）
ブランチ: **今のまま `feat/006-look-base`**（ユーザーの指示。006 の PR にまとめて入る。`StartInput.tsx` は 006 で触っていないので、ぶつからない）

## Context

- 準備の画面（始まりの言葉の入力）では、今は「＋ 入力欄を足す」ボタンを押さないと、入力欄が増えない（1つから5つまで）。ユーザーの依頼（2026-11-23）: **Shift+Enter で、入力欄を増やせるようにしたい**
- 小さな挙動の追加。仕様の細かい決まりは、この計画で決める（新しい仕様書は作らず、003 の仕様書の「入力」の行に1文足す）
- 008（準備「黒」。入力と確かめるを1画面に作り直す）でこの画面は作り替わる。そのとき、この操作を引き継ぐ（008 の仕様書に書く）

## 決まりごと（この計画の承認で決まる）

- Shift+Enter は、**入力欄の中**で押したときだけ。**一番下に新しい欄を足し、そこへカーソルを移す**（どの欄で押しても、足す場所は一番下）
- すでに5つあるときは、何もしない（`MAX_START`。ボタンも今までどおり5つで消える）
- 日本語の変換中（IME で漢字に直している最中）の Shift+Enter は、変換の操作なので、無視する（`isComposing`）
- 押した Enter でブラウザが何かする（改行・送信）ことは無いが、足したときは `preventDefault()` する
- Enter だけ（Shift 無し）は、今までどおり何も起きない
- 「＋ 入力欄を足す」ボタンは残す（ボタンで足したときの、カーソルの動きは今のまま）
- 画面の説明文を「言葉を入れてください（5つまで。Shift+Enter で入力欄を足せます）」にする（ユーザーが選んだ）

## やること

1. この計画を `docs/plan/` に写して最初にコミット（ブランチは切らない）
2. `frontend/src/components/StartInput.tsx` を直す（状態は `useIdea.ts` のままで、変えない。既存の `addInput`（5つで止まる）を使う）
   - 入力欄の ref を持つ（`useRef<(HTMLInputElement | null)[]>([])`）と、「足したあとにカーソルを移す番号」（`useRef<number | null>`）
   - `<input onKeyDown>`: `e.key === 'Enter' && e.shiftKey && !e.nativeEvent.isComposing && p.inputs.length < MAX_START` のとき、`e.preventDefault()`、移す番号 = `p.inputs.length`、`p.onAdd()`
   - `useEffect`（`p.inputs.length` が変わったとき）: 移す番号があれば、その欄に `focus()` して、番号を空に戻す
   - 説明文を直す
3. ドキュメント: `docs/specs/003-net.md` の「入力」の行に Shift+Enter の1文・README の「使い方」に1文（あれば）・`docs/worklog.md` の、006 の回（先頭）に1行足す（2人で進めたかは、006 の回と同じか、ユーザーに聞く）。`docs/tasks.md`・AGENTS.md は直さない（決まりが増えないため）。README の「進み具合」の 006 の行は、そのまま
4. コミット（006 の PR に入る）。push と PR は、006 の分とあわせて、了承をもらってから

## 直すファイル

- `frontend/src/components/StartInput.tsx`（本体）
- `docs/specs/003-net.md`・`README.md`・`docs/worklog.md`・`docs/plan/…_shift-enter-input.md`（新）

## 確かめ方

1. `cd frontend && npm run lint && npm run build`（画面の自動テストは無い）
2. バックエンドと画面を起動し（DB はコピーを使う）、ヘッドレス Chrome（Playwright）で準備の画面を開いて:
   - 1つ目の欄で Shift+Enter → 欄が2つになり、2つ目にカーソルがある（`document.activeElement`）
   - 5つになるまで繰り返し → 5つで止まり、6つ目は出ない
   - Enter だけ → 何も起きない
   - 日本語の変換中の Shift+Enter は、欄を足さない（`compositionstart` を送って確かめる。確かめにくければ、そう報告する）
   - 「＋ 入力欄を足す」ボタンは今までどおり
