import { Transform } from "node:stream"

export const MAX_LINE_BYTES = 10 * 1024 * 1024
export const LINE_HEAD_BYTES = 1024

export type TooLongLine = { readonly tooLong: number; readonly head: string }
export type ReadLine = string | TooLongLine

// A copy, so the head does not keep the line's chunks alive.
const headOf = (chunks: readonly Buffer[]) => {
  const head = Buffer.allocUnsafe(
    Math.min(
      LINE_HEAD_BYTES,
      chunks.reduce((total, chunk) => total + chunk.length, 0),
    ),
  )
  let filled = 0
  for (const chunk of chunks) {
    if (filled === head.length) break
    filled += chunk.copy(head, filled, 0, Math.min(chunk.length, head.length - filled))
  }
  return head
}

// Splits a byte stream on "\n", and holds at most `maxBytes` of a line: a longer one is dropped as it arrives.
export const boundedLines = (maxBytes = MAX_LINE_BYTES): Transform => {
  let pending: Buffer[] = []
  let pendingBytes = 0
  let head = Buffer.alloc(0)
  let skipped = 0
  let skipping = false

  const finish = (): ReadLine => {
    if (skipping) {
      const line = { tooLong: skipped, head: head.toString("utf8") }
      skipping = false
      skipped = 0
      head = Buffer.alloc(0)
      return line
    }
    const line = Buffer.concat(pending, pendingBytes).toString("utf8")
    pending = []
    pendingBytes = 0
    return line.endsWith("\r") ? line.slice(0, -1) : line
  }

  const add = (part: Buffer) => {
    if (skipping) {
      skipped += part.length
      return
    }
    pending.push(part)
    pendingBytes += part.length
    if (pendingBytes > maxBytes) {
      head = headOf(pending)
      skipped = pendingBytes
      skipping = true
      pending = []
      pendingBytes = 0
    }
  }

  return new Transform({
    readableObjectMode: true,
    transform(chunk: Buffer, _encoding, callback) {
      let start = 0
      for (let end = chunk.indexOf(10); end !== -1; end = chunk.indexOf(10, start)) {
        add(chunk.subarray(start, end))
        this.push(finish())
        start = end + 1
      }
      add(chunk.subarray(start))
      callback()
    },
    flush(callback) {
      if (skipping || pendingBytes > 0) this.push(finish())
      callback()
    },
  })
}
