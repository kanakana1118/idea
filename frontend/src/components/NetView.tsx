import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { PickItem } from '../api'
import { attrRgb } from '../attrColor'
import { firstView, project3 } from '../first'
import { drawsRing, fxRunning, fxSchedule, fxShapes } from '../firstFx'
import { orientRoad, senseRoad, senseShow, type SenseShow } from '../senseFx'
import { mix, WHITE } from '../facets'
import { effectCrystals, effectFills, effectSegments, elementOf, particleColor, particleDraws, tintedFills, unit, type Crystal, type Fill, type ParticleCenter } from '../effects'
import {
  FIRST_LENGTH,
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
import { readColor, type Rgba } from '../gl/color'
import { brightness } from '../gl/light'
import { useGlView } from '../gl/useGlView'
import { useLumen } from '../lumen'
import { glLook } from '../stage'
import { EASE, GROW_MS, HOVER_LEAVE_MS, LEAVE_MS, reducedMotion } from '../motion'
import type { Size, useIdea } from '../useIdea'
import { joinSolids, pairKey, ringSolids, roadSolid, splitRoads, trailSolid, trimSegment, wireLook, type RingItem, type Solid } from '../wire'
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
const NO_PICKS: PickItem[] = []

type Props = {
  idea: Idea
  size: Size
  colorsKey: string
  hint?: string | null // いま手がかりを出している言葉（C7）。光のとき、マウスを乗せた言葉と同じランタンを当てる
  onHint?: (word: string | null) => void // ピック済みの言葉に当てた・外したことを知らせる（C7。探索の網。軌跡のその行の地が変わる）
  leaving?: boolean // 削るへ進む前の「蒸発」の間（R0。ピックしていない言葉・点・網の線が、LEAVE_MS で消える）
}

/**
 * 網。Three.js で描く。ドラッグで移動、ホイールとピンチで拡大縮小。言葉を押すと、ピックになる（波紋が出る）。
 * 網の画面（screen が net）では、マウスを乗せた言葉（無ければ現在地）のそばに虫眼鏡を出し、ピックで辿った線が伸びる。
 * 一人称（017。探索の網で viewMode が first）では、奥行きのあるカメラで描く。ドラッグで見回し（左右＝向き・上下＝見下ろす角度）、
 * ホイール・ピンチで寄る引く、←→ キーで 15° ずつ回る。三人称（今の真上のカメラ）は、そのまま。
 * 辿った道・語の輪・候補の道は、金属の立体（023。wire.ts で作り、gl/metal.ts で描く）。一人称では、文字が輪の上に浮いて揺れる
 */
export function NetView({ idea, size, colorsKey, hint, onHint, leaving = false }: Props) {
  const { camera, markers, roads, trailLines, nearLines, labelMode, current, grow, endGrow, pan, zoom, pickWord, wireTuning: wire } = idea
  const { favoriteSet, toggleFavorite, attrTuning, lookTuning, effectTuning: fx, attrsByWord, picks } = idea
  const { firstCam, firstTuning: ft, lookBy, dollyBy, turnBy, fxRuns, dropFxRun, vialTuning } = idea
  const explore = idea.screen === 'net' // 完成品のページは、読むだけ（虫眼鏡・波紋・伸びは無し）
  const first = explore && idea.viewMode === 'first' // 一人称（探索の網だけ）
  // 描き方: 探索は explore、完成品のページの「当時の網」は done
  const lumen = useLumen()
  const look = useMemo(() => glLook(lookTuning, lumen, explore ? 'explore' : 'done'), [lookTuning, lumen, explore])
  const lightOn = look.style === 'light' // 光の描き方（探索の網。一人称は、いつもこれ）
  const pointers = useRef(new Map<number, Point>())
  const travel = useRef(new Map<number, number>()) // ポインターごとの動いた距離（押したのか、動かしたのかを分ける）
  const [hover, setHover] = useState<string | null>(null) // マウスを乗せている言葉
  const leaveTimer = useRef<number | undefined>(undefined)
  const [ripples, setRipples] = useState<Ripple[]>([])
  const rippleId = useRef(0)
  const arrival = useRef<{ word: string | null | undefined; start: number }>({ word: undefined, start: -Infinity }) // 光: 現在地に着いた時刻
  const leaveStart = useRef<number | null>(null) // 蒸発が始まった時刻
  const keepWords = useMemo(() => new Set(picks.map((p) => p.word)), [picks]) // 蒸発しない言葉（ピックした言葉）

  // 一人称の視点と、世界の点を画面へ写す関数（三人称は、省いて、今の真上のカメラ）。
  // 一人称の文字・点・粒子・波紋は、床から wire.lift の高さの点を写す（輪の上に浮く。当たり判定も同じ位置）
  const view3 = useMemo(() => (first ? firstView(firstCam, size, ft.fov, ft.fade) : null), [first, firstCam, size, ft.fov, ft.fade])
  const project = useMemo<Projector | undefined>(() => (view3 ? (p) => project3(view3, { x: p.x, y: p.y, z: wire.lift }) : undefined), [view3, wire.lift])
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
  // 探索の網のピック済みの言葉に当てたら、軌跡のその行に手がかりを出す（C7。自分が出した手がかりだけ、外れたときに消す）
  const sentHint = useRef<string | null>(null)
  useEffect(() => {
    if (!explore || !onHint) return
    const next = hoverShown && hover !== null && keepWords.has(hover) ? hover : null
    if (next !== null) {
      sentHint.current = next
      onHint(next)
    } else if (sentHint.current !== null) {
      sentHint.current = null
      onHint(null)
    }
  }, [explore, onHint, hoverShown, hover, keepWords])
  /** 現在地の世界の座標（光の源・遠くの暗さの中心） */
  const currentAt = useMemo(() => {
    const m = markers.find((x) => x.current)
    return m ? { x: m.x, y: m.y } : null
  }, [markers])

  // 伸びている間は、辿った道の最後の1本と行き先の輪を、止めた立体から外す（毎コマの立体で描く）
  const growing = explore ? grow : null
  const growTo = growing?.seg.to
  const trail = useMemo(() => (growing ? trailLines.slice(0, -1) : trailLines), [growing, trailLines])

  // 辿った道の形: 行き先の語の4元素で形を変える
  const calm = reducedMotion() // 動きを減らす設定。線は止めた形・粒子と揺れは出さない
  const elementFor = useCallback((s: Segment) => (s.to ? elementOf(attrsByWord.get(s.to), fx.threshold) : null), [attrsByWord, fx.threshold])
  /** 辿った道の芯（短い線分の列）と土の結晶。線分は、両端を輪の半径だけ切ってから形にする（切ると無くなる線は描かない） */
  const shape = useCallback(
    (segs: Segment[], t: number) => {
      const lines: Segment[] = []
      const crystals: Crystal[] = []
      for (const seg of segs) {
        const s = trimSegment(seg, wire.ring)
        if (!s) continue
        const el = elementFor(s)
        if (el) {
          lines.push(...effectSegments(s, el, t, fx))
          crystals.push(...effectCrystals(s, el, t, fx))
        } else {
          lines.push(s)
        }
      }
      return { lines, crystals }
    },
    [wire.ring, elementFor, fx],
  )
  const shapeFills = useCallback(
    (segs: Segment[], t: number): Fill[] =>
      segs.flatMap((seg) => {
        const s = trimSegment(seg, wire.ring)
        const el = s ? elementFor(s) : null
        return s && el ? effectFills(s, el, t, fx, 1, first) : [] // 一人称の炎は、床から空の向きへ立つ
      }),
    [wire.ring, elementFor, fx, first],
  )
  const toFillBatches = useCallback(
    (fills: Fill[]): FillBatch[] =>
      tintedFills(fills, (w) => attrRgb(attrsByWord.get(w), attrTuning.chroma)).map((f) => ({ ...f, tintMix: fx.lineTint })),
    [attrsByWord, attrTuning.chroma, fx.lineTint],
  )
  // 動き続けるときは、直近の LIVE_TAIL 本（伸びている線も1本に数える）だけ毎回描き直す。それより古い線と、動かないときの線は、止めた形
  const liveFrom = explore && fx.motion === 'always' && !calm ? Math.max(0, trail.length - (LIVE_TAIL - (growing ? 1 : 0))) : trail.length
  const staticTrail = useMemo(() => trail.slice(0, liveFrom), [trail, liveFrom])
  const liveTrail = useMemo(() => trail.slice(liveFrom), [trail, liveFrom])
  const staticFills = useMemo(() => toFillBatches(shapeFills(staticTrail, FROZEN_T)), [toFillBatches, shapeFills, staticTrail])

  // ---- 金属の立体（023）: 辿った道・語の輪・候補の道 ----
  const resultPicks = idea.resultWork?.picks ?? NO_PICKS
  // 金属の輪を付ける語（ピックした語。「当時の網」は、その完成品のピック）
  const walked = useMemo(() => (explore ? keepWords : new Set(resultPicks.map((p) => p.word))), [explore, keepWords, resultPicks])
  const ringItems = useMemo<RingItem[]>(() => markers.map((m) => ({ word: m.text, x: m.x, y: m.y, metal: walked.has(m.text) })), [markers, walked])
  // 候補の道: 現在地と、演出の流れが残っている語につながる道（探索）は毎コマ、ほかは止めた立体に。
  // 流れの中身（止める時刻など）が変わっただけでは分け直さないように、語の並びを文字列にして見る
  const liveKey = JSON.stringify(explore ? [...new Set([current, ...fxRuns.map((r) => r.word)].filter((w) => w !== null))].sort() : [])
  const candidates = useMemo(() => splitRoads(roads, trailLines, new Set<string>(JSON.parse(liveKey))), [roads, trailLines, liveKey])
  // 性質の演出は、語の平らな輪そのものを描き直す。その流れがある語の平らな輪は、止めた立体から外して、毎コマ描く（演出が出ている間は描かない）
  const meltKey = JSON.stringify([...new Set(fxRuns.flatMap((r) => r.targets.filter((tg) => drawsRing(tg.category)).map((tg) => tg.word)))].sort())
  const melting = useMemo(() => new Set<string>(JSON.parse(meltKey)), [meltKey])
  const muted = useRef(new Set<string>()) // 同じ語の性質の演出と重なったので、出さない回（seed）
  /** ワイヤーの語の色（小瓶の粒と同じ決め方。属性の色が無い語は null＝--accent） */
  const wireColorOf = useCallback(
    (word: string) => {
      const rgb = attrRgb(attrsByWord.get(word), attrTuning.chroma)
      return rgb ? mix(rgb, WHITE, vialTuning.pieceLighten) : null
    },
    [attrsByWord, attrTuning.chroma, vialTuning.pieceLighten],
  )
  const dimFrom = explore && !first && lightOn && look.lumen.falloff > 0 ? currentAt : null // 遠くの暗さの中心（探索の三人称の光だけ）
  const pxScale = first ? undefined : camera.scale // 三人称は、画面の px の下限を付ける（拡大率が変わったら作り直す）
  /** 見た目（太さ・色）。fade は、候補の道の濃さの倍率（毎コマの分の蒸発） */
  const lookOf = useCallback(
    (accent: Rgba, line: Rgba, fade = 1) => {
      const falloff = look.lumen.falloff
      const dim = dimFrom ? (x: number, y: number) => brightness(Math.hypot(x - dimFrom.x, y - dimFrom.y), FIRST_LENGTH, falloff) : undefined
      return wireLook(wire, { accent, line, colorOf: wireColorOf, scale: pxScale, dim, fade })
    },
    [wire, wireColorOf, pxScale, dimFrom, look.lumen.falloff],
  )
  /** 止めた立体を作る（網・ピック・色・つまみ・三人称の拡大率が変わったときだけ呼ぶ） */
  const buildStill = useCallback(
    (accent: Rgba, line: Rgba) => {
      const wl = lookOf(accent, line)
      const path = shape(staticTrail, FROZEN_T)
      const rings = ringSolids(
        ringItems.filter((r) => r.word !== growTo && (r.metal || !melting.has(r.word))),
        wl,
      )
      return { solid: joinSolids(trailSolid(path.lines, path.crystals, wl), rings.metal), flat: joinSolids(rings.flat, roadSolid(candidates.still, wl)) }
    },
    [lookOf, shape, staticTrail, ringItems, growTo, candidates, melting],
  )
  const still = useRef<{ build: typeof buildStill; key: string; wire: { solid: Solid; flat: Solid } } | null>(null)

  // 線: 始まりの言葉への補助線（--line。控えめ）
  const batches = useMemo<LineBatch[]>(() => segmentGroups(nearLines).map((g) => ({ ...g, color: 'line' as const })), [nearLines])

  const bobbing = first && !calm && wire.bob > 0
  /** 語の揺れ（画面の px）。t は秒。scale は、その語の大きさの倍率。位相は語ごと */
  const bob = (word: string, t: number, scale = 1): number => wire.bob * scale * Math.sin(Math.PI * 2 * (wire.bobSpeed * t + unit(word, 0)))

  /** 粒子の中心: 現在地と、その前のピック（同じ語は1つ）。属性の色の無い語には出さない（探索の網だけ） */
  const particleCenters = (t: number): ParticleCenter[] => {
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
      const sy = at.y + (bobbing ? bob(p.word, t, at.scale) : 0)
      out.push({ key: p.word, sx: at.x, sy, color: particleColor(rgb), season: attrs.season, weight: rank === 0 ? 1 : Math.pow(0.5, rank), scale: at.scale, alpha: at.alpha })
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
    // 金属の色は CSS の変数から読む（画面モードの色が変わる間は、毎回変わる）。止めた立体は、作り方か色が変わったときだけ作り直す
    const accent = readColor('--accent', '#aab0c8')
    const line = readColor('--line', 'rgba(230, 232, 240, 0.3)')
    const colorKey = [accent.r, accent.g, accent.b, line.r, line.g, line.b].join('|')
    if (still.current?.build !== buildStill || still.current.key !== colorKey) still.current = { build: buildStill, key: colorKey, wire: buildStill(accent, line) }
    view.setWire(still.current.wire)
    // 毎コマの分: 動き続ける辿った道（新しい方）・伸びている道と行き先の輪・現在地の候補の道（五感の動き）
    const moving = shape(liveTrail, t)
    const liveFills: Fill[] = shapeFills(liveTrail, t)
    if (liveTrail.some((s) => elementFor(s))) more = true
    let rising: RingItem[] = []
    if (growing) {
      const p = Math.min(1, (now - growing.start) / GROW_MS)
      const reach = EASE.decelerate(p)
      const seg = trimSegment(growing.seg, wire.ring)
      const el = seg ? elementFor(seg) : null
      if (seg && el) {
        const at = fx.motion === 'always' ? t : p * FROZEN_T // 「伸びるときだけ」は、伸びる間だけ時間を進める
        moving.lines.push(...effectSegments(seg, el, at, fx, reach))
        moving.crystals.push(...effectCrystals(seg, el, at, fx, reach))
        liveFills.push(...effectFills(seg, el, at, fx, reach, first))
      } else if (seg) {
        moving.lines.push(partSegment(seg, reach))
      }
      rising = ringItems.filter((r) => r.word === growTo).map((r) => ({ ...r, rise: reach })) // 行き先の輪の厚みが、伸びに合わせて増える
      if (p < 1) more = true
      else endGrow() // 伸び終わったら、止めた立体に戻す（同じ形なので、見た目は変わらない）
    }
    // カテゴリの演出（一人称だけ）: 現在地ごとの流れ（fxSchedule）の、今出ている演出。語の輪のまわりの金属の立体（毎コマの立体に足す）と、
    // 光（世界の点を画面へ写して、やわらかい光の層に出す）。色はワイヤーと同じ語の属性の色（無ければ --accent）
    const fxSolids: Solid[] = []
    const fxGlows: FxGlowItem[] = []
    // 五感の動き（一人称だけ）: 流れごとの今出ている動きを、道（2語の組）ごとに持つ。同じ道なら、先の流れ（進む前に始まった回）を最後まで出す
    const moves = new Map<string, { from: string; show: SenseShow }>()
    const wl = lookOf(accent, line, vanish)
    const flatRings = new Map(ringItems.filter((r) => !r.metal && melting.has(r.word)).map((r) => [r.word, r])) // 毎コマ描く平らな輪
    const melted = new Set<string>() // このコマで、性質の演出が輪を描いている語
    if (fxRuns.length === 0) muted.current.clear()
    if (view3 && fxRuns.length > 0) {
      for (const run of fxRuns) {
        const sec = (now - run.start) / 1000
        const at = new Map(run.targets.map((tg) => [tg.word, tg]))
        let active = 0
        for (const show of fxSchedule(run.targets, run.seed, sec, ft, true)) {
          if (run.stopAt !== undefined && run.start + show.start * 1000 >= run.stopAt) continue // 進み始めたあとは、新しく出さない
          const tg = at.get(show.word)
          if (!tg) continue
          active++
          const flat = flatRings.get(show.word)
          if (drawsRing(show.category)) {
            // 同じ語の性質の演出は重ねない（先の流れの回を最後まで出し、重なった回は出さない）
            if (melted.has(show.word)) muted.current.add(show.seed)
            if (muted.current.has(show.seed)) continue
            if (fxRunning(show.category, sec - show.start, ft.fxSpeed)) melted.add(show.word)
          }
          const shapes = fxShapes({
            category: show.category,
            seed: show.seed,
            t: sec - show.start,
            at: flat ?? tg,
            yaw: run.yaw,
            size: ft.fxSize,
            speed: ft.fxSpeed,
            alpha: ft.fxAlpha * vanish,
            ring: wire.ring,
            width: wire.width,
            lift: wire.lift,
            color: wireColorOf(show.word) ?? accent,
            view: view3,
            flat: flat ? { color: wl.line, alpha: wl.flatAlpha, width: wl.bandWidth } : null,
          })
          fxSolids.push(shapes.solid)
          for (const g of shapes.glows) {
            const q = project3(view3, g)
            const strength = q ? g.power * q.alpha * look.lumen.glow * vanish : 0
            if (!q || strength < 0.004) continue
            const w = (g.size * view3.focal) / q.depth // 立体と同じ遠近の大きさ
            fxGlows.push({ sx: q.x, sy: q.y, w, h: w, color: { r: g.color.r * strength, g: g.color.g * strength, b: g.color.b * strength } })
          }
        }
        const stopSec = run.stopAt === undefined ? undefined : (run.stopAt - run.start) / 1000
        for (const tg of run.senses) {
          const show = senseShow(tg.word, tg.senses, run.seed, wire.senseGap, sec, stopSec)
          if (!show) continue
          active++
          const key = pairKey(run.word, tg.word)
          if (!moves.has(key)) moves.set(key, { from: run.word, show })
        }
        if (run.stopAt !== undefined && active === 0) dropFxRun(run.id) // 進んだあとの流れは、出ている演出と五感の動きが全部終わったら外す
      }
      more = true
    }
    // 性質の演出の対象で、今は演出が出ていない語の平らな輪
    const idleRings = ringSolids(
      [...flatRings.values()].filter((r) => !melted.has(r.word)),
      wl,
    ).flat
    // 五感の動きが出ている道は、その形に（現在地の側を始点にそろえる）。ほかは、平らな帯のまま
    const nearRoads = candidates.near.map((road) => {
      const move = moves.get(pairKey(road.from, road.to))
      const oriented = move && orientRoad(road, move.from)
      const seg = oriented && trimSegment(oriented, wl.ringRadius)
      if (!move || !seg) return roadSolid([road], wl)
      const style = { width: wl.roadWidth(seg.width), color: { ...wl.line, a: wl.flatAlpha }, size: ft.fxSize, amount: wire.senseAmount, yaw: firstCam.yaw }
      return senseRoad(seg, style, move.show)
    })
    // 平らな輪と道はいちばん後ろに置く（薄い帯が奥行きを書いて、後ろに足した立体を隠さないように）
    view.setLiveWire(joinSolids(trailSolid(moving.lines, moving.crystals, wl), ringSolids(rising, wl).metal, ...fxSolids, idleRings, ...nearRoads))
    view.setLiveLines(lantern?.batches ?? [])
    view.setLiveFills(toFillBatches(liveFills))
    const particles = particleDraws(particleCenters(t), t, fx)
    if (particles.length > 0 && fx.particleSpeed > 0) more = true
    const light = lightOn ? { at: first ? null : currentAt, length: FIRST_LENGTH, arrive, lit: first ? null : (lantern?.lit ?? null) } : undefined
    let labels = vanish < 1 ? plan.labels.map((l) => (keepWords.has(l.text) ? l : { ...l, alpha: l.alpha * vanish })) : plan.labels
    let dots = vanish < 1 ? plan.dots.map((d) => (d.text !== undefined && keepWords.has(d.text) ? d : { ...d, alpha: d.alpha * vanish })) : plan.dots
    let tags = plan.tags
    // 浮く文字の揺れ（一人称だけ）: 文字・点・お気に入りの印を上下させる（粒子の中心は particleCenters。当たり判定・虫眼鏡・波紋は揺らさない）
    if (bobbing) {
      labels = labels.map((l) => ({ ...l, sy: l.sy + bob(l.text, t, l.scale) }))
      dots = dots.map((d) => (d.text === undefined ? d : { ...d, sy: d.sy + bob(d.text, t, d.scale) }))
      tags = tags.map((g) => (g.text === undefined ? g : { ...g, sy: g.sy + bob(g.text, t, g.scale) }))
      if (wire.bobSpeed > 0 && labels.length + dots.length > 0) more = true
    }
    view.render({ size, camera, view3: view3 ?? undefined, labels, dots, tags, attr: attrTuning, particles, fxGlows, light, lineFade: vanish, metal: { rough: wire.rough, shine: wire.shine } })
    return more
  })

  // カメラ・網・画面の大きさ・伸びる線・色・エフェクトの数が変わったら、次の描画の時に1回だけ描く
  useEffect(() => redraw(), [redraw, camera, view3, plan, batches, buildStill, staticFills, size, growing, colorsKey, attrTuning, look, fx, wire, candidates, attrsByWord, picks, liveTrail, fxRuns, lantern, currentAt, lightOn, leaving])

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
