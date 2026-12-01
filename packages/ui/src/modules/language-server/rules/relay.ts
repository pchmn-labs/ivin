export interface Relay {
  readonly transport: {
    send: (message: string) => void
    subscribe: (handler: (message: string) => void) => void
    unsubscribe: (handler: (message: string) => void) => void
  }
  readonly deliver: (message: string) => void
  onDiagnosticsStale: ((delayMs: number) => void) | null
  onInitializeFailed: (() => void) | null
  readonly close: () => void
  onClose: (() => void) | null
}

const REFRESH = "workspace/diagnostic/refresh"

// `LSPClient` answers every request of the server with "method not found", so this one is answered here.
const staleDiagnosticsRequestId = (message: string): string | number | null => {
  if (!message.includes(REFRESH)) return null
  try {
    const parsed = JSON.parse(message) as { id?: unknown; method?: unknown }
    const { id } = parsed
    return parsed.method === REFRESH && (typeof id === "string" || typeof id === "number")
      ? id
      : null
  } catch {
    return null
  }
}

export const makeRelay = (send: (message: string) => void): Relay => {
  const handlers = new Set<(message: string) => void>()
  const relay: Relay = {
    transport: {
      send,
      subscribe: (handler) => void handlers.add(handler),
      unsubscribe: (handler) => void handlers.delete(handler),
    },
    deliver: (message) => {
      const id = staleDiagnosticsRequestId(message)
      if (id === null) {
        for (const handler of handlers) handler(message)
        return
      }
      send(JSON.stringify({ jsonrpc: "2.0", id, result: null }))
      relay.onDiagnosticsStale?.(0)
    },
    onDiagnosticsStale: null,
    onInitializeFailed: null,
    close: () => relay.onClose?.(),
    onClose: null,
  }
  return relay
}
