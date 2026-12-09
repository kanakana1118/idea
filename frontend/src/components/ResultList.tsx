import { useEffect, useMemo, useRef, useState } from 'react'
import { formatDate, type ResultSummary } from '../api'
import { bottleShape } from '../bottles'
import { decorItem } from '../decor'
import { renderThumbs, whenSettled } from '../gl/thumbs'
import { renderVials } from '../gl/vial'
import { BackIcon } from '../icons'
import { thumbScene, type Size } from '../layout'
import { BOARD_H, BOTTLE_H, BOTTLE_W, HOLE_GAP, HOLE_H, HOLE_W, holeShape, pickDecor, seededRandom, shelfLayout, type Rect } from '../shelf'
import { glLook } from '../stage'
import type { Tuning } from '../tuning'
import { useLumen } from '../lumen'
import { BOTTLE_LABEL, glowRgb, keptItems, vialScene } from '../vial'
import { ShelfTooltip } from './ShelfTooltip'

type Props = {
  results: ResultSummary[] | null // null は、読み込み中
  tuning: Tuning
  size: Size // 画面の大きさ（段ごとの穴の数を決める）
  colorsKey: string // 色を変えたら変わる値（変わったら絵を描き直す）
  onOpen: (workId: number) => void
  onBack: () => void
}

const TIP_LEAVE_MS = 300 // 離れてから、ポップアップが消えるまで（M3 の 1.5 秒より短くした）
const DECOR_PAD = 8
const DECOR_MAX_SCALE = 1.7
const GLOW_W = 150 // 瓶の灯り（lumen の D2）の大きさ（px）
const GLOW_H = 170
const GLOW_ALPHA = 0.7 // 灯りの濃さの元（× bottleGlow）

type Hover = { id: number; anchor: Rect }

