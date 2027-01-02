// 画面の状態と操作（続きから → 準備 → 網 ⇄ 削る）。画面の部品（components/）は、ここから受け取った値を描くだけにする。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import { EASE, MOVE_MS, reducedMotion } from './motion'
import {
  NORTH,
  cameraAt,
  dollyFirst,
  lerpFirst,
  lookAround,
  overheadCamera,
  startCamera,
  wrapAngle,
  type FirstCamera,
  type FirstLook,
} from './first'
import { fxTargets } from './firstFx'
import { senseTargets, type SenseTarget } from './senseFx'
import { drawBottles, keptItems, type Bottle, type VialItem } from './vial'
import type { Tuning } from './tuning'
import {
  PANEL_W,
  THIRD_FAN,
  blendLayouts,
  edgeLevels,
  fitCamera,
  grownSegment,
  netScene,
  textCamera,
  homeCamera,
  connectedWords,
  panBy,
  revealLayout,
  startPositions,
  visibleWords,
  zoomAt,
  type Camera,
  type Fan,
  type NetScene,
  type Point,
  type Segment,
  type Size,
} from './layout'

export type { Size } from './layout'

export type Screen = 'resume' | 'prep' | 'net' | 'cut' | 'results' | 'result'
/** 探索の網の見方: 一人称（奥行きのあるカメラ）／三人称（真上から見る）。DB には保存しない */
export type ViewMode = 'first' | 'third'
const FIRST_DOLLY_MIN = 0.4 // 寄る・引くの範囲（tuning の dist の倍率）
const FIRST_DOLLY_MAX = 3
const TURN_STEP = (15 * Math.PI) / 180 // ←→ キーで見回す1回の角度
/** 作った直後の完成品（022）。shown は棚に瓶の絵が出たか、fresh は置くときの揺れがまだか（1回だけ） */
export type Made = { id: number; shown: boolean; fresh: boolean }
/** 完成品のページの見せ方: 星座（削る直前の形）／当時の網 */
export type ResultMode = 'stars' | 'net'
export type { LabelMode, LineGroup, Marker, Segment } from './layout'
export const MAX_START = 5 // 始まりの言葉の数（バックエンドの MAX_START_WORDS と同じ）
export const LEVEL_COUNT = 5 // 意外さのつまみの段の数（バックエンドの RANDOM_RATES と同じ）
export const MAX_RESULT_WORDS = 10 // 削った後の語の上限（バックエンドの MAX_RESULT_WORDS と同じ）
export const MAX_MEMO = 1000 // メモの字数（バックエンドの MAX_MEMO と同じ）
const NOTICE_MS = 4000

type Net = { work: api.Work }
/** 開いている確認（アプリの確認の部品で出す。window.confirm は使わない） */
export type Confirm = { message: string; okLabel: string }
/** 瓶を選ぶ窓（完成の確認と1つにまとめる）。items は残した語（選んだ順）、options は、開くたびに引く3種類 */
export type BottleChoice = { items: VialItem[]; options: Bottle[] }
/** 密閉の演出（フラスコから瓶へ注ぐ）。work は完成した作業、items と bottle は小瓶の絵の元 */
export type Seal = { work: api.Work; items: VialItem[]; bottle: Bottle }
/** 「全部外す」の前の状態（「元に戻す」で戻す） */
type Undo = { picks: api.PickItem[]; cut: string[] }
/** フラスコに入る演出（生成・続きから）。words は始まりの言葉（粒になる）、work は網（できたら入る。続きからは初めから）。work が null の間は、網を作っている */
export type Entry = { words: string[]; work: api.Work | null; mode: 'generate' | 'continue' }
/** 演出を出す語（現在地とつながっている語）。x, y はその語の位置（世界の座標。次の語へ進んだあとも、出ている演出が置き場所を忘れないように持つ） */
export type FxTarget = { word: string; category: string; x: number; y: number }
/**
 * 現在地ごとの、カテゴリの演出と五感の動きの流れ。word はその現在地、targets はカテゴリの演出を出す語、senses は五感の動きを出す語。
 * start は到着した時刻（performance.now）、yaw は到着したときのカメラの向き、seed は並びの乱数の種。
 * stopAt は、次の語へ進み始めた時刻（あとは新しく出さず、出ているものだけ最後まで出す）。前の流れが1つだけ、新しい流れと一緒に残る
 */
export type FxRun = { id: number; word: string; targets: FxTarget[]; senses: SenseTarget[]; seed: string; start: number; yaw: number; stopAt?: number }
/** ピックで伸びている途中の線（辿った線の最後の1本）と、伸び始めた時刻（performance.now） */
export type Grow = { seg: Segment; start: number }

const NO_RUNS: FxRun[] = []
const NO_SCENE: NetScene = { markers: [], lines: [], roads: [], trailLines: [], nearLines: [] }

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** 空でない言葉を、同じものは1つにして並べる */
export function typedWords(inputs: string[]): string[] {
  return [...new Set(inputs.map((v) => v.trim()).filter(Boolean))]
}

/** 調整できる数（tuning）から、よく使う値を取り出す */
function useTuned(tuning: Tuning) {
  const { startFont, wordFont, wordSpacing, labelMode } = tuning.text
  const { length: lineLength, widthMethod, widthMin, widthMax } = tuning.line
  const { minScale, maxScale } = tuning.camera
  const { chroma } = tuning.attr
  const range = useMemo(() => ({ min: minScale, max: maxScale }), [minScale, maxScale])
  return { startFont, wordFont, wordSpacing, labelMode, lineLength, widthMethod, widthMin, widthMax, range, chroma }
}

