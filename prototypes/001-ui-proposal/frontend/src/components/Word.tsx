import type { CSSProperties, PointerEvent } from 'react'
import { useRef } from 'react'

const DRAG_THRESHOLD = 6 // px。これ以上動いたらドラッグ、それより小さければ「押した」

type Props = {
  text: string
  x: number
  y: number
  font: number
  tone: 'center' | 'link' | 'near' | 'blend' | 'trail'
  scale: number // カメラの拡大率（ドラッグの動きを世界の座標に直すため）
  offset?: { dx: number; dy: number } | null // ドラッグ中の、元の場所からのずれ（世界の座標）
  animation?: 'enter' | 'leave' | null
  pulsing?: boolean
  inert?: boolean // 押せない（まだ古いまわりの言葉のとき）
  stocked?: boolean
  onWalk?: () => void
  onStock?: () => void
  onDragMove?: (dx: number, dy: number) => void // 世界の座標でのずれ
  onDragEnd?: (clientX: number, clientY: number) => void
  onDragCancel?: () => void
}

/** 言葉のボタン。押すと歩く。つかんで動かせる（6px 以上動いたらドラッグ）。「＋」でストックへ */
export function Word(props: Props) {
  const { text, x, y, font, tone, scale, offset, animation, pulsing, inert, stocked } = props
  const start = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null)
  const suppressClick = useRef(false)
  const draggable = !!props.onDragEnd

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (!draggable || e.button !== 0) return
    start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const s = start.current
    if (!s || s.id !== e.pointerId) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      s.dragging = true
    }
    props.onDragMove?.(dx / scale, dy / scale)
  }
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    const s = start.current
    start.current = null
    if (!s || s.id !== e.pointerId || !s.dragging) return
    // このあとに来る click は「押した」ではないので、無視する
    suppressClick.current = true
    window.setTimeout(() => (suppressClick.current = false), 100)
    props.onDragEnd?.(e.clientX, e.clientY)
  }
  const cancel = () => {
    if (start.current?.dragging) props.onDragCancel?.()
    start.current = null
  }
  const click = () => {
    if (suppressClick.current) return
    props.onWalk?.()
  }

  const dragging = !!offset
  const style: CSSProperties = {
    transform: `translate(${x + (offset?.dx ?? 0)}px, ${y + (offset?.dy ?? 0)}px) translate(-50%, -50%)`,
    fontSize: font,
  }
  const cls = [
    'word',
    tone,
    animation === 'enter' && 'enter',
    animation === 'leave' && 'leave',
    pulsing && 'pulsing',
    inert && 'inert',
    dragging && 'dragging',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={cls} style={style}>
      <button
        type="button"
        className="word-button"
        data-drop={draggable ? 'word' : undefined}
        data-word={text}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onClick={click}
        tabIndex={inert ? -1 : 0}
      >
        {text}
      </button>
      {props.onStock && !stocked && (
        <button
          type="button"
          className="plus"
          aria-label={`${text}をストックに入れる`}
          title="ストックに入れる"
          onClick={props.onStock}
          tabIndex={inert ? -1 : 0}
        >
          ＋
        </button>
      )}
    </div>
  )
}
