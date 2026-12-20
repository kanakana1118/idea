import type { Health } from '../api'
import { useLumen } from '../lumen'

type Props = { health: Health | null; backendDown: boolean }

export function Status({ health, backendDown }: Props) {
  const lumen = useLumen()
  let text = '確認中…'
  let state = 'unknown'
  if (backendDown) {
    text = 'バックエンドにつながりません'
    state = 'down'
  } else if (health) {
    text = health.embed ? 'ベクトル: 使える' : 'ベクトル: 使えない'
    state = health.embed ? 'up' : 'down'
  }
  // lumen: 正常なら点だけ（文字は title と読み上げ用に残す）。異常・確認中は今までどおり文字も出す
  const quiet = lumen !== null && state === 'up'
  return (
    <p className="status" role="status" title={quiet ? text : undefined}>
      <span className={`dot ${state}`} aria-hidden="true" />
      {quiet ? <span className="sr-only">{text}</span> : text}
    </p>
  )
}
