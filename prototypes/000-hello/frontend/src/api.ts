// バックエンド（/api）との通信。型つき。本番でもそのまま使う。

export type Health = {
  ok: boolean
  embed: boolean
  embed_model: string
  words: number
  vectors: number
}

export type LinkedWord = { text: string }
export type SimilarWord = { text: string; score: number }

export type Expanded = {
  word: string
  links: LinkedWord[]
  similar: SimilarWord[]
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

export function expand(word: string): Promise<Expanded> {
  return request<Expanded>(`/api/expand?word=${encodeURIComponent(word)}`)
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