export function useIdea(size: Size, tuning: Tuning) {
  const { startFont, wordFont, wordSpacing, labelMode, lineLength, widthMethod, widthMin, widthMax, range, chroma } = useTuned(tuning)
  const [screen, setScreen] = useState<Screen>('prep')
  const [inputs, setInputs] = useState<string[]>([''])
  const [homeIndex, setHomeIndex] = useState(0) // 歩き始める言葉（現在地にする始まりの言葉）の入力欄の番号
  const [candidates, setCandidates] = useState<string[] | null>(null) // 始まりの言葉の候補（ランダム5語）。null は取ってくる途中
  const [candidatesFailed, setCandidatesFailed] = useState(false)
  const [level, setLevel] = useState(0)
  const [filter, setFilter] = useState<api.WordFilter>(api.EMPTY_FILTER) // 準備画面の絞り込み
  const [counted, setCounted] = useState<{ filter: api.WordFilter; count: number; total: number } | null>(null) // 最後に数えた結果（どの条件の数か）
  const filterCount = counted && counted.filter === filter ? counted : null // 残る語数（null は数えている途中・数え損ね）
  const [picks, setPicksState] = useState<api.PickItem[]>([]) // ピック（押した順。辿った言葉と同じ）。最後が現在地（1つだけ）
  const [cut, setCutState] = useState<string[]>([]) // 削る途中の、外した語
  const [memo, setMemoState] = useState('') // 作りかけのメモ
  const [results, setResults] = useState<api.ResultSummary[] | null>(null) // 完成品の一覧（null は読み込み中）
  const [resultWork, setResultWork] = useState<api.Work | null>(null) // いま開いている完成品
  const [resultMode, setResultModeState] = useState<ResultMode>('stars') // 完成品のページの見せ方
  const [made, setMade] = useState<Made | null>(null) // 作った直後の完成品（準備へ移るときに忘れる）
  const [draft, setDraft] = useState<api.Work | null>(null) // 続きから: 一時ストック（作りかけの作業）
  const [undo, setUndo] = useState<Undo | null>(null) // 「全部外す」の「元に戻す」
  const [grow, setGrow] = useState<Grow | null>(null) // ピックで伸びている途中の線
  const [fxRuns, setFxRuns] = useState<FxRun[]>([]) // 一人称のカテゴリの演出と五感の動きの流れ（新しいものが後ろ）
  const [entry, setEntry] = useState<Entry | null>(null) // フラスコに入る演出
  const [net, setNet] = useState<Net | null>(null)
  const netRef = useRef<Net | null>(null) // 最新の網（描き直しを待たずに読みたい、到着の演出の処理が使う）
  /** 網を置き換える（state と ref の両方） */
  const setNetBoth = useCallback((n: Net | null) => {
    netRef.current = n
    setNet(n)
  }, [])
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState<Camera>(() => homeCamera([]))
  const cameraRef = useRef(camera)
  const animFrame = useRef<number | undefined>(undefined)
  // 一人称（017）: 見方・カメラ。カメラは、動かす途中でも最新の値を ref に持つ
  const first = tuning.first
  const [viewMode, setViewModeState] = useState<ViewMode>('first') // 網を開いたら一人称
  const viewModeRef = useRef<ViewMode>('first')
  // 一人称の枝の扇（狭い）。三人称・完成品・棚の絵は、省いた扇（THIRD_FAN）のまま
  const firstFan = useMemo((): Fan => ({ perChild: (first.fanPerChild * Math.PI) / 180, half: (first.fanHalf * Math.PI) / 180, around: false }), [first.fanPerChild, first.fanHalf])
  // 切り替えの途中の扇の割合（0＝三人称の並べ方・1＝一人称の並べ方）。動いている途中でも最新の値を ref に持つ
  const [fanMix, setFanMixState] = useState(1)
  const fanMixRef = useRef(1)
  const fanFrame = useRef<number | undefined>(undefined)
  const [firstCam, setFirstCamState] = useState<FirstCamera>({ ax: 0, ay: 0, yaw: NORTH, pitch: (first.pitch * Math.PI) / 180, dist: first.dist, lead: first.lead })
  const firstCamRef = useRef(firstCam)
  const firstFrame = useRef<number | undefined>(undefined) // 一人称のカメラを動かしている途中の requestAnimationFrame
  const firstGoal = useRef<FirstCamera | null>(null) // 動かしている途中の、行き先
  const firstStop = useRef<(() => void) | null>(null) // 動かしている途中で止められたときに呼ぶもの（moveFirstTo の onStop）
  const fxToken = useRef(0) // 演出の「到着」の世代。進み始めたり網を替えたりすると上げて、前の到着の待ち合わせを無かったことにする
  const fxId = useRef(0)
  const expanding = useRef(new Map<string, Promise<api.Work | null>>()) // 広げている途中の語（expandWork が返るまで）
  const [health, setHealth] = useState<api.Health | null>(null)
  const [backendDown, setBackendDown] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const noticeTimer = useRef<number | undefined>(undefined)
  const picksRef = useRef<api.PickItem[]>([])
  const cutRef = useRef<string[]>([])
  const memoRef = useRef('')
  const screenRef = useRef<Screen>('prep')
  const returnTo = useRef<Screen>('prep') // 完成品の一覧の「戻る」で戻る画面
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

  // 瓶を選ぶ窓（完成）。chooseBottle は選んだ瓶（やめるときは null）を待ち、answerBottle が答える
  const [bottleChoice, setBottleChoice] = useState<BottleChoice | null>(null)
  const bottleResolve = useRef<((bottle: Bottle | null) => void) | null>(null)
  const chooseBottle = useCallback(
    (items: VialItem[]) =>
      new Promise<Bottle | null>((resolve) => {
        bottleResolve.current?.(null)
        bottleResolve.current = resolve
        setBottleChoice({ items, options: drawBottles(Math.random) })
      }),
    [],
  )
  const answerBottle = useCallback((bottle: Bottle | null) => {
    const resolve = bottleResolve.current
    bottleResolve.current = null
    setBottleChoice(null)
    resolve?.(bottle)
  }, [])
  const [seal, setSeal] = useState<Seal | null>(null)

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
        setScreen((cur) => (cur === 'prep' ? 'resume' : cur))
      })
      .catch(() => undefined) // 届かないときは、そのまま準備の画面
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
      setGrow(null) // 伸ばすのは、pickWord が、このあとで決める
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
        const e = EASE.emphasized(t)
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

  // ---- 一人称のカメラ ----
  const firstLook = useMemo((): FirstLook => ({ fov: first.fov, pitch: first.pitch, dist: first.dist, lead: first.lead }), [first.fov, first.pitch, first.dist, first.lead])

  const stopFirstMove = useCallback(() => {
    const moving = firstFrame.current !== undefined
    if (firstFrame.current !== undefined) cancelAnimationFrame(firstFrame.current)
    firstFrame.current = undefined
    firstGoal.current = null
    const onStop = firstStop.current
    firstStop.current = null
    if (moving) onStop?.() // 動きの途中で止められた（見回し・次の動き）
  }, [])

  const setViewMode = useCallback((mode: ViewMode) => {
    viewModeRef.current = mode
    setViewModeState(mode)
  }, [])

  /** 扇の割合をすぐ決める（動かしている途中なら止める） */
  const setFanNow = useCallback((v: number) => {
    if (fanFrame.current !== undefined) cancelAnimationFrame(fanFrame.current)
    fanFrame.current = undefined
    fanMixRef.current = v
    setFanMixState(v)
  }, [])

  /** 扇の割合を、ms かけて to へ動かす（M3 の emphasized。動きを減らす設定のときと ms が 0 のときは、すぐ） */
  const animateFan = useCallback(
    (to: number, ms: number) => {
      if (reducedMotion() || ms <= 0) {
        setFanNow(to)
        return
      }
      if (fanFrame.current !== undefined) cancelAnimationFrame(fanFrame.current)
      const from = fanMixRef.current
      const started = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - started) / ms)
        const v = from + (to - from) * EASE.emphasized(t)
        fanMixRef.current = v
        setFanMixState(v)
        fanFrame.current = t < 1 ? requestAnimationFrame(step) : undefined
      }
      fanFrame.current = requestAnimationFrame(step)
    },
    [setFanNow],
  )

  useEffect(
    () => () => {
      if (fanFrame.current !== undefined) cancelAnimationFrame(fanFrame.current)
    },
    [],
  )

  /** 一人称のカメラをすぐ動かす（動いている途中なら止める） */
  const setFirstCamNow = useCallback(
    (c: FirstCamera) => {
      stopFirstMove()
      firstCamRef.current = c
      setFirstCamState(c)
    },
    [stopFirstMove],
  )

  /** 一人称のカメラを、ms かけて動かす（M3 の emphasized。動きを減らす設定のときと ms が 0 のときは、すぐ）。終わったら done を呼ぶ。途中で止められたら onStop を呼ぶ */
  const moveFirstTo = useCallback(
    (to: FirstCamera, ms: number, done?: () => void, onStop?: () => void) => {
      stopFirstMove()
      if (reducedMotion() || ms <= 0) {
        setFirstCamNow(to)
        done?.()
        return
      }
      const from = firstCamRef.current
      const started = performance.now()
      firstGoal.current = to
      firstStop.current = onStop ?? null
      const step = (now: number) => {
        const t = Math.min(1, (now - started) / ms)
        const c = lerpFirst(from, to, EASE.emphasized(t))
        firstCamRef.current = c
        setFirstCamState(c)
        if (t < 1) {
          firstFrame.current = requestAnimationFrame(step)
        } else {
          firstFrame.current = undefined
          firstGoal.current = null
          firstStop.current = null
          done?.()
        }
      }
      firstFrame.current = requestAnimationFrame(step)
    },
    [stopFirstMove, setFirstCamNow],
  )

  useEffect(() => stopFirstMove, [stopFirstMove])

  /** 今の行き先（動かしている途中ならその行き先、止まっていれば今のカメラ）。ボタン・キーの動きを重ねるときの元 */
  const firstBase = useCallback((): FirstCamera => firstGoal.current ?? firstCamRef.current, [])

  // ---- 一人称のカテゴリの演出と五感の動きの流れ ----
  /** 今の現在地の流れを「出ているものだけ最後まで」にする（次の語へ進み始めた・現在地が変わった）。世代も上げる */
  const stopFx = useCallback(() => {
    fxToken.current++
    const now = performance.now()
    setFxRuns((cur) => (cur.some((r) => r.stopAt === undefined) ? cur.map((r) => (r.stopAt === undefined ? { ...r, stopAt: now } : r)) : cur))
  }, [])

  /** 演出を全部止める（網を替える・三人称へ切り替える・始まりに戻る） */
  const clearFx = useCallback(() => {
    fxToken.current++
    setFxRuns([])
  }, [])

  /** 現在地（ピックの最後）に着いた: つながっている候補の語（カテゴリか五感のあるもの）で、演出の流れを始める。動きを減らす設定・一人称でないとき・そういう語が無いときは、何もしない */
  const startFx = useCallback(
    (work: api.Work, walked: api.PickItem[]) => {
      const last = walked[walked.length - 1]
      if (!last || reducedMotion() || viewModeRef.current !== 'first') return
      const reveal = visibleWords(work.nodes, startPositions(work), walked, lineLength, false, firstFan) // 演出は一人称だけ。狭い扇の並べ方で
      const categoryOf = new Map(work.nodes.map((n) => [n.text, n.attrs?.category]))
      // 出すのは候補の語だけ（ピックした語は除く。来た道の前の語にも出さない）
      const connected = connectedWords(work.nodes, work.edges, reveal, last.word, lineLength)
      const targets: FxTarget[] = fxTargets(connected, walked, categoryOf, reveal)
      const senses = senseTargets(connected, walked, new Map(work.nodes.map((n) => [n.text, n.attrs?.senses])))
      if (targets.length === 0 && senses.length === 0) return
      const start = performance.now()
      const run: FxRun = { id: ++fxId.current, word: last.word, targets, senses, seed: Math.random().toString(36).slice(2), start, yaw: firstCamRef.current.yaw }
      // 出ている前の流れは、最後のものだけ残して「終わりまで」にする（残すのは、新しい流れと合わせて2つまで）
      setFxRuns((cur) => [...cur.map((r) => (r.stopAt === undefined ? { ...r, stopAt: start } : r)).slice(-1), run])
    },
    [lineLength, firstFan],
  )

  /**
   * 到着（現在地へのカメラの動きが終わった・動かずに現在地が変わった）。tk は、到着を待ち始めたときの世代（その間に進み始めたら、何もしない）。
   * 現在地の語がまだ広げている途中なら、網が返る（失敗する）のを待ってから始める
   */
  const arrive = useCallback(
    (tk: number) => {
      if (tk !== fxToken.current) return
      const walked = picksRef.current
      const word = walked[walked.length - 1]?.word
      const work = netRef.current?.work
      if (!word || !work) return
      const go = (w: api.Work) => {
        if (tk === fxToken.current) startFx(w, picksRef.current)
      }
      const wait = expanding.current.get(word)
      if (wait) void wait.then((grown) => go(grown ?? netRef.current?.work ?? work))
      else go(work)
    },
    [startFx],
  )

  /** 今の世代で、カメラの動きの終わり（止められたときも）に到着するための、done と onStop に渡す関数 */
  const arrivalOf = useCallback(() => {
    const tk = fxToken.current
    return () => arrive(tk)
  }, [arrive])

  /** 網を開いたときの、一人称のカメラ（現在地があればそこ、無ければ始まりの言葉たちの真ん中） */
  const firstPose = useCallback(
    (work: api.Work, walked: api.PickItem[]): FirstCamera =>
      walked.length > 0 ? cameraAt(walked, firstLook) : startCamera(startPositions(work), size, firstLook, lineLength),
    [firstLook, size, lineLength],
  )

  /** 一人称で網を開く（見方を一人称にして、カメラを置く。真上から降りる動きは、あとで足す） */
  const openFirst = useCallback(
    (work: api.Work, walked: api.PickItem[]) => {
      setViewMode('first')
      setFanNow(1) // 網は、いつも一人称（狭い扇）で開く
      setFirstCamNow(firstPose(work, walked))
    },
    [setViewMode, setFanNow, setFirstCamNow, firstPose],
  )

  /** 網を開いたあとの、真上から一人称へ降りる動き（三人称 → 一人称の切り替えと同じ。三人称のカメラ＝網を開くときに置いたカメラ）。続きからは、現在地へ降りる */
  const dive = useCallback(
    (work: api.Work, walked: api.PickItem[]) => {
      setFirstCamNow(overheadCamera(cameraRef.current, size, first.fov))
      const arrived = arrivalOf() // 降り終わったら、現在地の演出を始める
      moveFirstTo(firstPose(work, walked), first.switchMs, arrived, arrived)
    },
    [setFirstCamNow, moveFirstTo, firstPose, size, first.fov, first.switchMs, arrivalOf],
  )

  // デバッグ画面で、見下ろす角度・距離・先を変えたら、今の一人称のカメラにも当てる（その場で効く）
  const lastLook = useRef(firstLook)
  useEffect(() => {
    const prev = lastLook.current
    lastLook.current = firstLook
    if (prev.pitch === firstLook.pitch && prev.dist === firstLook.dist && prev.lead === firstLook.lead) return
    const cur = firstCamRef.current
    setFirstCamNow({ ...cur, pitch: (firstLook.pitch * Math.PI) / 180, dist: firstLook.dist, lead: firstLook.lead })
  }, [firstLook, setFirstCamNow])

  /** 出ている言葉が全部入るカメラ（拡大率は 1 まで） */
  const fitToReveal = useCallback(
    (work: api.Work, walked: api.PickItem[]): Camera => {
      const pos = revealLayout(work.nodes, startPositions(work), walked, lineLength)
      return fitCamera([...pos.values()], size, undefined, range)
    },
    [size, lineLength, range],
  )

  /** 完成品のページのカメラ: 点が全部入る形（左の欄を除いた所の真ん中に） */
  const fitPanel = useCallback(
    (points: Point[]): Camera => {
      const cam = fitCamera(points, { w: Math.max(1, size.w - PANEL_W), h: size.h }, undefined, range)
      return { ...cam, cx: cam.cx - PANEL_W / 2 / cam.scale }
    },
    [size, range],
  )

  /** 完成品のページを開くときのカメラ: ピックした言葉が全部入る形 */
  const fitResult = useCallback(
    (work: api.Work): Camera => {
      const seen = new Set<string>()
      return fitPanel(work.picks.filter((p) => (seen.has(p.word) ? false : (seen.add(p.word), true))))
    },
    [fitPanel],
  )

  // ---- お気に入り（新しい順。全体で1つ。足す・外すは、先に画面を変えて送り、失敗したら戻す） ----
  const [favorites, setFavorites] = useState<string[]>([])
  const favoritesRef = useRef<string[]>([])
  const favoriteSet = useMemo(() => new Set(favorites), [favorites])
  const applyFavorites = useCallback((next: string[]) => {
    favoritesRef.current = next
    setFavorites(next)
  }, [])

  useEffect(() => {
    // 最初の読み込み: お気に入りを取ってくる（届かなくても、画面は止めない）
    let alive = true
    api
      .getFavorites()
      .then((list) => alive && applyFavorites(list.map((f) => f.word)))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [applyFavorites])

  /** お気に入りに足す ⇄ 外す（確認なし） */
  const toggleFavorite = useCallback(
    (word: string) => {
      const before = favoritesRef.current
      const on = before.includes(word)
      applyFavorites(on ? before.filter((w) => w !== word) : [word, ...before])
      ;(on ? api.removeFavorite(word) : api.addFavorite(word)).catch((e) => {
        applyFavorites(before)
        showNotice(`お気に入りを${on ? '外' : '足'}せませんでした: ${message(e)}`)
      })
    },
    [applyFavorites, showNotice],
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
    (i: number) => {
      if (inputs.length <= 1) return
      setInputs(inputs.filter((_, k) => k !== i))
      // 歩き始める欄の番号を合わせる（前の欄を消したら1つ前へ。選んでいる欄を消したら欄 1 へ）
      setHomeIndex((h) => (i === h ? 0 : i < h ? h - 1 : h))
    },
    [inputs],
  )
  const setHome = useCallback((i: number) => setHomeIndex(i), [])
  /** 歩き始める欄に、言葉が入っているか（空の間は生成できない） */
  const homeReady = (inputs[homeIndex] ?? '').trim() !== ''

  // ---- 絞り込み ----
  // 準備の画面で条件が変わったら、少し待って、残る語数を数え直す（古い答えは捨てる）
  useEffect(() => {
    if (screen !== 'prep') return
    let alive = true
    const timer = window.setTimeout(() => {
      api
        .countWords(filter)
        .then((c) => alive && setCounted({ filter, ...c }))
        .catch(() => {})
    }, 250)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [screen, filter])

  /** 絞り込みのチップを、押すたびに入れる・外す */
  const toggleFilter = useCallback((key: keyof api.WordFilter, value: string) => {
    setFilter((f) => ({ ...f, [key]: f[key].includes(value) ? f[key].filter((v) => v !== value) : [...f[key], value] }))
  }, [])
  const clearFilter = useCallback(() => setFilter(api.EMPTY_FILTER), [])

  // ---- 候補 ----
  // 準備の画面になって、候補がまだ無いとき（初めて・選び直し・作りかけを消したあと）に、5語を取ってくる
  useEffect(() => {
    if (screen !== 'prep' || candidates !== null || candidatesFailed) return
    let alive = true
    api
      .randomStart()
      .then((words) => alive && setCandidates(words))
      .catch(() => alive && setCandidatesFailed(true))
    return () => {
      alive = false
    }
  }, [screen, candidates, candidatesFailed])

  /** 「選び直す」: 候補の5語だけを入れ替える（入力欄はそのまま） */
  const rerollCandidates = useCallback(() => {
    setCandidatesFailed(false)
    setCandidates(null)
  }, [])

  /** 候補を押す: 一番上の空の入力欄に入れる。空が無く5つ未満なら、欄を足す。5つ埋まっていたら通知 */
  const addCandidate = useCallback(
    (word: string) => {
      if (typedWords(inputs).includes(word)) return
      const empty = inputs.findIndex((v) => v.trim() === '')
      if (empty >= 0) setInputs(inputs.map((v, k) => (k === empty ? word : v)))
      else if (inputs.length < MAX_START) setInputs([...inputs, word])
      else showNotice(`始まりの言葉は${MAX_START}つまでです`)
    },
    [inputs, showNotice],
  )

  const resetCandidates = useCallback(() => {
    setCandidates(null)
    setCandidatesFailed(false)
  }, [])

  /** 網を作るときの数（調整できる数のうち、API に渡すもの）。意外な枝の確率は、意外さのつまみの段ごと */
  const netInput = useCallback(
    (lv: number) => ({
      branches: tuning.net.branches,
      random_rate: tuning.net.randomRates[lv],
      near_score: tuning.net.nearScore,
    }),
    [tuning.net],
  )

  /**
   * できた網を開く（外した語・メモは空）。現在地は、歩き始める言葉（start_words[0]。網に無ければ、網にある始まりの言葉の最初のもの）の1つだけのピックにする。
   * 網の画面へ。置いたピックを返す（降りる動きの行き先に使う）
   */
  const openNewWork = useCallback(
    (work: api.Work): api.PickItem[] => {
      clearFx()
      workIdRef.current = work.id
      picksRef.current = []
      cutRef.current = []
      memoRef.current = ''
      setNetBoth({ work })
      setPicksState([])
      setCutState([])
      setMemoState('')
      setUndo(null)
      setGrow(null)
      const starts = startPositions(work)
      const depth0 = new Set(work.nodes.filter((n) => n.depth === 0).map((n) => n.text))
      const homeWord = depth0.has(work.start_words[0]) ? work.start_words[0] : work.nodes.find((n) => n.depth === 0)?.text
      const at = starts.find((s) => s.text === homeWord)
      const initial: api.PickItem[] = homeWord && at ? [{ word: homeWord, x: at.x, y: at.y }] : []
      if (initial.length > 0) applyPicks(initial) // 保存もする（ふだんのピックと同じ道）
      setCameraNow(fitToReveal(work, initial))
      openFirst(work, initial)
      setScreen('net')
      if (work.notice) showNotice(work.notice)
      void refreshHealth()
      return initial
    },
    [showNotice, refreshHealth, setCameraNow, fitToReveal, openFirst, applyPicks, setNetBoth, clearFx],
  )

  /**
   * 「生成する」: フラスコに入る演出を出しながら、入れた札で網を作る。できたら演出の重ねに渡し、演出が終わって（飛ばして）から、網の画面へ
   * （finishEntry）。動きを減らす設定のときは、演出なしで、できしだい網へ。作れなかったときは、演出を閉じて準備の画面のまま、知らせを出す
   */
  const generate = useCallback(async () => {
    const home = (inputs[homeIndex] ?? '').trim()
    if (home === '' || busy || entry) return // 歩き始める欄が空の間は、生成しない
    const words = [...new Set([home, ...typedWords(inputs)])] // 歩き始める言葉が先頭（円の一番上＝現在地）
    setBusy(true)
    const withEntry = !reducedMotion()
    if (withEntry) setEntry({ words, work: null, mode: 'generate' })
    try {
      const work = await api.createWork({ words, level, filter, ...netInput(level) })
      if (withEntry) setEntry((cur) => (cur ? { ...cur, work } : cur))
      else {
        openNewWork(work)
        arrive(fxToken.current) // 動きを減らす設定のときは、演出は出ない
      }
    } catch (e) {
      setEntry(null)
      showNotice(message(e))
      void refreshHealth()
    } finally {
      setBusy(false)
    }
  }, [inputs, homeIndex, level, filter, busy, entry, showNotice, refreshHealth, openNewWork, netInput, arrive])

  /** デバッグ画面の「この数で作り直す」: 確認してから、同じ始まりの言葉・seed・意外さの段で、今の数で網を作り直す（ピックは消える） */
  const rebuild = useCallback(async () => {
    if (!net || screenRef.current !== 'net' || busy) return
    if (!(await ask('ピックは消えます。この数で網を作り直しますか', '作り直す'))) return
    const old = net.work
    setBusy(true)
    try {
      await chain.current // 前の作業の保存が終わってから（作り直すと、前の作業は消える）
      openNewWork(
        await api.createWork({
          words: old.start_words,
          level: old.settings.level,
          seed: old.seed,
          filter: old.settings.filter,
          ...netInput(old.settings.level),
        }),
      )
      arrive(fxToken.current) // 降りる動きは無いので、すぐ現在地の演出を始める
    } catch (e) {
      showNotice(message(e))
    } finally {
      setBusy(false)
    }
  }, [net, busy, ask, openNewWork, netInput, showNotice, arrive])

  /** 「始まりに戻る」: 網を閉じて、「続きから／初めから」へ（作りかけはそのまま残る） */
  const restart = useCallback(() => {
    clearFx()
    stopMove()
    stopFirstMove()
    if (net) setDraft({ ...net.work, picks: picksRef.current, cut: cutRef.current, memo: memoRef.current })
    setNetBoth(null)
    setUndo(null)
    setGrow(null)
    resetCandidates()
    setInputs([''])
    setHomeIndex(0)
    setLevel(0)
    setFilter(api.EMPTY_FILTER)
    setScreen('resume')
  }, [clearFx, stopMove, stopFirstMove, net, resetCandidates, setNetBoth])

  /** 作りかけの網を開く。現在地があれば、そこを中心にする */
  const openDraft = useCallback((draft: api.Work) => {
    clearFx()
    workIdRef.current = draft.id
    picksRef.current = draft.picks
    cutRef.current = draft.cut
    memoRef.current = draft.memo
    setNetBoth({ work: draft })
    setPicksState(draft.picks)
    setCutState(draft.cut)
    setMemoState(draft.memo)
    setUndo(null)
    setGrow(null)
    const last = draft.picks[draft.picks.length - 1]
    const pos = revealLayout(draft.nodes, startPositions(draft), draft.picks, lineLength)
    const at = last ? pos.get(last.word) : undefined
    setCameraNow(at ? { cx: at.x, cy: at.y, scale: 1 } : fitToReveal(draft, []))
    openFirst(draft, draft.picks)
    setScreen('net')
  }, [setCameraNow, fitToReveal, lineLength, openFirst, setNetBoth, clearFx])

  /** 「続きから」: フラスコに入る演出を出してから、作りかけの網を開く（動きを減らす設定のときは、すぐ） */
  const continueDraft = useCallback(() => {
    if (!draft || entry) return
    if (reducedMotion()) openDraft(draft)
    else setEntry({ words: draft.start_words, work: draft, mode: 'continue' })
  }, [draft, entry, openDraft])

  /** フラスコに入る演出が終わった（または飛ばした）: 網を一人称で開く。dive が true なら、真上から降りる（続きからは現在地へ）。飛ばしたときは降りない */
  const finishEntry = useCallback(
    (work: api.Work, diveDown: boolean) => {
      if (!entry) return
      setEntry(null)
      if (entry.mode === 'continue') {
        openDraft(work)
        if (diveDown) dive(work, work.picks)
        else arrive(fxToken.current) // 降りる動きを飛ばしたときは、すぐ演出を始める
      } else {
        const walked = openNewWork(work)
        if (diveDown) dive(work, walked)
        else arrive(fxToken.current)
      }
    },
    [entry, openDraft, openNewWork, dive, arrive],
  )

  /** 「初めから」: 確認してから、作りかけを消して、準備へ */
  const discardDraft = useCallback(async () => {
    if (!draft || busy) return
    if (!(await ask('続きのデータは消えますが、よいですか', '消す'))) return
    setBusy(true)
    try {
      await api.deleteWork(draft.id)
      setDraft(null)
      setInputs([''])
      setHomeIndex(0)
      resetCandidates()
      setLevel(0)
      setFilter(api.EMPTY_FILTER)
      setScreen('prep')
    } catch (e) {
      showNotice(message(e))
    } finally {
      setBusy(false)
    }
  }, [draft, busy, showNotice, ask, resetCandidates])

  /**
   * 019 掛け合わせの「この言葉で始める」: 準備の画面へ移り、入力欄に言葉が上から入る（最大5つ。歩き始める欄は1つ目）。意外さは lv。完成品は消さない。
   * 作りかけの網（draft）があるときは、「初めから」と同じ確認（「続きのデータは消えますが、よいですか」）をして、了承されたら作りかけを消す
   * （了承されなければ何もしない＝作りかけは残る）。移る操作は wrap で包める（形の窓。確認と削除が終わってから呼ぶ）。移ったら true
   */
  const startWith = useCallback(
    async (words: string[], lv: number, wrap: (op: () => void) => void = (op) => op()): Promise<boolean> => {
      if (busy || entry || words.length === 0) return false
      const id = net?.work.id ?? draft?.id // 作りかけは、1つだけ（網が開いていれば、それがいちばん新しい）
      if (id !== undefined) {
        if (!(await ask('続きのデータは消えますが、よいですか', '消す'))) return false
        setBusy(true)
        try {
          await chain.current // 保存待ちのピックなどが終わってから
          await api.deleteWork(id)
        } catch (e) {
          showNotice(message(e))
          return false
        } finally {
          setBusy(false)
        }
      }
      wrap(() => {
        clearFx()
        stopMove()
        stopFirstMove()
        workIdRef.current = null
        picksRef.current = []
        cutRef.current = []
        memoRef.current = ''
        setNetBoth(null)
        setDraft(null)
        setPicksState([])
        setCutState([])
        setMemoState('')
        setUndo(null)
        setGrow(null)
        setInputs(words.slice(0, MAX_START))
        setHomeIndex(0)
        resetCandidates()
        setLevel(lv)
        setFilter(api.EMPTY_FILTER)
        returnTo.current = 'prep'
        setMade(null)
        setScreen('prep')
      })
      return true
    },
    [busy, entry, net, draft, ask, showNotice, clearFx, stopMove, stopFirstMove, setNetBoth, resetCandidates],
  )

  // ---- 網のカメラ（続き） ----
  const pan = useCallback(
    (dx: number, dy: number) => setCameraNow(panBy(cameraRef.current, dx, dy)),
    [setCameraNow],
  )

  const zoom = useCallback(
    (factor: number, at?: Point, animate = false) => {
      const to = zoomAt(cameraRef.current, factor, at ?? { x: size.w / 2, y: size.h / 2 }, size, range)
      if (animate) moveCameraTo(to)
      else setCameraNow(to)
    },
    [size, range, moveCameraTo, setCameraNow],
  )

  const showText = useCallback(() => moveCameraTo(textCamera(cameraRef.current)), [moveCameraTo])

  // ---- 描くための値 ----
  // 太さの段を「全部の線で比べる」ときの段（網が変わるときだけ数える）
  const allLevels = useMemo(() => (net ? edgeLevels(net.work.edges, widthMethod) : []), [net, widthMethod])

  /** 出ている言葉の座標（始まりの言葉・ピックした言葉・現在地の隣）。三人称の扇と、一人称の扇の2通り */
  const thirdReveal = useMemo(
    () => (net ? visibleWords(net.work.nodes, startPositions(net.work), picks, lineLength, false, THIRD_FAN) : new Map<string, Point>()),
    [net, picks, lineLength],
  )
  const firstReveal = useMemo(
    () => (net ? visibleWords(net.work.nodes, startPositions(net.work), picks, lineLength, false, firstFan) : new Map<string, Point>()),
    [net, picks, lineLength, firstFan],
  )
  /** いま網に出す座標。切り替えの途中だけ、2通りの間を補間する（それ以外は、上の2つのどちらかをそのまま使う） */
  const reveal = useMemo(
    () => (fanMix <= 0 ? thirdReveal : fanMix >= 1 ? firstReveal : blendLayouts(thirdReveal, firstReveal, fanMix)),
    [thirdReveal, firstReveal, fanMix],
  )
  const current = picks.length > 0 ? picks[picks.length - 1].word : null

  const view = useMemo((): NetScene => {
    if (!net) return NO_SCENE
    return netScene({
      nodes: net.work.nodes,
      edges: net.work.edges,
      picks,
      reveal,
      current,
      levels: allLevels,
      startFont,
      wordFont,
      wordSpacing,
      lineLength,
      widthMin,
      widthMax,
      chroma,
    })
  }, [net, reveal, picks, current, allLevels, startFont, wordFont, wordSpacing, lineLength, widthMin, widthMax, chroma])

  /** 完成品の「星座」: 削る対象（ピックの言葉・同じ言葉は1つ）と、そのうち削った後の語に無いもの（外した語） */
  const resultStars = useMemo(() => {
    if (!resultWork) return null
    const seen = new Set<string>()
    const targets = resultWork.picks.filter((p) => (seen.has(p.word) ? false : (seen.add(p.word), true)))
    const kept = new Set(resultWork.result?.words ?? [])
    return { targets, cut: resultWork.result ? targets.map((p) => p.word).filter((w) => !kept.has(w)) : [] }
  }, [resultWork])

  /** 完成品の「当時の網」: ピックした言葉それぞれの隣（選ばなかった選択肢）も全部出した網 */
  const resultScene = useMemo(() => {
    if (!resultWork) return null
    const reveal = visibleWords(resultWork.nodes, startPositions(resultWork), resultWork.picks, lineLength, true)
    const scene = netScene({
      nodes: resultWork.nodes,
      edges: resultWork.edges,
      picks: resultWork.picks,
      reveal,
      current: null,
      levels: edgeLevels(resultWork.edges, widthMethod),
      startFont,
      wordFont,
      wordSpacing,
      lineLength,
      widthMin,
      widthMax,
      chroma,
    })
    return { reveal, scene }
  }, [resultWork, widthMethod, startFont, wordFont, wordSpacing, lineLength, widthMin, widthMax, chroma])

  const showAll = useCallback(() => {
    if (screen === 'result') {
      if (resultScene) moveCameraTo(fitPanel([...resultScene.reveal.values()]))
    } else if (net) {
      moveCameraTo(fitCamera([...reveal.values()], size, undefined, range))
    }
  }, [screen, resultScene, fitPanel, net, reveal, size, range, moveCameraTo])

  /** 言葉を押して、ピックにする（ピックの最後に足す。ピック済みの言葉も、始まりの言葉も足す）。カメラがそこへ寄る */
  const pickWord = useCallback(
    (text: string) => {
      if (screenRef.current !== 'net') return // 完成品のページは、読むだけ
      const p = reveal.get(text)
      if (!p) return
      if (picksRef.current[picksRef.current.length - 1]?.word === text) return // 現在地は、何もしない
      const pick = { word: text, x: p.x, y: p.y }
      const prevPick = picksRef.current[picksRef.current.length - 1]
      const seg = reducedMotion() ? null : grownSegment(prevPick, pick)
      applyPicks([...picksRef.current, pick])
      setGrow(seg ? { seg, start: performance.now() } : null) // 辿った線が、前のピックから伸びる
      setUndo(null)
      stopFx() // 前の現在地の演出は、新しく出さない（出ているものは最後まで）
      if (viewModeRef.current === 'first') {
        // 一人称: 三人称のカメラは、その語を真ん中に合わせておく（切り替えたときに、そのままになるように）。一人称のカメラは、光の道に沿って進む
        setCameraNow({ cx: p.x, cy: p.y, scale: cameraRef.current.scale })
        const base = firstBase()
        const from = prevPick ?? { x: base.ax, y: base.ay } // 最初のピックは、今の見る点から語へ
        const moved = Math.hypot(p.x - from.x, p.y - from.y) > 1e-6
        const to: FirstCamera = {
          ...base,
          ax: p.x,
          ay: p.y,
          yaw: moved ? Math.atan2(p.y - from.y, p.x - from.x) : base.yaw,
          // 始まりの言葉たちが全部入る所まで引いていたときは、最初のピックで、ふつうの距離に戻る
          ...(prevPick ? {} : { dist: firstLook.dist, lead: firstLook.lead }),
        }
        // 着いたら（動きの途中で止められたときも）、その語の演出を始める。広げている途中の語は、網が返ってから
        const arrived = arrivalOf()
        moveFirstTo(to, first.moveMs, arrived, arrived)
      } else {
        moveCameraTo({ cx: p.x, cy: p.y, scale: cameraRef.current.scale })
      }
      // まだ広げていない言葉は、次の段の言葉を作って、網に足す（作れたら、まわりに出る）
      const work = net?.work
      if (work && !work.nodes.some((n) => n.parent === text) && !expanding.current.has(text)) {
        const job = api
          .expandWork(work.id, text)
          .then((grown) => {
            const cur = netRef.current
            if (cur && cur.work.id === grown.id) setNetBoth({ ...cur, work: grown })
            return grown
          })
          .catch((e) => {
            showNotice(message(e))
            return null
          })
          .then((grown) => {
            expanding.current.delete(text)
            return grown
          })
        expanding.current.set(text, job)
      }
    },
    [net, reveal, applyPicks, moveCameraTo, setCameraNow, firstBase, moveFirstTo, firstLook, first, showNotice, stopFx, arrivalOf, setNetBoth],
  )

  // ---- 一人称の操作 ----
  /** 三人称 ⇄ 一人称（網の画面だけ）。三人称 → 一人称は、真上から見たカメラが現在地の後ろ上まで降りる。逆は、現在地を真ん中にした真上まで上がってから、三人称へ（拡大率は今のまま） */
  const toggleView = useCallback(() => {
    const work = net?.work
    if (screenRef.current !== 'net' || !work) return
    clearFx() // 切り替えで演出は止める。三人称 → 一人称は、降り終わったら始める
    if (viewModeRef.current === 'third') {
      setFirstCamNow(overheadCamera(cameraRef.current, size, first.fov))
      setViewMode('first')
      animateFan(1, first.switchMs) // 選択肢が、広い扇から狭い扇へすべる（カメラと同時）
      const arrived = arrivalOf()
      // 途中で止められたら（見回す・語を押す）、一人称のまま。扇もそこで狭い扇にする
      moveFirstTo(firstPose(work, picksRef.current), first.switchMs, arrived, () => {
        setFanNow(1)
        arrived()
      })
    } else {
      const last = picksRef.current[picksRef.current.length - 1]
      const at = last ?? { x: firstCamRef.current.ax, y: firstCamRef.current.ay }
      const cam2: Camera = { cx: at.x, cy: at.y, scale: cameraRef.current.scale }
      stopFirstMove() // 動いている途中の切り替えがあれば、先に止める（その onStop が扇を決めるので、扇の動きより前に）
      animateFan(0, first.switchMs) // 選択肢が、狭い扇から広い扇へすべる（カメラと同時）
      moveFirstTo(
        overheadCamera(cam2, size, first.fov),
        first.switchMs,
        () => {
          setCameraNow(cam2)
          setViewMode('third')
          setFanNow(0)
        },
        () => setFanNow(1), // 途中で止められたら（見回す・語を押す）、一人称のまま
      )
    }
  }, [net, size, first.fov, first.switchMs, setFirstCamNow, stopFirstMove, setViewMode, setFanNow, animateFan, moveFirstTo, firstPose, setCameraNow, clearFx, arrivalOf])

  /** 見回す（一人称のドラッグ）。dx, dy は画面の動き（px）。右へ動かすと左を向き、下へ動かすと見下ろす角度が増える（つかんだ面が、指について来る向き） */
  const lookBy = useCallback(
    (dx: number, dy: number) => {
      const k = (first.fov * Math.PI) / 180 / Math.max(1, size.h) // 1px あたりの角度
      setFirstCamNow(lookAround(firstCamRef.current, -dx * k, dy * k))
    },
    [first.fov, size.h, setFirstCamNow],
  )

  /** ←→ キー: 向きを 15° ずつ回す（dir は 1＝右・-1＝左）。続けて押すと重なる */
  const turnBy = useCallback(
    (dir: 1 | -1) => {
      const base = firstBase()
      moveFirstTo({ ...base, yaw: wrapAngle(base.yaw + dir * TURN_STEP) }, MOVE_MS)
    },
    [firstBase, moveFirstTo],
  )

  /** 寄る・引く（一人称）。factor 倍に寄る（距離を 1/factor 倍。0.4〜3 倍の範囲）。animate はボタン、省くとホイール・指（すぐ） */
  const dollyBy = useCallback(
    (factor: number, animate = false) => {
      const base = animate ? firstBase() : firstCamRef.current
      const to = dollyFirst(base, factor, first.dist * FIRST_DOLLY_MIN, first.dist * FIRST_DOLLY_MAX)
      if (animate) moveFirstTo(to, MOVE_MS)
      else setFirstCamNow(to)
    },
    [first.dist, firstBase, moveFirstTo, setFirstCamNow],
  )

  /** 終わった演出の流れを外す */
  const dropFxRun = useCallback((id: number) => setFxRuns((cur) => (cur.some((r) => r.id === id) ? cur.filter((r) => r.id !== id) : cur)), [])

  /** 線が伸び終わった（または、伸ばさなくなった） */
  const endGrow = useCallback(() => setGrow(null), [])

  /** ピックを（カメラを動かさずに）入れ替えたあと: 現在地の語が変わっていたら、前の演出は新しく出さず、新しい現在地の演出をすぐ始める（before は入れ替える前の現在地） */
  const changedCurrent = useCallback(
    (before: string | undefined) => {
      if (picksRef.current[picksRef.current.length - 1]?.word === before) return
      stopFx()
      arrive(fxToken.current)
    },
    [stopFx, arrive],
  )

  /** ピックの一覧の ×: その1回分のピックだけ外す（前後がつながる。カメラは動かさない） */
  const removePick = useCallback(
    (index: number) => {
      const before = picksRef.current[picksRef.current.length - 1]?.word
      applyPicks(picksRef.current.filter((_, i) => i !== index))
      setUndo(null)
      changedCurrent(before)
    },
    [applyPicks, changedCurrent],
  )

  /** 「全部外す」: 確認してから、全部外す（「元に戻す」を出す） */
  const clearPicks = useCallback(async () => {
    if (picksRef.current.length === 0) return
    if (!(await ask('ピックを全部外しますか', '外す'))) return
    const before = { picks: picksRef.current, cut: cutRef.current }
    applyPicks([])
    setUndo(before)
    changedCurrent(before.picks[before.picks.length - 1]?.word)
  }, [applyPicks, ask, changedCurrent])

  /** 「元に戻す」: 全部外す前のピックと外した語に戻す */
  const undoClear = useCallback(() => {
    if (!undo) return
    const before = picksRef.current[picksRef.current.length - 1]?.word
    applyPicks(undo.picks)
    applyCut(undo.cut)
    setUndo(null)
    changedCurrent(before)
  }, [undo, applyPicks, applyCut, changedCurrent])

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
    setGrow(null)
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
  /** 完成品のページの見せ方を切り替える（当時の網に切り替えるときは、ピックが全部入るカメラにする） */
  const setResultMode = useCallback(
    (mode: ResultMode) => {
      setResultModeState(mode)
      if (mode === 'net' && resultWork) setCameraNow(fitResult(resultWork))
    },
    [resultWork, fitResult, setCameraNow],
  )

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

  /** 一覧の「戻る」（作った直後の棚では「>」）: 一覧を開く前の画面へ。作った直後は、準備へ戻る */
  const closeResults = useCallback(() => {
    const to = returnTo.current
    setMade(null)
    setScreen((to === 'net' || to === 'cut') && !net ? 'prep' : to)
  }, [net])

  /** 完成品のページに入る（開く前の網のカメラは覚えておく） */
  const showResult = useCallback(
    (work: api.Work) => {
      setMade((m) => (m?.fresh ? { ...m, fresh: false } : m)) // 揺れの途中で棚を離れても、もう出さない
      savedCamera.current = cameraRef.current
      setResultWork(work)
      setResultModeState('stars')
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

  // 完成品のページを開いている間、一覧を読み直す（「この瓶と掛け合わせる」を出すかを、完成品の数で決めるため）
  const openedId = resultWork?.id
  useEffect(() => {
    if (screen !== 'result') return
    let alive = true
    api
      .getResults()
      .then((r) => alive && setResults(r))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [screen, openedId])

  /** 完成品のページの「一覧へ」: 網のカメラを戻して、一覧へ */
  const backToResults = useCallback(() => {
    if (savedCamera.current) setCameraNow(savedCamera.current)
    savedCamera.current = null
    showResults()
  }, [setCameraNow, showResults])

  /** 完成した作業を片付けて、棚へ移る（022） */
  const finishComplete = useCallback(
    (work: api.Work) => {
      clearFx()
      workIdRef.current = null
      picksRef.current = []
      cutRef.current = []
      memoRef.current = ''
      setNetBoth(null)
      setDraft(null)
      setPicksState([])
      setCutState([])
      setMemoState('')
      setUndo(null)
      setGrow(null)
      setInputs([''])
      setHomeIndex(0)
      resetCandidates()
      setLevel(0)
      setFilter(api.EMPTY_FILTER)
      returnTo.current = 'prep'
      setMade(work.result ? { id: work.result.id, shown: false, fresh: true } : null)
      showResults()
    },
    [showResults, resetCandidates, setNetBoth, clearFx],
  )

  /** 削る画面の「完成」: 瓶を選ぶ窓（確認つき）→ 保存の順番待ちが終わるのを待って、完成品にする → 密閉の演出 */
  const completeCurrent = useCallback(async () => {
    if (!net || busy) return
    if (remaining < 1 || remaining > MAX_RESULT_WORDS) return
    const words = cutTargets.filter((p) => !cut.includes(p.word)).map((p) => p.word)
    const items = keptItems(words, Object.fromEntries(net.work.nodes.map((n) => [n.text, n.attrs])))
    const bottle = await chooseBottle(items)
    if (!bottle) return
    setBusy(true)
    let sealing = false
    try {
      await chain.current // ピック・外した語・メモの保存が、全部終わってから
      const work = await api.completeWork(net.work.id, bottle)
      if (reducedMotion()) {
        finishComplete(work) // 動きを減らす設定: 演出なしで、そのまま棚へ
      } else {
        sealing = true
        setSeal({ work, items, bottle })
      }
    } catch (e) {
      showNotice(message(e))
    } finally {
      if (!sealing) setBusy(false)
    }
  }, [net, busy, remaining, cutTargets, cut, chooseBottle, finishComplete, showNotice])

  /** 密閉の演出で栓が閉じた: 画面を棚（完成「赤」）へ移す */
  const sealClosed = useCallback(() => {
    if (seal) finishComplete(seal.work)
  }, [seal, finishComplete])

  /** 密閉の演出が終わった */
  const sealEnd = useCallback(() => {
    setSeal(null)
    setBusy(false)
  }, [])
  /** 棚に、作った瓶の絵が出た */
  const madeShown = useCallback(() => setMade((m) => (m && !m.shown ? { ...m, shown: true } : m)), [])
  /** 作った瓶の置くときの揺れが終わった */
  const madePlaced = useCallback(() => setMade((m) => (m?.fresh ? { ...m, fresh: false } : m)), [])

  const onNetResult = screen === 'result' && resultMode === 'net' && resultScene !== null

  /** 網に出ている言葉の属性（辿った線の形・色と粒子に使う。完成品の「当時の網」では、その網の言葉） */
  const attrsByWord = useMemo(() => {
    const nodes = onNetResult && resultWork ? resultWork.nodes : (net?.work.nodes ?? [])
    return new Map(nodes.map((n) => [n.text, n.attrs]))
  }, [onNetResult, resultWork, net])

  return {
    screen,
    draft,
    continueDraft,
    discardDraft,
    startWith,
    inputs,
    setInput,
    addInput,
    removeInput,
    candidates,
    candidatesFailed,
    rerollCandidates,
    addCandidate,
    level,
    setLevel,
    filter,
    filterCount,
    toggleFilter,
    clearFilter,
    generate,
    homeIndex,
    setHome,
    homeReady,
    rebuild,
    restart,
    busy,
    work: net?.work ?? null,
    markers: onNetResult ? resultScene.scene.markers : view.markers,
    lines: onNetResult ? resultScene.scene.lines : view.lines,
    roads: onNetResult ? resultScene.scene.roads : view.roads,
    trailLines: onNetResult ? resultScene.scene.trailLines : view.trailLines,
    nearLines: onNetResult ? resultScene.scene.nearLines : view.nearLines,
    current,
    picks,
    pickWord,
    removePick,
    clearPicks,
    undo,
    undoClear,
    grow,
    endGrow,
    cut,
    cutTargets,
    remaining,
    cutTotal,
    goCut,
    backToNet,
    toggleCut,
    favorites,
    favoriteSet,
    toggleFavorite,
    memo,
    setMemo: applyMemo,
    completeCurrent,
    bottleChoice,
    answerBottle,
    seal,
    sealClosed,
    sealEnd,
    made,
    madeShown,
    madePlaced,
    results,
    openResults,
    closeResults,
    openResult,
    resultWork,
    resultMode,
    setResultMode,
    resultStars,
    backToResults,
    camera,
    viewMode,
    firstCam,
    firstTuning: tuning.first,
    vialTuning: tuning.vial,
    entry,
    finishEntry,
    fxRuns: screen === 'net' && viewMode === 'first' && !reducedMotion() ? fxRuns : NO_RUNS, // 一人称の網のときだけ（三人称・削る・準備では出さない。動きを減らす設定でも出さない）
    dropFxRun,
    toggleView,
    lookBy,
    turnBy,
    dollyBy,
    labelMode,
    attrTuning: tuning.attr,
    lookTuning: tuning.look,
    effectTuning: tuning.effect,
    wireTuning: tuning.wire,
    attrsByWord,
    pan,
    zoom,
    showAll,
    showText,
    health,
    backendDown,
    notice,
    notify: showNotice,
    confirm: confirmState,
    answerConfirm,
  }
}
