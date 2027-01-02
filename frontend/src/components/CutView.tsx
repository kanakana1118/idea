import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import type { PickItem } from '../api'
import type { Rgb } from '../attrColor'
import {
  BONE_WIDTH,
  CUT_BOTTOM,
  CUT_TOP,
  DOT_HIT,
  ETCH_BONE_WIDTH,
  ETCH_RING_END,
  ETCH_TRAIL_WIDTH,
  TRAIL_ALPHA,
  TRAIL_WIDTH,
  cutLayoutFrom,
  dotTag,
  etchLines,
  etchTextEnd,
  hitTest,
  labelTag,
  segmentGroups,
  wordSize,
  type DotDraw,
  type EtchEnd,
  type EtchLine,
  type Hit,
  type LabelDraw,
  type Point,
  type Segment,
  type Size,
  type TagDraw,
} from '../layout'
import { readColor } from '../gl/color'
import type { LineBatch } from '../gl/lines'
import { useGlView } from '../gl/useGlView'
import { useLumen } from '../lumen'
import {
  EASE,
  ETCH_DRAW_MS,
  ETCH_DRAW_SPAN,
  ETCH_DRAW_STAGGER,
  ETCH_TEXT_MS,
  ETCH_WAIT_MS,
  GOLD_CORE_WIDTH,
  GOLD_GLOW_ALPHA,
  GOLD_GLOW_WIDTH,
  GOLD_RUN_MS,
  GOLD_STAGGER,
  GOLD_STAIN_MS,
  GOLD_STAIN_WIDTH,
  GOLD_TAIL,
  GOLD_TOTAL_MS,
  reducedMotion,
} from '../motion'
import { glLook } from '../stage'
import type { Tuning } from '../tuning'
import { MAX_RESULT_WORDS } from '../useIdea'

