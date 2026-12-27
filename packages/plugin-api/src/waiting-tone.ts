import type { SignalTone } from "./components/marks.ts"
import type { Session } from "./types.ts"

// One sign for several sessions: an approval wins over a question.
export const waitingTone = (
  sessions: ReadonlyArray<Pick<Session, "status" | "waitingFor">>,
): SignalTone | undefined => {
  const waiting = sessions.filter(({ status }) => status === "waiting")
  if (waiting.length === 0) return undefined
  return waiting.every(({ waitingFor }) => waitingFor === "question") ? "question" : "attention"
}
