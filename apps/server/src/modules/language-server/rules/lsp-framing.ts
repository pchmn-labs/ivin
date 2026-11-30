export const frame = (message: string): Buffer => {
  const body = Buffer.from(message, "utf8")
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii"), body])
}

// Chunks of a language server's stdout in, whole JSON-RPC messages out.
export const makeUnframer = () => {
  let pending = Buffer.alloc(0)
  return (chunk: Buffer): string[] => {
    pending = Buffer.concat([pending, chunk])
    const messages: string[] = []
    for (;;) {
      const headerEnd = pending.indexOf("\r\n\r\n")
      if (headerEnd === -1) return messages
      const length = /content-length:\s*(\d+)/i.exec(
        pending.subarray(0, headerEnd).toString("ascii"),
      )
      if (length === null) {
        // No length to follow: the stream is out of step, so drop it up to this header.
        pending = pending.subarray(headerEnd + 4)
        continue
      }
      const bodyStart = headerEnd + 4
      const bodyEnd = bodyStart + Number(length[1])
      if (pending.length < bodyEnd) return messages
      messages.push(pending.subarray(bodyStart, bodyEnd).toString("utf8"))
      pending = pending.subarray(bodyEnd)
    }
  }
}
