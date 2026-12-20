import { LogRpcs } from "@ivin/contracts/log"
import { writeError } from "../../modules/log/usecases/write-error.ts"
import { logFailures } from "./log-failures.ts"

export const logHandlers = LogRpcs.toLayer(
  logFailures(
    LogRpcs.of({
      "log.writeError": (report) => writeError(report),
    }),
  ),
)
