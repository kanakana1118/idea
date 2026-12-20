// 粒を入れ物に「落として積む」計算（lumen の D6）。純粋な関数だけ（状態も DOM も触らない。入力が同じなら、いつも同じ答え）。
// 粒を選んだ順に1つずつ落とし、いちばん低く落ち着ける所に置く。壁から出ない・先に置いた粒と重ならない（奥と手前は少しだけ重なってよい）。
// 速くするため、入れ物ごとに「壁までの距離の表」（内側が正の符号つきの距離）を1回だけ作って覚え、置けるかは表を引いて決める。
import { bounds, type Pt } from './facets'

export type SettleBody = {
  pts: Pt[] // 粒の形の点（粒の中心を原点とした相対の座標。瓶の単位）。壁から出ないかは、この点で見る
  r: number // ほかの粒との間合いに使う半径
  back: boolean // 奥の粒か
  pick: number // 0〜1。同じくらい低い候補から1つ選ぶ数（言葉から決まる）
  /** 粒の形そのもの（粒の中心を原点とした相対の座標）。あれば、相手が円の粒との間合いを、円ではなく形までの距離で見る。polys は閉じた多角形、lines は開いた折れ線 */
  solid?: { polys: Pt[][]; lines: Pt[][] }
}
export type SettleOpts = {
  ceiling: number | null // 粒の上の端が、この y より上（y は下向きなので、小さい y）に出ない。null は制限なし
  margin: number // 壁からの間（単位）
  depthOverlap: number // 奥と手前の粒どうしの、重なってよい割合（0.3 なら、中心の距離が (ra + rb) × 0.7 まで近づける）
}

const GRID = 0.02 // 距離の表の刻み
const PAD = 0.1 // 表を、入れ物の外接の四角より外へ広げる幅
const COLS_MAX = 48 // 横の候補の列の数（入れ物の幅 ÷ COL_W。36〜48）
const COLS_MIN = 36
const COL_W = 0.035
const COARSE = 0.04 // y を粗く探す刻み
const FINE = 0.005 // 詰める刻み
const TIE = 0.01 // いちばん低い所から、これ以内なら「同じくらい低い」

/** 壁までの距離の表: 格子の点ごとの、内側が正の符号つきの距離（単位）。格子の間は線形に補間する */
type Field = { x0: number; y0: number; nx: number; ny: number; d: Float32Array }

const fields = new WeakMap<Pt[][], Field>()

function segDist(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / len2))
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
}

function inside(poly: Pt[], x: number, y: number): boolean {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) c = !c
  }
  return c
}

/** 入れ物の距離の表（同じ入れ物の配列なら、作ったものを使い回す） */
function fieldOf(container: Pt[][]): Field {
  const hit = fields.get(container)
  if (hit) return hit
  const [bx0, by0, bx1, by1] = bounds(container)
  const x0 = bx0 - PAD
  const y0 = by0 - PAD
  const nx = Math.ceil((bx1 - bx0 + 2 * PAD) / GRID) + 1
  const ny = Math.ceil((by1 - by0 + 2 * PAD) / GRID) + 1
  const d = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++) {
    const y = y0 + j * GRID
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * GRID
      let dist = Infinity
      let inn = false
      for (const poly of container) {
        if (inside(poly, x, y)) inn = true
        for (let k = 0; k < poly.length; k++) dist = Math.min(dist, segDist(x, y, poly[k], poly[(k + 1) % poly.length]))
      }
      d[j * nx + i] = inn ? dist : -dist
    }
  }
  const field = { x0, y0, nx, ny, d }
  fields.set(container, field)
  return field
}

/** 点 (x, y) の、壁までの距離（内側が正）。表の外は -1 */
function depthAt(f: Field, x: number, y: number): number {
  const fx = (x - f.x0) / GRID
  const fy = (y - f.y0) / GRID
  if (fx < 0 || fy < 0 || fx >= f.nx - 1 || fy >= f.ny - 1) return -1
  const i = Math.floor(fx)
  const j = Math.floor(fy)
  const u = fx - i
  const v = fy - j
  const k = j * f.nx + i
  const d = f.d
  return (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + f.nx] * (1 - u) + d[k + f.nx + 1] * u) * v
}

type Placed = { x: number; y: number; r: number; back: boolean; solid?: SettleBody['solid']; far: number }

/** 形の、原点からいちばん遠い点までの距離（形が無ければ 0） */
function farOf(solid: SettleBody['solid']): number {
  let far = 0
  if (solid) for (const line of [...solid.polys, ...solid.lines]) for (const [x, y] of line) far = Math.max(far, Math.hypot(x, y))
  return far
}

