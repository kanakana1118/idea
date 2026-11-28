// 瓶14種類の形（016）。純粋なデータと関数だけ。座標は「幅 2・高さ 3」の単位（x は 0〜2・y は下向きに 0〜3）。
// 全部、角ばった多角形。左右対称の瓶は、右半分の外形（[軸からの幅, y] を上から下へ）から作る。内側（液体と粒が入る所）は、外形を少し内へ寄せたもの。
import { bounds, mirrorProfile, rect, type Pt, type Tone } from './facets'

export const BOTTLES = [
  'angular',
  'slender',
  'flask',
  'erlenmeyer',
  'gourd',
  'drop',
  'hexagonal',
  'retort',
  'diamond',
  'inkwell',
  'volumetric',
  'hourglass',
  'jar',
  'star',
] as const
/** 瓶の形の id（バックエンドの results.BOTTLES と同じ並び。先頭が既定） */
export type Bottle = (typeof BOTTLES)[number]
export const DEFAULT_BOTTLE: Bottle = 'angular'

export const BOTTLE_LABEL: Record<Bottle, string> = {
  angular: '角ばった小瓶',
  slender: '細長い瓶',
  flask: '丸いフラスコ',
  erlenmeyer: '三角フラスコ',
  gourd: 'ひょうたん瓶',
  drop: 'しずく形の香水瓶',
  hexagonal: '六角柱の薬瓶',
  retort: 'レトルト',
  diamond: 'ダイヤ形の瓶',
  inkwell: '平たいインク瓶',
  volumetric: 'メスフラスコ',
  hourglass: '砂時計形の瓶',
  jar: '広口の壺',
  star: '星形の小瓶',
}

export const isBottle = (v: unknown): v is Bottle => (BOTTLES as readonly unknown[]).includes(v)

/** 赤い飾りの種類: 荷札・リボン・紐・房・封蝋・ラベルの帯 */
export type DecoKind = 'tag' | 'ribbon' | 'string' | 'tassel' | 'seal' | 'band'

export type BottleShape = {
  outer: Pt[][] // 外形（ガラスの外側）。複数の多角形を重ねた形もある（レトルトは1つ）
  inner: Pt[][] // 内側（液体と粒が入る）
  cork: Pt[] // 栓（閉じた位置）
  corkLift: Pt // 栓が外れているときの、閉じた位置からのずれ（フラスコが左から注ぐので、右上へ避ける）
  liquid: { bottom: number; top: number } // 液体の底と、いっぱいのときの液面（y）
  bands: [number, number] // ガラスの縦の帯の境の x（左・右）
  deco: { kind: DecoKind; at: Pt; size: number } // 赤い飾りを付ける所
  folds: Pt[][] // 折れ目・印の線
  mouth: Pt // 注ぎ口（栓の中心）
}

type Profile = [number, number][]

const GLASS = 0.07 // ガラスの厚み

/** 右半分の外形を、ガラスの厚みだけ内へ寄せる（最後の点は底なので、上へも寄せる） */
function insetProfile(profile: Profile, t = GLASS): Profile {
  return profile.map(([h, y], i) => [h > 1e-6 ? Math.max(h - t, 0.025) : 0, i === profile.length - 1 ? y - t : y] as [number, number])
}

/** 円の下側の外形（上から下へ）。cy・R は中心と半径、from は上の端の角度（度。真上が 0） */
function roundBottom(cy: number, R: number, fromDeg: number, steps: number): Profile {
  const out: Profile = []
  for (let i = 0; i <= steps; i++) {
    const a = ((fromDeg + ((180 - fromDeg) * i) / steps) * Math.PI) / 180
    out.push([R * Math.sin(a), cy - R * Math.cos(a)])
  }
  return out
}

function symmetric(profile: Profile, inner: Profile = insetProfile(profile)): Pick<BottleShape, 'outer' | 'inner'> {
  return { outer: [mirrorProfile(profile)], inner: [mirrorProfile(inner)] }
}

