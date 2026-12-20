// 画面の切り替え「形の窓」（C6。lumen）。ブラウザの View Transitions（画面の前と後を撮って、間を動かす機能）で、
// 前の画面は見えたまま、押した所から、行き先の段階の形の窓が開き、中に次の画面が見える。
// 形の計算は純粋な関数（wipeClip・wipeFull・wipeEdgePath）。runWipe が、操作を包んで窓を動かす
import { flushSync } from 'react-dom'
import { reducedMotion } from './motion'
import type { Stage } from './stage'

/** 窓の始まりの大きさ（半径。角丸の四角は一辺の半分、多角形は外接円の半径）。px */
export const WIPE_R0 = 8

/** 角丸の四角の丸み（一辺に対する割合）。StageGlyph と同じ */
const ROUND = 0.28

/** 窓の縁の線を、窓の内側に置く間（px）と、線の太さ（px） */
const EDGE_INSET = 3
const EDGE_WIDTH = 1.5

/** 中心 (cx, cy)・半径 r の多角形の頂点（頂点が上）。px */
function polyPoints(stage: Stage, cx: number, cy: number, r: number): [number, number][] {
  const n = stage === 'refine' ? 6 : 4
  return Array.from({ length: n }, (_, i) => {
    const a = (-90 + (360 / n) * i) * (Math.PI / 180)
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  })
}

const px = (v: number) => `${Math.round(v * 100) / 100}px`

/**
 * 窓の `clip-path` の値。stage は行き先の段階（準備＝円・探索＝角丸の四角・純化＝六角形・完成＝ひし形）、
 * (cx, cy) は中心（画面の座標）、r は半径。始まりと終わりで頂点の数が同じなので、間は滑らかにつながる
 */
export function wipeClip(stage: Stage, cx: number, cy: number, r: number): string {
  switch (stage) {
    case 'prep':
      return `circle(${px(r)} at ${px(cx)} ${px(cy)})`
    case 'explore':
      // inset は、画面の四辺からの内側の長さ。右と下は、画面の幅・高さからの引き算（% は画面の大きさ）
      return `inset(${px(cy - r)} calc(100% - ${px(cx + r)}) calc(100% - ${px(cy + r)}) ${px(cx - r)} round ${px(2 * r * ROUND)})`
    default:
      return `polygon(${polyPoints(stage, cx, cy, r)
        .map(([x, y]) => `${px(x)} ${px(y)}`)
        .join(', ')})`
  }
}

/** 窓が画面を全部おおうのに要る半径。画面の幅 w・高さ h、中心 (cx, cy)。形ごとに、いちばん遠い角まで届く大きさ（少し余裕をみる） */
export function wipeFull(stage: Stage, cx: number, cy: number, w: number, h: number): number {
  const dx = Math.max(cx, w - cx)
  const dy = Math.max(cy, h - cy)
  const corner = Math.hypot(dx, dy)
  switch (stage) {
    case 'prep':
      return corner + 2
    case 'explore':
      return Math.max(dx, dy) * 1.25 + 2 // 角丸の四角（丸み 28%）の角が、画面の角を切らない大きさ
    case 'refine':
      return corner / Math.cos(Math.PI / 6) + 2 // 六角形の内接円（0.866 倍）が角まで届く
    case 'done':
      return corner * Math.SQRT2 + 2 // ひし形の内接円（0.707 倍）が角まで届く
  }
}

/** 窓の縁の線の形（SVG の path の d。窓の内側 EDGE_INSET の所）。始まりと終わりで命令の並びが同じなので、d の動きでつながる */
export function wipeEdgePath(stage: Stage, cx: number, cy: number, r: number): string {
  // 辺から内側へ EDGE_INSET 離れるように、外接の半径を縮める（多角形は頂点まで、辺までの距離の 1/cos 倍）
  const back = stage === 'refine' ? EDGE_INSET / Math.cos(Math.PI / 6) : stage === 'done' ? EDGE_INSET * Math.SQRT2 : EDGE_INSET
  const e = Math.max(0.5, r - back)
  const f = (v: number) => (Math.round(v * 100) / 100).toString()
  switch (stage) {
    case 'prep':
      return `M ${f(cx - e)} ${f(cy)} A ${f(e)} ${f(e)} 0 1 0 ${f(cx + e)} ${f(cy)} A ${f(e)} ${f(e)} 0 1 0 ${f(cx - e)} ${f(cy)} Z`
    case 'explore': {
      const o = 2 * e * ROUND
      const [x0, y0, x1, y1] = [cx - e, cy - e, cx + e, cy + e]
      return `M ${f(x0 + o)} ${f(y0)} H ${f(x1 - o)} A ${f(o)} ${f(o)} 0 0 1 ${f(x1)} ${f(y0 + o)} V ${f(y1 - o)} A ${f(o)} ${f(o)} 0 0 1 ${f(x1 - o)} ${f(y1)} H ${f(x0 + o)} A ${f(o)} ${f(o)} 0 0 1 ${f(x0)} ${f(y1 - o)} V ${f(y0 + o)} A ${f(o)} ${f(o)} 0 0 1 ${f(x0 + o)} ${f(y0)} Z`
    }
    default:
      return `M ${polyPoints(stage, cx, cy, e)
        .map(([x, y]) => `${f(x)} ${f(y)}`)
        .join(' L ')} Z`
  }
}

