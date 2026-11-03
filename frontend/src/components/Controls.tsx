import type { StockItem } from '../api'

type Props = {
  level: number
  levels: number
  onLevel: (level: number) => void
  overview: boolean
  onOverview: () => void
  hasTrail: boolean
  stock: StockItem[]
  onStockSelect: (text: string) => void
  onStockRemove: (id: number) => void
  disabled: boolean // まだ何も入れていないとき
}

/** 画面の下: 意外さのつまみ・跡を見る・ストック */
export function Controls(p: Props) {
  return (
    <div className="controls">
      <div className="row">
        <label className="slider">
          <span>近い</span>
          <input
            type="range"
            min={0}
            max={p.levels - 1}
            step={1}
            value={p.level}
            disabled={p.disabled}
            onChange={(e) => p.onLevel(Number(e.target.value))}
            aria-label="近い ↔ 意外"
          />
          <span>意外</span>
        </label>
        <button
          type="button"
          className="trail-button"
          aria-pressed={p.overview}
          disabled={!p.hasTrail}
          onClick={p.onOverview}
        >
          跡を見る
        </button>
      </div>
      <div className="stock" data-drop="stock">
        <span className="stock-title">ストック:</span>
        {p.stock.map((item) => (
          <span className="stock-item" key={item.id}>
            <button type="button" onClick={() => p.onStockSelect(item.text)}>
              {item.text}
            </button>
            <button
              type="button"
              className="remove"
              aria-label={`${item.text}をストックから消す`}
              onClick={() => p.onStockRemove(item.id)}
            >
              ×
            </button>
          </span>
        ))}
      </div>
    </div>
  )
}
