import { RIPPLE_R, type Point } from '../layout'

export type Ripple = { id: number; x: number; y: number } // x, y は世界の座標

type Props = {
  ripples: Ripple[]
  /** 世界の点 → 画面の位置と大きさの倍率（三人称は toScreen・倍率 1、一人称は project3）。画面に出せない（カメラの後ろ）ときは null */
  project: (p: Point) => { x: number; y: number; scale: number } | null
  onDone: (id: number) => void
}

/** 言葉を押したときの波紋。言葉の位置から広がって消える（カメラが寄る・進む間も、言葉について行く） */
export function Ripples({ ripples, project, onDone }: Props) {
  return (
    <>
      {ripples.map((r) => {
        const p = project(r)
        if (!p) return null
        const size = RIPPLE_R * 2 * p.scale
        return (
          <span
            key={r.id}
            className="ripple"
            aria-hidden="true"
            style={{ left: p.x, top: p.y, width: size, height: size }}
            onAnimationEnd={() => onDone(r.id)}
          />
        )
      })}
    </>
  )
}
