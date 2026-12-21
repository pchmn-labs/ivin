import type { Readable, Writable } from "node:stream"
import { type ReadLine, type TooLongLine, boundedLines } from "../../../shared/bounded-lines.ts"
import type { AcpMessage, AcpSide } from "../rules/decode-acp.ts"

export class RpcError extends Error {
  readonly code: number | null
  constructor(message: string, code: number | null = null) {
    super(message)
    this.code = code
  }
}

type Id = number | string

export interface RpcHandlers {
  // Every message of both sides, in the order written; a request's promise settles after it.
  readonly onMessage?: (side: AcpSide, message: AcpMessage) => void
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
    handlers.onMessage?.("client", message)
    if (!closed) input.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`)
  }
  const lines = output.pipe(boundedLines())
  // The head of a line too long to parse still names its id, so its request or answer gets a reply.
  const settleTooLong = ({ tooLong, head }: TooLongLine) => {
    const id = /"id"\s*:\s*(\d+|"(?:[^"\\]|\\.)*")/.exec(head)?.[1]
    if (id === undefined) return
    const reason = `The agent sent a message too long to read (${tooLong} bytes).`
    if (/"method"\s*:/.test(head)) {
      write({
        id: id.startsWith('"') ? (JSON.parse(id) as string) : Number(id),
        error: { code: -32600, message: reason },
      })
      return
    }
    const key = id.startsWith('"') ? (JSON.parse(id) as string) : id
    pending.get(key)?.reject(new RpcError(reason))
    pending.delete(key)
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
    handlers.onMessage?.("agent", message)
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
