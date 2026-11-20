import { useEffect, useState } from 'react'
import { CutView } from './components/CutView'
import { MemoPanel } from './components/MemoPanel'
import { NetView } from './components/NetView'
import { PickList } from './components/PickList'
import { ResultList } from './components/ResultList'
import { ResultPanel } from './components/ResultPanel'
import { ResumeChoice } from './components/ResumeChoice'
import { StartConfirm } from './components/StartConfirm'
import { StartInput } from './components/StartInput'
import { Status } from './components/Status'
import { ZoomButtons } from './components/ZoomButtons'
import { PANEL_W } from './layout'
import {
  LEVEL_COUNT,
  MAX_MEMO,
  MAX_RESULT_WORDS,
  typedWords,
  useIdea,
  type LabelMode,
  type Size,
} from './useIdea'

const LABEL_MODES: [LabelMode, string][] = [
  ['step', 'N個に1個'],
  ['free', '重ならないものだけ'],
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
      {(idea.screen === 'net' || idea.screen === 'result') && <NetView idea={idea} size={size} />}
      <header className="top">
        {idea.screen === 'net' && idea.work ? (
          <>
            <p className="title">{idea.work.start_words.join('・')}</p>
            <p className="current">現在地: {idea.current ?? 'なし'}</p>
            <button type="button" onClick={idea.restart}>
              始まりに戻る
            </button>
            <button type="button" disabled={idea.picks.length === 0} onClick={idea.goCut}>
              削る
            </button>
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
          </>
        ) : null}
        {idea.screen === 'cut' && idea.work ? (
          <>
            <p className="title">{idea.work.start_words.join('・')}</p>
            <p className="current">
              残り {idea.remaining} 語（{MAX_RESULT_WORDS}語まで）
            </p>
            {idea.remaining > MAX_RESULT_WORDS && (
              <p className="warn">{MAX_RESULT_WORDS}語までにしてください</p>
            )}
            <button type="button" onClick={idea.backToNet}>
              網に戻る
            </button>
          </>
        ) : null}
        {idea.screen === 'result' && idea.resultWork ? (
          <>
            <p className="title">{idea.resultWork.start_words.join('・')}</p>
            <button type="button" onClick={idea.backToResults}>
              一覧へ
            </button>
          </>
        ) : null}
        {idea.screen !== 'results' && idea.screen !== 'result' && (
          <button type="button" onClick={idea.openResults}>
            完成品
          </button>
        )}
        <Status health={idea.health} backendDown={idea.backendDown} />
      </header>
      {idea.screen === 'resume' && idea.draft && (
        <ResumeChoice
          work={idea.draft}
          busy={idea.busy}
          onContinue={idea.continueDraft}
          onDiscard={() => void idea.discardDraft()}
        />
      )}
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
        <>
          <PickList picks={idea.picks} onRemove={idea.removePick} onClear={idea.clearPicks} />
          <ZoomButtons
            onIn={() => idea.zoom(1.5, undefined, true)}
            onOut={() => idea.zoom(1 / 1.5, undefined, true)}
            onAll={idea.showAll}
            onText={idea.showText}
          />
          {idea.undo && (
            <p className="undo" role="status">
              ピックを全部外しました
              <button type="button" onClick={idea.undoClear}>
                元に戻す
              </button>
            </p>
          )}
        </>
      )}
      {idea.screen === 'results' && (
        <ResultList results={idea.results} onOpen={(id) => void idea.openResult(id)} onBack={idea.closeResults} />
      )}
      {idea.screen === 'result' && (
        <>
          {idea.resultWork?.result && <ResultPanel result={idea.resultWork.result} />}
          <ZoomButtons
            onIn={() => idea.zoom(1.5, undefined, true)}
            onOut={() => idea.zoom(1 / 1.5, undefined, true)}
            onAll={idea.showAll}
            onText={idea.showText}
          />
        </>
      )}
      {idea.screen === 'cut' && idea.work && (
        <MemoPanel
          memo={idea.memo}
          maxLength={MAX_MEMO}
          remaining={idea.remaining}
          maxWords={MAX_RESULT_WORDS}
          busy={idea.busy}
          onChange={idea.setMemo}
          onComplete={() => void idea.completeCurrent()}
        />
      )}
      {idea.screen === 'cut' && idea.work && (
        <CutView
          picks={idea.picks}
          targets={idea.cutTargets}
          cut={idea.cut}
          starts={idea.work.start_words}
          size={size}
          left={PANEL_W}
          onToggle={idea.toggleCut}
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
