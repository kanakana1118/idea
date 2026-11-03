// 「言葉の中を歩く」画面の状態と操作。画面の部品（components/）は、ここから受け取った値を描くだけにする。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from './api'
import {
  fitCamera,
  followCamera,
  mid,
  placeAround,
  placeBlend,
  type Camera,
  type Center,
  type Placed,
  type Point,
} from './layout'

export const LEVELS = [0, 8, 24, 60, 120] // 意外さのつまみの段ごとの offset
const NEAR_LIMIT = 10
const NOTICE_MS = 4000
const LEAVE_MS = 300
const DEBOUNCE_MS = 200
const JUMP_RATIO = 0.6 // 入力欄・ストックで飛ぶとき、今の中心から右へ 0.6 × D
export const FIT_PADDING = { top: 70, bottom: 130, left: 40, right: 40 }

export type EdgeKind = 'walk' | 'jump' | 'blend'
export type Edge = { from: string; to: string; kind: EdgeKind }
export type Trail = { points: Record<string, Point>; edges: Edge[] }

/** 今、まわりに見せている言葉の組。center は、この組を配置した中心の座標 */
export type Scene = Center & {
  links: api.LinkedWord[]
  similar: api.SimilarWord[]
  linkGen: number // つながりが入れ替わるたびに増える（React の key に使う）
  nearGen: number // 近い言葉が入れ替わるたびに増える
}

export type Shown = Placed & { key: string; origin: Point }
export type BlendView = { a: string; b: string; mid: Point; words: string[] }

export type Size = { w: number; h: number }

function sceneItems(scene: Scene, D: number): Shown[] {
  const origin = { x: scene.x, y: scene.y }
  return placeAround(scene, scene.links, scene.similar, D).map((p) => ({
    ...p,
    origin,
    key: `${p.kind}${p.kind === 'link' ? scene.linkGen : scene.nearGen}:${p.text}`,
  }))
}

/** state と ref を同じ値にして持つ（非同期の処理が、いちばん新しい値を読めるように） */
function useStateRef<T>(initial: T) {
  const [value, setValue] = useState(initial)
  const ref = useRef(value)
  const set = useCallback((next: T) => {
    ref.current = next
    setValue(next)
  }, [])
  return [value, set, ref] as const
}

function useLatest<T>(value: T) {
  const ref = useRef(value)
  useEffect(() => {
    ref.current = value
  })
  return ref
}

