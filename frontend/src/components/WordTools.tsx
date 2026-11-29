import type { Point } from '../layout'
import { searchUrl } from '../layout'
import { SearchIcon } from '../icons'
import { FavoriteButton } from './TagIcon'

type Props = {
  word: string | null // 操作を出す言葉（マウスを乗せている言葉、無ければ現在地）
  anchor: Point | null // 操作の置き場所（画面の px。左端・縦の真ん中）
  favorite: boolean // その言葉がお気に入りか
  onFavorite: (word: string) => void
  onEnter: () => void // マウスが操作に乗った
  onLeave: () => void
}

/** 言葉のそばに出す操作: 虫眼鏡（押すと、その言葉の Google 検索を新しいタブで開く）と、お気に入りの荷札。どちらもピックにはしない */
export function WordTools({ word, anchor, favorite, onFavorite, onEnter, onLeave }: Props) {
  if (word === null || anchor === null) return null
  return (
    <div className="word-tools" style={{ left: anchor.x, top: anchor.y }} onPointerEnter={onEnter} onPointerLeave={onLeave}>
      <md-icon-button className="word-tool" href={searchUrl(word)} target="_blank" aria-label={`「${word}」を Google で検索`}>
        <md-icon>
          <SearchIcon />
        </md-icon>
      </md-icon-button>
      <FavoriteButton word={word} on={favorite} onToggle={onFavorite} className="word-tool" />
    </div>
  )
}
