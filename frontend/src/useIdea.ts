// 画面の状態と操作（始まり → 確かめる → 網）。画面の部品（components/）は、ここから受け取った値を描くだけにする。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import {
  edgeLevels,
  edgeWidth,
  fitCamera,
  textCamera,
  homeCamera,
  panBy,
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
export type Line = { key: string; x1: number; y1: number; x2: number; y2: number; width: number }

export const MAX_START = 5 // 始まりの言葉の数（バックエンドの MAX_START_WORDS と同じ）
export const LEVEL_COUNT = 5 // 意外さのつまみの段の数（バックエンドの RANDOM_RATES と同じ）
const NOTICE_MS = 4000

type Net = { work: api.Work; placed: PlacedNode[] }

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
  const [net, setNet] = useState<Net | null>(null)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState<Camera>(() => homeCamera([]))
  const [animating, setAnimating] = useState(false) // ボタンで動かすときだけ、カメラをなめらかに動かす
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
      const placed = placeNet(work)
      setNet({ work, placed })
      setAnimating(false)
      setCamera(homeCamera(placed.filter((p) => p.start)))
      setScreen('net')
      if (work.notice) showNotice(work.notice)
      void refreshHealth()
    } catch (e) {
      showNotice(message(e))
      void refreshHealth()
    } finally {
      setBusy(false)
    }
  }, [cards, level, busy, showNotice, refreshHealth])

  /** 「始まりに戻る」: 中身を空にして、入力へ */
  const restart = useCallback(() => {
    setNet(null)
    setCards([])
    setInputs([''])
    setLevel(0)
    setScreen('input')
  }, [])

  // ---- 網のカメラ（ドラッグ・ホイール・指は、なめらかに動かさない。ボタンだけ動かす） ----
  const pan = useCallback((dx: number, dy: number) => {
    setAnimating(false)
    setCamera((c) => panBy(c, dx, dy))
  }, [])

  const zoom = useCallback(
    (factor: number, at?: Point, animate = false) => {
      setAnimating(animate)
      setCamera((c) => zoomAt(c, factor, at ?? { x: size.w / 2, y: size.h / 2 }, size))
    },
    [size],
  )

  const showAll = useCallback(() => {
    if (!net) return
    setAnimating(true)
    setCamera(fitCamera(net.placed, size))
  }, [net, size])

  const showText = useCallback(() => {
    setAnimating(true)
    setCamera((c) => textCamera(c))
  }, [])

  // ---- 描くための値 ----
  const lines: Line[] = useMemo(() => {
    if (!net) return []
    const at = new Map(net.placed.map((p) => [p.text, p]))
    const levels = edgeLevels(net.work.edges)
    return net.work.edges
      .map((e, i) => ({ e, level: levels[i] }))
      .sort((a, b) => a.level - b.level) // 太い線を上に重ねる
      .flatMap(({ e, level }) => {
        const a = at.get(e.parent)
        const b = at.get(e.child)
        if (!a || !b) return []
        return [
          {
            key: `${e.parent}>${e.child}`,
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            width: edgeWidth(level),
          },
        ]
      })
  }, [net])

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
    placed: net?.placed ?? [],
    lines,
    camera,
    animating,
    pan,
    zoom,
    showAll,
    showText,
    health,
    backendDown,
    notice,
  }
}