/** レトルト（左下の丸い胴から、首が右上へ伸び、先で横を向く）。inset は内側にするとき、内へ寄せる量 */
function retortPolygon(inset: number): Pt[] {
  const cx = 0.74
  const cy = 2.08
  const R = 0.72 - inset
  const h = 0.11 - inset * 0.6
  const A: Pt = [1.02, 1.5]
  const B: Pt = [1.42, 0.95]
  const D: Pt = [1.78, 0.95]
  const n1: Pt = [0.8, 0.6] // 首の斜めの部分の法線
  const m: Pt = [0.5, 1.0] // 折れ目の角を埋めるための向き
  const Au: Pt = [A[0] - h * n1[0], A[1] - h * n1[1]]
  const Al: Pt = [A[0] + h * n1[0], A[1] + h * n1[1]]
  const Bu: Pt = [B[0] - h * m[0], B[1] - h * m[1]]
  const Bl: Pt = [B[0] + h * m[0], B[1] + h * m[1]]
  const angle = (p: Pt) => (Math.atan2(p[0] - cx, -(p[1] - cy)) * 180) / Math.PI
  const from = angle(Au)
  const to = angle(Al) - 360
  const arc: Pt[] = []
  const steps = 10
  for (let i = 0; i <= steps; i++) {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    arc.push([cx + R * Math.sin(a), cy - R * Math.cos(a)])
  }
  return [[D[0], D[1] - h], Bu, Au, ...arc, Al, Bl, [D[0], D[1] + h]]
}

