// CSS の変数を、three で使う色と濃さにする。
// 変数は、見えない要素（.gl-probe）に当てて、計算後の色を読む。こうすると、rgba(...) の濃さも、
// 純化の color-mix も読める。要素を使い回すので、画面モードが変わるときの transition（index.css）の途中の色も読める。
export type Rgba = { r: number; g: number; b: number; a: number } // r, g, b は 0〜1

const num = (s: string) => (s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s))

/** 色の文字列を読む。`#rgb`・`#rrggbb`・`rgb()`・`rgba()`・`color(srgb r g b / a)` に対応。読めなければ null */
export function parseColor(input: string): Rgba | null {
  const s = input.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3,8})$/.exec(s)
  if (hex) {
    let h = hex[1]
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
    if (h.length !== 6 && h.length !== 8) return null
    const v = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255
    return { r: v(0), g: v(2), b: v(4), a: h.length === 8 ? v(6) : 1 }
  }
  const fn = /^(rgba?|color)\((.*)\)$/.exec(s)
  if (!fn) return null
  let body = fn[2]
  if (fn[1] === 'color') {
    if (!body.startsWith('srgb ')) return null
    body = body.slice(5)
  }
  const [main, alpha] = body.split('/')
  const parts = main.split(/[\s,]+/).filter(Boolean)
  if (parts.length < 3) return null
  const channels = parts.slice(0, 3).map(num)
  // rgb() の 0〜255 は 0〜1 にする。color(srgb) は、もともと 0〜1
  const scale = fn[1] === 'color' ? 1 : 255
  const rgb = channels.map((c, i) => (parts[i].endsWith('%') ? c : c / scale))
  const a = alpha !== undefined ? num(alpha) : parts[3] !== undefined ? num(parts[3]) : 1
  if ([...rgb, a].some((v) => Number.isNaN(v))) return null
  return { r: rgb[0], g: rgb[1], b: rgb[2], a }
}

let probeCanvas: CanvasRenderingContext2D | null = null

/** parseColor で読めない形（oklch など）のとき、ブラウザに 1 画素描かせて読む */
function viaCanvas(css: string): Rgba | null {
  probeCanvas ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const ctx = probeCanvas
  if (!ctx) return null
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = css
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  return { r: r / 255, g: g / 255, b: b / 255, a: a / 255 }
}

const probes = new Map<string, HTMLElement>()

/** CSS の変数（例 `--accent`）の、今の色。変数が無いときは fallback */
export function readColor(name: string, fallback: string): Rgba {
  let el = probes.get(name)
  if (!el || !el.isConnected) {
    el = document.createElement('span')
    el.className = 'gl-probe'
    el.setAttribute('aria-hidden', 'true')
    el.style.color = `var(${name}, ${fallback})`
    document.documentElement.appendChild(el)
    probes.set(name, el)
  }
  const css = getComputedStyle(el).color
  return parseColor(css) ?? viaCanvas(css) ?? parseColor(fallback) ?? { r: 1, g: 1, b: 1, a: 1 }
}
