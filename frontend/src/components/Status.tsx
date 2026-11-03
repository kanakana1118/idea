import type { Health } from '../api'

type Props = { health: Health | null; backendDown: boolean }

export function Status({ health, backendDown }: Props) {
  let text = '確認中…'
  if (backendDown) text = 'バックエンドにつながりません'
  else if (health) {
    text = health.embed
      ? `embedder: 動いています（言葉 ${health.words}・ベクトル ${health.vectors}）`
      : `embedder: 止まっています（言葉 ${health.words}・ベクトル ${health.vectors}）`
  }
  return <p>{text}</p>
}
