import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { attrRgb } from '../attrColor'
import { firstView, project3, roadGroups } from '../first'
import { FX_LIGHT_ALPHA, FX_TRAIL, FX_TRAIL_ALPHA, FX_TRAIL_STEP, fxElements, fxLightElements, fxLightPolys, fxPolys, fxSchedule, type FxElement } from '../firstFx'
import { mix, WHITE, type Poly } from '../facets'
import { effectFills, effectSegments, elementOf, particleColor, particleDraws, tintedFills, tintedGroups, type Fill, type ParticleCenter } from '../effects'
import {
  FIRST_LENGTH,
  TRAIL_WIDTH,
  connectedWords,
  hitTest,
  partSegment,
  planLabels,
  segmentGroups,
  toScreen,
  toolAnchor,
  type Point,
  type Projector,
  type Segment,
} from '../layout'
import type { FillBatch } from '../gl/fills'
import type { LineBatch } from '../gl/lines'
import type { FxGlowItem } from '../gl/view'
import { readColor } from '../gl/color'
import { useGlView } from '../gl/useGlView'
import { useLumen } from '../lumen'
import { glLook } from '../stage'
import { EASE, GROW_MS, HOVER_LEAVE_MS, LEAVE_MS, reducedMotion } from '../motion'
import type { Size, useIdea } from '../useIdea'
import { Ripples, type Ripple } from './Ripples'
import { WordTools } from './WordTools'

type Idea = ReturnType<typeof useIdea>

const WHEEL_SPEED = 0.0015
const WHEEL_SPEED_PINCH = 0.01 // トラックパッドのピンチ（ctrl つきのホイール）
const CLICK_MOVE = 5 // これより動かさずに離したら、押したことにする（画面の px）
const MAX_RIPPLES = 8
const LIVE_TAIL = 3 // 動き続ける辿った線の本数（直近の3本。伸びている線も数える。それ以前の線は止めた形で描く）
const FROZEN_T = GROW_MS / 1000 // 止めた形の時刻（秒）。「伸びるときだけ」では、伸び終わった形がこれ

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const TEXT_INPUTS = /^(INPUT|TEXTAREA|SELECT|MD-.*-TEXT-FIELD|MD-SLIDER|MD-TABS)$/i // ←→ キーを、見回しに使わない部品
const NO_TURN = '.debug-panel, [role="dialog"], md-dialog'
const ARRIVE_MS = 700 // 光: 現在地に着いてから、光が落ち着くまで（E3）
const LANTERN_WIDTH = 2 // 光: ランタンで灯る線の太さ（px）
const LANTERN_ALPHA = 0.9

type Props = {
  idea: Idea
  size: Size
  colorsKey: string
  hint?: string | null // いま手がかりを出している言葉（C7）。光のとき、マウスを乗せた言葉と同じランタンを当てる
  onHint?: (word: string | null) => void // ピック済みの言葉に当てた・外したことを知らせる（C7。lumen の探索の網。軌跡のその行の地が変わる）
  leaving?: boolean // 削るへ進む前の「蒸発」の間（R0。ピックしていない言葉・点・網の線が、LEAVE_MS で消える。lumen）
}

/**
 * 網。Three.js で描く。ドラッグで移動、ホイールとピンチで拡大縮小。言葉を押すと、ピックになる（波紋が出る）。
 * 網の画面（screen が net）では、マウスを乗せた言葉（無ければ現在地）のそばに虫眼鏡を出し、ピックで辿った線が伸びる。
 * 一人称（017。探索の網で viewMode が first）では、奥行きのあるカメラで描く。ドラッグで見回し（左右＝向き・上下＝見下ろす角度）、
 * ホイール・ピンチで寄る引く、←→ キーで 15° ずつ回る。三人称（今の真上のカメラ）は、そのまま
 */
