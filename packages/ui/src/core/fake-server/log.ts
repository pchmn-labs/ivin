import { Effect } from "effect"
import { LogRpcs, type ErrorReport } from "@ivin/contracts/log"

export const fakeLogSlice = () => {
  const errorReports: Array<ErrorReport> = []
  const handlers = LogRpcs.of({
    "log.writeError": (report: ErrorReport) => Effect.sync(() => void errorReports.push(report)),
  })
  return { group: LogRpcs, handlers, controls: { errorReports } }
}
