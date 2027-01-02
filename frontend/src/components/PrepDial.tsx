import type { CSSProperties } from 'react'
import { arcOf, ARC_RADIUS, CENTER, DIAL_SIZE, dialShape, ticks } from '../dial'

type Props = {
  inputs: string[]
  homeIndex: number // 歩き始める言葉の欄の番号
  level: number // 意外さの段（0〜4）
  ratio: number | null // 残る語数の割合（0〜1。数えている途中は null）
  busy: boolean
  spacing: number // 画面の文字の字間（em）
  onHome: (index: number) => void
}

const TICKS = ticks()

/**
 * 準備の「調合の円」（lumen の P1）。入力の形を、五角形に並んだ点・中心への線・意外さの小枝・残る語数の弧で映す。描くだけ（座標は dial.ts）。
 * 入力欄と丸いボタンが本体なので、円は読み上げから外す（aria-hidden）。点を押すと、その欄が歩き始める言葉になる（マウスの近道）
 */
export function PrepDial({ inputs, homeIndex, level, ratio, busy, spacing, onHome }: Props) {
  const shape = dialShape(inputs, homeIndex, level, spacing)
  const arc = arcOf(ratio)
  return (
    <svg className="prep-dial" viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`} aria-hidden="true" focusable="false">
      <g className="dial-ticks">
        {TICKS.map((t, i) => (
          <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
        ))}
      </g>
      {arc.kind === 'dash' && <circle className="dial-arc dial-arc-wait" cx={CENTER} cy={CENTER} r={ARC_RADIUS} />}
      {arc.kind === 'full' && <circle className="dial-arc" cx={CENTER} cy={CENTER} r={ARC_RADIUS} />}
      {arc.kind === 'arc' && <path className="dial-arc" d={arc.d} />}

      {shape.words.map((w) => (
        <g key={`spoke-${w.index}`} className={w.home ? 'dial-spoke dial-home' : 'dial-spoke'}>
          <line className="dial-line" pathLength={1} {...w.line} />
          {w.twigs.map((t, k) => (
            <line key={k} className="dial-twig" pathLength={1} style={{ '--i': k } as CSSProperties} {...t} />
          ))}
        </g>
      ))}

      <circle className="dial-core" cx={CENTER} cy={CENTER} r={10} />
      <circle className="dial-core-dot" cx={CENTER} cy={CENTER} r={2} />

      {shape.empties.map((e) => (
        <circle key={`empty-${e.index}`} className="dial-empty" cx={e.pt.x} cy={e.pt.y} r={3} />
      ))}
      {shape.words.map((w) => (
        <g key={`word-${w.index}`} className={w.home ? 'dial-word dial-home' : 'dial-word'}>
          <circle className="dial-dot" cx={w.pt.x} cy={w.pt.y} r={w.radius} data-word={inputs[w.index]?.trim()} />
          <text className="dial-name" x={w.nameX} y={w.nameY} textAnchor={w.anchor} fontSize={w.nameSize}>
            {w.name}
          </text>
          {!busy && <circle className="dial-hit" cx={w.pt.x} cy={w.pt.y} r={16} onClick={() => onHome(w.index)} />}
        </g>
      ))}
    </svg>
  )
}