type Props = {
  picks: PickItem[] // ピックの全部（押した順。星座の線に使う）
  targets: PickItem[] // 削る対象（同じ言葉は1つ）
  cut: string[] // 外した語
  starts: string[]
  size: Size
  left: number // 左の欄の幅（px）。星座は、その右に収める
  right: number // 右に空ける幅（px。右の欄か、進む矢印）。星座は、その左に収める
  startFont: number // 文字の大きさ（px）
  wordFont: number
  wordSpacing: number // 言葉の字間（em）
  cutTuning: Tuning['cut']
  minScale: number // 星座を縮められる下限（camera.minScale）
  colorsKey: string // 色を変えたら変わる値（変わったら描き直す）
  glows: ReadonlyMap<string, Rgb> // 言葉ごとの属性の色（残す語のまわりの光。無い語は光らない）
  attrTuning: Tuning['attr'] // 属性の色の数（光の広がり・濃さ）
  look: Tuning['look'] // 見た目（面の明暗の差・お気に入りの印）
  favorites: ReadonlySet<string> // お気に入りの言葉（荷札を付ける。外した語の点にも）
  onToggle?: (word: string) => void // 省くと、読むだけ（完成品のページ。押しても変わらず、残した語にカーソルの変化も無い）
  hint?: string | null // いま手がかりを出している言葉（C7。削る画面で、その言葉のまわりに輪を出す）
  onHint?: (word: string | null) => void // 絵の上の言葉に当てた・外したことを知らせる（C7。削る画面）
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const NO_LINES: LineBatch[] = []
const HINT_PAD = 4 // 手がかりの輪を、文字の四角の外へ離す距離（px）
const HINT_DOT = 7 // 外した語（輪）に手がかりを出すときの、四角の一辺（px）
const SWAP_MS = 200 // 外す・戻すとき、その言葉の文字と輪が入れ替わる時間（ms。削る画面）
const SWAP_MIN = 0.01 // 入れ替わりの途中で、これ以下の濃さのものは描かない

/** 1つの言葉の、文字と輪の濃さ（入れ替わりの前後を、この形で持つ）。glow は文字のにじみの強さ（0〜1） */
type WordLook = { text: number; dot: number; glow: number }

type Pos = (word: string) => Point | undefined

/** 線刻の線を、画面の線にする。progress は、線ごとの引けた割合（0〜1。辿った順の番号から） */
function etchBatches(lines: EtchLine[], boneAlpha: number, progress: (index: number) => number): LineBatch[] {
  const trail: Segment[] = []
  const bone: Segment[] = []
  for (const l of lines) {
    if (!l.ok) continue
    const p = progress(l.index)
    if (p <= 0) continue
    const x2 = l.x1 + (l.x2 - l.x1) * p
    const y2 = l.y1 + (l.y2 - l.y1) * p
    if (l.kind === 'trail') trail.push({ x1: l.x1, y1: l.y1, x2, y2, width: ETCH_TRAIL_WIDTH, alpha: TRAIL_ALPHA })
    else bone.push({ x1: l.x1, y1: l.y1, x2, y2, width: ETCH_BONE_WIDTH, alpha: boneAlpha })
  }
  return [...segmentGroups(bone).map((g) => ({ ...g, color: 'line' as const })), ...segmentGroups(trail).map((g) => ({ ...g, color: 'accent' as const }))]
}

/** 金が走る（R5）: 辿った線（両端とも残す語）の上を、溶けた金のしずくが辿った順に走る。通り過ぎた線は、少し太くなって戻る（染みた跡）。ms は走り始めてからの時間 */
function goldBatches(lines: EtchLine[], ms: number): LineBatch[] {
  const trail = lines.filter((l) => l.kind === 'trail' && l.ok)
  const stagger = goldStagger(trail.length)
  const core: Segment[] = []
  const glow: Segment[] = []
  const stain: Segment[] = []
  trail.forEach((l, i) => {
    const at = (k: number) => ({ x: l.x1 + (l.x2 - l.x1) * k, y: l.y1 + (l.y2 - l.y1) * k })
    const u = (ms - i * stagger) / GOLD_RUN_MS
    if (u >= 1) {
      // 通り過ぎてから GOLD_STAIN_MS のあいだ、1.2px → GOLD_STAIN_WIDTH → 1.2px
      const s = ((u - 1) * GOLD_RUN_MS) / GOLD_STAIN_MS
      if (s < 1) {
        const w = ETCH_TRAIL_WIDTH + (GOLD_STAIN_WIDTH - ETCH_TRAIL_WIDTH) * Math.sin(Math.PI * s)
        stain.push({ x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, width: w, alpha: TRAIL_ALPHA })
      }
      return
    }
    if (u <= 0) return
    const head = EASE.standard(u) * (1 + GOLD_TAIL)
    const a = Math.max(0, head - GOLD_TAIL)
    const b = Math.min(1, head)
    if (b <= a) return
    const p = at(a)
    const q = at(b)
    core.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: GOLD_CORE_WIDTH, alpha: 1 })
    glow.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: GOLD_GLOW_WIDTH, alpha: GOLD_GLOW_ALPHA })
  })
  // 下から: にじみ・染みた跡・芯
  return [
    ...segmentGroups(glow).map((g) => ({ ...g, color: 'goldglow' as const, soft: true })),
    ...segmentGroups(stain).map((g) => ({ ...g, color: 'accent' as const })),
    ...segmentGroups(core).map((g) => ({ ...g, color: 'gold' as const })),
  ]
}

/** しずくのずらし（ms）。本数が多くて、しずくが走る全体が GOLD_TOTAL_MS を超えるときは縮める */
function goldStagger(n: number): number {
  return n > 1 ? Math.min(GOLD_STAGGER, (GOLD_TOTAL_MS - GOLD_RUN_MS) / (n - 1)) : 0
}

/** 金が走り終わる（染みた跡が戻る）までの時間（ms） */
function goldEnd(lines: EtchLine[]): number {
  const n = lines.filter((l) => l.kind === 'trail' && l.ok).length
  return Math.max(0, n - 1) * goldStagger(n) + GOLD_RUN_MS + GOLD_STAIN_MS
}

/**
 * 削る: 星座だけを Three.js で描く。星は、重ならないように押し広げて大きく置く（cutLayout）。
 * 残す語は文字、外した語は淡い点（カーソルを当てたときだけ薄い文字）。外した語につながる線は骨組みの線。
 * 言葉を押すと 外す ⇄ 戻す（onToggle があるとき）。星の位置は、外す・戻すでは動かさない。
 * 削る画面（線刻。GlStyle の etch）は、線が言葉の手前で止まり、外した語は中抜きの輪・文字は明朝体。
 * 入るとき（R3）は押し広げる動きと線を引く動きを1回出し、残す語が 11 語以上から 10 語以下になったときは金が走る（R5）。手がかりの輪は C7
 */