const DEFS: Record<Bottle, () => BottleShape> = {
  angular: () => ({
    ...symmetric([[0.2, 0.55], [0.2, 0.8], [0.52, 0.8], [0.52, 0.95], [0.82, 0.95], [0.82, 2.78], [0.72, 2.88]]),
    cork: rect(0.76, 0.28, 1.24, 0.6),
    corkLift: [1.1, -0.85],
    liquid: { bottom: 2.8, top: 1.2 },
    bands: [0.5, 1.5],
    deco: { kind: 'tag', at: [1, 0.68], size: 0.2 },
    folds: [],
    mouth: [1, 0.6],
  }),
  slender: () => ({
    ...symmetric([[0.17, 0.35], [0.17, 0.75], [0.46, 1.0], [0.46, 2.8], [0.4, 2.88]]),
    cork: [[0.8, 0.42], [1.2, 0.42], [1.2, 0.14], [0.8, 0.26]], // 上が斜め
    corkLift: [1.1, -0.5],
    liquid: { bottom: 2.82, top: 1.15 },
    bands: [0.8, 1.2],
    deco: { kind: 'ribbon', at: [1, 0.62], size: 0.17 },
    folds: [],
    mouth: [1, 0.42],
  }),
  flask: () => ({
    ...symmetric([[0.17, 0.5], ...roundBottom(2.0, 0.85, 12, 6)]),
    cork: rect(0.8, 0.24, 1.2, 0.54),
    corkLift: [1.1, -0.85],
    liquid: { bottom: 2.78, top: 1.45 },
    bands: [0.45, 1.55],
    deco: { kind: 'tag', at: [1, 0.78], size: 0.17 },
    folds: [],
    mouth: [1, 0.54],
  }),
  erlenmeyer: () => ({
    ...symmetric([[0.17, 0.5], [0.17, 0.95], [0.9, 2.7], [0.82, 2.82]]),
    cork: rect(0.78, 0.24, 1.22, 0.54),
    corkLift: [1.1, -0.85],
    liquid: { bottom: 2.76, top: 1.7 },
    bands: [0.55, 1.45],
    deco: { kind: 'string', at: [1, 0.78], size: 0.17 },
    folds: [],
    mouth: [1, 0.54],
  }),
  gourd: () => ({
    ...symmetric([[0.14, 0.5], [0.14, 0.72], [0.46, 1.0], [0.46, 1.12], [0.18, 1.5], [0.8, 2.0], [0.8, 2.45], [0.62, 2.85]]),
    cork: rect(0.8, 0.24, 1.2, 0.54),
    corkLift: [1.1, -0.8],
    liquid: { bottom: 2.78, top: 1.75 },
    bands: [0.55, 1.45],
    deco: { kind: 'ribbon', at: [1, 0.66], size: 0.14 },
    folds: [],
    mouth: [1, 0.54],
  }),
  drop: () => ({
    ...symmetric([[0.13, 0.55], [0.13, 0.9], [0.5, 1.55], [0.78, 2.1], [0.78, 2.4], [0.5, 2.78], [0.22, 2.9]]),
    cork: [[1, 0.14], [1.18, 0.32], [1.1, 0.58], [0.9, 0.58], [0.82, 0.32]], // カットした栓
    corkLift: [1.1, -0.8],
    liquid: { bottom: 2.82, top: 1.7 },
    bands: [0.6, 1.4],
    deco: { kind: 'tassel', at: [1, 0.8], size: 0.13 },
    folds: [],
    mouth: [1, 0.58],
  }),
  hexagonal: () => ({
    ...symmetric([[0.3, 0.6], [0.3, 0.82], [0.78, 1.1], [0.78, 2.78], [0.7, 2.88]]),
    cork: rect(0.64, 0.36, 1.36, 0.66),
    corkLift: [1.1, -0.85],
    liquid: { bottom: 2.8, top: 1.3 },
    bands: [0.62, 1.38],
    deco: { kind: 'band', at: [1, 1.75], size: 0.78 },
    folds: [[[0.61, 1.12], [0.61, 2.8]], [[1.39, 1.12], [1.39, 2.8]]], // 六角柱の縦の辺
    mouth: [1, 0.66],
  }),
  retort: () => ({
    outer: [retortPolygon(0)],
    inner: [retortPolygon(GLASS)],
    cork: [[1.76, 0.84], [1.98, 0.81], [1.98, 1.09], [1.76, 1.06]],
    corkLift: [0.9, 0], // 首の先の栓は、横へ抜ける
    liquid: { bottom: 2.72, top: 1.9 },
    bands: [0.4, 1.0],
    deco: { kind: 'tag', at: [1.46, 1.08], size: 0.12 },
    folds: [],
    mouth: [1.76, 0.95],
  }),
  diamond: () => ({
    ...symmetric([[0.14, 0.5], [0.14, 0.82], [0.86, 1.75], [0.42, 2.82]]),
    cork: rect(0.8, 0.24, 1.2, 0.54),
    corkLift: [1.1, -0.85],
    liquid: { bottom: 2.76, top: 1.6 },
    bands: [0.7, 1.3],
    deco: { kind: 'ribbon', at: [1, 0.66], size: 0.14 },
    folds: [],
    mouth: [1, 0.54],
  }),
  inkwell: () => ({
    ...symmetric([[0.34, 1.4], [0.34, 1.55], [0.9, 1.85], [0.9, 2.8], [0.82, 2.88]]),
    cork: rect(0.58, 1.08, 1.42, 1.42),
    corkLift: [1.1, -0.8],
    liquid: { bottom: 2.8, top: 1.95 },
    bands: [0.45, 1.55],
    deco: { kind: 'seal', at: [1, 1.1], size: 0.17 },
    folds: [],
    mouth: [1, 1.42],
  }),
  volumetric: () => ({
    ...symmetric([[0.1, 0.45], [0.1, 1.66], ...roundBottom(2.25, 0.62, 9, 5)]),
    cork: rect(0.86, 0.2, 1.14, 0.48),
    corkLift: [1.1, -0.8],
    liquid: { bottom: 2.82, top: 1.95 },
    bands: [0.7, 1.3],
    deco: { kind: 'string', at: [1, 0.72], size: 0.1 },
    folds: [[[0.86, 1.1], [1.14, 1.1]]], // 印の線
    mouth: [1, 0.48],
  }),
  hourglass: () => ({
    ...symmetric([[0.3, 0.65], [0.3, 0.8], [0.75, 1.1], [0.75, 1.3], [0.12, 1.78], [0.75, 2.26], [0.75, 2.62], [0.7, 2.86]]),
    cork: rect(0.72, 0.38, 1.28, 0.68),
    corkLift: [1.1, -0.85],
    liquid: { bottom: 2.78, top: 2.0 },
    bands: [0.5, 1.5],
    deco: { kind: 'ribbon', at: [1, 0.8], size: 0.3 },
    folds: [],
    mouth: [1, 0.68],
  }),
  jar: () => ({
    ...symmetric([[0.62, 0.85], [0.62, 1.0], [0.88, 1.15], [0.88, 2.78], [0.8, 2.88]]),
    cork: rect(0.32, 0.6, 1.68, 0.88),
    corkLift: [1.1, -0.8],
    liquid: { bottom: 2.8, top: 1.55 },
    bands: [0.45, 1.55],
    deco: { kind: 'tag', at: [1, 1.0], size: 0.4 },
    folds: [],
    mouth: [1, 0.88],
  }),
  star: () => ({
    ...symmetric(
      [[0.14, 0.55], [0.14, 1.15], [0.22, 1.647], [0.932, 1.647], [0.356, 2.066], [0.576, 2.743], [0, 2.324]],
      [[0.07, 0.55], [0.07, 1.2], [0.176, 1.708], [0.745, 1.708], [0.285, 2.043], [0.461, 2.585], [0, 2.25]],
    ),
    cork: rect(0.8, 0.3, 1.2, 0.58),
    corkLift: [1.1, -0.85],
    liquid: { bottom: 2.5, top: 1.75 },
    bands: [0.7, 1.3],
    deco: { kind: 'tassel', at: [1, 0.85], size: 0.14 },
    folds: [],
    mouth: [1, 0.58],
  }),
}

const cache = new Map<Bottle, BottleShape>()

/** 瓶の形（同じ id なら同じ値を返す。中身は書き換えない） */
export function bottleShape(id: Bottle): BottleShape {
  let shape = cache.get(id)
  if (!shape) {
    shape = DEFS[id]()
    cache.set(id, shape)
  }
  return shape
}

