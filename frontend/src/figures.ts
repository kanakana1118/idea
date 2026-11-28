// 最初に入れた語の具体的な形（016）。カテゴリごとに1つ。純粋なデータと関数だけ。
// 角ばった多角形で、単位の大きさ（半径およそ 1。y は下向き）。面は、明るい・中・暗いの3段で塗り分ける（facets.ts）
import { regularPolygon, type Pt, type Tone } from './facets'

export type FigureId = 'apple' | 'arrow' | 'prism' | 'light' | 'house' | 'doll' | 'fish' | 'leaf' | 'clock'

/** カテゴリ → 形（もの＝りんご・行動＝矢・性質＝プリズム・概念＝光のマーク・場所＝家・人＝人形・現象＝魚・生物＝葉・時間＝時計） */
export const FIGURE_OF: Record<string, FigureId> = {
  もの: 'apple',
  行動: 'arrow',
  性質: 'prism',
  概念: 'light',
  場所: 'house',
  人: 'doll',
  現象: 'fish',
  生物: 'leaf',
  時間: 'clock',
}

/** 形の面。shaded は、中心から扇形に分けて3段の濃さを付ける。それ以外は tone の1色 */
export type FigurePart = { pts: Pt[]; tone: Tone; shaded?: boolean }
export type FigureShape = { parts: FigurePart[]; lines: Pt[][] }

const turn = (pts: Pt[], a: number): Pt[] =>
  pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as const)
const flip = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [-x, y] as const)

