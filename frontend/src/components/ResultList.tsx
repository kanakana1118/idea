import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { blendWords, formatDate, type BlendWord, type ResultSummary } from '../api'
import { bottleShape } from '../bottles'
import { decorItem } from '../decor'
import { renderThumbs, whenSettled } from '../gl/thumbs'
import { renderVials } from '../gl/vial'
import { BackIcon } from '../icons'
import { thumbScene, type Size } from '../layout'
import { BOARD_H, BOTTLE_H, BOTTLE_W, HOLE_GAP, HOLE_H, HOLE_W, bottleFeet, holeShape, pickDecor, seededRandom, shelfLayout, type Rect } from '../shelf'
import { glLook } from '../stage'
import type { Tuning } from '../tuning'
import { useLumen } from '../lumen'
import { reducedMotion } from '../motion'
import { LEVEL_COUNT, type Made } from '../useIdea'
import { BOTTLE_LABEL, glowRgb, keptItems, vialScene } from '../vial'
import { BlendBar } from './BlendBar'
import { BlendDialog } from './BlendDialog'
import { ShelfTooltip } from './ShelfTooltip'

type Props = {
  results: ResultSummary[] | null // null は、読み込み中
  tuning: Tuning
  size: Size // 画面の大きさ（段ごとの穴の数を決める）
  colorsKey: string // 色を変えたら変わる値（変わったら絵を描き直す）
  onOpen: (workId: number) => void
  onBack: (() => void) | null // null は「戻る」を出さない（作った直後の棚。022）
  made: Made | null // 作った直後の完成品（022）
  sealed: boolean // 密閉の重ねが出ている（消えるまで、置くときの揺れは始めない）
  onMadeShown: () => void // 作った瓶の絵が出た
  onMadePlaced: () => void // 置くときの揺れが終わった
  /** 掛け合わせ（019）の選ぶモード: 選んだ完成品の id（押した順）。選ぶモードでないときは null。持つのは App（完成品のページからの近道で使うため） */
  picking: number[] | null
  onPicking: (ids: number[] | null) => void
  /** 今の準備の意外さ（帯のつまみの初めの値） */
  level: number
  /** 「この言葉で始める」: 準備の画面へ。移れたら true（作りかけを消す確認で「やめる」なら false） */
  onStart: (words: string[], level: number) => Promise<boolean>
}

const TIP_LEAVE_MS = 300 // 離れてから、ポップアップが消えるまで（M3 の 1.5 秒より短くした）
const DECOR_PAD = 8
const DECOR_MAX_SCALE = 1.7
const GLOW_W = 150 // 瓶の灯り（lumen の D2）の大きさ（px）
const GLOW_H = 170
const GLOW_ALPHA = 0.7 // 灯りの濃さの元（× bottleGlow）
const PICK_PAD = 6 // 選んだ瓶の輪が、瓶より外へ出る大きさ（px）
const FUSE_MS = 800 // 掛け合わせる演出の長さ。2つの絵が寄り、光が灯ってから、窓が開く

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
 * 作った瓶を置くときの揺れ（022）。傾いた形（tilted）で待ち、run で、底の右端 → 左端を軸に揺れてまっすぐになる（index.css の shelf-place）。
 * 軸を途中で切り替えるので、2つの要素を重ねる（外＝右端・内＝左端）
 */
function Placing({ bottle, deg, ms, tilted, run, onDone, children }: { bottle: ResultSummary['bottle']; deg: number; ms: number; tilted: boolean; run: boolean; onDone: () => void; children: ReactNode }) {
  const feet = bottleFeet(bottle)
  const style = {
    '--place-deg': `${deg}deg`,
    '--place-ms': `${ms}ms`,
    '--foot-l': `${feet.left * 100}%`,
    '--foot-r': `${feet.right * 100}%`,
    '--foot-y': `${feet.bottom * 100}%`,
  } as CSSProperties
  return (
    <span className={`shelf-place${tilted ? ' tilted' : ''}${run ? ' run' : ''}`} style={style} onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}>
      <span>{children}</span>
    </span>
  )
}

/**
 * 完成品の棚（新しい順）。穴（奥行きのある窪み）に瓶だけが立ち、穴の下の板に始まりの言葉が書いてある。
 * 瓶にカーソル・焦点を当てると、簡単な詳細（始まりの言葉・星座・日付）がポップアップで出る。段の左右の端に、段ごとのカテゴリの飾りが並ぶ。
 * 瓶の絵と星座の絵は、Three.js の描画1つで全部描いて画像にして貼る（gl/vial.ts・gl/thumbs.ts）
 */
