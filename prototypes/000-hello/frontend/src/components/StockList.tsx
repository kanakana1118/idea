import type { StockItem } from '../api'

type Props = {
  items: StockItem[]
  onSelect: (text: string) => void
  onRemove: (id: number) => void
}

export function StockList({ items, onSelect, onRemove }: Props) {
  return (
    <section>
      <h3>ストック</h3>
      {items.length === 0 ? (
        <p>（なし）</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <button onClick={() => onSelect(item.text)}>{item.text}</button>{' '}
              <button onClick={() => onRemove(item.id)} title="ストックから消す">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
