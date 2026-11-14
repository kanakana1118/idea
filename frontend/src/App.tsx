import { useEffect, useState } from 'react'
import { NetView } from './components/NetView'
import { StartConfirm } from './components/StartConfirm'
import { StartInput } from './components/StartInput'
import { Status } from './components/Status'
import { ZoomButtons } from './components/ZoomButtons'
import {
  LEVEL_COUNT,
  typedWords,
  useIdea,
  type LabelMode,
  type LineMode,
  type Size,
  type WidthBasis,
} from './useIdea'

const LINE_MODES: [LineMode, string][] = [
  ['tree', '木だけ'],
  ['next', '次の段まで'],
  ['all', 'すべて'],
]
const LABEL_MODES: [LabelMode, string][] = [
  ['step', 'N個に1個'],
  ['free', '重ならないものだけ'],
]
const WIDTH_BASES: [WidthBasis, string][] = [
  ['all', '全部の線で比べる'],
  ['shown', '表示する線で比べる'],
]

const viewport = (): Size => ({ w: window.innerWidth, h: window.innerHeight })

function App() {
  // 画面の大きさが変わったら、カメラの計算に使う大きさを直す
  const [size, setSize] = useState<Size>(viewport)
  useEffect(() => {
    const onResize = () => setSize(viewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const idea = useIdea(size)

  return (
    <main className="app">
      {idea.screen === 'net' && <NetView idea={idea} size={size} />}
      <header className="top">
        {idea.screen === 'net' && idea.work ? (
          <>
            <p className="title">{idea.work.start_words.join('・')}</p>
            <p className="current">現在地: {idea.current}</p>
            <button type="button" onClick={idea.restart}>
              始まりに戻る
            </button>
            <div className="layout-switch">
              <span>配置</span>
              <button
                type="button"
                className={idea.layout === 'radial' ? 'on' : undefined}
                onClick={() => idea.setLayout('radial')}
              >
                放射状
              </button>
              <button
                type="button"
                className={idea.layout === 'map' ? 'on' : undefined}
                disabled={!idea.hasMap}
                onClick={() => idea.setLayout('map')}
              >
                地図
              </button>
              {!idea.hasMap && <span className="hint">地図は未作成（uv run python -m app.make_map）</span>}
            </div>
            <div className="layout-switch">
              <span>線</span>
              {LINE_MODES.map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={idea.lineMode === mode ? 'on' : undefined}
                  onClick={() => idea.setLineMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="layout-switch">
              <span>文字</span>
              {LABEL_MODES.map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={idea.labelMode === mode ? 'on' : undefined}
                  onClick={() => idea.setLabelMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="layout-switch">
              <span>太さ</span>
              {WIDTH_BASES.map(([basis, label]) => (
                <button
                  key={basis}
                  type="button"
                  className={idea.widthBasis === basis ? 'on' : undefined}
                  onClick={() => idea.setWidthBasis(basis)}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        ) : null}
        <Status health={idea.health} backendDown={idea.backendDown} />
      </header>
      {idea.screen === 'input' && (
        <StartInput
          inputs={idea.inputs}
          canSubmit={typedWords(idea.inputs).length > 0}
          busy={idea.busy}
          onChange={idea.setInput}
          onAdd={idea.addInput}
          onRemove={idea.removeInput}
          onSubmit={idea.toCards}
          onRandom={() => void idea.toCardsRandom()}
        />
      )}
      {idea.screen === 'confirm' && (
        <StartConfirm
          cards={idea.cards}
          level={idea.level}
          levels={LEVEL_COUNT}
          busy={idea.busy}
          onToggle={idea.toggleCard}
          onLevel={idea.setLevel}
          onReroll={() => void idea.reroll()}
          onBack={idea.back}
          onGenerate={() => void idea.generate()}
        />
      )}
      {idea.screen === 'net' && (
        <ZoomButtons
          onIn={() => idea.zoom(1.5, undefined, true)}
          onOut={() => idea.zoom(1 / 1.5, undefined, true)}
          onAll={idea.showAll}
          onText={idea.showText}
        />
      )}
      {idea.notice && (
        <p className="notice" role="status">
          {idea.notice}
        </p>
      )}
    </main>
  )
}

export default App
