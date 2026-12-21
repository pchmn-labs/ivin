import { Logger, LogLevel, References } from "effect"
import { appendToLog } from "../../../shared/adapters/archived-log-file.ts"
import { errorLine, type ErrorSource } from "../rules/error-line.ts"

const MAX_LOG_BYTES = 5_000_000

const errorLogFile = (path: string) =>
  Logger.make(({ message, logLevel, fiber, date }) => {
    if (!LogLevel.isGreaterThanOrEqualTo(logLevel, "Error")) return
    const annotations = fiber.getRef(References.CurrentLogAnnotations)
    const source: ErrorSource = annotations["source"] === "ui" ? "ui" : "server"
    const action = typeof annotations["action"] === "string" ? annotations["action"] : "unknown"
    const error = Array.isArray(message) ? message[0] : message
    try {
      appendToLog(path, errorLine(date, source, action, error), MAX_LOG_BYTES)
    } catch {}
  })

export const layerErrorLogFile = (path: string) =>
  Logger.layer([errorLogFile(path)], { mergeWithExisting: true })
