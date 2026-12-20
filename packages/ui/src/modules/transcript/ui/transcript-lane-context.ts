import { createContext } from "react"
import type { ShownRangeStore } from "../hooks/use-shown-range.ts"

export interface TranscriptLaneState {
  readonly sideActions: boolean
  readonly marks?: {
    readonly rowIds: ReadonlyArray<string>
    readonly range: ShownRangeStore
    readonly firstIndex: number
  }
}

export const TranscriptLaneContext = createContext<TranscriptLaneState>({ sideActions: false })
