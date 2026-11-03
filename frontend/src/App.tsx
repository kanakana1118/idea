import { useEffect, useState } from 'react'
import { Controls } from './components/Controls'
import { Field } from './components/Field'
import { SearchBar } from './components/SearchBar'
import { Status } from './components/Status'
import { LEVELS, useIdea, type Size } from './useIdea'

const viewport = (): Size => ({ w: window.innerWidth, h: window.innerHeight })

function App() {
  // 画面の大きさが変わったら、配置を計算し直す（size が変わると placed が作り直される）
  const [size, setSize] = useState<Size>(viewport)
  useEffect(() => {
    const onResize = () => setSize(viewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const idea = useIdea(size)
  const empty = !idea.center

  return (
    <main className="app">
      <Field idea={idea} size={size} />
      <header className="top">
        <SearchBar big={empty} onSubmit={(w) => void idea.jump(w)} />
        <Status health={idea.health} backendDown={idea.backendDown} />
      </header>
      {idea.notice && (
        <p className="notice" role="status">
          {idea.notice}
        </p>
      )}
      <Controls
        level={idea.level}
        levels={LEVELS.length}
        onLevel={idea.setLevel}
        overview={idea.overview}
        onOverview={idea.toggleOverview}
        hasTrail={!empty}
        stock={idea.stock}
        onStockSelect={(w) => void idea.jump(w)}
        onStockRemove={(id) => void idea.removeFromStock(id)}
        disabled={empty}
      />
    </main>
  )
}

export default App
