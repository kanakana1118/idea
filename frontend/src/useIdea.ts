// 画面の状態と操作（始まり → 確かめる → 網）。画面の部品（components/）は、ここから受け取った値を描くだけにする。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import {
  edgeLevels,
  edgeWidth,
  LEVELS,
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
export type LineGroup = { width: number; coords: Float32Array }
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

  const showAll = useCallback(() => {
    if (net) moveCameraTo(fitCamera(placed, size))
  }, [net, placed, size, moveCameraTo])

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
  const lines: LineGroup[] = useMemo(() => {
    if (!net) return []
    const at = new Map(placed.map((p) => [p.text, p]))
    const depthOf = new Map(net.work.nodes.map((n) => [n.text, n.depth]))
    const firstParent = new Map(net.work.nodes.map((n) => [n.text, n.parent]))
    const edges = net.work.edges
    const isShown = (e: api.WorkEdge) => {
      const dp = depthOf.get(e.parent) ?? 0
      const dc = depthOf.get(e.child) ?? 0
      if (dp === 0 && dc === 0) return true // 始まりの言葉どうしの線は、いつも出す
      if (lineMode === 'all') return true
      if (lineMode === 'tree') return firstParent.get(e.child) === e.parent
      return Math.abs(dp - dc) === 1
    }
    const shown = edges.map((_, i) => i).filter((i) => isShown(edges[i]))
    // 太さの段は、全部の線で数えるか、表示する線だけで数える
    const levels = new Map<number, number>()
    const basis = widthBasis === 'all' ? edges.map((_, i) => i) : shown
    const basisLevels = edgeLevels(basis.map((i) => edges[i]))
    basis.forEach((i, k) => levels.set(i, basisLevels[k]))
    const byLevel: number[][] = Array.from({ length: LEVELS }, () => [])
    for (const i of shown) {
      const a = at.get(edges[i].parent)
      const b = at.get(edges[i].child)
      if (a && b) byLevel[levels.get(i) ?? 0].push(a.x, a.y, b.x, b.y)
    }
    return byLevel
      .map((coords, level) => ({ width: edgeWidth(level), coords: Float32Array.from(coords) }))
      .filter((g) => g.coords.length > 0)
  }, [net, placed, lineMode, widthBasis])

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
    placed,
    lines,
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
