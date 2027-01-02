// lumen の数（tuning.json の lumen）を、部品に渡す入れ物。App.tsx が全体を包む。
// 部品は const lumen = useLumen() で受け取る（props を増やさない）
import { createContext, useContext } from 'react'
import { FILE_TUNING, type LumenTuning } from './tuning'

export const LumenContext = createContext<LumenTuning>(FILE_TUNING.lumen)

/** lumen のつまみの値 */
export function useLumen(): LumenTuning {
  return useContext(LumenContext)
}
