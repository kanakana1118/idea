// バックエンド（/api）との通信。型つき。本番でもそのまま使う。

export type Health = {
  ok: boolean
  embed: boolean
  embed_model: string
  words: number
  vectors: number
}

/** 言葉の属性（語彙表・推定・編集。無い値は null・空の配列）。色相は赤・黄赤・黄・黄緑・緑・青緑・青・青紫・紫・赤紫・無彩色 */
export type WordAttrs = {
  hue: string | null
  saturation: number | null // 0〜10
  lightness: number | null // 0〜10
  season: string | null
  hot_cold: number | null // -1〜1
  wet_dry: number | null // -1〜1
  category: string | null
  senses: string[]
  emotions: string[]
}

export type WorkNode = {
  text: string
  depth: number
  parent: string | null
  /** 属性（無い語は全部 null） */
  attrs: WordAttrs
  /** 近さが一定以上の始まりの言葉（と点数）。始まりの言葉に戻りやすくする線に使う */
  near_starts: { start: string; score: number }[]
}
export type WorkEdge = { parent: string; child: string; score: number; random: boolean }
/** near_score は、補助線の閾値（010 より前に作った作業には無い） */
export type WorkSettings = { depth: number; branches: number; level: number; random_rate: number; near_score?: number }

/** ピック。x・y は、押したときの、網の世界の座標（星座の位置） */
export type PickItem = { word: string; x: number; y: number }

/** 瓶の形: 角ばった瓶・細長い瓶・丸いフラスコ（バックエンドの results.VESSELS と同じ） */
export type Vessel = 'square' | 'slim' | 'round'

/** 完成品（作業に付く）。words は、削った後の語（最初にピックした順）。vessel は、完成のときに選んだ瓶の形 */
export type WorkResult = { id: number; words: string[]; memo: string; created_at: string; vessel: Vessel }

/** 完成品の一覧の1件 */
export type ResultSummary = {
  id: number
  work_id: number
  start_words: string[]
  words: string[]
  memo: string
  created_at: string
  /** 完成のときに選んだ瓶の形 */
  vessel: Vessel
  /** ピック（押した順。棚のカードの星座の絵に使う） */
  picks: PickItem[]
  /** 始まりの言葉と削った後の語の属性（語ごと。小瓶の色と内容物の形に使う） */
  attrs: Record<string, WordAttrs>
}

/** 作業（網）。nodes は、始まりの言葉 → 線の順に初めて出てきた言葉 */
export type Work = {
  id: number
  status: 'draft' | 'done'
  start_words: string[]
  seed: number
  settings: WorkSettings
  model: string
  created_at: string
  nodes: WorkNode[]
  edges: WorkEdge[]
  /** ピック（押した順。同じ言葉が何度入ってもよい） */
  picks: PickItem[]
  /** 削る途中の、外した語 */
  cut: string[]
  /** 作りかけのメモ（完成したら、完成品のメモと同じ） */
  memo: string
  /** 完成していれば完成品。作業中は null */
  result: WorkResult | null
  notice: string | null
}

export type CreateWorkInput = {
  words: string[]
  level?: number
  depth?: number
  branches?: number
  random_rate?: number
  near_score?: number
  seed?: number
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  if (!res.ok) {
    let detail = `${res.status}`
    try {
      const body = await res.json()
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // 本文が JSON でないときは、ステータスだけ使う
    }
    throw new Error(detail)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export function getHealth(): Promise<Health> {
  return request<Health>('/api/health')
}

/** 基本語から、ランダムな始まりの候補（5語） */
export async function randomStart(): Promise<string[]> {
  return (await request<{ words: string[] }>('/api/start/random')).words
}

export function createWork(input: CreateWorkInput): Promise<Work> {
  return request<Work>('/api/works', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

/** 網の中の言葉を選ぶたびに、その言葉の次の段の言葉を作って、網に足す（更新した網が返る） */
export function expandWork(id: number, word: string): Promise<Work> {
  return request<Work>(`/api/works/${id}/expand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ word }),
  })
}

export function getWork(id: number): Promise<Work> {
  return request<Work>(`/api/works/${id}`)
}

/** 一時ストック（作りかけの作業）。無ければ null */
export async function getDraft(): Promise<Work | null> {
  return (await request<{ work: Work | null }>('/api/works/draft')).work
}

/** 作りかけを消す（「初めから」） */
export function deleteWork(id: number): Promise<void> {
  return request<void>(`/api/works/${id}`, { method: 'DELETE' })
}

/** ピックを丸ごと置き換える */
export function putPicks(id: number, picks: PickItem[]): Promise<Work> {
  return request<Work>(`/api/works/${id}/picks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ picks }),
  })
}

/** 削る途中の、外した語を置き換える */
export function putCut(id: number, words: string[]): Promise<Work> {
  return request<Work>(`/api/works/${id}/cut`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ words }),
  })
}

/** 作りかけのメモを置き換える */
export function putMemo(id: number, memo: string): Promise<Work> {
  return request<Work>(`/api/works/${id}/memo`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ memo }),
  })
}

/** 完成品にする（保存してあるピック・外した語・メモと、選んだ瓶の形から作る） */
export function completeWork(id: number, vessel: Vessel): Promise<Work> {
  return request<Work>(`/api/works/${id}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vessel }),
  })
}

/** 完成品の一覧（新しい順） */
export async function getResults(): Promise<ResultSummary[]> {
  return (await request<{ results: ResultSummary[] }>('/api/results')).results
}

/** お気に入り（新しい順の一覧で返る） */
export type Favorite = { word: string; created_at: string }

/** お気に入りの一覧（新しい順） */
export async function getFavorites(): Promise<Favorite[]> {
  return (await request<{ favorites: Favorite[] }>('/api/favorites')).favorites
}

/** 言葉をお気に入りに足す（入っていれば何もしない。一覧が返る） */
export async function addFavorite(word: string): Promise<Favorite[]> {
  const res = await request<{ favorites: Favorite[] }>('/api/favorites', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ word }),
  })
  return res.favorites
}

/** 言葉をお気に入りから外す（入っていなければ何もしない。一覧が返る） */
export async function removeFavorite(word: string): Promise<Favorite[]> {
  const res = await request<{ favorites: Favorite[] }>(`/api/favorites?word=${encodeURIComponent(word)}`, {
    method: 'DELETE',
  })
  return res.favorites
}

/** 日時（日本時間の ISO 形式）を「YYYY-MM-DD HH:mm」にする */
export function formatDate(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`
}
