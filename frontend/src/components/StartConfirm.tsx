import type { Card } from '../useIdea'

type Props = {
  cards: Card[]
  level: number
  levels: number
  busy: boolean
  onToggle: (index: number) => void
  onLevel: (level: number) => void
  onReroll: () => void
  onBack: () => void
  onGenerate: () => void
}

/** 始まりの画面（確かめる）: 札を入れる ⇄ 外す、意外さのつまみ、「生成する」 */
export function StartConfirm(p: Props) {
  const on = p.cards.filter((c) => c.on).length
  const hasRandom = p.cards.some((c) => c.random)
  return (
    <section className="start">
      <h1>札</h1>
      <p className="hint">押すと、入れる ⇄ 外す（半透明）が切り替わります</p>
      <div className="cards">
        {p.cards.map((card, i) => (
          <button
            type="button"
            key={card.text}
            className={card.on ? 'card' : 'card off'}
            aria-pressed={card.on}
            onClick={() => p.onToggle(i)}
          >
            {card.text}
          </button>
        ))}
      </div>
      <div className="actions">
        {hasRandom && (
          <button type="button" disabled={p.busy} onClick={p.onReroll}>
            ランダムを選び直す
          </button>
        )}
      </div>
      <label className="slider">
        <span>近い</span>
        <input
          type="range"
          min={0}
          max={p.levels - 1}
          step={1}
          value={p.level}
          onChange={(e) => p.onLevel(Number(e.target.value))}
          aria-label="近い ↔ 意外"
        />
        <span>意外</span>
      </label>
      <p className="ask">これで網を作りますか？（入れた札 {on}）</p>
      <div className="actions">
        <button type="button" disabled={p.busy} onClick={p.onBack}>
          戻る
        </button>
        <button type="button" className="primary" disabled={on === 0 || p.busy} onClick={p.onGenerate}>
          {p.busy ? '網を作っています…' : '生成する'}
        </button>
      </div>
    </section>
  )
}
