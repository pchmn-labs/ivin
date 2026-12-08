import { useMemo } from "react"
import { useAnnotations } from "@ivin/plugin-api/ui"
import { pinsInOrder } from "../rules/pins.ts"

export const usePins = (sessionId: string) => {
  const annotations = useAnnotations(sessionId, "pin")
  return useMemo(() => pinsInOrder(annotations), [annotations])
}
