// 画面の状態と操作（始まり → 確かめる → 網）。画面の部品（components/）は、ここから受け取った値を描くだけにする。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import {
  MAX_EDGE,
  START_FONT,
  WORD_FONT,
  edgeLevels,
  edgeWidth,
  fitCamera,
  textCamera,
  homeCamera,
  panBy,
  revealLayout,
  startPositions,
  zoomAt,
  type Camera,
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

const RELATED_FONT = 14 // 組の間の言葉の文字: 14 ＋ 2 ×（関連する始まりの言葉の数 − 1）px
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

type Net = { work: api.Work; kind: LayoutKind }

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
  const [trail, setTrail] = useState<string[]>([]) // 辿った言葉（押した順）。最後が現在地（1つだけ）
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

  /** 出ている言葉が全部入るカメラ（拡大率は 1 まで） */
  const fitToReveal = useCallback(
    (work: api.Work, kind: LayoutKind, walked: string[]): Camera => {
      const starts = startPositions(work, kind, MAP_NAME) ?? []
      const pos = revealLayout(work.nodes, starts, walked)
      return fitCamera([...pos.values()], size)
    },
    [size],
  )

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
      const first = work.start_words[0] ?? ''
      setNet({ work, kind: 'radial' })
      setTrail(first ? [first] : [])
      setCameraNow(fitToReveal(work, 'radial', first ? [first] : []))
      setScreen('net')
      if (work.notice) showNotice(work.notice)
      void refreshHealth()
    } catch (e) {
      showNotice(message(e))
      void refreshHealth()
    } finally {
      setBusy(false)
    }
  }, [cards, level, busy, showNotice, refreshHealth, setCameraNow, fitToReveal])

  /** 「始まりに戻る」: 中身を空にして、入力へ */
  const restart = useCallback(() => {
    stopMove()
    setNet(null)
    setTrail([])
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

  const showText = useCallback(() => moveCameraTo(textCamera(cameraRef.current)), [moveCameraTo])

  /** 配置を切り替える。出ている言葉が全部入るカメラに戻す（辿った言葉は残す） */
  const setLayout = useCallback(
    (kind: LayoutKind) => {
      if (!net || net.kind === kind) return
      if (kind === 'map' && !startPositions(net.work, 'map', MAP_NAME)) return
      setNet({ ...net, kind })
      setCameraNow(fitToReveal(net.work, kind, trail))
    },
    [net, trail, setCameraNow, fitToReveal],
  )

  // ---- 描くための値 ----
  const hasMap = !!net && startPositions(net.work, 'map', MAP_NAME) !== null
  // 太さの段を「全部の線で比べる」ときの段（網が変わるときだけ数える）
  const allLevels = useMemo(() => (net ? edgeLevels(net.work.edges) : []), [net])

  /** 出ている言葉の座標（始まりの言葉・その隣・組の間の言葉・辿った言葉の隣） */
  const reveal = useMemo(() => {
    if (!net) return new Map<string, Point>()
    const nodes = net.work.nodes
    const all = revealLayout(nodes, startPositions(net.work, net.kind, MAP_NAME) ?? [], trail)
    // 残すのは、始まりの言葉・辿った言葉・現在地の隣（いまの選択肢）。選ばれなかった選択肢は消す。
    // 最初の1手を選ぶまでは、始まりの言葉それぞれの隣と、組の間の言葉も、選択肢として出す
    const adj = new Map<string, string[]>()
    for (const n of nodes) {
      if (n.parent === null) continue
      adj.set(n.parent, [...(adj.get(n.parent) ?? []), n.text])
      adj.set(n.text, [...(adj.get(n.text) ?? []), n.parent])
    }
    const starts = nodes.filter((n) => n.depth === 0).map((n) => n.text)
    const keep = new Set<string>([...starts, ...trail])
    const now = trail.length > 0 ? trail[trail.length - 1] : null
    for (const t of now ? (adj.get(now) ?? []) : []) keep.add(t)
    if (trail.length <= 1) {
      for (const s of starts) for (const t of adj.get(s) ?? []) keep.add(t)
      for (const n of nodes) if (n.related.length === 2) keep.add(n.text)
    }
    return new Map([...all].filter(([text]) => keep.has(text)))
  }, [net, trail])
  const current = trail.length > 0 ? trail[trail.length - 1] : null

  const view = useMemo(() => {
    const none = {
      markers: [] as Marker[],
      lines: [] as LineGroup[],
      relatedLines: [] as RelatedLine[],
      trailLines: [] as RelatedLine[],
      nearLines: [] as RelatedLine[],
    }
    if (!net) return none
    const nodes = net.work.nodes
    const edges = net.work.edges
    const startSet = new Set(nodes.filter((n) => n.depth === 0).map((n) => n.text))
    const walked = new Set(trail)

    // 描く言葉。文字の場所を取る順: 現在地 → 始まりの言葉 → 組の間の言葉 → 辿った言葉 → ほかの出ている言葉
    const ranked: { m: Marker; rank: number }[] = []
    nodes.forEach((n, index) => {
      const p = reveal.get(n.text)
      if (!p) return
      const isStart = startSet.has(n.text)
      const isCurrent = n.text === current
      const base = { text: n.text, x: p.x, y: p.y, index, start: isStart, current: isCurrent }
      if (isCurrent) {
        ranked.push({ rank: 0, m: { ...base, related: false, font: START_FONT, bold: true, color: 'accent', alpha: 1 } })
      } else if (isStart) {
        ranked.push({ rank: 1, m: { ...base, related: false, font: START_FONT, bold: true, color: 'text', alpha: 1 } })
      } else if (n.related.length === 2) {
        ranked.push({
          rank: 2,
          m: {
            ...base,
            related: true,
            font: RELATED_FONT + RELATED_FONT_STEP * (n.related.length - 1),
            bold: false,
            color: 'related',
            alpha: 1,
          },
        })
      } else {
        ranked.push({
          rank: walked.has(n.text) ? 3 : 4,
          m: { ...base, related: false, font: WORD_FONT, bold: false, color: 'word', alpha: 1 },
        })
      }
    })
    ranked.sort((a, b) => a.rank - b.rank || a.m.index - b.m.index)
    const markers = ranked.map((r) => r.m)

    // 網の線: 両端が出ている線だけ。太さの段は、全部の線で数えるか、出ている線だけで数える
    const depthOf = new Map(nodes.map((n) => [n.text, n.depth]))
    const firstParent = new Map(nodes.map((n) => [n.text, n.parent]))
    const isShown = (e: api.WorkEdge) => {
      if (!reveal.has(e.parent) || !reveal.has(e.child)) return false
      const dp = depthOf.get(e.parent) ?? 0
      const dc = depthOf.get(e.child) ?? 0
      if (dp === 0 && dc === 0) return true // 始まりの言葉どうしの線は、いつも出す
      const a = reveal.get(e.parent)
      const b = reveal.get(e.child)
      if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) > MAX_EDGE) return false // 長い線は描かない（辿っても、1段目の長さを保つ）
      if (lineMode === 'all') return true
      if (lineMode === 'tree') return firstParent.get(e.child) === e.parent
      return Math.abs(dp - dc) === 1
    }
    const shown = edges.map((_, i) => i).filter((i) => isShown(edges[i]))
    const shownLevels = widthBasis === 'shown' ? edgeLevels(shown.map((i) => edges[i])) : []
    const groups = new Map<number, number[]>()
    shown.forEach((i, k) => {
      const e = edges[i]
      const a = reveal.get(e.parent)
      const b = reveal.get(e.child)
      if (!a || !b) return
      const level = widthBasis === 'all' ? allLevels[i] : shownLevels[k]
      const list = groups.get(level)
      if (list) list.push(a.x, a.y, b.x, b.y)
      else groups.set(level, [a.x, a.y, b.x, b.y])
    })
    const lines = [...groups.entries()]
      .sort((a, b) => a[0] - b[0]) // 太い線を上に
      .map(([level, coords]) => ({ width: edgeWidth(level), alpha: 1, coords: Float32Array.from(coords) }))

    // 組の間の言葉の線: 組の2語の真ん中から、その言葉へ
    const relatedLines: RelatedLine[] = []
    for (const n of nodes) {
      if (n.related.length !== 2) continue
      const p = reveal.get(n.text)
      const ps = n.related.map((s) => reveal.get(s)).filter((q): q is Point => !!q)
      if (!p || ps.length < 2) continue
      relatedLines.push({
        x1: (ps[0].x + ps[1].x) / 2,
        y1: (ps[0].y + ps[1].y) / 2,
        x2: p.x,
        y2: p.y,
        width: 2,
        alpha: 0.7,
      })
    }

    // 辿った線: 辿った順に、言葉どうしをつなぐ（消さない）
    const trailLines: RelatedLine[] = []
    for (let i = 1; i < trail.length; i++) {
      const a = reveal.get(trail[i - 1])
      const b = reveal.get(trail[i])
      if (!a || !b || trail[i - 1] === trail[i]) continue
      trailLines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width: 3, alpha: 0.9 })
    }
    // 始まりの言葉への線: 出ている言葉が、始まりの言葉と一定以上に近いとき、その始まりの言葉へ（戻りやすくする）
    const nearLines: RelatedLine[] = []
    for (const n of nodes) {
      const p = reveal.get(n.text)
      if (!p) continue
      for (const near of n.near_starts) {
        const q = reveal.get(near.start)
        if (q) nearLines.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: 1.5, alpha: 0.4 })
      }
    }
    return { markers, lines, relatedLines, trailLines, nearLines }
  }, [net, reveal, trail, current, lineMode, widthBasis, allLevels])

  const showAll = useCallback(() => {
    if (net) moveCameraTo(fitCamera([...reveal.values()], size))
  }, [net, reveal, size, moveCameraTo])

  /** 言葉を押して、現在地にする（辿った言葉に足す）。カメラがそこへ寄る（拡大率はそのまま） */
  const pickWord = useCallback(
    (text: string) => {
      const p = reveal.get(text)
      if (!p) return
      setTrail((t) => (t[t.length - 1] === text ? t : [...t, text]))
      moveCameraTo({ cx: p.x, cy: p.y, scale: cameraRef.current.scale })
      // まだ広げていない言葉は、次の段の言葉を作って、網に足す（作れたら、まわりに出る）
      const work = net?.work
      if (work && !work.nodes.some((n) => n.parent === text)) {
        api
          .expandWork(work.id, text)
          .then((grown) => setNet((cur) => (cur && cur.work.id === grown.id ? { ...cur, work: grown } : cur)))
          .catch((e) => showNotice(message(e)))
      }
    },
    [net, reveal, moveCameraTo, showNotice],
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
    trailLines: view.trailLines,
    nearLines: view.nearLines,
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
