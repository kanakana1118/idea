// 画面の状態と操作（続きから → 始まり → 確かめる → 網 ⇄ 削る）。画面の部品（components/）は、ここから受け取った値を描くだけにする。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import { MOVE_MS, reducedMotion } from './motion'
import {
  MAX_EDGE,
  PANEL_W,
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

export type Screen = 'resume' | 'input' | 'confirm' | 'net' | 'cut' | 'results' | 'result'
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
  font: number
  bold: boolean
  color: 'accent' | 'text' | 'word' | 'current'
  alpha: number
}
/** 線分（星座の線・始まりの言葉への線） */
export type Segment = { x1: number; y1: number; x2: number; y2: number; width: number; alpha: number }

/** 文字の間引き方: N 個に1個（拡大率で決まる）／重ならないものだけ出す（画面の上で重なる文字を点にする） */
export type LabelMode = 'step' | 'free'
export const MAX_START = 5 // 始まりの言葉の数（バックエンドの MAX_START_WORDS と同じ）
export const LEVEL_COUNT = 5 // 意外さのつまみの段の数（バックエンドの RANDOM_RATES と同じ）
export const MAX_RESULT_WORDS = 10 // 削った後の語の上限（バックエンドの MAX_RESULT_WORDS と同じ）
export const MAX_MEMO = 1000 // メモの字数（バックエンドの MAX_MEMO と同じ）
const NOTICE_MS = 4000

