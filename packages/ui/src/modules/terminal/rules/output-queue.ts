import type { TerminalOutput } from "@ivin/contracts/terminal"

// Output not yet written to the emulator. `reset` says the screen starts again with `chunks`.
export interface OutputQueue {
  reset: boolean
  chunks: string[]
  size: number
  // Called after each push, to schedule the next write.
  wake: (() => void) | null
}

export const makeOutputQueue = (): OutputQueue => ({
  reset: false,
  chunks: [],
  size: 0,
  wake: null,
})

// Above the server's 2 MiB scrollback, so the reset that follows an overflow fits with room to spare.
export const QUEUE_LIMIT = 4 * 1024 * 1024

// True when the queue overflowed and dropped its output: the feed then subscribes again, for a reset.
export const pushOutput = (queue: OutputQueue, event: TerminalOutput): boolean => {
  if (event._tag === "data" && queue.size + event.data.length > QUEUE_LIMIT) {
    queue.reset = false
    queue.chunks = []
    queue.size = 0
    return true
  }
  if (event._tag === "reset") {
    queue.reset = true
    queue.chunks = []
    queue.size = 0
  }
  if (event.data !== "") {
    queue.chunks.push(event.data)
    queue.size += event.data.length
  }
  queue.wake?.()
  return false
}

// Takes about `limit` characters, whole chunks first, so one frame never parses the whole backlog.
export const takeOutput = (
  queue: OutputQueue,
  limit: number,
): { readonly reset: boolean; readonly data: string } => {
  const reset = queue.reset
  queue.reset = false
  let data = ""
  while (queue.chunks.length > 0 && data.length < limit) {
    const chunk = queue.chunks[0]!
    const room = limit - data.length
    if (chunk.length <= room) {
      data += chunk
      queue.chunks.shift()
    } else {
      data += chunk.slice(0, room)
      queue.chunks[0] = chunk.slice(room)
    }
  }
  queue.size -= data.length
  return { reset, data }
}

export const hasOutput = (queue: OutputQueue): boolean => queue.reset || queue.chunks.length > 0
