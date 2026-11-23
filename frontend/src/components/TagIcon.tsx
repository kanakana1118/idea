type Props = {
  word: string
  on: boolean // お気に入りに入っているか
  onToggle: (word: string) => void
  className?: string
}

/** 荷札の形のボタン: お気に入りに足す ⇄ 外す（入っているときは塗りつぶし）。確認は出さない */
export function FavoriteButton({ word, on, onToggle, className }: Props) {
  return (
    <button
      type="button"
      className={`fav-btn${on ? ' fav-on' : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={on}
      aria-label={`「${word}」をお気に入り${on ? 'から外す' : 'に足す'}`}
      onClick={(e) => {
        e.stopPropagation()
        onToggle(word)
      }}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
        <path fillRule="evenodd" d="M5 2h6l2.5 3.5v9h-11v-9Z M8 4.3a1.3 1.3 0 1 0 0 2.6a1.3 1.3 0 1 0 0-2.6Z" />
      </svg>
    </button>
  )
}
