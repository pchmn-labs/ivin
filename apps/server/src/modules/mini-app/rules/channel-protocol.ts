import type { MiniAppPermission } from "@ivin/contracts/mini-app"

export const ErrorCode = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  failed: -32000,
  unauthorized: -32001,
  notPermitted: -32003,
} as const

export type RequestId = number | string

export type ChannelMessage =
  | {
      readonly kind: "request"
      readonly id: RequestId
      readonly method: string
      readonly params: Record<string, unknown>
    }
  | { readonly kind: "notification"; readonly method: string; readonly params: unknown }
  | { readonly kind: "result"; readonly id: RequestId; readonly result: unknown }
  | {
      readonly kind: "error"
      readonly id: RequestId
      readonly code: number
      readonly message: string
    }
  | { readonly kind: "invalid"; readonly id: RequestId | null; readonly code: number }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isId = (value: unknown): value is RequestId =>
  (typeof value === "number" && Number.isFinite(value)) || typeof value === "string"

// One line of the channel: a JSON-RPC 2.0 message.
export const readChannelLine = (line: string): ChannelMessage => {
  let json: unknown
  try {
    json = JSON.parse(line)
  } catch {
    return { kind: "invalid", id: null, code: ErrorCode.parse }
  }
  if (!isRecord(json) || json["jsonrpc"] !== "2.0") {
    return {
      kind: "invalid",
      id: isRecord(json) && isId(json["id"]) ? json["id"] : null,
      code: ErrorCode.invalidRequest,
    }
  }
  const { id, method, params } = json
  if (typeof method === "string") {
    if (id === undefined || id === null) return { kind: "notification", method, params }
    if (!isId(id)) return { kind: "invalid", id: null, code: ErrorCode.invalidRequest }
    if (params !== undefined && !isRecord(params)) {
      return { kind: "invalid", id, code: ErrorCode.invalidParams }
    }
    return { kind: "request", id, method, params: params ?? {} }
  }
  if (!isId(id)) return { kind: "invalid", id: null, code: ErrorCode.invalidRequest }
  if (isRecord(json["error"])) {
    const { code, message } = json["error"]
    return {
      kind: "error",
      id,
      code: typeof code === "number" ? code : ErrorCode.failed,
      message: typeof message === "string" ? message : "The mini-app gave no reason.",
    }
  }
  if ("result" in json) return { kind: "result", id, result: json["result"] }
  return { kind: "invalid", id, code: ErrorCode.invalidRequest }
}

const line = (message: object) => `${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`

export const resultLine = (id: RequestId, result: unknown) =>
  line({ id, result: result === undefined ? null : result })

export const errorLine = (id: RequestId | null, code: number, message: string) =>
  line({ id, error: { code, message } })

export const requestLine = (id: RequestId, method: string, params: unknown) =>
  line({ id, method, params })

export const notificationLine = (method: string, params: unknown) => line({ method, params })

export const invalidMessage = (code: number) =>
  code === ErrorCode.parse
    ? "The line is not JSON."
    : code === ErrorCode.invalidParams
      ? "params must be an object."
      : "The line is not a JSON-RPC 2.0 message."

// The calls a mini-app makes; `hello` comes first and needs no permission.
const PERMISSION_OF = new Map<string, MiniAppPermission>([
  ["notify", "notify"],
  ["composer.propose", "composer.propose"],
  ["sessions.list", "sessions.list"],
])

export type CallCheck =
  | { readonly kind: "allowed"; readonly method: MiniAppPermission }
  | { readonly kind: "refused"; readonly code: number; readonly message: string }

export const checkChannelCall = (
  method: string,
  permissions: ReadonlyArray<MiniAppPermission>,
): CallCheck => {
  const permission = PERMISSION_OF.get(method)
  if (permission === undefined) {
    return {
      kind: "refused",
      code: ErrorCode.methodNotFound,
      message: `ivin has no call named ${method}.`,
    }
  }
  if (!permissions.includes(permission)) {
    return {
      kind: "refused",
      code: ErrorCode.notPermitted,
      message: `${method} needs "${permission}" in the permissions of app.json.`,
    }
  }
  return { kind: "allowed", method: permission }
}

// A declared command's id as an ivin command: the palette, keybindings and `ivin run` use it.
export const appCommandId = (dir: string, command: string) => `app.${dir}.${command}`
