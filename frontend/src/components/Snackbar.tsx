import { useEffect, useState } from 'react'
import { reducedMotion } from '../motion'

export type SnackbarContent = { text: string; action?: { label: string; onAction: () => void } }

const LEAVE_MS = 200 // 出る動き（emphasized accelerate 200ms。index.css の .snackbar.leaving と同じ）

/**
 * M3 の snackbar（Material Web には無いので手で作る）。画面の下の真ん中に、同時に1つだけ。
 * content が null になると、出る動きのあとで消える。知らせは role="status" で読み上げさせる
 */
export function Snackbar({ content }: { content: SnackbarContent | null }) {
  // held: 出る動きのあいだ、最後の中身を持っておく（content が null になっても、すぐには消さない）
  const [held, setHeld] = useState<SnackbarContent | null>(content)
  if (content && content !== held) setHeld(content)

  useEffect(() => {
    if (content !== null || held === null) return
    const timer = window.setTimeout(() => setHeld(null), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [content, held])

  const shown = content ?? (reducedMotion() ? null : held)
  if (!shown) return null
  const leaving = content === null
  return (
    <div className={`snackbar${shown.action ? ' action' : ''}${leaving ? ' leaving' : ''}`} role="status">
      <span>{shown.text}</span>
      {shown.action && <md-text-button onClick={shown.action.onAction}>{shown.action.label}</md-text-button>}
    </div>
  )
}
