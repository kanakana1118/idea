# 021 全画面を 016 の UI/UX に合わせる（Material Web・M3・Material Symbols・網と星座の 2.5D）

- 担当: kanakana1118
- ブランチ: `feat/021-m3-everywhere`
- [docs/ui-plan.md](../ui-plan.md) の 021（016 のあとに足した段）。016 で入れた Material Web の部品・Material Design 3（M3）の決まり・Material Symbols の絵・2.5D の塗り分けを、準備・探索・削る・完成品の左の欄・上の帯・通知・デバッグ画面にも広げる。広げることは、sii-nph と話して決めた（2026-11-29）
- 計画: [docs/plan/20261129-1437_m3-everywhere.md](../plan/20261129-1437_m3-everywhere.md)（部品ごとの置き換えの表・手順・確かめ方は計画が詳しい。この仕様書は決まりの要約）
- Material Web と M3 の使い方・ライセンス: [docs/material-design.md](../material-design.md)
- 作らないもの: DB・API の変更、新しいライブラリ（部品は全部 `@material/web` 2.5.0 の中）、一人称視点（017）以降、文字の見た目（フォント・色・輪郭光。読みやすさのため 2.5D をかけない）、4つの画面モードの色と丸みの値（016 のまま）

## 決まっていること（2026-11-29、計画の承認で決めた）

- **広げるもの**: Material Web の部品・M3 の決まり・Material Symbols の絵・2.5D（網と星座）。優先順位は 016 と同じ（ユーザーの指示 ＞ decisions・ui-plan ＞ M3 ＞ Material Web の既定）。決まった形（009 の波紋・4つの画面モードの色と丸み）は残し、部品の作りと動きを M3 に合わせる
- **デバッグ画面も合わせる**（ボタン・選ぶ・つまみ・画面モードの切り替え。色を選ぶ `input type="color"` は Material Web に無いので今のまま）
- **2.5D の網と星座は、デバッグ画面で今の見た目（`flat`）と切り替えられる**。`flat` のときは、今と同じ絵になる
- **お気に入りの印も、デバッグ画面で切り替えられる**: 013 の荷札（`tag`）⇄ Material Symbols の sell（`symbol`）。初期値は `tag`
- 手元に残してある `feat/016-vial-export`・`-v2`・`-v3` は、作業の記録としてわざと残す。消さない・見ない

## 1. 部品の置き換え

| 場所 | 置き換え |
|---|---|
| 上の帯 | 「始まりに戻る」「網に戻る」「完成品」は `md-text-button`（arrow_back・shelves の絵） |
| 続きから／初めから | 「続きから」は `md-filled-button`、「初めから」は `md-outlined-button` |
| 準備 | 入力欄は `md-outlined-text-field`（outlined だけを使う。M3 は、同じ領域に filled と outlined を混ぜない）。×は `md-icon-button`、「入力欄を足す」「選び直す」「お気に入りから入れる」は `md-text-button`、候補は `md-chip-set` の `md-suggestion-chip`、お気に入りの札は `md-assist-chip`、意外さのつまみは `md-slider`、「生成する」は `md-filled-button` |
| 探索・ピックの一覧 | ×は `md-icon-button`、「削るへ進む」は `md-filled-button`、「全部外す」は `md-text-button`（強さの順） |
| 拡大・縮小 | ＋−は `md-filled-tonal-icon-button`、「文字全部」「全体」は `md-filled-tonal-button` |
| 言葉のそばの操作 | 虫眼鏡は `md-icon-button`（search。`href` で新しいタブ）。お気に入りは `md-icon-button` の切り替え（下の「お気に入りの印」） |
| 「元に戻す」・通知 | 手で作る M3 の snackbar（Material Web には無い）。地＝`--text`・文字＝`--bg`、ボタンは `md-text-button`（filled・elevated は使わない。文字とボタンは同じ色にしない）。1つだけ表示・1行・絵は付けない |
| 削る・左の一覧 | 各行に `md-ripple`・`md-focus-ring`（押したときの見た目）、高さ 40px 以上 |
| 削る・右のメモ | `md-outlined-text-field type="textarea"` |
| デバッグ画面 | ×は `md-icon-button`、選ぶは `md-filter-chip`（1つだけ選ぶ）、画面モードは `md-tabs`、数のつまみは `md-slider`（動かすとすぐ効く）、ボタンは `md-outlined-button`・`md-filled-button` |

- 022 で変えた: 表の中の「生成する」「削るへ進む」は右端の「>」にし、削るのメモは左の欄の下へ移した（[022-stage-next.md](022-stage-next.md)）
- 置き換えたら、使わなくなった CSS は消す。残る素の button（削るの一覧の行・棚の瓶・瓶を選ぶ窓）のために、素の button の土台は残す
- 完成「赤」で角を切る対象に、snackbar を足す。Material Web の部品の中は、016 と同じで完成は 0
- 動きを減らす設定: 足した部品の押したときの波紋の層を 0 に。snackbar は動かさずに出す・消す

## 2. 絵（Material Symbols。Outlined・太さ 400・24px）

- `icons.tsx` に、close・add・remove・search・shuffle・expand_more・expand_less・shelves・sell と sell の塗りを足す（016 の download・content_copy・arrow_back はそのまま）。形は変えない。出典・ライセンスは `frontend/NOTICE.md`

