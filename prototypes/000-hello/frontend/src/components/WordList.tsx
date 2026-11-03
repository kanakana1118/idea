type Item = { text: string; score?: number }

type Props = {
  title: string
  items: Item[]
  stocked: Set<string>
  onSelect: (text: string) => void
  onStock: (text: string) => void
}

export function WordList({ title, items, stocked, onSelect, onStock }: Props) {
  return (
    <section>
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p>（なし）</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.text}>
              <button onClick={() => onSelect(item.text)}>{item.text}</button>
              {item.score !== undefined && <span> {item.score.toFixed(3)} </span>}
              <button
                onClick={() => onStock(item.text)}
                disabled={stocked.has(item.text)}
                title="ストックに入れる"
              >
                ＋
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
