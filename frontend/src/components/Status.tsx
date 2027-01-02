import type { Health } from '../api'

type Props = { health: Health | null; backendDown: boolean }

export function Status({ health, backendDown }: Props) {
  let text = '確認中…'
  let state = 'unknown'
  if (backendDown) {
    text = 'バックエンドにつながりません'
    state = 'down'
  } else if (health) {
    text = health.embed ? 'ベクトル: 使える' : 'ベクトル: 使えない'
    state = health.embed ? 'up' : 'down'
  }
  // 正常なら点だけ（文字は title と読み上げ用に残す）。異常・確認中は文字も出す
  const quiet = state === 'up'
  return (
    <p className="status" role="status" title={quiet ? text : undefined}>
      <span className={`dot ${state}`} aria-hidden="true" />
      {quiet ? <span className="sr-only">{text}</span> : text}
    </p>
  )
}