export function NetView({ idea, size, colorsKey, hint, onHint, leaving = false }: Props) {
  const { camera, markers, lines, trailLines, nearLines, labelMode, current, grow, endGrow, pan, zoom, pickWord } = idea
  const { favoriteSet, toggleFavorite, attrTuning, lookTuning, effectTuning: fx, attrsByWord, picks } = idea
  const { firstCam, firstTuning: ft, lookBy, dollyBy, turnBy, fxRuns, dropFxRun, vialTuning } = idea
  const explore = idea.screen === 'net' // 完成品のページは、読むだけ（虫眼鏡・波紋・伸びは無し）
  const first = explore && idea.viewMode === 'first' // 一人称（探索の網だけ）
  // 描き方: 探索は explore、完成品のページの「当時の網」は done
  const lumen = useLumen()
  const look = useMemo(() => glLook(lookTuning, lumen, explore ? 'explore' : 'done'), [lookTuning, lumen, explore])
  const lightOn = look.style === 'light' // 光の描き方（lumen の探索の網）
  const pointers = useRef(new Map<number, Point>())
  const travel = useRef(new Map<number, number>()) // ポインターごとの動いた距離（押したのか、動かしたのかを分ける）
  const [hover, setHover] = useState<string | null>(null) // マウスを乗せている言葉
  const leaveTimer = useRef<number | undefined>(undefined)
  const [ripples, setRipples] = useState<Ripple[]>([])
  const rippleId = useRef(0)
  const arrival = useRef<{ word: string | null | undefined; start: number }>({ word: undefined, start: -Infinity }) // 光: 現在地に着いた時刻
  const leaveStart = useRef<number | null>(null) // 蒸発が始まった時刻
  const keepWords = useMemo(() => new Set(picks.map((p) => p.word)), [picks]) // 蒸発しない言葉（ピックした言葉）

  // 一人称の視点と、世界の点を画面へ写す関数（三人称は、省いて、今の真上のカメラ）
  const view3 = useMemo(() => (first ? firstView(firstCam, size, ft.fov, ft.fade) : null), [first, firstCam, size, ft.fov, ft.fade])
  const project = useMemo<Projector | undefined>(() => (view3 ? (p) => project3(view3, p) : undefined), [view3])
  /** 波紋の位置: 世界の点 → 画面の位置と大きさの倍率 */
  const rippleAt = useCallback(
    (p: Point) => {
      if (project) return project(p)
      const q = toScreen(p, camera, size)
      return { x: q.x, y: q.y, scale: 1 }
    },
    [project, camera, size],
  )

  // 文字にする言葉・点にする言葉・押せる範囲（描くときも、押したときも、同じものを使う）
  const plan = useMemo(() => planLabels(markers, camera, size, labelMode, favoriteSet, project), [markers, camera, size, labelMode, favoriteSet, project])

  // 虫眼鏡を出す言葉の元: 乗せている言葉（画面に出ているとき）
  const hoverShown = hover !== null && plan.hits.some((h) => h.text === hover)

  // 光のランタン（E4）: 乗せた言葉（無ければ hint）と、線でつながる言葉を灯し、その線を「動く線」の層に出す。
  // 一人称は、現在地とつながっているときだけ、その1本。網全体の線は作り直さない
  const lantern = useMemo(() => {
    const word = hoverShown ? hover : (hint ?? null)
    const work = idea.work
    if (!lightOn || !explore || look.lumen.lantern <= 0 || word === null || !work) return null
    const at = new Map(markers.map((m) => [m.text, { x: m.x, y: m.y }]))
    const a = at.get(word)
    if (!a) return null
    const near = connectedWords(work.nodes, work.edges, at, word, FIRST_LENGTH)
    const words = first ? (current !== null && word !== current && near.includes(current) ? [current] : []) : near
    const coords = words.flatMap((w) => {
      const b = at.get(w)
      return b ? [a.x, a.y, b.x, b.y] : []
    })
    const batches: LineBatch[] = coords.length > 0 ? [{ width: LANTERN_WIDTH, alpha: LANTERN_ALPHA, coords: Float32Array.from(coords), color: 'current' }] : []
    return { lit: new Set([word, ...words]), batches }
  }, [lightOn, explore, look.lumen.lantern, hoverShown, hover, hint, idea.work, markers, first, current])
  // 探索の網のピック済みの言葉に当てたら、軌跡のその行に手がかりを出す（C7。lumen。自分が出した手がかりだけ、外れたときに消す）
  const sentHint = useRef<string | null>(null)
  useEffect(() => {
    if (!lumen || !explore || !onHint) return
    const next = hoverShown && hover !== null && keepWords.has(hover) ? hover : null
    if (next !== null) {
      sentHint.current = next
      onHint(next)
    } else if (sentHint.current !== null) {
      sentHint.current = null
      onHint(null)
    }
  }, [lumen, explore, onHint, hoverShown, hover, keepWords])
  /** 現在地の世界の座標（光の源・遠くの暗さの中心） */
  const currentAt = useMemo(() => {
    const m = markers.find((x) => x.current)
    return m ? { x: m.x, y: m.y } : null
  }, [markers])

  // 伸びている間は、辿った線の最後の1本を、本体の線から外す（動いている線の層で描く）
  const growing = explore ? grow : null
  const trail = useMemo(() => (growing ? trailLines.slice(0, -1) : trailLines), [growing, trailLines])

  // 辿った線の形・色: 行き先の語の4元素で形を変え、行き先の語の属性の色を薄く混ぜる
  const calm = reducedMotion() // 動きを減らす設定。線は止めた形・粒子は出さない
  const elementFor = useCallback((s: Segment) => (s.to ? elementOf(attrsByWord.get(s.to), fx.threshold) : null), [attrsByWord, fx.threshold])
  const shape = useCallback(
    (segs: Segment[], t: number): Segment[] =>
      segs.flatMap((s) => {
        const el = elementFor(s)
        return el ? effectSegments(s, el, t, fx) : [s]
      }),
    [elementFor, fx],
  )
  const shapeFills = useCallback(
    (segs: Segment[], t: number): Fill[] =>
      segs.flatMap((s) => {
        const el = elementFor(s)
        return el ? effectFills(s, el, t, fx, 1, first) : [] // 一人称の炎は、床から空の向きへ立つ
      }),
    [elementFor, fx, first],
  )
  const toFillBatches = useCallback(
    (fills: Fill[]): FillBatch[] =>
      tintedFills(fills, (w) => attrRgb(attrsByWord.get(w), attrTuning.chroma)).map((f) => ({ ...f, tintMix: fx.lineTint })),
    [attrsByWord, attrTuning.chroma, fx.lineTint],
  )
  const toBatches = useCallback(
    (segs: Segment[]): LineBatch[] => {
      const colorOf = (w: string) => attrRgb(attrsByWord.get(w), attrTuning.chroma)
      if (first) {
        // 一人称の光の道: 前の語 → 次の語の色のグラデーション。太さは世界の座標（奥ほど細く見える）
        return roadGroups(segs, colorOf).map((g) => ({
          ...g,
          color: 'accent' as const,
          tintMix: ft.roadTint,
          worldWidth: (ft.roadWidth * g.width) / TRAIL_WIDTH,
        }))
      }
      return tintedGroups(segs, colorOf).map((g) => ({ ...g, color: 'accent' as const, tintMix: fx.lineTint }))
    },
    [attrsByWord, attrTuning.chroma, fx.lineTint, first, ft.roadTint, ft.roadWidth],
  )
  // 動き続けるときは、直近の LIVE_TAIL 本（伸びている線も1本に数える）だけ毎回描き直す。それより古い線と、動かないときの線は、止めた形
  const liveFrom = explore && fx.motion === 'always' && !calm ? Math.max(0, trail.length - (LIVE_TAIL - (growing ? 1 : 0))) : trail.length
  const staticTrail = useMemo(() => trail.slice(0, liveFrom), [trail, liveFrom])
  const liveTrail = useMemo(() => trail.slice(liveFrom), [trail, liveFrom])
  const staticBatches = useMemo(() => toBatches(shape(staticTrail, FROZEN_T)), [toBatches, shape, staticTrail])
  const staticFills = useMemo(() => toFillBatches(shapeFills(staticTrail, FROZEN_T)), [toFillBatches, shapeFills, staticTrail])

  // 線: 網の線・始まりの言葉への補助線（--line。控えめ）・辿った線（--accent）。太い線を上にするため、この順に重ねる
  const batches = useMemo<LineBatch[]>(
    () => [
      ...lines.map((g) => ({ ...g, color: 'line' as const })),
      ...segmentGroups(nearLines).map((g) => ({ ...g, color: 'line' as const })),
      ...staticBatches,
    ],
    [lines, nearLines, staticBatches],
  )

  /** 粒子の中心: 現在地と、その前のピック（同じ語は1つ）。属性の色の無い語には出さない（探索の網だけ） */
  const particleCenters = (): ParticleCenter[] => {
    const out: ParticleCenter[] = []
    if (!explore || calm) return out
    const seen = new Set<string>()
    const limit = Math.round(fx.particleWords) + 1
    for (let i = picks.length - 1; i >= 0 && seen.size < limit; i--) {
      const p = picks[i]
      if (seen.has(p.word)) continue
      const rank = seen.size
      seen.add(p.word)
      const attrs = attrsByWord.get(p.word)
      const rgb = attrRgb(attrs, attrTuning.chroma)
      if (!rgb || !attrs) continue
      const at = project ? project(p) : { ...toScreen(p, camera, size), scale: 1, alpha: 1 }
      if (!at) continue // カメラの後ろ
      out.push({ key: p.word, sx: at.x, sy: at.y, color: particleColor(rgb), season: attrs.season, weight: rank === 0 ? 1 : Math.pow(0.5, rank), scale: at.scale, alpha: at.alpha })
    }
    return out
  }

  const { containerRef, redraw, failed } = useGlView((view) => {
    view.setLook(look)
    view.setLines(batches)
    view.setFills(staticFills)
    const now = performance.now()
    const t = now / 1000
    let more = false
    // 蒸発（R0）: ピックしていない言葉・点・網の線の濃さが、LEAVE_MS で 0 へ（辿った線・ピックした言葉は残る）
    let vanish = 1
    if (leaving) {
      leaveStart.current ??= now
      const p = clamp01((now - leaveStart.current) / LEAVE_MS)
      vanish = 1 - p
      if (p < 1) more = true
    } else {
      leaveStart.current = null
    }
    // 光: 現在地が変わった・網を開いたときから、光が落ち着くまで（三人称だけ。動きを減らす設定では出さない）
    let arrive = 1
    if (lightOn) {
      const a = arrival.current
      if (a.word !== current) {
        a.word = current
        a.start = first || calm ? -Infinity : now
      }
      if (!first && !calm) {
        const p = Math.min(1, (now - a.start) / ARRIVE_MS)
        arrive = EASE.decelerate(p)
        if (p < 1) more = true
      }
    }
    // 動いている線: 動き続ける辿った線（新しい方）と、伸びている線
    const live: Segment[] = []
    const liveFills: Fill[] = []
    if (liveTrail.length > 0) {
      live.push(...shape(liveTrail, t))
      liveFills.push(...shapeFills(liveTrail, t))
      if (liveTrail.some((s) => elementFor(s))) more = true
    }
    if (growing) {
      const p = Math.min(1, (now - growing.start) / GROW_MS)
      const el = elementFor(growing.seg)
      if (el) {
        const at = fx.motion === 'always' ? t : p * FROZEN_T // 「伸びるときだけ」は、伸びる間だけ時間を進める
        live.push(...effectSegments(growing.seg, el, at, fx, EASE.decelerate(p)))
        liveFills.push(...effectFills(growing.seg, el, at, fx, EASE.decelerate(p), first))
      } else {
        live.push(partSegment(growing.seg, EASE.decelerate(p)))
      }
      if (p < 1) more = true
      else endGrow() // 伸び終わったら、本体の線に戻す（同じ線なので、見た目は変わらない）
    }
    view.setLiveLines([...toBatches(live), ...(lantern?.batches ?? [])])
    view.setLiveFills(toFillBatches(liveFills))
    const particles = particleDraws(particleCenters(), t, fx)
    if (particles.length > 0 && fx.particleSpeed > 0) more = true
    // カテゴリの演出（一人称だけ）: 現在地ごとの流れ（fxSchedule）の、今出ている演出。色はその語の属性の色（小瓶の粒と同じ決め方。無ければ --accent）。
    // 全部を1回の fxPolys にまとめる（奥行きの順に重ねるため）
    let fxDraw: Poly[] | undefined
    let fxGlows: FxGlowItem[] | undefined
    let fxRings: FxGlowItem[] | undefined
    let fxFronts: FxGlowItem[] | undefined
    if (view3 && fxRuns.length > 0) {
      const accent = readColor('--accent', '#aab0c8')
      const elements: FxElement[] = []
      for (const run of fxRuns) {
        const sec = (now - run.start) / 1000
        const at = new Map(run.targets.map((tg) => [tg.word, tg]))
        let active = 0
        for (const show of fxSchedule(run.targets, run.seed, sec, ft, true)) {
          if (run.stopAt !== undefined && run.start + show.start * 1000 >= run.stopAt) continue // 進み始めたあとは、新しく出さない
          const tg = at.get(show.word)
          if (!tg) continue
          active++
          const rgb = attrRgb(attrsByWord.get(show.word), attrTuning.chroma)
          const color = rgb ? mix(rgb, WHITE, vialTuning.pieceLighten) : { r: accent.r, g: accent.g, b: accent.b }
          const anchor = { x: tg.x, y: tg.y, yaw: run.yaw }
          if (!lightOn) {
            for (const e of fxElements(show.category, show.seed, sec - show.start, anchor, ft)) elements.push({ ...e, color })
            continue
          }
          // 光: 足し合わせ・後ろの光・個別の光。動くカテゴリは、40ms おきの前の時刻の形を、lumen.trail 個、だんだん薄く重ねる（光は本体だけ）
          const own = sec - show.start
          for (const e of fxLightElements(show.category, show.seed, own, anchor, ft, look.lumen.glow)) elements.push({ ...e, color })
          if (FX_TRAIL.has(show.category)) {
            for (let k = 1; k <= Math.round(look.lumen.trail) && own - k * FX_TRAIL_STEP >= 0; k++) {
              const fade = FX_TRAIL_ALPHA[Math.min(k, FX_TRAIL_ALPHA.length) - 1]
              for (const e of fxLightElements(show.category, show.seed, own - k * FX_TRAIL_STEP, anchor, ft, 0)) elements.push({ ...e, glows: undefined, noEdge: true, alpha: e.alpha * fade, color })
            }
          }
        }
        if (run.stopAt !== undefined && active === 0) dropFxRun(run.id) // 進んだあとの流れは、出ている演出が全部終わったら外す
      }
      if (elements.length > 0) {
        if (lightOn) {
          const lit = fxLightPolys(elements, view3, { r: 1, g: 1, b: 1 }, vialTuning.facetShade, ft.fxAlpha * FX_LIGHT_ALPHA * vanish, look.lumen.glow * vanish)
          fxDraw = lit.polys
          fxGlows = lit.glows
          fxRings = lit.rings
          fxFronts = lit.fronts
        } else {
          fxDraw = fxPolys(elements, view3, { r: 1, g: 1, b: 1 }, vialTuning.facetShade, ft.fxAlpha * vanish)
        }
      }
      more = true
    }
    const light = lightOn ? { at: first ? null : currentAt, length: FIRST_LENGTH, arrive, lit: first ? null : (lantern?.lit ?? null) } : undefined
    const labels = vanish < 1 ? plan.labels.map((l) => (keepWords.has(l.text) ? l : { ...l, alpha: l.alpha * vanish })) : plan.labels
    const dots = vanish < 1 ? plan.dots.map((d) => (d.text !== undefined && keepWords.has(d.text) ? d : { ...d, alpha: d.alpha * vanish })) : plan.dots
    view.render({ size, camera, view3: view3 ?? undefined, labels, dots, tags: plan.tags, attr: attrTuning, particles, fx: fxDraw, fxGlows, fxRings, fxFronts, light, lineFade: vanish })
    return more
  })

  // カメラ・網・画面の大きさ・伸びる線・色・エフェクトの数が変わったら、次の描画の時に1回だけ描く
  useEffect(() => redraw(), [redraw, camera, view3, plan, batches, staticFills, size, growing, colorsKey, attrTuning, look, fx, attrsByWord, picks, liveTrail, fxRuns, lantern, currentAt, lightOn, leaving])

  useEffect(() => {
    // ホイールは、ページのスクロールやブラウザの拡大を止めるため、passive にしない
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const speed = e.ctrlKey ? WHEEL_SPEED_PINCH : WHEEL_SPEED
      const factor = Math.exp(-e.deltaY * speed)
      if (first) dollyBy(factor)
      else zoom(factor, { x: e.clientX, y: e.clientY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom, dollyBy, first, containerRef])

  // 一人称: ←→ キーで 15° ずつ見回す（入力欄・デバッグ画面・窓に焦点があるとき、修飾キーつきは効かない）
  useEffect(() => {
    if (!first) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      if (e.composedPath().some((n) => n instanceof HTMLElement && (TEXT_INPUTS.test(n.tagName) || n.isContentEditable || n.matches(NO_TURN)))) return
      e.preventDefault()
      turnBy(e.key === 'ArrowRight' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [first, turnBy])

  // ---- 言葉に乗せたマウス（虫眼鏡を出す言葉） ----
  const cancelLeave = useCallback(() => {
    window.clearTimeout(leaveTimer.current)
    leaveTimer.current = undefined
  }, [])
  const scheduleLeave = useCallback(() => {
    if (leaveTimer.current !== undefined) return
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = undefined
      setHover(null)
    }, HOVER_LEAVE_MS) // すぐ消すと、言葉から虫眼鏡へ動かす間に消えてしまう
  }, [])
  useEffect(() => cancelLeave, [cancelLeave])

  const hoverAt = (at: Point) => {
    const word = hitTest(plan.hits, at)
    if (word !== null) {
      cancelLeave()
      setHover(word)
    } else {
      scheduleLeave()
    }
  }

  // 虫眼鏡を出す言葉: 乗せている言葉（画面に出ているとき）、無ければ現在地
  // 完成品のページ（当時の網）には現在地が無いので、マウスを乗せたときだけ出す
  const toolWord = hoverShown ? hover : explore ? current : null
  const anchor = toolAnchor(plan.hits, toolWord)

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    travel.current.set(e.pointerId, 0)
    if (pointers.current.size > 1) for (const id of travel.current.keys()) travel.current.set(id, Infinity) // 指2本は、押したことにしない
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) {
      if (e.pointerType === 'mouse') hoverAt({ x: e.clientX, y: e.clientY }) // 押していない（ただ動かしている）
      return
    }
    const now = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, now)
    travel.current.set(e.pointerId, (travel.current.get(e.pointerId) ?? 0) + dist(prev, now))
    if (pointers.current.size === 1) {
      if (first) lookBy(now.x - prev.x, now.y - prev.y) // 左右＝向き・上下＝見下ろす角度
      else pan(now.x - prev.x, now.y - prev.y)
    } else if (pointers.current.size === 2) {
      // 指2本: 真ん中の動きで移動（一人称は見回し）し、間の長さの比で拡大縮小（一人称は寄る引く）する。同時に使える
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1]
      if (!other) return
      const before = dist(prev, other)
      if (first) lookBy((now.x - prev.x) / 2, (now.y - prev.y) / 2)
      else pan((now.x - prev.x) / 2, (now.y - prev.y) / 2)
      if (before > 0) {
        const factor = dist(now, other) / before
        if (first) dollyBy(factor)
        else zoom(factor, { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 })
      }
    }
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const moved = travel.current.get(e.pointerId) ?? Infinity
    pointers.current.delete(e.pointerId)
    travel.current.delete(e.pointerId)
    if (e.type === 'pointercancel' || moved >= CLICK_MOVE) return
    // 押した: いちばん近い言葉（四角か、点の当たり判定の中）をピックにする
    const word = hitTest(plan.hits, { x: e.clientX, y: e.clientY })
    if (word === null) return
    const m = markers.find((x) => x.text === word)
    if (explore && m && !reducedMotion()) {
      setRipples((cur) => [...cur.slice(1 - MAX_RIPPLES), { id: rippleId.current++, x: m.x, y: m.y }]) // 波紋（現在地を押したときも）
    }
    pickWord(word)
  }
  const dropRipple = useCallback((id: number) => setRipples((cur) => cur.filter((r) => r.id !== id)), [])

  return (
    <>
      <div
        ref={containerRef}
        className={hover !== null && explore ? 'net on-word' : 'net'}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={(e) => e.pointerType === 'mouse' && scheduleLeave()}
      >
        {failed && <p className="gl-failed">この環境では網を描けません（WebGL が使えません）</p>}
      </div>
      {explore && <Ripples ripples={ripples} project={rippleAt} onDone={dropRipple} />}
      <WordTools
        word={toolWord}
        anchor={anchor}
        favorite={toolWord !== null && favoriteSet.has(toolWord)}
        onFavorite={toggleFavorite}
        onEnter={cancelLeave}
        onLeave={scheduleLeave}
      />
    </>
  )
}
