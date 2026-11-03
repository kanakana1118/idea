import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import { SearchBar } from './components/SearchBar'
import { WordList } from './components/WordList'
import { Trail } from './components/Trail'
import { StockList } from './components/StockList'
import { Status } from './components/Status'

// 画面の見た目と操作は仮。使い回すのは、この骨組みと api.ts。
function App() {
  const [result, setResult] = useState<api.Expanded | null>(null)
  const [path, setPath] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stock, setStock] = useState<api.StockItem[]>([])
  const [health, setHealth] = useState<api.Health | null>(null)
  const [backendDown, setBackendDown] = useState(false)
  const latest = useRef(0) // 古い返事で、新しい結果を上書きしないための番号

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
    }
  }, [])

  const run = useCallback(
    async (word: string) => {
      const id = ++latest.current
      setLoading(true)
      setError(null)
      try {
        const data = await api.expand(word)
        if (id !== latest.current) return
        setResult(data)
        void refreshHealth()
        return data.word
      } catch (e) {
        if (id !== latest.current) return
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (id === latest.current) setLoading(false)
      }
    },
    [refreshHealth],
  )

  // 入力・一覧の言葉を押したとき: 道の末尾に足して広げる
  const go = async (word: string) => {
    const shown = await run(word)
    if (shown) setPath((p) => (p[p.length - 1] === shown ? p : [...p, shown]))
  }

  // 道の言葉を押したとき: その言葉まで戻る
  const back = async (index: number) => {
    const word = path[index]
    const shown = await run(word)
    if (shown) setPath((p) => p.slice(0, index + 1))
  }

  const addToStock = async (text: string) => {
    try {
      await api.addStock(text)
      await refreshStock()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const removeFromStock = async (id: number) => {
    try {
      await api.removeStock(id)
      await refreshStock()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const stocked = new Set(stock.map((s) => s.text))

  return (
    <main>
      <h1>idea（試作）</h1>
      <Status health={health} backendDown={backendDown} />
      <SearchBar loading={loading} onSubmit={go} />
      {loading && <p>読み込み中…</p>}
      {error && <p role="alert">エラー: {error}</p>}
      <Trail path={path} onBack={back} />
      {result && (
        <>
          <h2>
            {result.word}{' '}
            <button
              onClick={() => addToStock(result.word)}
              disabled={stocked.has(result.word)}
              title="ストックに入れる"
            >
              ＋
            </button>
          </h2>
          {result.notice && <p>{result.notice}</p>}
          <WordList
            title="つながり"
            items={result.links}
            stocked={stocked}
            onSelect={go}
            onStock={addToStock}
          />
          <WordList
            title="近い言葉"
            items={result.similar}
            stocked={stocked}
            onSelect={go}
            onStock={addToStock}
          />
        </>
      )}
      <StockList items={stock} onSelect={go} onRemove={removeFromStock} />
    </main>
  )
}

export default App
