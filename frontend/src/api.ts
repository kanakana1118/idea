// バックエンド（/api）との通信。型つき。本番でもそのまま使う。

export type Health = {
  ok: boolean
  embed: boolean
  embed_model: string
  words: number
  vectors: number
}

/** maps: 地図の座標（地図の名前 → [x, y]）。地図が無ければ空 */
export type WorkNode = {
  text: string
  depth: number
  parent: string | null
  /** この言葉に関連する始まりの言葉（2つ以上のときだけ。それ以外は空） */
  related: string[]
  /** 近さが一定以上の始まりの言葉（と点数）。始まりの言葉に戻りやすくする線に使う */
  near_starts: { start: string; score: number }[]
  maps: Record<string, [number, number]>
}
export type WorkEdge = { parent: string; child: string; score: number; random: boolean }
export type WorkSettings = { depth: number; branches: number; level: number; random_rate: number }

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
  notice: string | null
}

export type CreateWorkInput = {
  words: string[]
  level?: number
  depth?: number
  branches?: number
  random_rate?: number
  seed?: number
  full?: boolean // true なら、全部の言葉の網を作る（試作の比べ用）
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