/** 棚の飾り（左右の端）。直線だけの線画を、足元（穴の底）をそろえて並べる。hang の絵は上から垂れる */
function DecorSide({ ids, side, width }: { ids: string[]; side: 'left' | 'right'; width: number }) {
  const items = ids.map(decorItem)
  const sumW = items.reduce((s, i) => s + i.w, 0)
  const scale = Math.min(DECOR_MAX_SCALE, (width - DECOR_PAD * (items.length + 1)) / sumW)
  const total = sumW * scale + DECOR_PAD * (items.length - 1)
  // 穴に近い側へ寄せる（左の端の飾りは、右詰め）
  const start = side === 'left' ? width - DECOR_PAD - total : DECOR_PAD
  const xs = items.map((_, i) => start + items.slice(0, i).reduce((s, it) => s + it.w * scale + DECOR_PAD, 0))
  return (
    <svg className="shelf-decor" width={width} height={HOLE_H} viewBox={`0 0 ${width} ${HOLE_H}`} aria-hidden="true" focusable="false">
      {items.map((item, i) => {
        const y = item.hang ? 0 : HOLE_H - item.h * scale - 3
        return (
          <g key={item.id} transform={`translate(${xs[i]} ${y}) scale(${scale})`}>
            {item.d.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
        )
      })}
    </svg>
  )
}

/**
 * 完成品の棚（新しい順）。穴（奥行きのある窪み）に瓶だけが立ち、穴の下の板に始まりの言葉が書いてある。
 * 瓶にカーソル・焦点を当てると、簡単な詳細（始まりの言葉・星座・日付）がポップアップで出る。段の左右の端に、段ごとのカテゴリの飾りが並ぶ。
 * 瓶の絵と星座の絵は、Three.js の描画1つで全部描いて画像にして貼る（gl/vial.ts・gl/thumbs.ts）
 */
export function ResultList({ results, tuning, size, colorsKey, onOpen, onBack }: Props) {
  const [bottles, setBottles] = useState<Map<number, string>>(() => new Map())
  const [stars, setStars] = useState<Map<number, string>>(() => new Map())
  const [hover, setHover] = useState<Hover | null>(null)
  const leaveTimer = useRef<number | undefined>(undefined)
  // 段の飾り: 棚を開いたときに種を決め、開いている間は変えない（開き直すと引き直す）。段ごとの飾りは、種と段の番号から決まる
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31))
  const decorOf = (row: number) => pickDecor(row, seededRandom(seed + row * 7919))

  const { attr, effect, vial, cut } = tuning
  const lumen = useLumen()
  const look = useMemo(() => glLook(tuning.look, lumen, 'done'), [tuning.look, lumen])
  const gloss = lumen?.gloss ?? 0 // 瓶の照り（classic は 0＝今の絵）
  useEffect(() => {
    if (!results || results.length === 0) return
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const t = { attr, effect, vial }
      const dpr = window.devicePixelRatio || 1
      const v = renderVials(
        results.map((r) => ({ scene: vialScene(keptItems(r.words, r.attrs), r.bottle, t), w: BOTTLE_W })),
        vial,
        dpr,
        gloss,
      )
      if (v) setBottles(new Map(results.map((r, i) => [r.id, v[i]])))
      const urls = renderThumbs(results.map((r) => thumbScene({ picks: r.picks, startWords: r.start_words, words: r.words, dotAlpha: cut.dotAlpha })), look)
      if (urls) setStars(new Map(results.map((r, i) => [r.id, urls[i]])))
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [results, attr, effect, vial, cut.dotAlpha, look, colorsKey, gloss])

  useEffect(() => {
    if (!hover) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHover(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hover])
  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])

  const show = (id: number, el: HTMLElement) => {
    window.clearTimeout(leaveTimer.current)
    const cell = el.closest('.shelf-cell') ?? el
    const r = cell.getBoundingClientRect()
    setHover({ id, anchor: { x: r.left, y: r.top, w: r.width, h: r.height + BOARD_H } }) // 瓶と、その下の板
  }
  const leave = () => {
    window.clearTimeout(leaveTimer.current)
    leaveTimer.current = window.setTimeout(() => setHover(null), TIP_LEAVE_MS)
  }

  const count = results?.length ?? 0
  const { cols, rows } = shelfLayout(count, size.w, tuning.shelf)
  const hole = holeShape(tuning.shelf.depth, cols * HOLE_W)
  const side = tuning.shelf.sideW
  const cellsW = cols * HOLE_W + (cols - 1) * HOLE_GAP
  const hovered = hover && results ? results.find((r) => r.id === hover.id) : undefined
  // 瓶の灯り（lumen の D2）: 瓶の色（いちばん下の層）の、やわらかい光。瓶の後ろだけ。当てる・焦点を置くと強まる
  const glowNode = (r: ResultSummary) => {
    if (!lumen || lumen.bottleGlow <= 0) return null
    const c = glowRgb(keptItems(r.words, r.attrs), attr.chroma)
    const { liquid } = bottleShape(r.bottle)
    const rgb = [c.r, c.g, c.b].map((v) => Math.round(v * 255)).join(' ')
    return (
      <div
        className={hover?.id === r.id ? 'shelf-glow lit' : 'shelf-glow'}
        style={{
          background: `radial-gradient(closest-side, rgb(${rgb} / ${(GLOW_ALPHA * lumen.bottleGlow).toFixed(3)}), transparent)`,
          left: HOLE_W / 2 - GLOW_W / 2,
          top: hole.floorY - BOTTLE_H + ((liquid.bottom + liquid.top) / 2 / 3) * BOTTLE_H - GLOW_H / 2, // 瓶の液体のまん中あたり
          width: GLOW_W,
          height: GLOW_H,
        }}
        aria-hidden="true"
      />
    )
  }

  return (
    <section className="results-screen" onScroll={() => setHover(null)}>
      <header className="results-head">
        <h1>完成品</h1>
        <md-text-button onClick={onBack}>
          <md-icon slot="icon">
            <BackIcon />
          </md-icon>
          戻る
        </md-text-button>
      </header>
      {results === null ? (
        <p className="hint">読み込み中…</p>
      ) : (
        <>
          {results.length === 0 && <p className="hint">完成品はまだありません</p>}
          <div className="shelf" role="group" aria-label="完成品の棚" style={{ gridTemplateColumns: `${side}px ${cellsW}px ${side}px` }}>
            {Array.from({ length: rows }, (_, row) => {
              const pick = decorOf(row)
              const cells = Array.from({ length: cols }, (_, c) => results[row * cols + c] ?? null)
              return (
                <div className="shelf-row" key={row}>
                  <div className="shelf-side"><DecorSide ids={pick.left} side="left" width={side} /></div>
                  <div className="shelf-holes" style={{ width: cellsW, height: HOLE_H }}>
                    <svg width={cellsW} height={HOLE_H} viewBox={`0 0 ${cellsW} ${HOLE_H}`} aria-hidden="true" focusable="false">
                      {hole.faces.map((f) => (
                        <polygon key={f.role} points={f.pts.map((p) => p.join(',')).join(' ')} className="hole-face" style={{ fillOpacity: f.opacity }} />
                      ))}
                      {hole.corners.map((l, i) => (
                        <line key={i} x1={l[0][0]} y1={l[0][1]} x2={l[1][0]} y2={l[1][1]} className="hole-edge" />
                      ))}
                      <polygon points={hole.front.map((p) => p.join(',')).join(' ')} className="hole-front" />
                    </svg>
                    {cells.map((r, c) => (
                      <div className="shelf-cell" key={c} style={{ left: c * HOLE_W, width: HOLE_W, height: HOLE_H }}>
                        {r && glowNode(r)}
                        {r && (
                          <button
                            type="button"
                            className="shelf-bottle"
                            style={{ left: (HOLE_W - BOTTLE_W) / 2, top: hole.floorY - BOTTLE_H, width: BOTTLE_W, height: BOTTLE_H }}
                            aria-label={`${r.start_words.join('・')}（${formatDate(r.created_at)}）の${BOTTLE_LABEL[r.bottle]}`}
                            aria-describedby={hover?.id === r.id ? 'shelf-tip' : undefined}
                            onClick={() => onOpen(r.work_id)}
                            onPointerEnter={(e) => show(r.id, e.currentTarget)}
                            onPointerLeave={leave}
                            onFocus={(e) => show(r.id, e.currentTarget)}
                            onBlur={leave}
                          >
                            {bottles.get(r.id) ? <img src={bottles.get(r.id)} width={BOTTLE_W} height={BOTTLE_H} alt="" /> : null}
                            <md-ripple />
                            <md-focus-ring />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="shelf-side"><DecorSide ids={pick.right} side="right" width={side} /></div>
                  <div className="shelf-board" style={{ height: BOARD_H }}>
                    <div className="shelf-labels">
                      {cells.map((r, c) => (
                        <span className="shelf-label" key={c} style={{ width: HOLE_W }}>
                          {r ? r.start_words.join('・') : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
      {hover && hovered && <ShelfTooltip anchor={hover.anchor} viewport={size} startWords={hovered.start_words} date={hovered.created_at} star={stars.get(hovered.id)} />}
    </section>
  )
}
