import type { Json } from "@ivin/plugin-api/server"
import { isRecord } from "./is-record.ts"

export const sessionIdArg = (args: Json): string | null =>
  isRecord(args) && typeof args.sessionId === "string" ? args.sessionId : null

export const projectPathArg = (args: Json): string => {
  if (isRecord(args) && typeof args.projectPath === "string" && args.projectPath !== "") {
    return args.projectPath
  }
  throw new Error("A project path is required.")
}
