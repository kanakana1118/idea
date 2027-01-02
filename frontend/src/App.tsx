import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { BottleDialog } from './components/BottleDialog'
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
import { VialPanel } from './components/VialPanel'
import { ResumeChoice } from './components/ResumeChoice'
import { Snackbar } from './components/Snackbar'
import { Status } from './components/Status'
import { Backdrop } from './components/Backdrop'
import { StageNext } from './components/StageNext'
import { StageRail } from './components/StageRail'
import { FlaskEntry } from './components/FlaskEntry'
import { readDialDots, type DialDot } from './dialDots'
import { SealOverlay } from './components/SealOverlay'
import { ZoomButtons } from './components/ZoomButtons'
import { colorByWord } from './attrColor'
import { BackIcon, ShelvesIcon } from './icons'
import { exportFileName, resultText, savePng } from './export'
import { keptItems } from './vial'
import { CUT_BOTTOM, CUT_TOP, nextWidth, PANEL_W } from './layout'
import { LumenContext } from './lumen'
import { LEAVE_MS, reducedMotion, STAGE_MS } from './motion'
import { runWipe, trackWipeOrigin } from './wipe'
import { refineMix, stageOf } from './stage'
import { COLOR_STYLE_ID, FILE_TUNING, stageCss, trackingCss, type Tuning } from './tuning'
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

  // 完成品の小瓶: 残した語（選んだ順）と属性
  const resultItems = useMemo(
    () => (idea.resultWork?.result ? keptItems(idea.resultWork.result.words, Object.fromEntries(idea.resultWork.nodes.map((n) => [n.text, n.attrs]))) : []),
    [idea.resultWork],
  )
  const [exporting, setExporting] = useState(false)
  /** 「PNG を保存」: 小瓶＋星座＋言葉の画像（1080×1080）を作って、ダウンロードさせる */
  const savePicture = useCallback(async () => {
    const work = idea.resultWork
    const result = work?.result
    if (!work || !result || exporting) return
    setExporting(true)
    try {
      await savePng({ startWords: work.start_words, words: result.words, memo: result.memo, bottle: result.bottle, createdAt: result.created_at, picks: work.picks, items: resultItems }, tuning)
      notify(`画像を保存しました（${exportFileName(result.created_at)}）`)
    } catch (e) {
      notify(`保存できませんでした: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setExporting(false)
    }
  }, [idea.resultWork, exporting, resultItems, tuning, notify])
  /** 「文章をコピー」 */
  const copyText = useCallback(async () => {
    const work = idea.resultWork
    const result = work?.result
    if (!work || !result) return
    try {
      await navigator.clipboard.writeText(resultText({ startWords: work.start_words, words: result.words, memo: result.memo, bottle: result.bottle, createdAt: result.created_at }))
      notify('文章をコピーしました')
    } catch {
      notify('コピーできませんでした')
    }
  }, [idea.resultWork, notify])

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

  // お気に入りの印（デバッグ画面の「網と星座の見た目」）: <html> の data-tag。CSS が、印の形を切り替える
  useEffect(() => {
    document.documentElement.dataset.tag = tuning.look.tag
  }, [tuning.look.tag])

  // 画面の文字の字間（デバッグ画面の「文字とカメラ」）: <html> の --tracking。CSS が letter-spacing に使う
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--tracking', trackingCss(tuning.text.uiSpacing))
  }, [tuning.text.uiSpacing])

  // lumen の数。部品は useLumen() で受け取る
  const lumen = tuning.lumen
  // 一覧と絵の相互の手がかり（C7）と、削るへ進む前の「蒸発」の間（R0）。土台の段では、持って渡すだけ
  // 手がかりは、当てた画面の言葉として持つ（画面が替わったら無かったことにする。当てていた行・言葉が無くなると、離れた知らせ＝pointerleave・blur が来ず、次の画面に残るため）
  const [hintAt, setHintAt] = useState<{ word: string; screen: string } | null>(null)
  const hint = hintAt !== null && hintAt.screen === idea.screen ? hintAt.word : null
  const setHint = useCallback((word: string | null) => setHintAt(word === null ? null : { word, screen: idea.screen }), [idea.screen])
  const [leaving, setLeaving] = useState(false)
  const [flyFrom, setFlyFrom] = useState<Record<string, DialDot> | null>(null) // 「生成する」を押したときの、準備の円の点（lumen の P2。フラスコの粒の出発点）

  // 画面モード: <html> に data-stage（純化のときは --refine-mix も）を付けると、index.css の色と角の丸みが切り替わる。
  // 切り替わった直後の STAGE_MS のあいだだけ data-switching を付けて、滑らかに移す
  const stage = stageOf(idea.screen)
  const mix = stage === 'refine' ? refineMix(idea.cutTotal, idea.remaining) : null
  // 形の窓（C6）の中では、flushSync の中で（次の画面の絵が撮られる前に）data-stage が替わっている必要があるので、useLayoutEffect。
  // 窓を出している間（data-wipe）は、色が混ざる切り替え（data-switching）を付けない
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.stage = stage
    if (mix === null) root.style.removeProperty('--refine-mix')
    else root.style.setProperty('--refine-mix', String(mix))
    if (root.dataset.wipe !== undefined) {
      delete root.dataset.switching // 前の切り替えの途中なら、ここで終える（残ると、色の移りを待つ絵＝棚の瓶などが描かれない）
      return
    }
    root.dataset.switching = ''
    const timer = window.setTimeout(() => delete root.dataset.switching, STAGE_MS + 50)
    return () => window.clearTimeout(timer)
  }, [stage, mix])

  // 形の窓（C6）: 段階が変わる操作を包む。出さないとき（wipeMs が 0・動きを減らす設定・使えないブラウザ）は、操作をそのまま。
  // フラスコに入る演出・密閉の演出が出ている間も、重ねない。slow は長さの倍率（棚の開け閉めは 0.75）。行き先の段階は、操作のあとの data-stage から取る
  const wipeMs = lumen.wipeMs
  const wipeBusy = idea.entry !== null || idea.seal !== null
  useEffect(() => trackWipeOrigin(), [])
  const wipe = useCallback(
    (op: () => void, slow = 1) => {
      if (wipeMs <= 0 || wipeBusy) op()
      else runWipe(op, wipeMs * slow)
    },
    [wipeMs, wipeBusy],
  )

  // 削るへ進む（R0）: 網のピックしていない言葉・点・線を LEAVE_MS で消してから、形の窓で移る（待っている間の二度押しは無視する）。
  // 動きを減らす設定では、すぐ移る。蒸発の印（leaving）は、移る操作と同じときに戻す（窓の前の絵が、元に戻らないように）
  const leaveTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])
  const { goCut } = idea
  const onCut = useCallback(() => {
    if (leaveTimer.current !== undefined) return
    if (reducedMotion()) {
      wipe(goCut)
      return
    }
    setLeaving(true)
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = undefined
      wipe(() => {
        goCut()
        setLeaving(false)
      })
    }, LEAVE_MS)
  }, [wipe, goCut])

  // 掛け合わせ（019）の選ぶモード: 選んだ完成品の id（押した順）。選ぶモードでないときは null。完成品のページの「この瓶と掛け合わせる」が、棚に戻して始めるので、ここに持つ
  const [picking, setPicking] = useState<number[] | null>(null)
  const { startWith, backToResults } = idea
  /** 「この言葉で始める」: 準備の画面へ（作りかけがあれば、「初めから」と同じ確認。移る操作は形の窓で包む） */
  const onBlendStart = useCallback(
    async (words: string[], level: number) => {
      const ok = await startWith(words, level, (op) => wipe(op))
      if (ok) setPicking(null)
      return ok
    },
    [startWith, wipe],
  )
  // 棚の「戻る」（作った直後の棚では「>」）: 選ぶモードをやめて、形の窓で戻る
  const { closeResults } = idea
  const onShelfBack = useCallback(() => {
    setPicking(null)
    wipe(closeResults, 0.75)
  }, [wipe, closeResults])
  const openedResultId = idea.resultWork?.result?.id
  const onBlendFrom = useCallback(() => {
    if (openedResultId === undefined) return
    setPicking([openedResultId])
    backToResults()
  }, [openedResultId, backToResults])
  const blendable = (idea.results?.length ?? 0) >= 2

  // 知らせ（M3 の snackbar は同時に1つ。エラーなどの知らせを優先し、なければ「全部外す」の元に戻す）
  // 純化の背景の、星座を置く四角（CutView と同じ場所。削る画面の右は、進む矢印の幅だけ空ける）
  const nextW = nextWidth(tuning.next)
  const cutArea = useMemo(() => ({ x: PANEL_W, y: CUT_TOP, w: Math.max(1, size.w - PANEL_W - nextW), h: Math.max(1, size.h - CUT_TOP - CUT_BOTTOM) }), [size, nextW])
  // 準備の背景の星: 絞り込みの残る語数の割合（数えている途中は null）。「続きから」の画面は 1
  const keepRatio = idea.screen !== 'prep' ? 1 : idea.filterCount && idea.filterCount.total > 0 ? idea.filterCount.count / idea.filterCount.total : null

  const snack = idea.notice
    ? { text: idea.notice }
    : idea.screen === 'net' && idea.undo
      ? { text: 'ピックを全部外しました', action: { label: '元に戻す', onAction: idea.undoClear } }
      : null

  // 進む矢印（StageNext）の数を、CSS の変数で渡す（デバッグ画面で変えると、すぐ効く）
  const next = tuning.next
  const nextVars = {
    '--next-alpha': next.alpha,
    '--next-blocked-alpha': next.blockedAlpha,
    '--next-size': next.size,
    '--next-stroke': `${next.stroke}px`,
    '--next-hover-scale': next.hoverScale,
    '--next-hover-stroke': `${next.hoverStroke}px`,
    '--next-hit-w': `${next.hitW}px`,
    '--next-hit-h': `${next.hitH}px`,
    '--next-edge': `${next.edge}px`,
    '--next-width': `${nextW}px`,
  } as CSSProperties
  // 準備の、絞り込みの残りが 0語（生成できない）
  const noWords = idea.filterCount !== null && idea.filterCount.count === 0

  return (
    <LumenContext.Provider value={lumen}>
      <main className={debugOpen ? 'app debug-open' : 'app'} style={nextVars}>
        <Backdrop stage={stage} size={size} ratio={keepRatio} area={cutArea} grid={lumen.grid} />
        {(idea.screen === 'net' || (idea.screen === 'result' && idea.resultMode === 'net')) && (
          <NetView idea={idea} size={size} colorsKey={colorsKey} hint={hint} onHint={setHint} leaving={leaving} />
        )}
        <header className="top">
          {idea.screen === 'net' && idea.work ? (
            <>
              <p className="title">{idea.work.start_words.join('・')}</p>
              <md-text-button onClick={() => wipe(idea.restart)}>
                <md-icon slot="icon">
                  <BackIcon />
                </md-icon>
                始まりに戻る
              </md-text-button>
            </>
          ) : null}
          {idea.screen === 'cut' && idea.work ? (
            <>
              <p className="title">{idea.work.start_words.join('・')}</p>
              <md-text-button onClick={() => wipe(idea.backToNet)}>
                <md-icon slot="icon">
                  <BackIcon />
                </md-icon>
                網に戻る
              </md-text-button>
            </>
          ) : null}
          {idea.screen === 'result' && idea.resultWork ? (
            <>
              <p className="title">{idea.resultWork.start_words.join('・')}</p>
              <md-text-button onClick={idea.backToResults}>
                <md-icon slot="icon">
                  <BackIcon />
                </md-icon>
                一覧へ
              </md-text-button>
              <md-tabs
                className="mode-tabs"
                aria-label="見せ方"
                activeTabIndex={idea.resultMode === 'stars' ? 0 : 1}
                onchange={(e) => idea.setResultMode((e.currentTarget as unknown as { activeTabIndex: number }).activeTabIndex === 0 ? 'stars' : 'net')}
              >
                <md-secondary-tab>星座</md-secondary-tab>
                <md-secondary-tab>当時の網</md-secondary-tab>
              </md-tabs>
            </>
          ) : null}
          {idea.screen !== 'results' && idea.screen !== 'result' && (
            <md-text-button onClick={() => wipe(idea.openResults, 0.75)}>
              <md-icon slot="icon">
                <ShelvesIcon />
              </md-icon>
              完成品
            </md-text-button>
          )}
          <Status health={idea.health} backendDown={idea.backendDown} />
          <StageRail stage={stage} loop={idea.screen === 'results' && picking !== null} />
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
            homeIndex={idea.homeIndex}
            level={idea.level}
            levels={LEVEL_COUNT}
            busy={idea.busy}
            spacing={tuning.text.uiSpacing}
            onChange={idea.setInput}
            onAdd={idea.addInput}
            onRemove={idea.removeInput}
            onHome={idea.setHome}
            onCandidate={idea.addCandidate}
            favorites={idea.favorites}
            onReroll={idea.rerollCandidates}
            onLevel={idea.setLevel}
            filter={idea.filter}
            filterCount={idea.filterCount}
            onFilter={idea.toggleFilter}
            onFilterClear={idea.clearFilter}
          />
        )}
        {idea.screen === 'prep' && (
          <StageNext
            to="explore"
            label={idea.busy ? '網を作っています…' : '生成する'}
            blocked={!idea.homeReady || noWords}
            busy={idea.busy}
            reason={!idea.homeReady ? '歩き始める言葉の欄に、言葉を入れてください' : noWords ? '絞り込むと0語です。条件をゆるめてください' : null}
            note={idea.busy ? '網を作っています…' : null}
            onGo={() => {
              setFlyFrom(lumen.fly > 0 ? readDialDots() : null)
              void idea.generate()
            }}
          />
        )}
        {idea.screen === 'net' && (
          <>
            <PickList picks={idea.picks} onRemove={idea.removePick} onClear={() => void idea.clearPicks()} glows={cutGlows} hint={hint} onHint={setHint} />
            <StageNext to="refine" label="削るへ進む" blocked={idea.picks.length === 0} reason="言葉を押すと、ピックになります" onGo={onCut} />
            <ZoomButtons
              left
              first={idea.viewMode === 'first'}
              onToggleView={idea.toggleView}
              onIn={() => (idea.viewMode === 'first' ? idea.dollyBy(1.5, true) : idea.zoom(1.5, undefined, true))}
              onOut={() => (idea.viewMode === 'first' ? idea.dollyBy(1 / 1.5, true) : idea.zoom(1 / 1.5, undefined, true))}
              onAll={idea.showAll}
              onText={idea.showText}
            />
          </>
        )}
        {idea.screen === 'results' && (
          <ResultList
            results={idea.results}
            tuning={tuning}
            size={size}
            colorsKey={colorsKey}
            onOpen={(id) => void idea.openResult(id)}
            onBack={idea.made ? null : onShelfBack}
            made={idea.made}
            sealed={idea.seal !== null}
            onMadeShown={idea.madeShown}
            onMadePlaced={idea.madePlaced}
            picking={picking}
            onPicking={setPicking}
            level={idea.level}
            onStart={onBlendStart}
          />
        )}
        {idea.screen === 'results' && idea.made && <StageNext to="prep" label="準備に戻る" onGo={onShelfBack} />}
        {idea.screen === 'result' && idea.resultWork && (
          <>
            {idea.resultWork.result && (
              <ResultPanel result={idea.resultWork.result} favorites={idea.favoriteSet} onFavorite={idea.toggleFavorite} />
            )}
            {idea.resultWork.result && (
              <VialPanel result={idea.resultWork.result} items={resultItems} startWords={idea.resultWork.start_words} tuning={tuning} colorsKey={colorsKey} busy={exporting} onSave={() => void savePicture()} onCopy={() => void copyText()} onBlend={blendable ? onBlendFrom : undefined} />
            )}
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
                  wordSpacing={tuning.text.wordSpacing}
                  cutTuning={tuning.cut}
                  minScale={tuning.camera.minScale}
                  colorsKey={colorsKey}
                  glows={resultGlows}
                  attrTuning={tuning.attr}
                  look={tuning.look}
                  favorites={idea.favoriteSet}
                />
              )
            )}
          </>
        )}
        {idea.screen === 'cut' && idea.work && (
          <div className="side-panel panel cut-side">
            <CutList
              targets={idea.cutTargets}
              cut={idea.cut}
              remaining={idea.remaining}
              maxWords={MAX_RESULT_WORDS}
              onToggle={idea.toggleCut}
              favorites={idea.favoriteSet}
              onFavorite={idea.toggleFavorite}
              hint={hint}
              onHint={setHint}
            />
            <MemoPanel memo={idea.memo} maxLength={MAX_MEMO} onChange={idea.setMemo} />
          </div>
        )}
        {idea.screen === 'cut' && idea.work && (
          <StageNext
            to="done"
            label="完成"
            blocked={idea.remaining < 1 || idea.remaining > MAX_RESULT_WORDS}
            busy={idea.busy}
            reason={
              idea.remaining > MAX_RESULT_WORDS
                ? `あと ${idea.remaining - MAX_RESULT_WORDS} 語外すと完成できます`
                : idea.remaining < 1
                  ? '言葉を1つ以上残してください'
                  : null
            }
            onGo={() => void idea.completeCurrent()}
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
            right={nextW}
            startFont={tuning.text.startFont}
            wordFont={tuning.text.wordFont}
            wordSpacing={tuning.text.wordSpacing}
            cutTuning={tuning.cut}
            minScale={tuning.camera.minScale}
            colorsKey={colorsKey}
            glows={cutGlows}
            attrTuning={tuning.attr}
            look={tuning.look}
            favorites={idea.favoriteSet}
            onToggle={idea.toggleCut}
            hint={hint}
            onHint={setHint}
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
        <BottleDialog choice={idea.bottleChoice} tuning={tuning} colorsKey={colorsKey} onAnswer={idea.answerBottle} />
        {idea.entry && <FlaskEntry entry={idea.entry} tuning={tuning} size={size} from={flyFrom} onDone={idea.finishEntry} />}
        {idea.seal && <SealOverlay seal={idea.seal} tuning={tuning} size={size} ready={idea.made?.shown === true} onClosed={idea.sealClosed} onEnd={idea.sealEnd} />}
        <Snackbar content={snack} />
      </main>
    </LumenContext.Provider>
  )
}

export default App