export function CutView({
  picks,
  targets,
  cut,
  starts,
  size,
  left,
  right,
  startFont,
  wordFont,
  wordSpacing,
  cutTuning,
  minScale,
  colorsKey,
  glows,
  attrTuning,
  look: lookTuning,
  favorites,
  onToggle,
  hint,
  onHint,
}: Props) {
  const { gap, maxScale, dotAlpha, hoverAlpha, boneAlpha } = cutTuning
  // 描き方: 削る画面（onToggle がある）は refine、完成品のページの星座（読むだけ）は done
  const lumen = useLumen()
  const look = useMemo(() => glLook(lookTuning, lumen, onToggle ? 'refine' : 'done'), [lookTuning, lumen, onToggle])
  const etch = look.style === 'etch'
  const enterMs = look.lumen.enterMs
  // 入るときの動きを出すか（この画面が現れたときの1回だけ。enterMs が 0・動きを減らす設定では出さない）
  const [enterOn] = useState(() => etch && enterMs > 0 && !reducedMotion())
  const enter = useRef<{ start: number | null } | null>(null)
  const gold = useRef<number | null>(null) // 金が走り始めた時刻
  const ringRef = useRef<HTMLDivElement>(null)
  const cutSet = useMemo(() => new Set(cut), [cut])
  // 外す・戻すの入れ替わり中の言葉: 変わる前の濃さと、始まった時刻（最初に描いたコマで決める）
  const swaps = useRef(new Map<string, { from: WordLook; start: number | null }>())

  // 言葉ごとの画面の位置（外す・戻すでは変わらない）
  const places = useMemo(() => {
    const startSet = new Set(starts)
    const area = { w: Math.max(1, size.w - left - right), h: Math.max(1, size.h - CUT_TOP - CUT_BOTTOM) }
    const items = targets.map((p) => ({ word: p.word, x: p.x, y: p.y, font: startSet.has(p.word) ? startFont : wordFont, spacing: wordSpacing }))
    const { to, from } = cutLayoutFrom(items, area, { gap, maxScale, minScale })
    // x, y は押し広げたあとの位置。fx, fy は押し広げる前（入るときの動きの始まり）
    const map = new Map<string, Point & { fx: number; fy: number; font: number; start: boolean }>()
    targets.forEach((p, i) => {
      map.set(p.word, {
        x: to[i].x + left,
        y: to[i].y + CUT_TOP,
        fx: from[i].x + left,
        fy: from[i].y + CUT_TOP,
        font: items[i].font,
        start: startSet.has(p.word),
      })
    })
    return map
  }, [targets, starts, size, left, right, startFont, wordFont, wordSpacing, gap, maxScale, minScale])

  // 押し広げたあとの位置
  const finalPos = useCallback<Pos>((word) => places.get(word), [places])
  // 線刻の、言葉の手前で止まる線（線刻のときだけ）。pos は言葉の位置
  const etchAt = useCallback(
    (pos: Pos) => (word: string) => {
      const pl = places.get(word)
      const q = pos(word)
      if (!pl || !q) return undefined
      const end: EtchEnd = cutSet.has(word) ? ETCH_RING_END : etchTextEnd(word, pl.font, wordSpacing)
      return { x: q.x, y: q.y, end }
    },
    [places, cutSet, wordSpacing],
  )
  const etchStatic = useMemo(() => (etch ? etchLines(picks, etchAt(finalPos), cutSet) : null), [etch, picks, etchAt, finalPos, cutSet])

  // 線: 両端とも残す語なら星座の線、片方でも外した語なら骨組みの線
  const batches = useMemo(() => {
    if (etchStatic) return etchBatches(etchStatic, boneAlpha, () => 1)
    const trail: Segment[] = []
    const bone: Segment[] = []
    picks.slice(1).forEach((b, i) => {
      const a = picks[i]
      if (a.word === b.word) return
      const p = places.get(a.word)
      const q = places.get(b.word)
      if (!p || !q) return
      if (cutSet.has(a.word) || cutSet.has(b.word)) {
        bone.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: BONE_WIDTH, alpha: boneAlpha })
      } else {
        trail.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, width: TRAIL_WIDTH, alpha: TRAIL_ALPHA })
      }
    })
    const out: LineBatch[] = [
      ...segmentGroups(bone).map((g) => ({ ...g, color: 'line' as const })),
      ...segmentGroups(trail).map((g) => ({ ...g, color: 'accent' as const })),
    ]
    return out
  }, [etchStatic, picks, cutSet, places, boneAlpha])

  // カーソルを当てている、外した語（このときだけ、薄い文字を出す）
  const [hover, setHover] = useState<string | null>(null)
  const hoverWord = hover !== null && cutSet.has(hover) ? hover : null

  // 言葉が落ち着いたときの、文字と輪の濃さ（入れ替わりの前後の絵。buildWords の出し分けと同じ）
  const lookOf = useCallback(
    (word: string, cuts: ReadonlySet<string>, hovered: string | null): WordLook =>
      !cuts.has(word)
        ? { text: 1, dot: 0, glow: 1 }
        : etch && hovered === word
          ? { text: hoverAlpha, dot: 0, glow: 0 }
          : { text: 0, dot: dotAlpha, glow: 0 },
    [etch, hoverAlpha, dotAlpha],
  )

  // 言葉（文字・点）と、押せる四角。pos は言葉の位置、fade は文字・点の濃さの倍率（入るときの動きで 0→1）。
  // shown は、入れ替わり中の言葉の、いま見せる文字・輪の濃さ（押せる四角と荷札は、入れ替わったあとの形のまま）
  const buildWords = useCallback(
    (pos: Pos, fade: number, shown?: ReadonlyMap<string, WordLook>) => {
      const labels: LabelDraw[] = []
      const dots: DotDraw[] = []
      const hits: Hit[] = []
      const tags: TagDraw[] = []
      const bg = shown && shown.size > 0 ? readColor('--bg', '#0b0d14') : null
      for (const p of targets) {
        const pl = places.get(p.word)
        const at = pos(p.word)
        if (!pl || !at) continue
        const box = wordSize(p.word, pl.font, wordSpacing)
        // glowK は、にじみの強さ。1 未満は、地の色へ寄せて薄くする（にじみは、濃さを持たず普通に重ねる層なので、色で薄くする）
        const label = (alpha: number, glowK: number): LabelDraw => {
          const g = glowK > SWAP_MIN ? (glows.get(p.word) ?? null) : null
          return {
            text: p.word,
            font: pl.font,
            spacing: wordSpacing,
            bold: pl.start,
            color: 'text',
            alpha: alpha * fade,
            sx: at.x,
            sy: at.y,
            glow: g && bg && glowK < 1 ? { r: bg.r + (g.r - bg.r) * glowK, g: bg.g + (g.g - bg.g) * glowK, b: bg.b + (g.b - bg.b) * glowK } : g,
          }
        }
        const sw = shown?.get(p.word)
        const dot = { sx: at.x, sy: at.y, alpha: dotAlpha * fade }
        if (!cutSet.has(p.word)) {
          if (!sw) labels.push(label(1, 1))
          hits.push({ text: p.word, x: at.x, y: at.y, w: box.w, h: box.h })
          if (favorites.has(p.word)) tags.push(labelTag({ text: p.word, font: pl.font, spacing: wordSpacing, sx: at.x, sy: at.y, alpha: fade }))
        } else {
          if (!sw && !(etch && hoverWord === p.word)) dots.push(dot) // 線刻は、文字を出すとき、輪を重ねない
          if (favorites.has(p.word)) tags.push(dotTag(dot))
          if (hoverWord === p.word) {
            if (!sw) labels.push(label(hoverAlpha, 0)) // 残す語だけ光らせる（外した語のカーソルを当てた文字には付けない）
            hits.push({ text: p.word, x: at.x, y: at.y, w: box.w, h: box.h })
          } else {
            hits.push({ text: p.word, x: at.x, y: at.y, w: DOT_HIT * 2, h: DOT_HIT * 2 })
          }
        }
        // 入れ替わり中: 文字と輪を、見せる濃さで両方描く
        if (sw) {
          if (sw.text > SWAP_MIN) labels.push(label(sw.text, sw.glow))
          if (sw.dot > SWAP_MIN) dots.push({ sx: at.x, sy: at.y, alpha: sw.dot * fade })
        }
      }
      return { labels, dots, hits, tags }
    },
    [targets, places, cutSet, hoverWord, dotAlpha, hoverAlpha, favorites, glows, etch, wordSpacing],
  )
  const words = useMemo(() => buildWords(finalPos, 1), [buildWords, finalPos])

  // 手がかりの輪（C7。削る画面）: 手がかりの言葉の文字の四角の外 4px（外した語は、輪のまわり）
  const ringAt = useCallback(
    (word: string, at: Point): CSSProperties => {
      const pl = places.get(word)
      const box = !pl ? { w: 0, h: 0 } : cutSet.has(word) ? { w: HINT_DOT, h: HINT_DOT } : wordSize(word, pl.font, wordSpacing)
      const w = box.w + HINT_PAD * 2
      const h = box.h + HINT_PAD * 2
      return { left: at.x - w / 2, top: at.y - h / 2, width: w, height: h }
    },
    [places, cutSet, wordSpacing],
  )
  const hintWord = etch && onToggle && hint && places.has(hint) ? hint : null
  const hintAt = hintWord !== null ? places.get(hintWord) : undefined

  const hitsRef = useRef(words.hits)
  const { containerRef, redraw, failed } = useGlView((view) => {
    view.setLook(look)
    let more = false
    let frameWords = words
    let pos: Pos = finalPos
    if (etch && etchStatic) {
      const now = performance.now()
      let lines = etchStatic
      let progress: (index: number) => number = () => 1
      let animating = false
      // 入るとき（R3）: 150ms 待って、enterMs かけて押し広げる。線は辿った順に引く。文字は最初の 200ms で現れる。毎コマ、線の止まる位置を計算し直す
      const en = enter.current
      if (en) {
        en.start ??= now
        const t = now - en.start
        const n = etchStatic.length
        const stagger = Math.min(ETCH_DRAW_STAGGER, ETCH_DRAW_SPAN / Math.max(1, n))
        const end = Math.max(ETCH_WAIT_MS + enterMs, n > 0 ? ETCH_WAIT_MS + (n - 1) * stagger + ETCH_DRAW_MS : 0, ETCH_TEXT_MS)
        if (t >= end) {
          enter.current = null
        } else {
          animating = true
          more = true
          const m = EASE.emphasized(clamp01((t - ETCH_WAIT_MS) / enterMs))
          pos = (word) => {
            const pl = places.get(word)
            return pl ? { x: pl.fx + (pl.x - pl.fx) * m, y: pl.fy + (pl.y - pl.fy) * m } : undefined
          }
          progress = (index) => EASE.standard(clamp01((t - ETCH_WAIT_MS - index * stagger) / ETCH_DRAW_MS))
          lines = etchLines(picks, etchAt(pos), cutSet)
          frameWords = buildWords(pos, clamp01(t / ETCH_TEXT_MS))
        }
      }
      // 外す・戻すの入れ替わり（enter の途中は出さない）: 変わる前の濃さから、いまの落ち着く濃さへ SWAP_MS で移す
      if (!animating && swaps.current.size > 0) {
        const shown = new Map<string, WordLook>()
        for (const [word, sw] of swaps.current) {
          sw.start ??= now
          const t = (now - sw.start) / SWAP_MS
          if (t >= 1) {
            swaps.current.delete(word)
            continue
          }
          const k = EASE.standard(clamp01(t))
          const to = lookOf(word, cutSet, hoverWord)
          shown.set(word, {
            text: sw.from.text + (to.text - sw.from.text) * k,
            dot: sw.from.dot + (to.dot - sw.from.dot) * k,
            glow: sw.from.glow + (to.glow - sw.from.glow) * k,
          })
        }
        if (shown.size > 0) {
          more = true
          frameWords = buildWords(pos, 1, shown)
        }
      }
      // 金が走る（R5）
      let run: LineBatch[] = NO_LINES
      if (gold.current !== null) {
        const g = now - gold.current
        if (g >= goldEnd(lines)) {
          gold.current = null
        } else {
          more = true
          run = goldBatches(lines, g)
        }
      }
      view.setLines(animating ? NO_LINES : batches)
      view.setLiveLines(animating ? [...etchBatches(lines, boneAlpha, progress), ...run] : run)
    } else {
      view.setLines(batches)
    }
    hitsRef.current = frameWords.hits
    if (ringRef.current && hintWord !== null) {
      const at = pos(hintWord)
      if (at) Object.assign(ringRef.current.style, Object.fromEntries(Object.entries(ringAt(hintWord, at)).map(([k, v]) => [k, `${v}px`])))
    }
    // 世界の座標を、そのまま画面の px にする（カメラは、画面の真ん中・拡大率 1）
    view.render({
      size,
      camera: { cx: size.w / 2, cy: size.h / 2, scale: 1 },
      labels: frameWords.labels,
      dots: frameWords.dots,
      tags: frameWords.tags,
      attr: attrTuning,
    })
    return more
  })
  useEffect(() => redraw(), [redraw, batches, words, size, colorsKey, attrTuning, look])

  // 外す・戻すの入れ替わり: 外した／残すが変わった言葉を見つけて、変わる前の濃さを控える。描き直しは、控えたあとに頼む
  // （描くのは次の描画の時なので、最初のコマは、必ず変わる前の濃さから始まる）。
  // カーソルを当てた・外しただけの変化、初めて現れたとき、入るときの動きの途中、動きを減らす設定では、入れ替えない
  const prevShape = useRef({ targets, cutSet, hoverWord })
  useEffect(() => {
    const prev = prevShape.current
    prevShape.current = { targets, cutSet, hoverWord }
    if (prev.targets !== targets || prev.cutSet === cutSet) return
    if (!etch || !onToggle || enter.current !== null || reducedMotion()) return
    const now = performance.now()
    let changed = false
    for (const p of targets) {
      const w = p.word
      if (prev.cutSet.has(w) === cutSet.has(w)) continue
      // 入れ替わりの途中で、また変わったときは、いま見えている濃さから始める
      const running = swaps.current.get(w)
      const before = lookOf(w, prev.cutSet, prev.hoverWord)
      let from = before
      if (running) {
        const k = running.start === null ? 0 : EASE.standard(clamp01((now - running.start) / SWAP_MS))
        from = {
          text: running.from.text + (before.text - running.from.text) * k,
          dot: running.from.dot + (before.dot - running.from.dot) * k,
          glow: running.from.glow + (before.glow - running.from.glow) * k,
        }
      }
      swaps.current.set(w, { from, start: null })
      changed = true
    }
    if (changed) redraw()
  }, [targets, cutSet, hoverWord, etch, onToggle, lookOf, redraw])

  // 入るときの動き: この画面が現れたときの1回だけ
  useEffect(() => {
    if (!enterOn) return
    enter.current = { start: null }
    redraw()
  }, [enterOn, redraw])

  // 金が走る（R5）: 残す語が 11 語以上から 10 語以下になった瞬間に1回（入ったときにすでに 10 語以下なら走らない。動きを減らす設定では出さない）
  const kept = useMemo(() => targets.filter((p) => !cutSet.has(p.word)).length, [targets, cutSet])
  const prevKept = useRef(kept)
  useEffect(() => {
    const was = prevKept.current
    prevKept.current = kept
    if (etch && onToggle && was > MAX_RESULT_WORDS && kept <= MAX_RESULT_WORDS && !reducedMotion()) {
      gold.current = performance.now()
      redraw()
    }
  }, [kept, etch, onToggle, redraw])

  useEffect(() => {
    hitsRef.current = words.hits
  }, [words])

  // 絵の上の言葉に当てたら、手がかりを知らせる（C7。削る画面）
  const sentHint = useRef<string | null>(null)
  const sendHint = (word: string | null) => {
    if (!etch || !onToggle || !onHint || sentHint.current === word) return
    sentHint.current = word
    onHint(word)
  }

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const word = hitTest(hitsRef.current, { x: e.clientX, y: e.clientY })
    if (word !== null) onToggle?.(word)
  }
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const word = hitTest(hitsRef.current, { x: e.clientX, y: e.clientY })
    e.currentTarget.style.cursor = word !== null && onToggle ? 'pointer' : ''
    setHover(word)
    sendHint(word)
  }

  return (
    <div
      className="cut-view"
      role="group"
      aria-label="星座"
      onClick={onClick}
      onMouseMove={onMove}
      onMouseLeave={() => {
        setHover(null)
        sendHint(null)
      }}
      ref={containerRef}
    >
      {hintWord !== null && hintAt && <div className="cut-hint-ring" ref={ringRef} style={ringAt(hintWord, hintAt)} />}
      {failed && <p className="gl-failed">この環境では星座を描けません（WebGL が使えません）</p>}
    </div>
  )
}