/** 縁の線の色（行き先の段階の色。探索＝白・純化＝黄・完成＝赤・準備＝文字の色） */
const EDGE_COLOR: Record<Stage, string> = { prep: 'var(--text)', explore: '#ffffff', refine: 'var(--yellow)', done: 'var(--red)' }

// ---- ここから下は、画面を触る部分 ----

/** 最後に押した所（画面の座標）。窓は、ここから開く */
let lastOrigin: { x: number; y: number; at: number } | null = null

/** 押した所を覚える。キーボードの操作（座標が無い）は、押した部品のまん中。App が lumen のあいだだけ呼ぶ。戻り値は後片付け */
export function trackWipeOrigin(): () => void {
  const onClick = (e: MouseEvent) => {
    if (e.detail === 0 || (e.clientX === 0 && e.clientY === 0)) {
      const el = e.target instanceof Element ? e.target : null
      const r = el?.getBoundingClientRect()
      lastOrigin = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, at: Date.now() } : null
    } else {
      lastOrigin = { x: e.clientX, y: e.clientY, at: Date.now() }
    }
  }
  window.addEventListener('click', onClick, true)
  return () => window.removeEventListener('click', onClick, true)
}

let running = false

const curve = () => getComputedStyle(document.documentElement).getPropertyValue('--ease-emph').trim() || 'cubic-bezier(0.2, 0, 0, 1)'

/**
 * 段階が変わる操作 op を、形の窓で包む。op は同期で画面を替える（flushSync で、DOM が次の画面になってから撮る）。
 * 行き先の段階は、op のあとの `<html data-stage>` から取る（同じ段階なら、窓は出さない）。
 * ms は窓の長さ。0・動きを減らす設定・View Transitions が無いブラウザ・窓が動いている間は、op をそのまま呼ぶ。
 * 窓を出している間は `<html data-wipe>` を付ける（wipe.css が、前後の絵の初めからの動きを止める）
 */
export function runWipe(op: () => void, ms: number): void {
  const root = document.documentElement
  if (running || ms <= 0 || reducedMotion() || typeof document.startViewTransition !== 'function') {
    op()
    return
  }
  running = true
  const before = root.dataset.stage
  const from = lastOrigin && Date.now() - lastOrigin.at < 3000 ? lastOrigin : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
  const cx = from.x
  const cy = from.y
  let dest: Stage | null = null
  let edge: SVGSVGElement | null = null

  root.dataset.wipe = ''
  const done = () => {
    running = false
    delete root.dataset.wipe
    edge?.remove()
  }
  let transition: ViewTransition
  try {
    transition = document.startViewTransition(() => {
      flushSync(op)
      const now = root.dataset.stage as Stage | undefined
      if (!now || now === before) return // 段階が変わらなかった（窓は出さない）
      dest = now
      // 窓の縁の線。この要素だけを別に撮らせて、窓の絵の上に出す
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('class', 'wipe-edge')
      svg.setAttribute('aria-hidden', 'true')
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', wipeEdgePath(now, cx, cy, WIPE_R0))
      path.setAttribute('fill', 'none')
      path.setAttribute('stroke', EDGE_COLOR[now])
      path.setAttribute('stroke-width', String(EDGE_WIDTH))
      svg.appendChild(path)
      document.body.appendChild(svg)
      edge = svg
    })
  } catch {
    done()
    op()
    return
  }
  transition.ready
    .then(() => {
      if (!dest) return
      const w = window.innerWidth
      const h = window.innerHeight
      const r1 = wipeFull(dest, cx, cy, w, h)
      const easing = curve()
      root.animate(
        { clipPath: [wipeClip(dest, cx, cy, WIPE_R0), wipeClip(dest, cx, cy, r1)] },
        { duration: ms, easing, fill: 'forwards', pseudoElement: '::view-transition-new(root)' },
      )
      const path = edge?.querySelector('path')
      if (path && edge) {
        try {
          path.animate({ d: [`path("${wipeEdgePath(dest, cx, cy, WIPE_R0)}")`, `path("${wipeEdgePath(dest, cx, cy, r1)}")`] }, { duration: ms, easing, fill: 'forwards' })
        } catch {
          edge.remove() // この版のブラウザは d を動かせない: 縁の線は省く
        }
        // 最後の 20% で消える
        edge.animate({ opacity: [1, 1, 0], offset: [0, 0.8, 1] }, { duration: ms, easing: 'linear', fill: 'forwards' })
      }
    })
    .catch(() => {})
  transition.finished.then(done, done)
}
