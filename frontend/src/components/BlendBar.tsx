import type { ResultSummary } from '../api'

type Props = {
  slots: (ResultSummary | null)[] // 選んだ瓶（押した順。2つ。まだなら null）
  images: Map<number, string> // 棚の瓶の絵（ResultList が作ったものを使い回す）
  glow: (string | null)[] // 2つの瓶の灯りの色（'r g b'。混ざる演出の光に使う。classic は null）
  level: number
  levels: number
  fusing: boolean // 混ざる演出の間（lumen。2つの絵が寄って、光が灯る）
  busy: boolean // 取ってくる間
  onLevel: (level: number) => void
  onCancel: () => void
  onBlend: () => void
}

const W = 48 // 瓶の絵の幅（高さは 1.5 倍）

/**
 * 掛け合わせの帯（019）。選ぶモードの間、画面の下のまん中に出る。選んだ2つの瓶・「近い ↔ 意外」のつまみ・「やめる」「掛け合わせる」。
 * ボタンの強さは M3 の Buttons の順（掛け合わせる＝filled、やめる＝text）
 */
export function BlendBar({ slots, images, glow, level, levels, fusing, busy, onLevel, onCancel, onBlend }: Props) {
  const ready = slots.every((s) => s !== null)
  const locked = fusing || busy
  const mix = glow.every((g) => g !== null)
    ? `radial-gradient(closest-side at 38% 50%, rgb(${glow[0]} / 0.85), transparent), radial-gradient(closest-side at 62% 50%, rgb(${glow[1]} / 0.85), transparent)`
    : undefined
  return (
    <div className={`blend-bar panel${fusing ? ' fusing' : ''}`} role="group" aria-label="掛け合わせる瓶を選ぶ">
      <div className="blend-pair">
        <div className="blend-slots">
          {slots.map((r, i) => (
            <div key={i} className={r ? 'blend-slot filled' : 'blend-slot'}>
              {r && images.get(r.id) ? <img src={images.get(r.id)} width={W} height={W * 1.5} alt={`${i + 1} つ目: ${r.start_words.join('・')}`} /> : null}
              <span className="blend-slot-no" aria-hidden="true">
                {i + 1}
              </span>
            </div>
          ))}
          {mix && <span className="blend-fuse" style={{ background: mix }} aria-hidden="true" />}
        </div>
        <p className="blend-note" role="status">
          {ready ? '' : '瓶を2つ選んでください'}
        </p>
      </div>
      <div className="slider blend-level">
        <span>近い</span>
        <md-slider
          min={0}
          max={levels - 1}
          step={1}
          value={level}
          ticks
          disabled={locked}
          oninput={(e) => onLevel((e.currentTarget as unknown as { value: number }).value)}
          aria-label="近い ↔ 意外"
        />
        <span>意外</span>
      </div>
      <div className="blend-actions">
        <md-text-button disabled={fusing} onClick={onCancel}>
          やめる
        </md-text-button>
        <md-filled-button disabled={!ready || locked} onClick={onBlend}>
          掛け合わせる
        </md-filled-button>
      </div>
    </div>
  )
}
