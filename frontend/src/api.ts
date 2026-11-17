// バックエンド（/api）との通信。型つき。本番でもそのまま使う。

export type Health = {
  ok: boolean
  embed: boolean
  embed_model: string
  words: number
  vectors: number
}

export type WorkNode = {
  text: string
  depth: number
  parent: string | null
  /** 近さが一定以上の始まりの言葉（と点数）。始まりの言葉に戻りやすくする線に使う */
  near_starts: { start: string; score: number }[]
}
export type WorkEdge = { parent: string; child: string; score: number; random: boolean }
export type WorkSettings = { depth: number; branches: number; level: number; random_rate: number }

/** ピック。x・y は、押したときの、網の世界の座標（星座の位置） */
export type PickItem = { word: string; x: number; y: number }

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
  notice: string | null
}

export type CreateWorkInput = {
  words: string[]
  level?: number
  depth?: number
  branches?: number
  random_rate?: number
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