type Net = { work: api.Work }
/** 開いている確認（アプリの確認の部品で出す。window.confirm は使わない） */
export type Confirm = { message: string; okLabel: string }
/** 「全部外す」の前の状態（「元に戻す」で戻す） */
type Undo = { picks: api.PickItem[]; cut: string[] }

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
  const [labelMode, setLabelMode] = useState<LabelMode>('free')
  const [picks, setPicksState] = useState<api.PickItem[]>([]) // ピック（押した順。辿った言葉と同じ）。最後が現在地（1つだけ）
  const [cut, setCutState] = useState<string[]>([]) // 削る途中の、外した語
  const [memo, setMemoState] = useState('') // 作りかけのメモ
  const [results, setResults] = useState<api.ResultSummary[] | null>(null) // 完成品の一覧（null は読み込み中）
  const [resultWork, setResultWork] = useState<api.Work | null>(null) // いま開いている完成品
  const [draft, setDraft] = useState<api.Work | null>(null) // 続きから: 一時ストック（作りかけの作業）
  const [undo, setUndo] = useState<Undo | null>(null) // 「全部外す」の「元に戻す」
  const [net, setNet] = useState<Net | null>(null)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState<Camera>(() => homeCamera([]))
  const cameraRef = useRef(camera)
  const animFrame = useRef<number | undefined>(undefined)
  const [health, setHealth] = useState<api.Health | null>(null)
  const [backendDown, setBackendDown] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const noticeTimer = useRef<number | undefined>(undefined)
  const picksRef = useRef<api.PickItem[]>([])
  const cutRef = useRef<string[]>([])
  const memoRef = useRef('')
  const screenRef = useRef<Screen>('input')
  const returnTo = useRef<Screen>('input') // 完成品の一覧の「戻る」で戻る画面
  const savedCamera = useRef<Camera | null>(null) // 完成品のページを開く前の、網のカメラ
  const workIdRef = useRef<number | null>(null)
  // 保存の順番（ピックと外した語を、1つずつ、順に送る。待っている間に変わったら、最新を1回だけ送る）
  const queued = useRef({ picks: false, cut: false, memo: false })
  const chain = useRef<Promise<void>>(Promise.resolve())

  const showNotice = useCallback((text: string) => {
    setNotice(text)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), NOTICE_MS)
  }, [])

  // 確認（初めから・全部外す・完成）。ask は答えを待ち、answerConfirm が答える。開いている間に ask が呼ばれたら、前の確認は「いいえ」で閉じる
  const [confirmState, setConfirmState] = useState<Confirm | null>(null)
  const confirmResolve = useRef<((ok: boolean) => void) | null>(null)
  const ask = useCallback(
    (message: string, okLabel: string) =>
      new Promise<boolean>((resolve) => {
        confirmResolve.current?.(false)
        confirmResolve.current = resolve
        setConfirmState({ message, okLabel })
      }),
    [],
  )
  const answerConfirm = useCallback((ok: boolean) => {
    const resolve = confirmResolve.current
    confirmResolve.current = null
    setConfirmState(null)
    resolve?.(ok)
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

  useEffect(() => {
    // 最初の読み込み: 作りかけの網（一時ストック）があれば、「続きから／初めから」を出す
    let alive = true
    api
      .getDraft()
      .then((w) => {
        if (!alive || !w) return
        setDraft(w)
        setScreen((cur) => (cur === 'input' ? 'resume' : cur))
      })
      .catch(() => undefined) // 届かないときは、そのまま入力の画面
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    workIdRef.current = net?.work.id ?? null
  }, [net])

  useEffect(() => {
    screenRef.current = screen
  }, [screen])

  /** ピックか外した語の保存を、順番待ちに入れる（送るのは、送る時点の最新の値。失敗は通知だけ） */
  const enqueue = useCallback(
    (kind: 'picks' | 'cut' | 'memo') => {
      if (queued.current[kind]) return
      queued.current[kind] = true
      chain.current = chain.current.then(async () => {
        queued.current[kind] = false
        const id = workIdRef.current
        if (id === null) return
        try {
          if (kind === 'picks') await api.putPicks(id, picksRef.current)
          else if (kind === 'cut') await api.putCut(id, cutRef.current)
          else await api.putMemo(id, memoRef.current)
        } catch (e) {
          const label = { picks: 'ピック', cut: '外した語', memo: 'メモ' }[kind]
          showNotice(`${label}を保存できませんでした: ${message(e)}`)
        }
      })
    },
    [showNotice],
  )

  /** ピックを置き換えて、保存する。外した語は、ピックに無くなったものを落とす */
  const applyPicks = useCallback(
    (next: api.PickItem[]) => {
      picksRef.current = next
      setPicksState(next)
      const picked = new Set(next.map((p) => p.word))
      const nextCut = cutRef.current.filter((w) => picked.has(w))
      cutRef.current = nextCut
      setCutState(nextCut)
      enqueue('picks')
    },
    [enqueue],
  )

  /** メモを置き換えて、保存する */
  const applyMemo = useCallback(
    (next: string) => {
      memoRef.current = next
      setMemoState(next)
      enqueue('memo')
    },
    [enqueue],
  )

  /** 外した語を置き換えて、保存する */
  const applyCut = useCallback(
    (next: string[]) => {
      cutRef.current = next
      setCutState(next)
      enqueue('cut')
    },
    [enqueue],
  )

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
      if (reducedMotion()) {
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
    (work: api.Work, walked: api.PickItem[]): Camera => {
      const pos = revealLayout(work.nodes, startPositions(work), walked)
      return fitCamera([...pos.values()], size)
    },
    [size],
  )

  /** 完成品のページを開くときのカメラ: ピックした言葉が全部入る形（左の欄を除いた所の真ん中に） */
  const fitResult = useCallback(
    (work: api.Work): Camera => {
      const seen = new Set<string>()
      const points = work.picks.filter((p) => (seen.has(p.word) ? false : (seen.add(p.word), true)))
      const cam = fitCamera(points, { w: Math.max(1, size.w - PANEL_W), h: size.h })
      return { ...cam, cx: cam.cx - PANEL_W / 2 / cam.scale }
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
      workIdRef.current = work.id
      picksRef.current = []
      cutRef.current = []
      memoRef.current = ''
      setNet({ work })
      setPicksState([])
      setCutState([])
      setMemoState('')
      setUndo(null)
      setCameraNow(fitToReveal(work, []))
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

  /** 「始まりに戻る」: 網を閉じて、「続きから／初めから」へ（作りかけはそのまま残る） */
  const restart = useCallback(() => {
    stopMove()
    if (net) setDraft({ ...net.work, picks: picksRef.current, cut: cutRef.current, memo: memoRef.current })
    setNet(null)
    setUndo(null)
    setCards([])
    setInputs([''])
    setLevel(0)
    setScreen('resume')
  }, [stopMove, net])

  /** 「続きから」: 作りかけの網を開く。現在地があれば、そこを中心にする */
  const continueDraft = useCallback(() => {
    if (!draft) return
    workIdRef.current = draft.id
    picksRef.current = draft.picks
    cutRef.current = draft.cut
    memoRef.current = draft.memo
    setNet({ work: draft })
    setPicksState(draft.picks)
    setCutState(draft.cut)
    setMemoState(draft.memo)
    setUndo(null)
    const last = draft.picks[draft.picks.length - 1]
    const pos = revealLayout(draft.nodes, startPositions(draft), draft.picks)
    const at = last ? pos.get(last.word) : undefined
    setCameraNow(at ? { cx: at.x, cy: at.y, scale: 1 } : fitToReveal(draft, []))
    setScreen('net')
  }, [draft, setCameraNow, fitToReveal])

  /** 「初めから」: 確認してから、作りかけを消して、入力へ */
  const discardDraft = useCallback(async () => {
    if (!draft || busy) return
    if (!(await ask('続きのデータは消えますが、よいですか', '消す'))) return
    setBusy(true)
    try {
      await api.deleteWork(draft.id)
      setDraft(null)
      setInputs([''])
      setCards([])
      setLevel(0)
      setScreen('input')
    } catch (e) {
      showNotice(message(e))
    } finally {
      setBusy(false)
    }
  }, [draft, busy, showNotice, ask])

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

  // ---- 描くための値 ----
  // 太さの段を「全部の線で比べる」ときの段（網が変わるときだけ数える）
  const allLevels = useMemo(() => (net ? edgeLevels(net.work.edges) : []), [net])

  /** 出ている言葉の座標（始まりの言葉・その隣・組の間の言葉・辿った言葉の隣） */
  const reveal = useMemo(() => {
    if (!net) return new Map<string, Point>()
    const nodes = net.work.nodes
    const all = revealLayout(nodes, startPositions(net.work), picks)
    // 残すのは、始まりの言葉・ピックした言葉・現在地の隣（いまの選択肢）。選ばれなかった選択肢は消す。
    // ピックが空か、始まりの言葉だけの間は、始まりの言葉それぞれの隣も、選択肢として出す
    const adj = new Map<string, string[]>()
    for (const n of nodes) {
      if (n.parent === null) continue
      adj.set(n.parent, [...(adj.get(n.parent) ?? []), n.text])
      adj.set(n.text, [...(adj.get(n.text) ?? []), n.parent])
    }
    const starts = nodes.filter((n) => n.depth === 0).map((n) => n.text)
    const keep = new Set<string>([...starts, ...picks.map((p) => p.word)])
    const now = picks.length > 0 ? picks[picks.length - 1].word : null
    for (const t of now ? (adj.get(now) ?? []) : []) keep.add(t)
    if (picks.every((p) => starts.includes(p.word))) {
      for (const s of starts) for (const t of adj.get(s) ?? []) keep.add(t)
    }
    return new Map([...all].filter(([text]) => keep.has(text)))
  }, [net, picks])
  const current = picks.length > 0 ? picks[picks.length - 1].word : null

  const view = useMemo(() => {
    const none = {
      markers: [] as Marker[],
      lines: [] as LineGroup[],
      trailLines: [] as Segment[],
      nearLines: [] as Segment[],
    }
    if (!net) return none
    const nodes = net.work.nodes
    const edges = net.work.edges
    const startSet = new Set(nodes.filter((n) => n.depth === 0).map((n) => n.text))
    const walked = new Set(picks.map((p) => p.word))

    // 描く言葉。文字の場所を取る順: 現在地 → 始まりの言葉 → ピック → ほかの出ている言葉
    const ranked: { m: Marker; rank: number }[] = []
    nodes.forEach((n, index) => {
      const p = reveal.get(n.text)
      if (!p) return
      const isStart = startSet.has(n.text)
      const isCurrent = n.text === current
      const base = { text: n.text, x: p.x, y: p.y, index, start: isStart, current: isCurrent }
      if (isCurrent) {
        ranked.push({ rank: 0, m: { ...base, font: START_FONT, bold: true, color: 'current', alpha: 1 } })
      } else if (isStart) {
        ranked.push({
          rank: 1,
          m: { ...base, font: START_FONT, bold: true, color: walked.has(n.text) ? 'accent' : 'text', alpha: 1 },
        })
      } else if (walked.has(n.text)) {
        ranked.push({ rank: 2, m: { ...base, font: WORD_FONT, bold: false, color: 'accent', alpha: 1 } })
      } else {
        ranked.push({ rank: 3, m: { ...base, font: WORD_FONT, bold: false, color: 'word', alpha: 1 } })
      }
    })
    ranked.sort((a, b) => a.rank - b.rank || a.m.index - b.m.index)
    const markers = ranked.map((r) => r.m)

    // 網の線: 両端が出ている木の線だけ。太さの段は、全部の線で数える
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
      return firstParent.get(e.child) === e.parent // 木の線だけ
    }
    const shown = edges.map((_, i) => i).filter((i) => isShown(edges[i]))
    const groups = new Map<number, number[]>()
    shown.forEach((i) => {
      const e = edges[i]
      const a = reveal.get(e.parent)
      const b = reveal.get(e.child)
      if (!a || !b) return
      const level = allLevels[i]
      const list = groups.get(level)
      if (list) list.push(a.x, a.y, b.x, b.y)
      else groups.set(level, [a.x, a.y, b.x, b.y])
    })
    const lines = [...groups.entries()]
      .sort((a, b) => a[0] - b[0]) // 太い線を上に
      .map(([level, coords]) => ({ width: edgeWidth(level), alpha: 1, coords: Float32Array.from(coords) }))

    // 星座の線: ピックの順に、となりどうしをつなぐ（保存した座標で。同じ言葉どうしは引かない）
    const trailLines: Segment[] = []
    for (let i = 1; i < picks.length; i++) {
      const a = picks[i - 1]
      const b = picks[i]
      if (a.word === b.word) continue
      trailLines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width: 3, alpha: 0.9 })
    }
    // 始まりの言葉への線: 出ている言葉が、始まりの言葉と一定以上に近いとき、その始まりの言葉へ（戻りやすくする）
    const nearLines: Segment[] = []
    for (const n of nodes) {
      const p = reveal.get(n.text)
      if (!p) continue
      for (const near of n.near_starts) {
        const q = reveal.get(near.start)
        if (q) nearLines.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: 1.5, alpha: 0.4 })
      }
    }
    return { markers, lines, trailLines, nearLines }
  }, [net, reveal, picks, current, allLevels])

  const showAll = useCallback(() => {
    if (screen === 'result') {
      if (resultWork) moveCameraTo(fitResult(resultWork))
    } else if (net) {
      moveCameraTo(fitCamera([...reveal.values()], size))
    }
  }, [screen, resultWork, fitResult, net, reveal, size, moveCameraTo])

  /** 言葉を押して、ピックにする（ピックの最後に足す。ピック済みの言葉も、始まりの言葉も足す）。カメラがそこへ寄る */
  const pickWord = useCallback(
    (text: string) => {
      if (screenRef.current !== 'net') return // 完成品のページは、読むだけ
      const p = reveal.get(text)
      if (!p) return
      if (picksRef.current[picksRef.current.length - 1]?.word === text) return // 現在地は、何もしない
      applyPicks([...picksRef.current, { word: text, x: p.x, y: p.y }])
      setUndo(null)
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
    [net, reveal, applyPicks, moveCameraTo, showNotice],
  )

  /** ピックの一覧の ×: その1回分のピックだけ外す（前後がつながる。カメラは動かさない） */
  const removePick = useCallback(
    (index: number) => {
      applyPicks(picksRef.current.filter((_, i) => i !== index))
      setUndo(null)
    },
    [applyPicks],
  )

  /** 「全部外す」: 確認してから、全部外す（「元に戻す」を出す） */
  const clearPicks = useCallback(async () => {
    if (picksRef.current.length === 0) return
    if (!(await ask('ピックを全部外しますか', '外す'))) return
    const before = { picks: picksRef.current, cut: cutRef.current }
    applyPicks([])
    setUndo(before)
  }, [applyPicks, ask])

  /** 「元に戻す」: 全部外す前のピックと外した語に戻す */
  const undoClear = useCallback(() => {
    if (!undo) return
    applyPicks(undo.picks)
    applyCut(undo.cut)
    setUndo(null)
  }, [undo, applyPicks, applyCut])

  // ---- 削る ----
  /** 削る対象: ピックの言葉を、同じ言葉は1つにして、最初にピックした順に並べたもの */
  const cutTargets = useMemo(() => {
    const seen = new Set<string>()
    return picks.filter((p) => (seen.has(p.word) ? false : (seen.add(p.word), true)))
  }, [picks])
  const remaining = cutTargets.filter((p) => !cut.includes(p.word)).length

  /** 削る画面に入ったときの、残っている語数（外した語は数えない）。純化の色が、白から黄へ移る幅の元（stage.ts の refineMix） */
  const [cutTotal, setCutTotal] = useState(0)
  const goCut = useCallback(() => {
    if (picksRef.current.length === 0) return
    setUndo(null)
    setCutTotal(new Set(picksRef.current.map((p) => p.word).filter((w) => !cutRef.current.includes(w))).size)
    setScreen('cut')
  }, [])
  const backToNet = useCallback(() => setScreen('net'), [])
  /** 削る画面で言葉を押す: 外す ⇄ 戻す */
  const toggleCut = useCallback(
    (word: string) => {
      const now = cutRef.current
      applyCut(now.includes(word) ? now.filter((w) => w !== word) : [...now, word])
    },
    [applyCut],
  )

  // ---- 完成 ----
  /** 完成品のページの星座: ピックした言葉を全部（同じ言葉は最初のピックの座標）・ピックの順の線。外した語もそのまま描く */
  const resultView = useMemo(() => {
    if (!resultWork) return null
    const starts = new Set(resultWork.start_words)
    const seen = new Set<string>()
    const list: Marker[] = []
    for (const p of resultWork.picks) {
      if (seen.has(p.word)) continue
      seen.add(p.word)
      const isStart = starts.has(p.word)
      list.push({
        text: p.word, x: p.x, y: p.y, index: list.length, start: isStart, current: false,
        font: isStart ? START_FONT : WORD_FONT, bold: isStart, color: 'accent', alpha: 1,
      })
    }
    const markers = [...list.filter((m) => m.start), ...list.filter((m) => !m.start)] // 始まりの言葉を先に（文字の場所を取る順）
    const trailLines: Segment[] = []
    for (let i = 1; i < resultWork.picks.length; i++) {
      const a = resultWork.picks[i - 1]
      const b = resultWork.picks[i]
      if (a.word === b.word) continue
      trailLines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width: 3, alpha: 0.9 })
    }
    return { markers, trailLines }
  }, [resultWork])

  /** 完成品の一覧を読み直して、一覧の画面にする */
  const showResults = useCallback(() => {
    setResults(null)
    setScreen('results')
    api
      .getResults()
      .then(setResults)
      .catch((e) => {
        setResults([])
        showNotice(message(e))
      })
  }, [showNotice])

  /** 「完成品」: 一覧を開く（開く前の画面を覚えておく。網と削るの状態はそのまま） */
  const openResults = useCallback(() => {
    const cur = screenRef.current
    if (cur !== 'results' && cur !== 'result') returnTo.current = cur
    showResults()
  }, [showResults])

  /** 一覧の「戻る」: 一覧を開く前の画面へ */
  const closeResults = useCallback(() => {
    const to = returnTo.current
    setScreen((to === 'net' || to === 'cut') && !net ? 'input' : to)
  }, [net])

  /** 完成品のページに入る（開く前の網のカメラは覚えておく） */
  const showResult = useCallback(
    (work: api.Work) => {
      savedCamera.current = cameraRef.current
      setResultWork(work)
      setCameraNow(fitResult(work))
      setScreen('result')
    },
    [fitResult, setCameraNow],
  )

  /** 一覧の1件を押す: その完成品のページを開く */
  const openResult = useCallback(
    async (workId: number) => {
      if (busy) return
      setBusy(true)
      try {
        showResult(await api.getWork(workId))
      } catch (e) {
        showNotice(message(e))
      } finally {
        setBusy(false)
      }
    },
    [busy, showResult, showNotice],
  )

  /** 完成品のページの「一覧へ」: 網のカメラを戻して、一覧へ */
  const backToResults = useCallback(() => {
    if (savedCamera.current) setCameraNow(savedCamera.current)
    savedCamera.current = null
    showResults()
  }, [setCameraNow, showResults])

  /** 削る画面の「完成」: 確認してから、保存の順番待ちが終わるのを待って、完成品にする */
  const completeCurrent = useCallback(async () => {
    if (!net || busy) return
    if (remaining < 1 || remaining > MAX_RESULT_WORDS) return
    if (!(await ask('完成にすると、この作業はもう変えられません。よいですか', '完成にする'))) return
    setBusy(true)
    try {
      await chain.current // ピック・外した語・メモの保存が、全部終わってから
      const work = await api.completeWork(net.work.id)
      // 作りかけは片付ける
      workIdRef.current = null
      picksRef.current = []
      cutRef.current = []
      memoRef.current = ''
      setNet(null)
      setDraft(null)
      setPicksState([])
      setCutState([])
      setMemoState('')
      setUndo(null)
      setInputs([''])
      setCards([])
      setLevel(0)
      returnTo.current = 'input'
      showResult(work)
    } catch (e) {
      showNotice(message(e))
    } finally {
      setBusy(false)
    }
  }, [net, busy, remaining, showResult, showNotice, ask])

  const onResult = screen === 'result' && resultView !== null

  return {
    screen,
    draft,
    continueDraft,
    discardDraft,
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
    markers: onResult ? resultView.markers : view.markers,
    lines: onResult ? [] : view.lines,
    trailLines: onResult ? resultView.trailLines : view.trailLines,
    nearLines: onResult ? [] : view.nearLines,
    current,
    picks,
    pickWord,
    removePick,
    clearPicks,
    undo,
    undoClear,
    cut,
    cutTargets,
    remaining,
    cutTotal,
    goCut,
    backToNet,
    toggleCut,
    memo,
    setMemo: applyMemo,
    completeCurrent,
    results,
    openResults,
    closeResults,
    openResult,
    resultWork,
    backToResults,
    camera,
    labelMode,
    setLabelMode,
    pan,
    zoom,
    showAll,
    showText,
    health,
    backendDown,
    notice,
    confirm: confirmState,
    answerConfirm,
  }
}