### お気に入りの印（`look.tag`）

- `tag`: 013 の自作の荷札（今の形）。`symbol`: Material Symbols の **sell**（値札の形）
- 切り替わる所: 荷札のボタン（網の言葉のそば・削るの一覧・完成品の左の欄）と、網・星座の言葉の右下に付く印。ボタンは、外れている＝sell（線）・入っている＝sell の塗り。言葉の印は、`symbol` のとき紐なしで sell の塗りの形（今の荷札と同じ位置・大きさ・色 `--fav`。2.5D はかけない）

## 3. M3 の動き

- `EASE`（emphasized・standard・decelerate・accelerate）を `vial.ts` から `motion.ts` に移し、どこからでも使う
- カメラがボタンで動く: emphasized・`MOVE_MS` を 500 に（M3 の「画面の中で動く」）
- ピックで線が伸びる: emphasized decelerate（長さ 500ms は同じ）。言葉を押したときの波紋: emphasized decelerate（600ms は同じ）。画面モードの切り替わり: standard（600ms は同じ）
- 長さは、M3 の値が決まっている所（カメラ）だけ変える

## 4. 網と星座の 2.5D

- 光は左上から1つ。形を面に分け、面の向きで「明るい・中・暗い」の3段（016 の `facets.ts` と同じ）。滑らかなグラデーション・質感は使わない。文字は変えない
- 変わるもの: 言葉の点（正八角形を8つの三角に分けて3段）・背景に沈む点の輪（八角形）・ピックした語のまわりの光（入れ子の八角形3つの段）・粒子（菱形を2面）・荷札（札を縦に2面）・線（右下 1px に暗い影の線）・火の炎（三角を2面）・波紋（八角形）
- 当てる所: 網・削る画面の星座・完成品の星座・棚のポップアップの星座・PNG の星座

## 5. 調整できる数（`tuning.json` の `look`、デバッグ画面の「網と星座の見た目」。値は仮）

| 名前 | 初期値 | 範囲 | 意味 |
|---|---|---|---|
| `look.style` | `facet` | `facet`（2.5D）／`flat`（今の見た目） | 網・星座の描き方（022 で消した。[022-stage-next.md](022-stage-next.md)） |
| `look.shade` | 0.25 | 0〜0.6 | 2.5D の明るい面・暗い面の差 |
| `look.tag` | `tag` | `tag`／`symbol` | お気に入りの印の形 |

## 6. テスト

- `cd backend && uv run pytest`（変えないが通ることを確かめる）、`cd frontend && npm run lint && npm run build`
- 目視（ヘッドレス Chrome。リポジトリには入れない）: 計画の「確かめ方」のとおり（準備・続きから・探索・削る・完成品・デバッグ画面・2.5D の切り替え・お気に入りの印の切り替え・動きを減らす設定・完成の角）

## 実装で決めたこと（計画からの細かい変更）

- お気に入りの印と波紋の切り替えは、`App.tsx` が `<html>` に付ける `data-tag`・`data-look` で、CSS が見せ分ける（`TagIcon.tsx` は荷札と sell の両方を描き、片方を隠す）。網・星座の描き方（`look.style`）は、`GlView.setLook` で渡す（022 で `data-look` と `look.style` は消した。[022-stage-next.md](022-stage-next.md)）
- Material Web の部品は、`aria-label` を部品の中へ移す（host の属性は消える）。切り替えボタンの `aria-label-selected` は、React が警告するので、部品の property（`ariaLabelSelected`）に ref で渡した
- 準備の入力欄は、Material Web の部品が、つながった直後は中の入力が無いので、`updateComplete` を待ってから焦点を移す
- スナックバーの「操作したボタンの近くにも同じ内容を出す」（M3 の Web の決まり）は、まだ。知らせは `role="status"` で読み上げさせている。これからの課題
- 2.5D の線の影は、本体と同じ形（geometry）を使い回し、2.5D にしたときだけ作る。`flat` のときは隠す
- 完成品の左の欄・削る・探索の欄そのもの（`.panel` の入れ物）は、今のまま。部品だけを置き換えた

## 完成の条件

- [x] 準備・続きから・探索・削る・完成品の左の欄・上の帯・通知・デバッグ画面が、Material Web の部品になっている。今までの操作（Shift+Enter で欄を足す・変換中は足さない・荷札を押してもピックにならない など）が変わらない
- [x] 「元に戻す」と通知が、M3 の snackbar の形。完成で角が切れる
- [x] 絵が Material Symbols（荷札は、デバッグ画面で 013 の形と sell を切り替えられる）
- [x] カメラ・線が伸びる・波紋・画面モードの動きが M3 の曲線（カメラは 500ms）。動きを減らす設定では動かない
- [x] 網・星座が 2.5D になり、デバッグ画面で `flat` ⇄ `facet` を切り替えられる。`flat` は今と同じ絵。約200語の網でも滑らかに動く
- [x] `frontend/NOTICE.md`・`docs/material-design.md` に、足した絵・部品・M3 の決まりが書いてある
- [x] `uv run pytest`・`npm run lint`・`npm run build` が通る
