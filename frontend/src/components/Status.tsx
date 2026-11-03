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
  return (
    <p className="status" role="status">
      <span className={`dot ${state}`} aria-hidden="true" />
      {text}
    </p>
  )
}