/** 瓶の外形の外接の四角（x0, y0, x1, y1。栓は含まない） */
export const bottleBounds = (id: Bottle): [number, number, number, number] => bounds(bottleShape(id).outer)

// ---- 赤い飾り ----

/** 飾りの面。shaded は、中心から扇形に分けて3段の濃さを付ける。それ以外は tone の1色 */
export type DecoPart = { pts: Pt[]; tone: Tone; shaded?: boolean }
export type DecoShape = { parts: DecoPart[]; lines: Pt[][] }

const diamond = (x: number, y: number, r: number): Pt[] => [[x, y - r], [x + r, y], [x, y + r], [x - r, y]]

/** 飾りの形（赤。単位の座標）。at は付ける所（首の中心など）、size は首の半分の幅（帯は胴の半分の幅） */
export function decoShape(deco: BottleShape['deco']): DecoShape {
  const [ax, ay] = deco.at
  const s = deco.size
  switch (deco.kind) {
    case 'tag': {
      const tx = ax - s - 0.35
      const ty = ay + 0.28
      return {
        parts: [
          { pts: rect(ax - s - 0.02, ay, ax + s + 0.02, ay + 0.05), tone: 0 },
          { pts: [[tx - 0.15, ty], [tx + 0.15, ty], [tx + 0.15, ty + 0.3], [tx, ty + 0.44], [tx - 0.15, ty + 0.3]], tone: 0, shaded: true },
          { pts: rect(tx - 0.03, ty + 0.04, tx + 0.03, ty + 0.1), tone: 1 },
        ],
        lines: [[[ax - s, ay + 0.02], [tx, ty]]],
      }
    }
    case 'ribbon':
      return {
        parts: [
          { pts: rect(ax - s, ay, ax + s, ay + 0.1), tone: 0 },
          { pts: [[ax, ay + 0.05], [ax - s - 0.28, ay - 0.12], [ax - s - 0.28, ay + 0.24]], tone: 1 },
          { pts: [[ax, ay + 0.05], [ax + s + 0.28, ay - 0.12], [ax + s + 0.28, ay + 0.24]], tone: -1 },
          { pts: [[ax - 0.05, ay + 0.12], [ax - 0.2, ay + 0.5], [ax - 0.02, ay + 0.42]], tone: 1 },
          { pts: [[ax + 0.05, ay + 0.12], [ax + 0.2, ay + 0.5], [ax + 0.02, ay + 0.42]], tone: -1 },
          { pts: rect(ax - 0.07, ay - 0.02, ax + 0.07, ay + 0.12), tone: 0 },
        ],
        lines: [],
      }
    case 'string':
      return {
        parts: [
          { pts: rect(ax - s, ay, ax + s, ay + 0.05), tone: 0 },
          { pts: diamond(ax - s * 0.4 - 0.06, ay + 0.47, 0.06), tone: 1 },
          { pts: diamond(ax + s * 0.3 + 0.04, ay + 0.52, 0.06), tone: -1 },
        ],
        lines: [[[ax - s * 0.4, ay + 0.05], [ax - s * 0.4 - 0.06, ay + 0.41]], [[ax + s * 0.3, ay + 0.05], [ax + s * 0.3 + 0.04, ay + 0.46]]],
      }
    case 'tassel': {
      const x = ax + s + 0.18
      const y = ay + 0.22
      return {
        parts: [
          { pts: rect(ax - s, ay, ax + s, ay + 0.05), tone: 0 },
          { pts: [[x - 0.06, y], [x + 0.06, y], [x + 0.11, y + 0.34], [x - 0.11, y + 0.34]], tone: 0, shaded: true },
        ],
        lines: [[[ax + s, ay + 0.02], [x, ay + 0.12], [x, y]], [[x - 0.03, y + 0.06], [x - 0.05, y + 0.34]], [[x + 0.03, y + 0.06], [x + 0.05, y + 0.34]]],
      }
    }
    case 'seal': {
      const pts: Pt[] = Array.from({ length: 8 }, (_, i) => {
        const r = s * (i % 2 ? 0.78 : 1) // 縁にギザギザ
        const a = (i * Math.PI) / 4
        return [ax + r * Math.sin(a), ay - r * Math.cos(a)] as const
      })
      return { parts: [{ pts, tone: 0, shaded: true }], lines: [] }
    }
    case 'band':
      return {
        parts: [
          { pts: rect(ax - s, ay, ax - s / 3, ay + 0.3), tone: 1 },
          { pts: rect(ax - s / 3, ay, ax + s / 3, ay + 0.3), tone: 0 },
          { pts: rect(ax + s / 3, ay, ax + s, ay + 0.3), tone: -1 },
        ],
        lines: [],
      }
  }
}
