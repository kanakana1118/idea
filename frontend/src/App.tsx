import { useCallback, useEffect, useMemo, useState } from 'react'
import { ConfirmDialog } from './components/ConfirmDialog'
import { CutList } from './components/CutList'
import { CutView } from './components/CutView'
import { DebugPanel } from './components/DebugPanel'
import { MemoPanel } from './components/MemoPanel'
import { NetView } from './components/NetView'
import { PickList } from './components/PickList'
import { Prep } from './components/Prep'
import { ResultList } from './components/ResultList'
import { ResultPanel } from './components/ResultPanel'
import { ResumeChoice } from './components/ResumeChoice'
import { SealOverlay } from './components/SealOverlay'
import { Status } from './components/Status'
import { VesselPicker } from './components/VesselPicker'
import { VialPanel } from './components/VialPanel'
import { ZoomButtons } from './components/ZoomButtons'
import { colorByWord } from './attrColor'
import { PANEL_W } from './layout'
import { STAGE_MS } from './motion'
import { refineMix, stageOf } from './stage'
import { COLOR_STYLE_ID, FILE_TUNING, stageCss, type Tuning } from './tuning'
import { buildVialInput, type AttrsOf, type Vessel } from './vial'
import {
  LEVEL_COUNT,
  MAX_MEMO,
  MAX_RESULT_WORDS,
  useIdea,
  type Size,
} from './useIdea'

const viewport = (): Size => ({ w: window.innerWidth, h: window.innerHeight })

