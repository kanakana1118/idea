// ボタンの絵（016）。Google の Material Symbols（Outlined・太さ 400・24px）の SVG から、使う3つの形（path）を写した。形は変えていない。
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
