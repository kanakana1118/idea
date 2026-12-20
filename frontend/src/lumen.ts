// 提案（lumen）の数を、部品に渡す入れ物。classic のときは null（足す要素を出さない）。App.tsx が全体を包む。
// 部品は const lumen = useLumen() で、lumen のときだけ足す要素を出すか決める（props を増やさない）
import { createContext, useContext } from 'react'
import type { LumenTuning } from './tuning'

export const LumenContext = createContext<LumenTuning | null>(null)

/** lumen のときはつまみの値、classic のときは null */
export function useLumen(): LumenTuning | null {
  return useContext(LumenContext)
}
