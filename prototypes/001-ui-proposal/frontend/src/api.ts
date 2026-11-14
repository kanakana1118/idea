// バックエンド（/api）との通信。型つき。本番でもそのまま使う。

export type Health = {
  ok: boolean
  embed: boolean
  embed_model: string
  words: number
  vectors: number
}

export type LinkedWord = { text: string }
export type SimilarWord = { text: string; score: number; rank: number }

export type Expanded = {
  word: string
  links: LinkedWord[]
  similar: SimilarWord[]
  total: number
  notice: string | null
}

export type StockItem = { id: number; text: string; created_at: string }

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

export type Blended = {
  words: [string, string]
  similar: SimilarWord[]
  notice: string | null
}

export function expand(
  word: string,
  { offset = 0, limit = 8 }: { offset?: number; limit?: number } = {},
): Promise<Expanded> {
  const q = new URLSearchParams({ word, offset: String(offset), limit: String(limit) })
  return request<Expanded>(`/api/expand?${q}`)
}

// 2語の「あいだ」にある言葉。w を2回くり返す形で呼ぶ（言葉にカンマが入ってもよいように）
export function blend(a: string, b: string, limit = 6): Promise<Blended> {
  const q = new URLSearchParams()
  q.append('w', a)
  q.append('w', b)
  q.set('limit', String(limit))
  return request<Blended>(`/api/blend?${q}`)
}

export function listStock(): Promise<StockItem[]> {
  return request<StockItem[]>('/api/stock')
}

export function addStock(text: string): Promise<StockItem> {
  return request<StockItem>('/api/stock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })
}

export function removeStock(id: number): Promise<void> {
  return request<void>(`/api/stock/${id}`, { method: 'DELETE' })
}
