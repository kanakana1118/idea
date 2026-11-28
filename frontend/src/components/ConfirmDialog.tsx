import { useState } from 'react'
import { reducedMotion } from '../motion'
import type { Confirm } from '../useIdea'

type Props = {
  confirm: Confirm | null // null のときは閉じる
  onAnswer: (ok: boolean) => void
}

/** アプリの確認。Material Web の md-dialog（type="alert"）を、モーダルで開く。「やめる」と Esc・外を押すのは「いいえ」。
 * ボタンは右下に2つ。確定（右端）は何が起きるかを表す言葉（M3 の Dialogs。docs/material-design.md） */
export function ConfirmDialog({ confirm, onAnswer }: Props) {
  // 閉じる動きのあいだも文を残すため、最後に出した確認を覚えておく
  const [shown, setShown] = useState(confirm)
  if (confirm && confirm !== shown) setShown(confirm)
  return (
    <md-dialog
      type="alert"
      open={confirm !== null}
      quick={reducedMotion()}
      aria-label="確認"
      oncancel={(e) => {
        e.preventDefault() // Esc・外を押した。閉じるのは、状態を直したあと（open の変化）
        onAnswer(false)
      }}
    >
      <div slot="content">{shown?.message}</div>
      <div slot="actions">
        <md-text-button onClick={() => onAnswer(false)}>やめる</md-text-button>
        <md-text-button onClick={() => onAnswer(true)}>{shown?.okLabel}</md-text-button>
      </div>
    </md-dialog>
  )
}
