// バックエンド（/api）との通信。型つき。本番でもそのまま使う。
import type { Bottle } from './bottles'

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
export type WorkSettings = {
  depth: number
  branches: number
  level: number
  random_rate: number
  near_score?: number
  filter?: Partial<WordFilter> // 絞り込み（無い作業は絞り込みなし）
}

/** 準備画面の絞り込みの条件。同じ属性の中は「どれか」、属性どうしは「全部」。空は条件なし */
export type WordFilter = { category: string[]; element: string[]; hue: string[]; emotions: string[] }
export const EMPTY_FILTER: WordFilter = { category: [], element: [], hue: [], emotions: [] }
/** 絞り込みで選べる値（バックエンドの filters.OPTIONS と同じ） */
export const FILTER_OPTIONS: { key: keyof WordFilter; label: string; values: string[] }[] = [
  { key: 'category', label: 'カテゴリ', values: ['もの', '行動', '性質', '概念', '場所', '人', '現象', '生物', '時間'] },
  { key: 'element', label: '4元素', values: ['火', '空気', '水', '土'] },
  { key: 'hue', label: '色相', values: ['赤', '黄赤', '黄', '黄緑', '緑', '青緑', '青', '青紫', '紫', '赤紫', '無彩色'] },
  { key: 'emotions', label: '感情', values: ['喜', '怒', '哀', '楽', '感情なし'] },
]
/** 選んだ条件の数 */
export function filterSize(f: WordFilter): number {
  return f.category.length + f.element.length + f.hue.length + f.emotions.length
}

/** ピック。x・y は、押したときの、網の世界の座標（星座の位置） */
export type PickItem = { word: string; x: number; y: number }

/** 完成品（作業に付く）。words は、削った後の語（最初にピックした順） */
export type WorkResult = { id: number; words: string[]; memo: string; created_at: string; bottle: Bottle }

/** 完成品の一覧の1件 */
export type ResultSummary = {
  id: number
  work_id: number
  start_words: string[]
  words: string[]
  memo: string
  created_at: string
  /** 詰めた瓶の形 */
  bottle: Bottle
  /** ピック（押した順。棚のポップアップの星座の絵に使う） */
  picks: PickItem[]
  /** 削った後の語の属性（語ごと） */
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
  filter?: Partial<WordFilter>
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

/** 絞り込みの条件に合う語の数（count）と、全体の語数（total） */
export function countWords(filter: WordFilter): Promise<{ count: number; total: number }> {
  return request('/api/words/count', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filter }),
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

/** 完成品にする（保存してあるピック・外した語・メモから作る）。bottle は詰める瓶の形 */
export function completeWork(id: number, bottle: Bottle): Promise<Work> {
  return request<Work>(`/api/works/${id}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bottle }),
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

/** 掛け合わせで生まれた言葉。parents は、[a の語, b の語] */
export type BlendWord = { word: string; parents: [string, string] }

/** 019 掛け合わせ: 完成品 a・b（id）の残した語から、新しい始まりの言葉（最大5つ）。level は意外さ（0〜4）、seed を変えると別の言葉が出る */
export function blendWords(a: number, b: number, level: number, seed: number): Promise<{ words: BlendWord[] }> {
  return request<{ words: BlendWord[] }>('/api/blend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ a, b, level, seed }),
  })
}

/** 日時（日本時間の ISO 形式）を「YYYY-MM-DD HH:mm」にする */
export function formatDate(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)}`
}
