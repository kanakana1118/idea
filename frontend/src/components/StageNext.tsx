import { useState } from 'react'
import type { Stage } from '../stage'

type Props = {
  to: Stage // 行き先の段階
  label: string // aria-label と title
  blocked?: boolean // まだ進めない
  busy?: boolean // 処理中（押しても何も起きない）
  reason?: string | null // 進めないのに押したときに、下に出す文
  note?: string | null // いつも下に出す文（処理中の知らせ）
  onGo: () => void
}

// 「>」の2本の線。高さ 1・幅 0.5 で、中心が原点（大きさは CSS の scale で付ける。線の太さは画面の px のまま）
const CHEVRON = '-0.25,-0.5 0.25,0 -0.25,0.5'

/**
 * 次の段階へ進む矢印「>」（022）。画面の右端・上下のまん中に置く。見た目と数は design/base.css と tuning.json の next。
 * 進めないときも押せるままにして（aria-disabled）、押したときだけ理由を下に出す。進めるようになったら、理由は消える
 */
export function StageNext({ to, label, blocked = false, busy = false, reason = null, note = null, onGo }: Props) {
  const [asked, setAsked] = useState(false) // 「理由を出す」の印（進めないのに押した）
  if (asked && !blocked) setAsked(false) // また進めなくなっても、押すまで出さない

  const onClick = () => {
    if (busy) return
    if (!blocked) onGo()
    else if (reason) setAsked(true)
  }

  return (
    <>
      <button type="button" className="stage-next" data-to={to} aria-label={label} title={label} aria-disabled={blocked || busy || undefined} onClick={onClick}>
        <svg aria-hidden="true" focusable="false">
          {/* 行き先が準備（黒の線）のときは、下に明るい線を敷いて、輪郭にする */}
          {to === 'prep' && <polyline className="stage-next-edge" points={CHEVRON} />}
          <polyline points={CHEVRON} />
        </svg>
        <md-focus-ring />
      </button>
      {/* 読み上げられるように、文が無いときも置いておく */}
      <p className={note ? 'stage-next-text' : 'stage-next-text bad'} role="status">
        {note ?? (asked && blocked ? reason : null)}
      </p>
    </>
  )
}
