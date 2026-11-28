import { RIPPLE_R, toScreen, type Camera, type Point, type Size } from '../layout'

export type Ripple = { id: number; x: number; y: number } // x, y は世界の座標

type Props = {
  ripples: Ripple[]
  camera: Camera
  size: Size
  onDone: (id: number) => void
}

/** 言葉を押したときの波紋。言葉の位置から広がって消える（カメラが寄る間も、言葉について行く） */
export function Ripples({ ripples, camera, size, onDone }: Props) {
  return (
    <>
      {ripples.map((r) => {
        const p: Point = toScreen(r, camera, size)
        return (
          <span
            key={r.id}
            className="ripple"
            aria-hidden="true"
            style={{ left: p.x, top: p.y, width: RIPPLE_R * 2, height: RIPPLE_R * 2 }}
            onAnimationEnd={() => onDone(r.id)}
          />
        )
      })}
    </>
  )
}
