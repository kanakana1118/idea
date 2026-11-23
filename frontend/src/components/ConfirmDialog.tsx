import { useEffect, useRef } from 'react'
import type { Confirm } from '../useIdea'

type Props = {
  confirm: Confirm | null // null のときは閉じる
  onAnswer: (ok: boolean) => void
}

/** アプリの確認。HTML の <dialog> をモーダルで開く。「やめる」と Esc は「いいえ」 */
export function ConfirmDialog({ confirm, onAnswer }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const open = confirm !== null
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className="confirm panel"
      aria-label="確認"
      onCancel={(e) => {
        e.preventDefault() // Esc。閉じるのは、状態を直したあと（上の useEffect）
        onAnswer(false)
      }}
    >
      <p className="confirm-message">{confirm?.message}</p>
      <div className="actions">
        <button type="button" onClick={() => onAnswer(false)}>
          やめる
        </button>
        <button type="button" className="primary" onClick={() => onAnswer(true)}>
          {confirm?.okLabel}
        </button>
      </div>
    </dialog>
  )
}
