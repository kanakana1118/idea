// 残す語数の六角形の粒（R4。lumen）。形は StageGlyph の純化（六角形・頂点が上）と同じ
const HEX = Array.from({ length: 6 }, (_, i) => {
  const a = (-90 + i * 60) * (Math.PI / 180)
  return `${(10 + 9.5 * Math.cos(a)).toFixed(2)},${(10 + 9.5 * Math.sin(a)).toFixed(2)}`
}).join(' ')

/** 小さな六角形。filled＝塗り（var(--accent)）・そうでなければ輪郭だけ。over＝輪郭を var(--bad) に。size は 1辺（px） */
export function Hex({ filled, over, size }: { filled?: boolean; over?: boolean; size: number }) {
  return (
    <svg className={`hex${filled ? ' on' : ''}${over ? ' over' : ''}`} viewBox="0 0 20 20" style={{ width: size, height: size }} aria-hidden="true" focusable="false">
      <polygon points={HEX} />
    </svg>
  )
}

/**
 * 残す語数の粒 10個（12px・あいだ 4px）。残す数だけ塗り、残りは輪郭だけ。
 * 上限（max）を超えているときは、10個とも輪郭だけで塗らず（var(--bad)）、右に「+k」
 */
export function CountPips({ remaining, max }: { remaining: number; max: number }) {
  const over = remaining > max
  return (
    <div className="count-pips" aria-hidden="true">
      {Array.from({ length: max }, (_, i) => (
        <Hex key={i} filled={!over && i < remaining} over={over} size={12} />
      ))}
      {over && <span className="count-over">+{remaining - max}</span>}
    </div>
  )
}
