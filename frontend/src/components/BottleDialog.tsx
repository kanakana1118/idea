import { useEffect, useState } from 'react'
import { renderVials, whenSettled } from '../gl/vial'
import { useLumen } from '../lumen'
import { reducedMotion } from '../motion'
import type { Tuning } from '../tuning'
import type { BottleChoice } from '../useIdea'
import { BOTTLE_LABEL, vialScene, type Bottle } from '../vial'

type Props = {
  choice: BottleChoice | null // null のときは閉じる
  tuning: Tuning
  colorsKey: string // 色を変えたら変わる値（変わったら絵を描き直す）
  onAnswer: (bottle: Bottle | null) => void // 選んだ瓶。「やめる」・Esc・外を押したときは null
}

const W = 120 // 小瓶の絵の幅（高さは 1.5 倍）

/**
 * 完成のとき詰める瓶を選ぶ窓（Material Web の md-dialog。完成の確認と1つ）。開くたびに、14種類からランダムの3つを、残した語で作った小瓶で見せる。
 * 確定（右端）は「密閉する」。M3 の Dialogs（docs/material-design.md）に沿って、ボタンは右下に2つ
 */
export function BottleDialog({ choice, tuning, colorsKey, onAnswer }: Props) {
  // 閉じる動きのあいだも中身を残すため、最後に開いた窓を覚えておく。選んでいる瓶は、窓が開くたびに先頭に戻す
  const [shown, setShown] = useState(choice)
  const [selected, setSelected] = useState<Bottle | null>(null)
  if (choice && choice !== shown) {
    setShown(choice)
    setSelected(choice.options[0] ?? null)
  }
  // 小瓶の絵（どの窓のものか覚えておく。窓が変わったら、前の絵は使わない）
  const [made, setMade] = useState<{ choice: BottleChoice; urls: string[] } | null>(null)
  const images = made && made.choice === shown ? made.urls : null
  const { attr, effect, vial } = tuning
  const lumen = useLumen()
  const gloss = lumen?.gloss ?? 0 // lumen の瓶の照り（classic は 0＝今の絵）
  const settle = (lumen?.settle ?? 0) > 0 // lumen の粒を積む置き方（classic は false＝今の絵）

  useEffect(() => {
    if (!choice) return
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const t = { attr, effect, vial }
      const urls = renderVials(choice.options.map((b) => ({ scene: vialScene(choice.items, b, t, settle), w: W })), vial, window.devicePixelRatio || 1, gloss)
      setMade(urls ? { choice, urls } : null)
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [choice, colorsKey, attr, effect, vial, gloss, settle])

  const options = shown?.options ?? []
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (dir === 0 || options.length === 0) return
    e.preventDefault()
    const at = Math.max(0, options.indexOf(selected ?? options[0]))
    const next = (at + dir + options.length) % options.length
    setSelected(options[next])
    e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus()
  }
  // 窓が開いたとき、先頭の瓶に焦点が行くように、autofocus の印を付ける（md-dialog が探す）
  const markFirst = (el: HTMLButtonElement | null) => el?.setAttribute('autofocus', '')

  return (
    <md-dialog
      className="bottle-dialog"
      type="alert"
      open={choice !== null}
      quick={reducedMotion()}
      oncancel={(e) => {
        e.preventDefault() // Esc・外を押した。閉じるのは、状態を直したあと（open の変化）
        onAnswer(null)
      }}
    >
      <div slot="headline">瓶に詰めて密閉します</div>
      <div slot="content">
        <p className="bottle-note">完成にすると、この作業はもう変えられません。詰める瓶を選んでください</p>
        <div role="radiogroup" aria-label="詰める瓶" className="bottle-options" onKeyDown={move}>
          {options.map((b, i) => (
            <button
              key={b}
              ref={i === 0 ? markFirst : undefined}
              type="button"
              role="radio"
              aria-checked={selected === b}
              aria-label={BOTTLE_LABEL[b]}
              tabIndex={selected === b ? 0 : -1}
              className="bottle-option"
              onClick={() => setSelected(b)}
            >
              {images?.[i] ? <img src={images[i]} width={W} height={Math.round(W * 1.5)} alt="" /> : <span className="bottle-blank" style={{ width: W, height: Math.round(W * 1.5) }} />}
              <span className="bottle-name">{BOTTLE_LABEL[b]}</span>
              <md-ripple />
              <md-focus-ring />
            </button>
          ))}
        </div>
      </div>
      <div slot="actions">
        <md-text-button onClick={() => onAnswer(null)}>やめる</md-text-button>
        <md-text-button disabled={selected === null} onClick={() => selected && onAnswer(selected)}>
          密閉する
        </md-text-button>
      </div>
    </md-dialog>
  )
}