export function useIdea(size: Size) {
  const D = Math.min(size.w, size.h)
  const sizeRef = useLatest(size)

  const [center, setCenter, centerRef] = useStateRef<Center | null>(null)
  const [scene, setSceneState, sceneRef] = useStateRef<Scene | null>(null)
  const [leaving, setLeaving] = useState<Shown[]>([])
  const [trail, setTrail, trailRef] = useStateRef<Trail>({ points: {}, edges: [] })
  const [blend, setBlend] = useState<BlendView | null>(null)
  const [overview, setOverview] = useState(false)
  const [level, setLevelState, levelRef] = useStateRef(0)
  const [stock, setStock] = useState<api.StockItem[]>([])
  const [health, setHealth] = useState<api.Health | null>(null)
  const [backendDown, setBackendDown] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const reqRef = useRef(0) // 古い返事で、新しい結果を上書きしないための番号
  const blendReqRef = useRef(0)
  const genRef = useRef(0)
  const cacheRef = useRef(new Map<string, api.Expanded>())
  const leaveTimer = useRef<number | undefined>(undefined)
  const noticeTimer = useRef<number | undefined>(undefined)
  const sliderTimer = useRef<number | undefined>(undefined)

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

  const refreshStock = useCallback(async () => {
    try {
      setStock(await api.listStock())
    } catch {
      // バックエンドが止まっているときは、health の表示で分かる
    }
  }, [])

  useEffect(() => {
    // 最初の読み込み: embedder の状態とストックを取ってくる
    let alive = true
    api
      .getHealth()
      .then((h) => alive && (setHealth(h), setBackendDown(false)))
      .catch(() => alive && setBackendDown(true))
    api
      .listStock()
      .then((items) => alive && setStock(items))
      .catch(() => {})
    return () => {
      alive = false
      window.clearTimeout(leaveTimer.current)
      window.clearTimeout(noticeTimer.current)
      window.clearTimeout(sliderTimer.current)
    }
  }, [])

  // ---- まわりの言葉を入れ替える（消えるものは leaving に移して、300ms で消す） ----
  const commitScene = useCallback(
    (next: Scene | null) => {
      const prev = sceneRef.current
      if (prev) {
        const Dnow = Math.min(sizeRef.current.w, sizeRef.current.h)
        const kept = new Set(next ? sceneItems(next, Dnow).map((i) => i.key) : [])
        setLeaving(sceneItems(prev, Dnow).filter((i) => !kept.has(i.key)))
        window.clearTimeout(leaveTimer.current)
        leaveTimer.current = window.setTimeout(() => setLeaving([]), LEAVE_MS)
      }
      setSceneState(next)
    },
    [sceneRef, sizeRef, setSceneState],
  )

  // ---- expand（同じ言葉・同じ offset は覚えておく） ----
  const expandCached = useCallback(async (word: string, offset: number) => {
    const key = `${word}|${offset}`
    const hit = cacheRef.current.get(key)
    if (hit) return hit
    const data = await api.expand(word, { offset, limit: NEAR_LIMIT })
    // notice があるとき（ベクトルが無い）は、あとで変わるので覚えない
    if (!data.notice) cacheRef.current.set(key, data)
    return data
  }, [])

  /** つまみの段に合った近い言葉を取る。候補が足りなければ、一番遠い10語 */
  const fetchNear = useCallback(
    async (word: string, lv: number) => {
      const offset = LEVELS[lv]
      const first = await expandCached(word, offset)
      if (offset > 0 && first.total > 0 && offset + NEAR_LIMIT > first.total) {
        const farthest = Math.max(0, first.total - NEAR_LIMIT)
        if (farthest !== offset) return expandCached(word, farthest)
      }
      return first
    },
    [expandCached],
  )

  const refreshNear = useCallback(async () => {
    const s = sceneRef.current
    const c = centerRef.current
    if (!s || !c || s.word !== c.word) return // 歩いている最中。着いたあとで入れ替える
    const id = ++reqRef.current
    const lv = levelRef.current
    try {
      const data = await fetchNear(s.word, lv)
      if (id !== reqRef.current) return
      commitScene({ ...s, similar: data.similar, nearGen: ++genRef.current })
      if (data.notice) showNotice(data.notice)
    } catch (e) {
      if (id === reqRef.current) showNotice(e instanceof Error ? e.message : String(e))
    }
  }, [sceneRef, centerRef, levelRef, fetchNear, commitScene, showNotice])

  // ---- 歩く・飛ぶ ----
  const go = useCallback(
    async (word: string, at: Point | null, kind: EdgeKind) => {
      const cur = centerRef.current
      if (cur && cur.word === word) return
      const t = trailRef.current
      const known = t.points[word]
      const pos = known ?? at ?? { x: 0, y: 0 }
      const edge: Edge | null = cur ? { from: cur.word, to: word, kind } : null
      const dup = edge && t.edges.some((e) => e.from === edge.from && e.to === edge.to && e.kind === kind)
      setTrail({
        points: known ? t.points : { ...t.points, [word]: pos },
        edges: edge && !dup ? [...t.edges, edge] : t.edges,
      })
      blendReqRef.current++
      setBlend(null)
      setOverview(false)
      setCenter({ word, ...pos })

      const id = ++reqRef.current
      const lv = levelRef.current
      let next: Scene
      try {
        const data = await fetchNear(word, lv)
        if (id !== reqRef.current) return
        next = {
          word,
          ...pos,
          links: data.links,
          similar: data.similar,
          linkGen: ++genRef.current,
          nearGen: ++genRef.current,
        }
        if (data.notice) showNotice(data.notice)
        void refreshHealth()
      } catch (e) {
        if (id !== reqRef.current) return
        next = { word, ...pos, links: [], similar: [], linkGen: ++genRef.current, nearGen: ++genRef.current }
        showNotice(e instanceof Error ? e.message : String(e))
        void refreshHealth()
      }
      commitScene(next)
      // 待っている間につまみが動いていたら、着いてから入れ替える
      if (levelRef.current !== lv) void refreshNear()
    },
    [centerRef, trailRef, levelRef, setTrail, setCenter, fetchNear, commitScene, showNotice, refreshHealth, refreshNear],
  )

  /** まわりの言葉・掛け合わせの言葉を押した: その場所へ歩く */
  const walkTo = useCallback((word: string, at: Point, kind: 'walk' | 'blend' = 'walk') => go(word, at, kind), [go])

  /** 跡の点を押した: その点へ歩いて戻る */
  const walkBack = useCallback((word: string) => go(word, null, 'walk'), [go])

  /** 入力欄・ストックから: 今の中心から右へ 0.6 × D の所に置いて、そこへ飛ぶ */
  const jump = useCallback(
    (word: string) => {
      const cur = centerRef.current
      const Dnow = Math.min(sizeRef.current.w, sizeRef.current.h)
      return go(word, cur ? { x: cur.x + JUMP_RATIO * Dnow, y: cur.y } : { x: 0, y: 0 }, 'jump')
    },
    [centerRef, sizeRef, go],
  )

  // ---- 意外さのつまみ ----
  const setLevel = useCallback(
    (lv: number) => {
      setLevelState(lv)
      window.clearTimeout(sliderTimer.current)
      sliderTimer.current = window.setTimeout(() => void refreshNear(), DEBOUNCE_MS)
    },
    [setLevelState, refreshNear],
  )

  // ---- 掛け合わせ ----
  const blendWords = useCallback(
    async (a: string, b: string, from: Point, to: Point) => {
      const id = ++blendReqRef.current
      try {
        const res = await api.blend(a, b, 6)
        if (id !== blendReqRef.current) return
        if (res.notice) showNotice(res.notice)
        if (res.similar.length > 0) {
          setBlend({ a, b, mid: mid(from, to), words: res.similar.map((s) => s.text) })
        }
      } catch (e) {
        if (id === blendReqRef.current) showNotice(e instanceof Error ? e.message : String(e))
      }
    },
    [showNotice],
  )

  // ---- ストック ----
  const addToStock = useCallback(
    async (text: string) => {
      try {
        await api.addStock(text)
        await refreshStock()
      } catch (e) {
        showNotice(e instanceof Error ? e.message : String(e))
      }
    },
    [refreshStock, showNotice],
  )

  const removeFromStock = useCallback(
    async (id: number) => {
      try {
        await api.removeStock(id)
        await refreshStock()
      } catch (e) {
        showNotice(e instanceof Error ? e.message : String(e))
      }
    },
    [refreshStock, showNotice],
  )

  // ---- 描くための値 ----
  const placed = useMemo(() => (scene ? sceneItems(scene, D) : []), [scene, D])
  const stale = !!scene && !!center && scene.word !== center.word // まだ新しい言葉が届いていない
  const loading = !!center && (!scene || scene.word !== center.word)

  const blendShown = useMemo(
    () => (blend ? placeBlend(blend.mid, blend.words, D) : []),
    [blend, D],
  )

  const camera: Camera = useMemo(() => {
    if (!center) return followCamera({ x: 0, y: 0 })
    if (!overview) return followCamera(center)
    return fitCamera([...Object.values(trail.points), center], size, FIT_PADDING)
  }, [center, overview, trail, size])

  const stocked = useMemo(() => new Set(stock.map((s) => s.text)), [stock])

  return {
    center,
    scene,
    placed,
    leaving,
    stale,
    loading,
    trail,
    blend,
    blendShown,
    overview,
    toggleOverview: () => setOverview((o) => !o),
    camera,
    level,
    setLevel,
    stock,
    stocked,
    health,
    backendDown,
    notice,
    D,
    walkTo,
    walkBack,
    jump,
    blendWords,
    addToStock,
    removeFromStock,
  }
}