function App() {
  // 画面の大きさが変わったら、カメラの計算に使う大きさを直す
  const [size, setSize] = useState<Size>(viewport)
  useEffect(() => {
    const onResize = () => setSize(viewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // 調整できる数と色（デバッグ画面。初期値は tuning.json）。saved は、最後にコードに書き込んだ（または読み込んだ）値
  const [tuning, setTuning] = useState<Tuning>(FILE_TUNING)
  const [saved, setSaved] = useState<Tuning>(FILE_TUNING)
  const [debugOpen, setDebugOpen] = useState(false)
  const dirty = useMemo(() => JSON.stringify(tuning) !== JSON.stringify(saved), [tuning, saved])
  const colorsKey = useMemo(() => JSON.stringify(tuning.colors), [tuning.colors])

  const idea = useIdea(size, tuning)
  const { notify } = idea
  // 星座（削る画面・詳細ページ）の、言葉ごとの属性の色
  const cutGlows = useMemo(() => colorByWord(idea.work?.nodes ?? [], tuning.attr.chroma), [idea.work, tuning.attr.chroma])
  const resultGlows = useMemo(() => colorByWord(idea.resultWork?.nodes ?? [], tuning.attr.chroma), [idea.resultWork, tuning.attr.chroma])

  // 小瓶: 言葉ごとの属性（完成品のページ・瓶を選ぶ画面）と、瓶を選ぶ画面・密閉の演出の入力
  const resultAttrs = useMemo<AttrsOf>(() => Object.fromEntries((idea.resultWork?.nodes ?? []).map((n) => [n.text, n.attrs])), [idea.resultWork])
  const workAttrs = useMemo<AttrsOf>(() => Object.fromEntries((idea.work?.nodes ?? []).map((n) => [n.text, n.attrs])), [idea.work])
  const keptWords = useMemo(() => idea.cutTargets.map((p) => p.word).filter((w) => !idea.cut.includes(w)), [idea.cutTargets, idea.cut])
  const { vial: vialTuning, attr: attrTuning, effect: effectTuning } = tuning
  const vesselInput = useCallback(
    (vessel: Vessel) => buildVialInput(vessel, idea.work?.start_words ?? [], keptWords, workAttrs, vialTuning, attrTuning.chroma, effectTuning.threshold),
    [idea.work, keptWords, workAttrs, vialTuning, attrTuning.chroma, effectTuning.threshold],
  )
  const sealInput = useMemo(() => {
    const w = idea.sealing?.work
    if (!idea.sealing || !w?.result) return null
    const attrs: AttrsOf = Object.fromEntries(w.nodes.map((n) => [n.text, n.attrs]))
    return buildVialInput(idea.sealing.vessel, w.start_words, w.result.words, attrs, vialTuning, attrTuning.chroma, effectTuning.threshold, true)
  }, [idea.sealing, vialTuning, attrTuning.chroma, effectTuning.threshold])

  // 色: tuning.json の値から作った CSS を、<style>（main.tsx が入れた）に入れ直す
  useEffect(() => {
    const el = document.getElementById(COLOR_STYLE_ID)
    if (el) el.textContent = stageCss(tuning.colors)
  }, [tuning.colors])

  // Ctrl+Alt+Shift+D（Mac も Ctrl・Option）で、デバッグ画面を開く・閉じる。Chrome・Edge の標準のショートカットと重ならないよう、3つのキーを押す形にした
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.shiftKey && !e.metaKey && e.code === 'KeyD') {
        e.preventDefault()
        setDebugOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** 「コードに書き込む」: 開発用のサーバー（npm run dev）に、tuning.json を書き換えてもらう */
  const saveTuning = useCallback(async () => {
    try {
      const res = await fetch('/__tuning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tuning),
      })
      const body: unknown = await res.json().catch(() => null)
      if (!res.ok || typeof body !== 'object' || body === null || !('ok' in body)) {
        const detail = typeof body === 'object' && body !== null && 'error' in body ? String(body.error) : `${res.status}`
        throw new Error(detail)
      }
      setSaved(tuning)
      notify('tuning.json に書き込みました（git の差分で確かめて、コミットしてください）')
    } catch (e) {
      notify(`書き込めませんでした（npm run dev で開いたときだけ書き込めます）: ${e instanceof Error ? e.message : String(e)}`)
    }
  }, [tuning, notify])

  // 画面モード: <html> に data-stage（純化のときは --refine-mix も）を付けると、index.css の色と角の丸みが切り替わる。
  // 切り替わった直後の STAGE_MS のあいだだけ data-switching を付けて、滑らかに移す
  // 密閉の演出で栓をしたら、画面は赤（演出の間は、黄のまま）
  const stage = idea.sealing?.sealed ? 'done' : stageOf(idea.screen)
  const mix = stage === 'refine' ? (idea.sealing ? 1 : refineMix(idea.cutTotal, idea.remaining)) : null
  useEffect(() => {
    const root = document.documentElement
    root.dataset.stage = stage
    if (mix === null) root.style.removeProperty('--refine-mix')
    else root.style.setProperty('--refine-mix', String(mix))
    root.dataset.switching = ''
    const timer = window.setTimeout(() => delete root.dataset.switching, STAGE_MS + 50)
    return () => window.clearTimeout(timer)
  }, [stage, mix])

  return (
    <main className="app">
      {(idea.screen === 'net' || (idea.screen === 'result' && idea.resultMode === 'net')) && (
        <NetView idea={idea} size={size} colorsKey={colorsKey} />
      )}
      <header className="top">
        {idea.screen === 'net' && idea.work ? (
          <>
            <p className="title">{idea.work.start_words.join('・')}</p>
            <button type="button" onClick={idea.restart}>
              始まりに戻る
            </button>
          </>
        ) : null}
        {idea.screen === 'cut' && idea.work ? (
          <>
            <p className="title">{idea.work.start_words.join('・')}</p>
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
            <div className="mode-switch" role="group" aria-label="見せ方">
              <button type="button" aria-pressed={idea.resultMode === 'stars'} onClick={() => idea.setResultMode('stars')}>
                星座
              </button>
              <button type="button" aria-pressed={idea.resultMode === 'net'} onClick={() => idea.setResultMode('net')}>
                当時の網
              </button>
            </div>
          </>
        ) : null}
        {idea.screen !== 'results' && idea.screen !== 'result' && idea.screen !== 'vessel' && (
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
      {idea.screen === 'prep' && (
        <Prep
          inputs={idea.inputs}
          candidates={idea.candidates}
          candidatesFailed={idea.candidatesFailed}
          level={idea.level}
          levels={LEVEL_COUNT}
          busy={idea.busy}
          onChange={idea.setInput}
          onAdd={idea.addInput}
          onRemove={idea.removeInput}
          onCandidate={idea.addCandidate}
          favorites={idea.favorites}
          onReroll={idea.rerollCandidates}
          onLevel={idea.setLevel}
          onGenerate={() => void idea.generate()}
        />
      )}
      {idea.screen === 'net' && (
        <>
          <PickList picks={idea.picks} onRemove={idea.removePick} onClear={() => void idea.clearPicks()} onCut={idea.goCut} />
          <ZoomButtons
            onIn={() => idea.zoom(1.5, undefined, true)}
            onOut={() => idea.zoom(1 / 1.5, undefined, true)}
            onAll={idea.showAll}
            onText={idea.showText}
          />
          {idea.undo && (
            <p className="undo panel" role="status">
              ピックを全部外しました
              <button type="button" onClick={idea.undoClear}>
                元に戻す
              </button>
            </p>
          )}
        </>
      )}
      {idea.screen === 'results' && (
        <ResultList
          results={idea.results}
          dotAlpha={tuning.cut.dotAlpha}
          vialTuning={vialTuning}
          chroma={attrTuning.chroma}
          threshold={effectTuning.threshold}
          colorsKey={colorsKey}
          onOpen={(id) => void idea.openResult(id)}
          onBack={idea.closeResults}
        />
      )}
      {idea.screen === 'result' && idea.resultWork && (
        <>
          {idea.resultWork.result && (
            <ResultPanel result={idea.resultWork.result} favorites={idea.favoriteSet} onFavorite={idea.toggleFavorite} />
          )}
          <VialPanel work={idea.resultWork} attrs={resultAttrs} tuning={tuning} colorsKey={colorsKey} notify={notify} />
          {idea.resultMode === 'net' ? (
            <ZoomButtons
              onIn={() => idea.zoom(1.5, undefined, true)}
              onOut={() => idea.zoom(1 / 1.5, undefined, true)}
              onAll={idea.showAll}
              onText={idea.showText}
            />
          ) : (
            idea.resultStars && (
              <CutView
                picks={idea.resultWork.picks}
                targets={idea.resultStars.targets}
                cut={idea.resultStars.cut}
                starts={idea.resultWork.start_words}
                size={size}
                left={PANEL_W}
                right={PANEL_W}
                startFont={tuning.text.startFont}
                wordFont={tuning.text.wordFont}
                cutTuning={tuning.cut}
                minScale={tuning.camera.minScale}
                colorsKey={colorsKey}
                glows={resultGlows}
                attrTuning={tuning.attr}
                favorites={idea.favoriteSet}
              />
            )
          )}
        </>
      )}
      {idea.screen === 'cut' && idea.work && (
        <CutList
          targets={idea.cutTargets}
          cut={idea.cut}
          remaining={idea.remaining}
          maxWords={MAX_RESULT_WORDS}
          onToggle={idea.toggleCut}
          favorites={idea.favoriteSet}
          onFavorite={idea.toggleFavorite}
        />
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
          right={PANEL_W}
          startFont={tuning.text.startFont}
          wordFont={tuning.text.wordFont}
          cutTuning={tuning.cut}
          minScale={tuning.camera.minScale}
          colorsKey={colorsKey}
          glows={cutGlows}
          attrTuning={tuning.attr}
          favorites={idea.favoriteSet}
          onToggle={idea.toggleCut}
        />
      )}
      {idea.screen === 'vessel' && idea.work && !idea.sealing && (
        <VesselPicker inputOf={vesselInput} colorsKey={colorsKey} busy={idea.busy} onChoose={(v) => void idea.chooseVessel(v)} onBack={idea.cancelVessel} />
      )}
      {idea.sealing && sealInput && (
        <SealOverlay
          input={sealInput}
          durationMs={vialTuning.sealMs}
          spin={vialTuning.spin}
          float={vialTuning.float}
          size={size}
          onSealed={idea.markSealed}
          onDone={idea.finishSeal}
        />
      )}
      {debugOpen && (
        <DebugPanel
          tuning={tuning}
          stage={stage}
          dirty={dirty}
          canRebuild={idea.screen === 'net' && idea.work !== null}
          busy={idea.busy}
          onChange={setTuning}
          onReset={() => setTuning(saved)}
          onSave={() => void saveTuning()}
          onRebuild={() => void idea.rebuild()}
          onClose={() => setDebugOpen(false)}
        />
      )}
      <ConfirmDialog confirm={idea.confirm} onAnswer={idea.answerConfirm} />
      {idea.notice && (
        <p className="notice panel" role="status">
          {idea.notice}
        </p>
      )}
    </main>
  )
}

export default App