/** 点 (x, y)（形の原点からの相対）から、形までの距離。多角形のどれかの内側なら 0 */
function solidDist(solid: NonNullable<SettleBody['solid']>, x: number, y: number): number {
  let d = Infinity
  for (const poly of solid.polys) {
    if (inside(poly, x, y)) return 0
    for (let i = 0; i < poly.length; i++) d = Math.min(d, segDist(x, y, poly[i], poly[(i + 1) % poly.length]))
  }
  for (const line of solid.lines) for (let i = 0; i + 1 < line.length; i++) d = Math.min(d, segDist(x, y, line[i], line[i + 1]))
  return d
}

/** 粒を、順に1つずつ落として積む。戻り値は粒ごとの中心。置ける所が無かった粒は null */
export function settle(container: Pt[][], bodies: SettleBody[], opts: SettleOpts): (Pt | null)[] {
  if (container.length === 0) return bodies.map(() => null)
  const f = fieldOf(container)
  const [bx0, by0, bx1, by1] = bounds(container)
  const cols = Math.max(COLS_MIN, Math.min(COLS_MAX, Math.round((bx1 - bx0) / COL_W)))
  const { ceiling, margin, depthOverlap } = opts
  const placed: Placed[] = []
  const out: (Pt | null)[] = []

  for (const body of bodies) {
    const pts = body.pts
    let rad = 0
    let minY = 0
    let maxY = 0
    for (const [px, py] of pts) {
      rad = Math.max(rad, Math.hypot(px, py))
      minY = Math.min(minY, py)
      maxY = Math.max(maxY, py)
    }
    const far = farOf(body.solid)
    const need = rad + margin // 中心の距離がこれ以上なら、形の点は全部、壁から margin 以上内側

    /** (x, y) に置けるか */
    const fits = (x: number, y: number): boolean => {
      if (ceiling !== null && y + minY < ceiling) return false
      for (const o of placed) {
        const k = o.back === body.back ? 1 : 1 - depthOverlap
        const dx = o.x - x
        const dy = o.y - y
        if (o.solid && !body.solid) {
          // 置いた粒が形のとき: 候補の中心から、その形までの距離で見る
          const lim = body.r * k
          const reach = o.far + lim
          if (dx * dx + dy * dy < reach * reach && solidDist(o.solid, -dx, -dy) < lim) return false
        } else if (body.solid && !o.solid) {
          // 候補が形のとき: 置いた粒の中心から、候補の形までの距離で見る
          const lim = o.r * k
          const reach = far + lim
          if (dx * dx + dy * dy < reach * reach && solidDist(body.solid, dx, dy) < lim) return false
        } else {
          const lim = (o.r + body.r) * k
          if (dx * dx + dy * dy < lim * lim) return false
        }
      }
      const c = depthAt(f, x, y)
      if (c >= need) return true
      if (c <= 0) return false
      for (const [px, py] of pts) if (depthAt(f, x + px, y + py) < margin) return false
      return true
    }

    // 列ごとに、下から上へ探して、最初に置ける所（粗く探して、細かく詰める）。いちばん低い所を覚える
    const lows = new Float64Array(cols).fill(-Infinity)
    let best = -Infinity
    const yStart = by1 - maxY
    const yEnd = Math.max(by0 - minY, ceiling !== null ? ceiling - minY : -Infinity)
    for (let c = 0; c < cols; c++) {
      const x = bx0 + ((c + 0.5) * (bx1 - bx0)) / cols
      for (let y = yStart; y >= yEnd; y -= COARSE) {
        if (y < best - TIE - COARSE) break // これより上は、同じくらい低い候補にもならない
        if (!fits(x, y)) continue
        let low = y
        for (let dy = COARSE - FINE; dy >= FINE - 1e-9 && y + dy <= yStart; dy -= FINE) {
          if (fits(x, y + dy)) {
            low = y + dy
            break
          }
        }
        lows[c] = low
        if (low > best) best = low
        break
      }
    }
    if (best === -Infinity) {
      out.push(null)
      continue
    }
    const near: number[] = []
    for (let c = 0; c < cols; c++) if (lows[c] >= best - TIE) near.push(c)
    const c = near[Math.min(near.length - 1, Math.floor(Math.min(1, Math.max(0, body.pick)) * near.length))]
    const x = bx0 + ((c + 0.5) * (bx1 - bx0)) / cols
    const y = lows[c]
    placed.push({ x, y, r: body.r, back: body.back, solid: body.solid, far })
    out.push([x, y])
  }
  return out
}
