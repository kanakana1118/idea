# 出典とライセンス（frontend/）

画面（`frontend/`）が使っているライブラリと、リポジトリに写したものの出典。ライブラリの本体は、リポジトリには入れない（`npm install` で入る）。ビルドすると、`dist/.vite/license.md` に、中に入ったライブラリのライセンスが全部書き出される（`vite.config.ts` の `build.license`。dist はコミットしない）。

## ライブラリ

| ライブラリ | 版 | ライセンス | 使う所 |
|---|---|---|---|
| react・react-dom | 19.3.1 | MIT | 画面全体 |
| three | 0.187.0 | MIT | 網・星座・小瓶・棚のカードの描画（`src/gl/`） |
| @material/web | 2.5.0 | Apache-2.0（Copyright Google） | 016・021 の画面部品（`src/md.ts`。ボタン・アイコンボタン・チップ・テキスト欄・つまみ・窓・タブ・波紋・焦点の枠・アイコンの入れ物） |
| lit・lit-html・lit-element・@lit/reactive-element・@lit/context | 3.x | BSD-3-Clause（Google） | `@material/web` の依存 |
| tslib | 2.x | 0BSD | `@material/web` の依存 |

- `@material/web` の LICENSE は Apache-2.0。NOTICE ファイルは無い（2026-11-29 に確認）
- `@material/web` は 2024-06 から保守モード（新機能・新しい部品の予定なし）。くわしくは [docs/material-design.md](../docs/material-design.md)

## 写したもの（リポジトリに入っている）

### `src/icons.tsx` の SVG の形

- Google の Material Symbols（Outlined・太さ 400・24px）から、download・content_copy・arrow_back・close・add・remove・search・shuffle・expand_more・expand_less・shelves・sell（線と塗り）・directions_walk（017。一人称の切り替えボタン）の形（path）を、そのまま写した（形は変えていない）
- 出典: https://github.com/google/material-design-icons の `symbols/web/<名前>/materialsymbolsoutlined/<名前>_24px.svg`（2026-11-29 に取った）
- ライセンス: Apache License 2.0（全文は [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt)）。Google LLC の著作物

### Material Design 3 のガイドライン

- 文章や絵は写していない。決まりの要点を日本語でまとめて、[docs/material-design.md](../docs/material-design.md) に置いた（出典の URL つき）
- ガイドラインの公式の表示: 「All Material 3 content, guidelines, imagery, and resources are available under the Apache 2.0 or CC BY 4.0 license.」（https://m3.material.io/get-started）

## 商標

Google・Material Design・Material Symbols の名前やロゴは、Google の商標。このアプリは Google が作った・支持したものではない。
