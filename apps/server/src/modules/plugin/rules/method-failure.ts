import { PluginHandlerFailed } from "@ivin/contracts/plugin"
import { MethodError, type Json } from "@ivin/plugin-api/server"

const IVIN_CODES: ReadonlyArray<string> = [
  "not_found",
  "invalid_args",
  "not_permitted",
  "timed_out",
  "failed",
]

// Plugins run unchecked, so the code may be anything, such as a process's numeric one.
const isOwnCode = (code: unknown): code is string =>
  typeof code === "string" && code !== "" && !IVIN_CODES.includes(code)

const asJson = (value: unknown): Json | undefined => {
  try {
    const text = JSON.stringify(value) as string | undefined
    return text === undefined ? undefined : (JSON.parse(text) as Json)
  } catch {
    return undefined
  }
}

// What a handler threw as its caller gets it: ivin's codes say what ivin found, so one thrown by a handler becomes `failed`.
export const handlerError = (error: unknown): MethodError =>
  error instanceof MethodError
    ? new MethodError(
        isOwnCode(error.code) ? error.code : "failed",
        String(error.message),
        asJson(error.details),
      )
    : new MethodError("failed", error instanceof Error ? error.message : String(error))

export interface Failure {
  readonly reason: string
  readonly code?: string | undefined
  readonly details?: Json | undefined
}

// An error's plain fields, to cross a thread or a process: a class does not survive either.
export const failureOf = (error: unknown): Failure => ({
  reason: error instanceof Error ? error.message : String(error),
  ...(error instanceof MethodError && {
    code: error.code,
    ...(error.details !== undefined && { details: error.details }),
  }),
})

export const errorOf = ({ reason, code, details }: Failure): Error =>
  code === undefined ? new Error(reason) : new MethodError(code, reason, details)

export const handlerFailed = (error: unknown) => new PluginHandlerFailed(failureOf(error))