export function ResultList({ results, tuning, size, colorsKey, onOpen, onBack, made, sealed, onMadeShown, onMadePlaced, picking, onPicking, level, onStart }: Props) {
  const [bottles, setBottles] = useState<Map<number, string>>(() => new Map())
  const [stars, setStars] = useState<Map<number, string>>(() => new Map())
  const [hover, setHover] = useState<Hover | null>(null)
  const leaveTimer = useRef<number | undefined>(undefined)
  // 掛け合わせ（019）: 帯のつまみの値・混ざる演出の間・窓（取ってくる状態と言葉）
  const [blendLevel, setBlendLevel] = useState(level)
  const [fusing, setFusing] = useState(false)
  const [blend, setBlend] = useState<{ open: boolean; seed: number; status: 'loading' | 'done' | 'error'; words: BlendWord[] }>({ open: false, seed: 0, status: 'loading', words: [] })
  const blendRun = useRef(0) // 取ってくる順番（古い答えは捨てる）
  const fuseTimer = useRef<number | undefined>(undefined)
  // 段の飾り: 棚を開いたときに種を決め、開いている間は変えない（開き直すと引き直す）。段ごとの飾りは、種と段の番号から決まる
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31))
  const decorOf = (row: number) => pickDecor(row, seededRandom(seed + row * 7919))

  const { attr, effect, vial, cut } = tuning
  const lumen = useLumen()
  const look = useMemo(() => glLook(tuning.look, lumen, 'done'), [tuning.look, lumen])
  const gloss = lumen.gloss // 瓶の照り
  const settle = lumen.settle > 0 // 粒を積む置き方
  const { wordSpacing } = tuning.text // 星座の言葉の字間
  useEffect(() => {
    if (!results || results.length === 0) return
    let cancelled = false
    const stop = whenSettled(() => {
      if (cancelled) return
      const t = { attr, effect, vial }
      const dpr = window.devicePixelRatio || 1
      const v = renderVials(
        results.map((r) => ({ scene: vialScene(keptItems(r.words, r.attrs), r.bottle, t, settle), w: BOTTLE_W })),
        vial,
        dpr,
        gloss,
      )
      if (v) setBottles(new Map(results.map((r, i) => [r.id, v[i]])))
      const urls = renderThumbs(results.map((r) => thumbScene({ picks: r.picks, startWords: r.start_words, words: r.words, dotAlpha: cut.dotAlpha, spacing: wordSpacing })), look)
      if (urls) setStars(new Map(results.map((r, i) => [r.id, urls[i]])))
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [results, attr, effect, vial, cut.dotAlpha, wordSpacing, look, colorsKey, gloss, settle])

  useEffect(() => {
    if (!hover) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHover(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hover])
  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])
  useEffect(
    () => () => {
      window.clearTimeout(fuseTimer.current)
      blendRun.current++
    },
    [],
  )

  // 選んだ瓶（棚にある完成品だけ。押した順）
  const sel = useMemo(() => (picking && results ? picking.filter((id) => results.some((r) => r.id === id)).slice(0, 2) : []), [picking, results])
  const pickMode = picking !== null
  // Esc で選ぶモードをやめる（窓・演出の間は、窓の側が受ける）
  const busyRef = useRef(false)
  useEffect(() => {
    busyRef.current = fusing || blend.open
  }, [fusing, blend.open])
  useEffect(() => {
    if (!pickMode) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyRef.current) onPicking(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickMode, onPicking])

  /** 瓶を押す（選ぶモード）: 選ぶ・もう一度押すと外す・3つ目は古いほうと入れ替える */
  const toggleSel = (id: number) => {
    if (sel.includes(id)) onPicking(sel.filter((v) => v !== id))
    else onPicking(sel.length >= 2 ? [sel[1], id] : [...sel, id])
  }
  const startPick = () => {
    setHover(null)
    setBlendLevel(level)
    onPicking([])
  }
  const cancelPick = () => {
    blendRun.current++
    window.clearTimeout(fuseTimer.current)
    setFusing(false)
    setBlend((b) => ({ ...b, open: false }))
    onPicking(null)
  }
  /** 言葉を取ってくる（古い答えは捨てる） */
  const fetchBlend = (seed: number) => {
    const run = ++blendRun.current
    setBlend((b) => ({ ...b, seed, status: 'loading' }))
    blendWords(sel[0], sel[1], blendLevel, seed)
      .then((res) => run === blendRun.current && setBlend((b) => ({ ...b, status: 'done', words: res.words })))
      .catch(() => run === blendRun.current && setBlend((b) => ({ ...b, status: 'error', words: [] })))
  }
  /** 「掛け合わせる」: 通信を始め、演出（約 0.8 秒）と並べて、窓を開く */
  const doBlend = () => {
    if (sel.length < 2 || fusing) return
    fetchBlend(0)
    if (!reducedMotion()) {
      setFusing(true)
      fuseTimer.current = window.setTimeout(() => {
        setFusing(false)
        setBlend((b) => ({ ...b, open: true }))
      }, FUSE_MS)
    } else setBlend((b) => ({ ...b, open: true }))
  }
  /** 窓を閉じて、選ぶモードへ戻る */
  const closeBlend = () => {
    blendRun.current++
    setBlend((b) => ({ ...b, open: false }))
  }
  // 「この言葉で始める」: 作りかけを消す確認が出るので、その間は窓を閉じておく（重ねると、後ろの文字が透けて読みにくい）。やめたら窓を開け直す
  const startWith = async (words: string[]) => {
    setBlend((b) => ({ ...b, open: false }))
    if (!(await onStart(words, blendLevel))) setBlend((b) => ({ ...b, open: true }))
  }

  const show = (id: number, el: HTMLElement) => {
    if (pickMode) return // 選ぶモードの間は、ポップアップを出さない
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
    if (lumen.bottleGlow <= 0) return null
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

  // 瓶の絵。作った瓶は、置くときの揺れで包む（揺れが終わっても、包みは残す。絵を作り直さないため）
  const { placeDeg, placeMs } = tuning.shelf
  const place = made !== null && made.fresh && placeDeg > 0 && placeMs > 0 && !reducedMotion()
  const bottleNode = (r: ResultSummary) => {
    const src = bottles.get(r.id)
    const isMade = made?.id === r.id
    const img = src ? <img src={src} width={BOTTLE_W} height={BOTTLE_H} alt="" onLoad={isMade ? onMadeShown : undefined} /> : null
    if (!isMade) return img
    return (
      <Placing bottle={r.bottle} deg={placeDeg} ms={placeMs} tilted={place} run={place && made.shown && !sealed} onDone={onMadePlaced}>
        {img}
      </Placing>
    )
  }

  const slots = [0, 1].map((i) => (sel[i] !== undefined ? (results?.find((r) => r.id === sel[i]) ?? null) : null))
  const glows = slots.map((r) => {
    if (!r) return null
    const c = glowRgb(keptItems(r.words, r.attrs), attr.chroma)
    return [c.r, c.g, c.b].map((v) => Math.round(v * 255)).join(' ')
  })

  return (
    <>
    <section className={pickMode ? 'results-screen picking' : 'results-screen'} onScroll={() => setHover(null)}>
      <header className="results-head">
        <h1>完成品</h1>
        {onBack && (
          <md-text-button onClick={onBack}>
            <md-icon slot="icon">
              <BackIcon />
            </md-icon>
            戻る
          </md-text-button>
        )}
        {!pickMode && (
          <md-filled-tonal-button className="blend-start" disabled={!results || results.length < 2} onClick={startPick}>
            掛け合わせる
          </md-filled-tonal-button>
        )}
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
                            aria-pressed={pickMode ? sel.includes(r.id) : undefined}
                            onClick={() => (pickMode ? toggleSel(r.id) : onOpen(r.work_id))}
                            onPointerEnter={(e) => show(r.id, e.currentTarget)}
                            onPointerLeave={leave}
                            onFocus={(e) => show(r.id, e.currentTarget)}
                            onBlur={leave}
                          >
                            {bottleNode(r)}
                            <md-ripple />
                            <md-focus-ring />
                          </button>
                        )}
                        {r && sel.includes(r.id) && (
                          <span
                            className="shelf-pick"
                            style={{ left: (HOLE_W - BOTTLE_W) / 2 - PICK_PAD, top: hole.floorY - BOTTLE_H - PICK_PAD, width: BOTTLE_W + PICK_PAD * 2, height: BOTTLE_H + PICK_PAD * 2 }}
                            aria-hidden="true"
                          >
                            <span className="shelf-pick-no">{sel.indexOf(r.id) + 1}</span>
                          </span>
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
      {!pickMode && hover && hovered && <ShelfTooltip anchor={hover.anchor} viewport={size} startWords={hovered.start_words} date={hovered.created_at} star={stars.get(hovered.id)} />}
    </section>
    {pickMode && (
      <BlendBar
        slots={slots}
        images={bottles}
        glow={glows}
        level={blendLevel}
        levels={LEVEL_COUNT}
        fusing={fusing}
        busy={blend.open}
        onLevel={setBlendLevel}
        onCancel={cancelPick}
        onBlend={doBlend}
      />
    )}
    <BlendDialog open={pickMode && blend.open} status={blend.status} words={blend.words} onReroll={() => fetchBlend(blend.seed + 1)} onCancel={closeBlend} onStart={(w) => void startWith(w)} />
    </>
  )
}
