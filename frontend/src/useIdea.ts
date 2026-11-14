// 画面の状態と操作（始まり → 確かめる → 網）。画面の部品（components/）は、ここから受け取った値を描くだけにする。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import {
  START_FONT,
  WORD_FONT,
  edgeLevels,
  edgeWidth,
  fitCamera,
  textCamera,
  homeCamera,
  panBy,
  placeMap,
  placeNet,
  zoomAt,
  type Camera,
  type PlacedNode,
  type Point,
  type Size,
} from './layout'

export type { Size } from './layout'

export type Screen = 'input' | 'confirm' | 'net'
/** 札: 始まりの言葉の候補。on は「入れた」、off（半透明）は「外した」 */
export type Card = { text: string; on: boolean; random: boolean }
/** 線。太さの段（0〜9）ごとに、[x1, y1, x2, y2, …] を並べた配列 */
export type LineGroup = { width: number; alpha: number; coords: Float32Array }
/** 描く言葉。priority の小さい順に、文字の場所を取る（重ならないものだけ出すとき） */
export type Marker = {
  text: string
  x: number
  y: number
  index: number
  start: boolean
  current: boolean
  related: boolean // 2つ以上の始まりの言葉に関連する言葉
  font: number
  bold: boolean
  color: 'accent' | 'text' | 'related' | 'word'
  alpha: number
}
/** 関連の線: 関連する始まりの言葉の真ん中から、その言葉へ */
export type RelatedLine = { x1: number; y1: number; x2: number; y2: number; width: number; alpha: number }

const CURRENT_DEPTH = 1 // 現在地から、木の線で何段目まで出すか
const START_DEPTH = 1 // 始まりの言葉それぞれから、木の線で何段目まで出すか（現在地にしていなくても出す）
const STRONG_DEPTH = 1 // この段までは強く、それより先は弱く出す
const RELATED_MIN_GAP = 0.5 // 関連する言葉どうしの、向きの最小の差（ラジアン）
const FAR_ALPHA = 0.45 // 弱く出すときの濃さ
const RELATED_FONT = 14 // 関連する言葉の文字: 14 ＋ 2 ×（数 − 1）px
const RELATED_FONT_STEP = 2
/** 配置: 放射状か、地図（バックエンドの座標） */
export type LayoutKind = 'radial' | 'map'
/** 表示する線: 木の線だけ（各言葉の最初の親 → 子）／次の段へ行く線まで／全部。始まりの言葉どうしの線は、いつも出す */
export type LineMode = 'tree' | 'next' | 'all'
/** 文字の間引き方: N 個に1個（拡大率で決まる）／重ならないものだけ出す（画面の上で重なる文字を点にする） */
export type LabelMode = 'step' | 'free'
/** 線の太さを比べる範囲: 全部の線で比べるか、表示する線だけで比べるか */
export type WidthBasis = 'all' | 'shown'

export const MAX_START = 5 // 始まりの言葉の数（バックエンドの MAX_START_WORDS と同じ）
export const LEVEL_COUNT = 5 // 意外さのつまみの段の数（バックエンドの RANDOM_RATES と同じ）
const NOTICE_MS = 4000

type Net = { work: api.Work; radial: PlacedNode[]; map: PlacedNode[] | null; kind: LayoutKind }

export const MAP_NAME = 'umap' // 地図の名前（バックエンドの make_map の LAYOUT）
const MOVE_MS = 400 // ボタンでカメラを動かす時間

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** 空でない言葉を、同じものは1つにして並べる */
export function typedWords(inputs: string[]): string[] {
  return [...new Set(inputs.map((v) => v.trim()).filter(Boolean))]
}

/** base の札に、ランダムの語を足す。すでにある言葉は足さない。入れた札が5つになったら、残りは外した札 */
function mergeRandom(base: Card[], words: string[]): Card[] {
  const seen = new Set(base.map((c) => c.text))
  let on = base.filter((c) => c.on).length
  const added: Card[] = []
  for (const text of words) {
    if (seen.has(text)) continue
    seen.add(text)
    const isOn = on < MAX_START
    if (isOn) on++
    added.push({ text, on: isOn, random: true })
  }
  return [...base, ...added]
}

