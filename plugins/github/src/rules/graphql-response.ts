import type { ExecResult } from "@ivin/plugin-api/server"
import { classifyGhFailure, type GhFailure } from "./gh-failure.ts"
import { isRecord } from "./is-record.ts"

export interface GraphqlResponse {
  readonly data: Record<string, unknown> | null
  readonly errors: ReadonlyArray<Record<string, unknown>>
  // Why the whole query failed; an error that names a path fails only what it names.
  readonly failure: GhFailure | null
  // When the account's GraphQL points come back, once they ran out.
  readonly pausedUntil: number | null
}

const RATE_LIMITED = new Set(["RATE_LIMIT", "RATE_LIMITED"])

const isRateLimit = (error: Record<string, unknown>) => RATE_LIMITED.has(String(error.type))

const header = (headers: string, name: string): number | null => {
  const value = new RegExp(`^${name}:\\s*(\\d+)`, "im").exec(headers)?.[1]
  return value === undefined ? null : Number(value)
}

export const failureOfError = (error: Record<string, unknown>): GhFailure => {
  const detail = typeof error.message === "string" ? error.message : ""
  if (isRateLimit(error)) return { kind: "rate-limit", detail }
  if (error.type === "NOT_FOUND") return { kind: "not-found", detail }
  return { kind: "other", detail }
}

// Reads the output of `gh api -i graphql`, headers first.
export const readGraphqlResponse = (result: ExecResult, now: number): GraphqlResponse => {
  const split = result.stdout.startsWith("HTTP/") ? result.stdout.search(/\r?\n\r?\n/) : -1
  const headers = split === -1 ? "" : result.stdout.slice(0, split)
  const body = split === -1 ? result.stdout : result.stdout.slice(split).trim()
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    parsed = null
  }
  const data = isRecord(parsed) && isRecord(parsed.data) ? parsed.data : null
  const errors = (isRecord(parsed) && Array.isArray(parsed.errors) ? parsed.errors : []).filter(
    isRecord,
  )
  const whole = errors.find(isRateLimit) ?? errors.find((error) => !Array.isArray(error.path))
  const failure: GhFailure | null =
    whole !== undefined
      ? failureOfError(whole)
      : data !== null || errors.length > 0
        ? null
        : result.exitCode === 0
          ? { kind: "other", detail: "" }
          : classifyGhFailure({ stderr: result.stderr })
  const reset = header(headers, "x-ratelimit-reset")
  const limited = failure?.kind === "rate-limit" || header(headers, "x-ratelimit-remaining") === 0
  // Without the reset header, the hour's window can end any time: read again in a few minutes.
  const pausedUntil = limited ? (reset === null ? now + 5 * 60_000 : reset * 1000) : null
  return { data, errors, failure, pausedUntil }
}
