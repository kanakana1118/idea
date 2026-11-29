// ボタンの絵（016・021）。Google の Material Symbols（Outlined・太さ 400・24px）の SVG から、使う形（path）を写した。形は変えていない。
// 出典: https://github.com/google/material-design-icons の symbols/web/<名前>/materialsymbolsoutlined/<名前>_24px.svg
// ライセンス: Apache License 2.0（frontend/licenses/Apache-2.0.txt・frontend/NOTICE.md）
// 使い方: <md-icon slot="icon"><DownloadIcon /></md-icon>（絵だけで意味を持たせるときは、押せる部品の aria-label で目的を書く）

const VIEW_BOX = '0 -960 960 960'

function Glyph({ d }: { d: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={VIEW_BOX} aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  )
}

/** download（保存） */
export function DownloadIcon() {
  return (
    <Glyph d="M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z" />
  )
}

/** content_copy（コピー） */
export function CopyIcon() {
  return (
    <Glyph d="M360-240q-33 0-56.5-23.5T280-320v-480q0-33 23.5-56.5T360-880h360q33 0 56.5 23.5T800-800v480q0 33-23.5 56.5T720-240H360Zm0-80h360v-480H360v480ZM200-80q-33 0-56.5-23.5T120-160v-560h80v560h440v80H200Zm160-240v-480 480Z" />
  )
}

/** arrow_back（戻る） */
export function BackIcon() {
  return <Glyph d="m313-440 224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z" />
}

/** close（閉じる・外す） */
export function CloseIcon() {
  return <Glyph d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z" />
}

/** add（足す・拡大） */
export function AddIcon() {
  return <Glyph d="M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z" />
}

/** remove（縮小） */
export function RemoveIcon() {
  return <Glyph d="M200-440v-80h560v80H200Z" />
}

/** search（検索） */
export function SearchIcon() {
  return <Glyph d="M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z" />
}

/** shuffle（選び直す） */
export function ShuffleIcon() {
  return <Glyph d="M560-160v-80h104L537-367l57-57 126 126v-102h80v240H560Zm-344 0-56-56 504-504H560v-80h240v240h-80v-104L216-160Zm151-377L160-744l56-56 207 207-56 56Z" />
}

/** expand_more（開く） */
export function ExpandMoreIcon() {
  return <Glyph d="M480-345 240-585l56-56 184 184 184-184 56 56-240 240Z" />
}

/** expand_less（閉じる） */
export function ExpandLessIcon() {
  return <Glyph d="m296-345-56-56 240-240 240 240-56 56-184-184-184 184Z" />
}

/** shelves（棚） */
export function ShelvesIcon() {
  return <Glyph d="M120-40v-880h80v80h560v-80h80v880h-80v-80H200v80h-80Zm80-480h80v-160h240v160h240v-240H200v240Zm0 320h240v-160h240v160h80v-240H200v240Zm160-320h80v-80h-80v80Zm160 320h80v-80h-80v80ZM360-520h80-80Zm160 320h80-80Z" />
}

/** sell（値札。線だけ） */
export function SellIcon() {
  return <Glyph d="M856-390 570-104q-12 12-27 18t-30 6q-15 0-30-6t-27-18L103-457q-11-11-17-25.5T80-513v-287q0-33 23.5-56.5T160-880h287q16 0 31 6.5t26 17.5l352 353q12 12 17.5 27t5.5 30q0 15-5.5 29.5T856-390ZM513-160l286-286-353-354H160v286l353 354ZM260-640q25 0 42.5-17.5T320-700q0-25-17.5-42.5T260-760q-25 0-42.5 17.5T200-700q0 25 17.5 42.5T260-640Zm220 160Z" />
}

/** sell の塗り（値札。入っているとき） */
/** sell の塗りの形（path）。網の言葉の印（gl/view.ts）も、これを描く */
export const SELL_FILL_PATH =
  'M856-390 570-104q-12 12-27 18t-30 6q-15 0-30-6t-27-18L103-457q-11-11-17-25.5T80-513v-287q0-33 23.5-56.5T160-880h287q16 0 31 6.5t26 17.5l352 353q12 12 17.5 27t5.5 30q0 15-5.5 29.5T856-390ZM260-640q25 0 42.5-17.5T320-700q0-25-17.5-42.5T260-760q-25 0-42.5 17.5T200-700q0 25 17.5 42.5T260-640Z'

export function SellFillIcon() {
  return <Glyph d={SELL_FILL_PATH} />
}

/** directions_walk（一人称で見る） */
export function WalkIcon() {
  return (
    <Glyph d="m280-40 112-564-72 28v136h-80v-188l202-86q14-6 29.5-7t29.5 4q14 5 26.5 14t20.5 23l40 64q26 42 70.5 69T760-520v80q-70 0-125-29t-94-74l-25 123 84 80v300h-80v-260l-84-64-72 324h-84Zm260-700q-33 0-56.5-23.5T460-820q0-33 23.5-56.5T540-900q33 0 56.5 23.5T620-820q0 33-23.5 56.5T540-740Z" />
  )
}
