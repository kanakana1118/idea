import type { Point } from '../layout'
import { searchUrl } from '../layout'

type Props = {
  word: string | null // 操作を出す言葉（マウスを乗せている言葉、無ければ現在地）
  anchor: Point | null // 虫眼鏡の置き場所（画面の px。左端・縦の真ん中）
  onEnter: () => void // マウスが虫眼鏡に乗った
  onLeave: () => void
}

/** 言葉のそばに出す、虫眼鏡（押すと、その言葉の Google 検索を新しいタブで開く）。ピックにはしない */
export function WordTools({ word, anchor, onEnter, onLeave }: Props) {
  if (word === null || anchor === null) return null
  return (
    <a
      className="word-tool panel"
      href={searchUrl(word)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`「${word}」を Google で検索`}
      style={{ left: anchor.x, top: anchor.y }}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="6.5" cy="6.5" r="4.5" />
        <line x1="10" y1="10" x2="14" y2="14" />
      </svg>
    </a>
  )
}