/** カテゴリの形。rand は、語から決まる 0〜1 の数（光のマークの棘の長さと向きを不規則にする） */
export function figureShape(id: FigureId, rand: (i: number) => number): FigureShape {
  switch (id) {
    case 'apple':
      return {
        parts: [
          {
            pts: [[0, -0.6], [0.5, -0.75], [0.9, -0.4], [0.95, 0.15], [0.65, 0.75], [0.25, 0.9], [0, 0.8], [-0.25, 0.9], [-0.65, 0.75], [-0.95, 0.15], [-0.9, -0.4], [-0.5, -0.75]],
            tone: 0,
            shaded: true,
          },
          { pts: [[-0.05, -0.6], [0.1, -0.6], [0.17, -1.0], [0.05, -1.0]], tone: -1 },
          { pts: [[0.12, -0.85], [0.62, -1.02], [0.5, -0.7]], tone: 1 },
        ],
        lines: [],
      }
    case 'arrow': {
      const tilt = -Math.PI / 4 // 右上へ
      const fletch: Pt[] = [[-0.7, -0.08], [-1, -0.4], [-0.8, -0.4], [-0.5, -0.08]]
      return {
        parts: [
          { pts: turn([[-0.7, -0.08], [0.5, -0.08], [0.5, 0.08], [-0.7, 0.08]], tilt), tone: 0 },
          { pts: turn(fletch, tilt), tone: 1 },
          { pts: turn(fletch.map(([x, y]) => [x, -y] as const), tilt), tone: -1 },
          { pts: turn([[0.45, -0.35], [1, 0], [0.45, 0.35]], tilt), tone: 1, shaded: true },
        ],
        lines: [],
      }
    }
    case 'prism':
      return {
        parts: [
          { pts: [[-0.4, 0.4], [0.3, -0.95], [1, 0.4]], tone: 0 },
          { pts: [[-0.1, -0.7], [0.3, -0.95], [1, 0.4], [0.6, 0.65]], tone: -1 },
          { pts: [[-0.8, 0.65], [-0.1, -0.7], [0.6, 0.65]], tone: 1 },
        ],
        lines: [],
      }
    case 'light': {
      // 8本の棘のあるアストロイド形。棘の長さと向きは語から決まる（不規則）
      const pts: Pt[] = []
      for (let i = 0; i < 8; i++) {
        const tip = (i * Math.PI) / 4 + (rand(i) - 0.5) * 0.28
        const tipLen = 0.7 + rand(i + 8) * 0.3
        const notch = ((i + 0.5) * Math.PI) / 4 + (rand(i + 16) - 0.5) * 0.2
        const notchLen = 0.16 + rand(i + 24) * 0.08
        pts.push([tipLen * Math.sin(tip), -tipLen * Math.cos(tip)], [notchLen * Math.sin(notch), -notchLen * Math.cos(notch)])
      }
      return { parts: [{ pts, tone: 0, shaded: true }], lines: [] }
    }
    case 'house':
      return {
        parts: [
          { pts: [[0.35, -0.45], [0.55, -0.45], [0.55, -0.75], [0.35, -0.75]], tone: -1 },
          { pts: [[-0.7, -0.1], [0.7, -0.1], [0.7, 0.8], [-0.7, 0.8]], tone: 0 },
          { pts: [[-0.9, -0.1], [0, -0.85], [0.9, -0.1]], tone: 1 },
          { pts: [[-0.15, 0.2], [0.25, 0.2], [0.25, 0.8], [-0.15, 0.8]], tone: -1 },
        ],
        lines: [],
      }
    case 'doll': {
      const arm: Pt[] = [[-0.3, -0.25], [-0.8, 0.15], [-0.7, 0.25], [-0.25, -0.1]]
      const leg: Pt[] = [[-0.4, 0.5], [-0.1, 0.5], [-0.1, 0.95], [-0.4, 0.95]]
      return {
        parts: [
          { pts: leg, tone: -1 },
          { pts: flip(leg), tone: -1 },
          { pts: arm, tone: -1 },
          { pts: flip(arm), tone: -1 },
          { pts: [[-0.3, -0.3], [0.3, -0.3], [0.55, 0.5], [-0.55, 0.5]], tone: 0 },
          { pts: regularPolygon(6, 0.32, 0, 0, -0.68), tone: 1, shaded: true },
        ],
        lines: [],
      }
    }
    case 'fish':
      return {
        parts: [
          { pts: [[-0.62, 0], [-1.05, -0.4], [-1.05, 0.4]], tone: -1 },
          { pts: [[-0.2, -0.4], [0.1, -0.75], [0.3, -0.3]], tone: -1 },
          { pts: [[-0.7, 0], [-0.1, -0.45], [0.7, 0], [-0.1, 0.45]], tone: 0, shaded: true },
          { pts: [[0.35, -0.06], [0.45, -0.06], [0.45, 0.04], [0.35, 0.04]], tone: -1 },
        ],
        lines: [],
      }
    case 'leaf': {
      const tilt = Math.PI / 7
      const half: Pt[] = [[0, -1], [0.55, -0.5], [0.7, 0.1], [0.35, 0.7], [0, 0.95]]
      return {
        parts: [
          { pts: turn(half, tilt), tone: -1 },
          { pts: turn(flip(half), tilt), tone: 1 },
          { pts: turn([[-0.04, 0.9], [0.04, 0.9], [0.1, 1.15], [0.02, 1.15]], tilt), tone: -1 },
        ],
        lines: [
          turn([[0, -0.95], [0, 0.95]], tilt),
          turn([[0, -0.3], [0.3, -0.55]], tilt),
          turn([[0, 0.1], [0.38, -0.15]], tilt),
          turn([[0, -0.3], [-0.3, -0.55]], tilt),
          turn([[0, 0.1], [-0.38, -0.15]], tilt),
        ],
      }
    }
    case 'clock':
      return {
        parts: [
          { pts: [[-0.12, -1.04], [0.12, -1.04], [0.12, -0.88], [-0.12, -0.88]], tone: -1 },
          { pts: regularPolygon(12, 0.92, 0), tone: -1 },
          { pts: regularPolygon(12, 0.72, 0), tone: 1 },
        ],
        lines: [
          [[0, 0], [-0.3, -0.28]], // 短い針
          [[0, 0], [0.12, -0.6]], // 長い針
          [[0, -0.72], [0, -0.6]],
          [[0.72, 0], [0.6, 0]],
          [[0, 0.72], [0, 0.6]],
          [[-0.72, 0], [-0.6, 0]],
        ],
      }
  }
}
