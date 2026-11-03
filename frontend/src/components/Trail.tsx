type Props = {
  path: string[]
  onBack: (index: number) => void
}

export function Trail({ path, onBack }: Props) {
  if (path.length === 0) return null
  return (
    <p>
      たどってきた道:{' '}
      {path.map((word, i) => (
        <span key={i}>
          {i > 0 && ' → '}
          <button onClick={() => onBack(i)}>{word}</button>
        </span>
      ))}
    </p>
  )
}