export function useIdea(size: Size) {
  const [screen, setScreen] = useState<Screen>('input')
  const [inputs, setInputs] = useState<string[]>([''])
  const [cards, setCards] = useState<Card[]>([])
  const [level, setLevel] = useState(0)
  const [lineMode, setLineMode] = useState<LineMode>('tree')
  const [widthBasis, setWidthBasis] = useState<WidthBasis>('all')
  const [labelMode, setLabelMode] = useState<LabelMode>('free')
  const [current, setCurrent] = useState<string | null>(null) // 現在地（1つだけ）
  const [net, setNet] = useState<Net | null>(null)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState<Camera>(() => homeCamera([]))
  const cameraRef = useRef(camera)
  const animFrame = useRef<number | undefined>(undefined)
  const [health, setHealth] = useState<api.Health | null>(null)
  const [backendDown, setBackendDown] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const noticeTimer = useRef<number | undefined>(undefined)

  const showNotice = useCallback((text: string) => {
    setNotice(text)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), NOTICE_MS)
  }, [])

  const refreshHealth = useCallback(async () => {
    try {
      setHealth(await api.getHealth())
      setBackendDown(false)
    } catch {
      setBackendDown(true)
    }
  }, [])

  useEffect(() => {
    // 最初の読み込み: embedder の状態を取ってくる
    let alive = true
    api
      .getHealth()
      .then((h) => alive && (setHealth(h), setBackendDown(false)))
      .catch(() => alive && setBackendDown(true))
    return () => {
      alive = false
      window.clearTimeout(noticeTimer.current)
    }
  }, [])

  // ---- 網のカメラ（ドラッグ・ホイール・指は、すぐ動かす。ボタンだけ、なめらかに動かす） ----
  const stopMove = useCallback(() => {
    if (animFrame.current !== undefined) cancelAnimationFrame(animFrame.current)
    animFrame.current = undefined
  }, [])

  /** カメラをすぐ動かす（動いている途中なら止める） */
  const setCameraNow = useCallback(
    (c: Camera) => {
      stopMove()
      cameraRef.current = c
      setCamera(c)
    },
    [stopMove],
  )

  /** カメラを、MOVE_MS かけて動かす（動きを減らす設定のときは、すぐ） */
  const moveCameraTo = useCallback(
    (to: Camera) => {
      stopMove()
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setCameraNow(to)
        return
      }
      const from = cameraRef.current
      const started = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - started) / MOVE_MS)
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
        const c = {
          cx: from.cx + (to.cx - from.cx) * e,
          cy: from.cy + (to.cy - from.cy) * e,
          scale: from.scale * Math.pow(to.scale / from.scale, e), // 拡大率は倍率で動かす
        }
        cameraRef.current = c
        setCamera(c)
        animFrame.current = t < 1 ? requestAnimationFrame(step) : undefined
      }
      animFrame.current = requestAnimationFrame(step)
    },
    [stopMove, setCameraNow],
  )

  useEffect(() => stopMove, [stopMove])

  // ---- 入力 ----
  const setInput = useCallback(
    (i: number, value: string) => setInputs((cur) => cur.map((v, k) => (k === i ? value : v))),
    [],
  )
  const addInput = useCallback(
    () => setInputs((cur) => (cur.length < MAX_START ? [...cur, ''] : cur)),
    [],
  )
  const removeInput = useCallback(
    (i: number) => setInputs((cur) => (cur.length > 1 ? cur.filter((_, k) => k !== i) : cur)),
    [],
  )

  const typedCards = useCallback(
    (): Card[] => typedWords(inputs).map((text) => ({ text, on: true, random: false })),
    [inputs],
  )

  /** 「札にする」 */
  const toCards = useCallback(() => {
    const base = typedCards()
    if (base.length === 0) return
    setCards(base)
    setScreen('confirm')
  }, [typedCards])

  /** 「思いつかない」: 入力した言葉の札に、ランダムの5語を足す */
  const toCardsRandom = useCallback(async () => {
    setBusy(true)
    try {
      const words = await api.randomStart()
      setCards(mergeRandom(typedCards(), words))
      setScreen('confirm')
    } catch (e) {
      showNotice(message(e))
    } finally {
      setBusy(false)
    }
  }, [typedCards, showNotice])

  // ---- 確かめる ----
  const toggleCard = useCallback(
    (i: number) => {
      const card = cards[i]
      if (!card) return
      if (!card.on && cards.filter((c) => c.on).length >= MAX_START) {
        showNotice(`入れられる札は${MAX_START}つまでです`)
        return
      }
      setCards(cards.map((c, k) => (k === i ? { ...c, on: !c.on } : c)))
    },
    [cards, showNotice],
  )

  /** 「選び直す」: ランダムの札だけを、新しい5語に入れ替える */
  const reroll = useCallback(async () => {
    setBusy(true)
    try {
      const words = await api.randomStart()
      setCards((cur) => mergeRandom(cur.filter((c) => !c.random), words))
    } catch (e) {
      showNotice(message(e))
    } finally {
      setBusy(false)
    }
  }, [showNotice])

  const back = useCallback(() => setScreen('input'), [])

  /** 「生成する」: 入れた札で網を作って、網の画面へ */
  const generate = useCallback(async () => {
    const words = cards.filter((c) => c.on).map((c) => c.text)
    if (words.length === 0 || busy) return
    setBusy(true)
    try {
      const work = await api.createWork({ words, level })
      const radial = placeNet(work)
      setNet({ work, radial, map: null, kind: 'radial' })
      setCurrent(work.start_words[0] ?? null)
      setCameraNow(homeCamera(radial.filter((p) => p.start)))
      setScreen('net')
      if (work.notice) showNotice(work.notice)
      void refreshHealth()
    } catch (e) {
      showNotice(message(e))
      void refreshHealth()
    } finally {
      setBusy(false)
    }
  }, [cards, level, busy, showNotice, refreshHealth, setCameraNow])

  /** 「始まりに戻る」: 中身を空にして、入力へ */
  const restart = useCallback(() => {
    stopMove()
    setNet(null)
    setCurrent(null)
    setCards([])
    setInputs([''])
    setLevel(0)
    setScreen('input')
  }, [stopMove])

  // ---- 網のカメラ（続き） ----
  const pan = useCallback(
    (dx: number, dy: number) => setCameraNow(panBy(cameraRef.current, dx, dy)),
    [setCameraNow],
  )

  const zoom = useCallback(
    (factor: number, at?: Point, animate = false) => {
      const to = zoomAt(cameraRef.current, factor, at ?? { x: size.w / 2, y: size.h / 2 }, size)
      if (animate) moveCameraTo(to)
      else setCameraNow(to)
    },
    [size, moveCameraTo, setCameraNow],
  )

  const placed = useMemo(
    () => (net ? (net.kind === 'map' && net.map ? net.map : net.radial) : []),
    [net],
  )

  const showText = useCallback(() => moveCameraTo(textCamera(cameraRef.current)), [moveCameraTo])

  /** 配置を切り替える。最初のカメラ（始まりの言葉たちが中心・拡大率 1）に戻す */
  const setLayout = useCallback(
    (kind: LayoutKind) => {
      if (!net || net.kind === kind) return
      const map = net.map ?? (kind === 'map' ? placeMap(net.work, MAP_NAME) : null)
      if (kind === 'map' && !map) return
      const next = kind === 'map' && map ? map : net.radial
      setNet({ ...net, map, kind })
      setCameraNow(homeCamera(next.filter((p) => p.start)))
    },
    [net, setCameraNow],
  )

  // ---- 描くための値 ----
  const hasMap = !!net && net.work.nodes.every((n) => !!n.maps[MAP_NAME])
  // 太さの段を「全部の線で比べる」ときの段（網が変わるときだけ数える）
  const allLevels = useMemo(() => (net ? edgeLevels(net.work.edges) : []), [net])

  const view = useMemo(() => {
    const none = { markers: [] as Marker[], lines: [] as LineGroup[], relatedLines: [] as RelatedLine[] }
    if (!net) return none
    const nodes = net.work.nodes
    const edges = net.work.edges
    const at = new Map(placed.map((p) => [p.text, p]))

    // 現在地と、始まりの言葉それぞれから、木の線（向きは問わない）で何段目まで
    const adj = new Map<string, string[]>()
    const link = (a: string, b: string) => {
      const list = adj.get(a)
      if (list) list.push(b)
      else adj.set(a, [b])
    }
    for (const n of nodes) {
      if (n.parent === null) continue
      link(n.parent, n.text)
      link(n.text, n.parent)
    }
    const dist = new Map<string, number>() // 出す言葉 → 近いほうの出発点からの段
    const spread = (from: string, limit: number) => {
      const seen = new Map<string, number>([[from, 0]])
      const queue = [from]
      for (const text of queue) {
        const d = seen.get(text) ?? 0
        if (d >= limit) continue
        for (const next of adj.get(text) ?? []) {
          if (!seen.has(next)) {
            seen.set(next, d + 1)
            queue.push(next)
          }
        }
      }
      for (const [text, d] of seen) dist.set(text, Math.min(d, dist.get(text) ?? Infinity))
    }
    for (const n of nodes) if (n.depth === 0) spread(n.text, START_DEPTH)
    if (current) spread(current, CURRENT_DEPTH)
    const relatedOf = new Map(nodes.filter((n) => n.related.length >= 2).map((n) => [n.text, n.related]))
    const startSet = new Set(nodes.filter((n) => n.depth === 0).map((n) => n.text))
    // 関連する言葉は、線の長さが1段目の線と同じくらい（1段目の言葉の、始まりの言葉の真ん中からの半径）に
    // 収まるように、元の向きのまま、その半径の位置に寄せて描く
    const startPts = nodes.filter((n) => n.depth === 0).map((n) => at.get(n.text)).filter((q): q is PlacedNode => !!q)
    if (startPts.length > 0 && relatedOf.size > 0) {
      const cx = startPts.reduce((sum, q) => sum + q.x, 0) / startPts.length
      const cy = startPts.reduce((sum, q) => sum + q.y, 0) / startPts.length
      const rings = nodes
        .filter((n) => n.depth === 1)
        .map((n) => at.get(n.text))
        .filter((q): q is PlacedNode => !!q)
        .map((q) => Math.hypot(q.x - cx, q.y - cy))
        .sort((x, y) => x - y)
      const radius = rings.length > 0 ? rings[Math.floor(rings.length / 2)] : 240
      const moved: { text: string; angle: number; cx: number; cy: number }[] = []
      for (const [text, starts] of relatedOf) {
        const p = at.get(text)
        const ps = starts.map((s) => at.get(s)).filter((q): q is PlacedNode => !!q)
        if (!p || ps.length < 2) continue
        const mx = ps.reduce((sum, q) => sum + q.x, 0) / ps.length
        const my = ps.reduce((sum, q) => sum + q.y, 0) / ps.length
        moved.push({ text, angle: Math.atan2(p.y - my, p.x - mx), cx: mx, cy: my })
      }
      // 同じ向きに重ならないよう、向きの順に、RELATED_MIN_GAP ラジアン以上あける
      moved.sort((x, y) => x.angle - y.angle)
      for (let i = 1; i < moved.length; i++) {
        moved[i].angle = Math.max(moved[i].angle, moved[i - 1].angle + RELATED_MIN_GAP)
      }
      for (const m of moved) {
        const p = at.get(m.text)
        if (p) at.set(m.text, { ...p, x: m.cx + Math.cos(m.angle) * radius, y: m.cy + Math.sin(m.angle) * radius })
      }
    }
    const visible = new Set<string>([...dist.keys(), ...startSet, ...relatedOf.keys()])
    const isStrong = (text: string) => (dist.get(text) ?? Infinity) <= STRONG_DEPTH || startSet.has(text)

    // 描く言葉。文字の場所を取る順: 現在地 → 始まりの言葉 → 関連する言葉（数が多い順） → 1段目 → 2・3段目
    const ranked: { m: Marker; rank: number }[] = []
    for (const text of visible) {
      const p = at.get(text)
      if (!p) continue
      const isCurrent = text === current
      const isStart = startSet.has(text)
      const related = relatedOf.get(text)
      const base = { text, x: p.x, y: p.y, index: p.index, start: isStart, current: isCurrent }
      if (isCurrent) {
        ranked.push({ rank: 0, m: { ...base, related: false, font: START_FONT, bold: true, color: 'accent', alpha: 1 } })
      } else if (isStart) {
        ranked.push({ rank: 1, m: { ...base, related: false, font: START_FONT, bold: true, color: 'text', alpha: 1 } })
      } else if (related) {
        ranked.push({
          rank: 2 - related.length / 10,
          m: {
            ...base,
            related: true,
            font: RELATED_FONT + RELATED_FONT_STEP * (related.length - 1),
            bold: false,
            color: 'related',
            alpha: 1,
          },
        })
      } else {
        const strong = isStrong(text)
        ranked.push({
          rank: strong ? 3 : 4,
          m: { ...base, related: false, font: WORD_FONT, bold: false, color: 'word', alpha: strong ? 1 : FAR_ALPHA },
        })
      }
    }
    ranked.sort((a, b) => a.rank - b.rank || a.m.index - b.m.index)
    const markers = ranked.map((r) => r.m)

    // 網の線: 両端が出ている線だけ。太さの段は、全部の線で数えるか、出す線だけで数える
    const depthOf = new Map(nodes.map((n) => [n.text, n.depth]))
    const firstParent = new Map(nodes.map((n) => [n.text, n.parent]))
    const isShown = (e: api.WorkEdge) => {
      if (!visible.has(e.parent) || !visible.has(e.child)) return false
      const dp = depthOf.get(e.parent) ?? 0
      const dc = depthOf.get(e.child) ?? 0
      if (dp === 0 && dc === 0) return true // 始まりの言葉どうしの線は、いつも出す
      if (lineMode === 'all') return true
      if (lineMode === 'tree') return firstParent.get(e.child) === e.parent
      return Math.abs(dp - dc) === 1
    }
    const shown = edges.map((_, i) => i).filter((i) => isShown(edges[i]))
    const shownLevels = widthBasis === 'shown' ? edgeLevels(shown.map((i) => edges[i])) : []
    const groups = new Map<string, { level: number; strong: boolean; coords: number[] }>()
    shown.forEach((i, k) => {
      const e = edges[i]
      const a = at.get(e.parent)
      const b = at.get(e.child)
      if (!a || !b) return
      const level = widthBasis === 'all' ? allLevels[i] : shownLevels[k]
      const strong = isStrong(e.parent) && isStrong(e.child)
      const key = `${level}|${strong}`
      const g = groups.get(key) ?? { level, strong, coords: [] }
      g.coords.push(a.x, a.y, b.x, b.y)
      groups.set(key, g)
    })
    const lines = [...groups.values()]
      .sort((a, b) => Number(a.strong) - Number(b.strong) || a.level - b.level) // 弱い線を下、太い線を上に
      .map((g) => ({
        width: edgeWidth(g.level),
        alpha: g.strong ? 1 : FAR_ALPHA,
        coords: Float32Array.from(g.coords),
      }))

    // 関連の線: 関連する始まりの言葉の真ん中（2語は中点、3語以上は重心）から、その言葉へ
    const relatedLines: RelatedLine[] = []
    for (const [text, starts] of relatedOf) {
      const p = at.get(text)
      const ps = starts.map((s) => at.get(s)).filter((x): x is PlacedNode => !!x)
      if (!p || ps.length < 2) continue
      const n = starts.length
      relatedLines.push({
        x1: ps.reduce((sum, q) => sum + q.x, 0) / ps.length,
        y1: ps.reduce((sum, q) => sum + q.y, 0) / ps.length,
        x2: p.x,
        y2: p.y,
        width: 1 + (n - 1),
        alpha: 0.4 + 0.15 * (n - 2),
      })
    }
    relatedLines.sort((a, b) => a.width - b.width) // 数の多い線を上に
    return { markers, lines, relatedLines }
  }, [net, placed, current, lineMode, widthBasis, allLevels])

  const showAll = useCallback(() => {
    if (net) moveCameraTo(fitCamera(view.markers.length > 0 ? view.markers : placed, size))
  }, [net, view.markers, placed, size, moveCameraTo])

  /** 言葉を押して、現在地にする。カメラがそこへ寄る（拡大率はそのまま） */
  const pickWord = useCallback(
    (text: string) => {
      const p = placed.find((q) => q.text === text)
      if (!p) return
      setCurrent(text)
      moveCameraTo({ cx: p.x, cy: p.y, scale: cameraRef.current.scale })
    },
    [placed, moveCameraTo],
  )

  return {
    screen,
    inputs,
    setInput,
    addInput,
    removeInput,
    toCards,
    toCardsRandom,
    cards,
    toggleCard,
    reroll,
    back,
    level,
    setLevel,
    generate,
    restart,
    busy,
    work: net?.work ?? null,
    markers: view.markers,
    lines: view.lines,
    relatedLines: view.relatedLines,
    current,
    pickWord,
    camera,
    layout: net?.kind ?? 'radial',
    hasMap,
    setLayout,
    lineMode,
    setLineMode,
    widthBasis,
    setWidthBasis,
    labelMode,
    setLabelMode,
    pan,
    zoom,
    showAll,
    showText,
    health,
    backendDown,
    notice,
  }
}
