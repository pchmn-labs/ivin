import type { Readable, Writable } from "node:stream"
import { type ReadLine, type TooLongLine, boundedLines } from "../../../shared/bounded-lines.ts"
import type { AcpMessage, AcpSide } from "../rules/decode-acp.ts"
import { envelopeHead } from "../rules/envelope-head.ts"

export class RpcError extends Error {
  readonly code: number | null
  constructor(message: string, code: number | null = null) {
    super(message)
    this.code = code
  }
}

type Id = number | string

export interface RpcHandlers {
  // Every message of both sides, in the order written, with its JSON line; a request's promise settles after it.
  readonly onMessage?: (side: AcpSide, message: AcpMessage, line: string) => void
  readonly onNotification?: (method: string, params: unknown) => void
  readonly onRequest?: (id: Id, method: string, params: unknown) => void
  // A write failed while the agent may still run: nothing more can reach it.
  readonly onClosed?: (cause: unknown) => void
}

export interface RpcConnection {
  readonly request: (method: string, params: unknown) => Promise<unknown>
  readonly notify: (method: string, params: unknown) => void
  readonly respond: (id: Id, result: unknown) => void
  readonly respondError: (id: Id, code: number, message: string) => void
}

const errorOf = (error: unknown): RpcError => {
  const record =
    typeof error === "object" && error !== null ? (error as Record<string, unknown>) : {}
  return new RpcError(
    typeof record["message"] === "string" ? record["message"] : JSON.stringify(error),
    typeof record["code"] === "number" ? record["code"] : null,
  )
}

// JSON-RPC 2.0 over newline-delimited JSON, as ACP runs it on an agent's stdio.
export const rpcConnection = (
  input: Writable,
  output: Readable,
  handlers: RpcHandlers,
): RpcConnection => {
  let nextId = 0
  let closed = false
  const pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (error: RpcError) => void }
  >()
  const write = (message: AcpMessage) => {
    const line = JSON.stringify({ jsonrpc: "2.0", ...message })
    handlers.onMessage?.("client", message, line)
    if (!closed) input.write(`${line}\n`)
  }
  const lines = output.pipe(boundedLines())
  // A line too long to parse still gets its request answered, or its answer's request rejected.
  const settleTooLong = ({ tooLong, head }: TooLongLine) => {
    const { id, keys } = envelopeHead(head)
    const reason = `The agent sent a message too long to read (${tooLong} bytes).`
    if (keys.has("method")) {
      if (id !== undefined) write({ id, error: { code: -32600, message: reason } })
      return
    }
    if (!keys.has("result") && !keys.has("error")) return
    // An answer whose id came after the cut may be any request's.
    const settled = id === undefined ? [...pending.keys()] : [String(id)]
    for (const key of settled) {
      pending.get(key)?.reject(new RpcError(reason))
      pending.delete(key)
    }
  }
  lines.on("data", (line: ReadLine) => {
    if (typeof line !== "string") return settleTooLong(line)
    let message: unknown
    try {
      message = JSON.parse(line)
    } catch {
      return
    }
    if (typeof message !== "object" || message === null) return
    const { id, method, params, result, error } = message as AcpMessage
    handlers.onMessage?.("agent", message, line)
    if (typeof method === "string") {
      if (id != null) handlers.onRequest?.(id, method, params)
      else handlers.onNotification?.(method, params)
      return
    }
    if (id == null) return
    const waiter = pending.get(String(id))
    if (!waiter) return
    pending.delete(String(id))
    if (error !== undefined) waiter.reject(errorOf(error))
    else waiter.resolve(result)
  })
  const close = (reason: string) => {
    closed = true
    for (const waiter of pending.values()) waiter.reject(new RpcError(reason))
    pending.clear()
  }
  lines.on("end", () => close("The agent closed its output"))
  input.on("error", (error) => {
    if (closed) return
    close("The agent closed its input")
    handlers.onClosed?.(error)
  })
  return {
    request: (method, params) =>
      new Promise((resolve, reject) => {
        if (closed) return reject(new RpcError("The agent closed its output"))
        const id = nextId++
        pending.set(String(id), { resolve, reject })
        write({ id, method, params })
      }),
    notify: (method, params) => write({ method, params }),
    respond: (id, result) => write({ id, result }),
    respondError: (id, code, message) => write({ id, error: { code, message } }),
  }
}
