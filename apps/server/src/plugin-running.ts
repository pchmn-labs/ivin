// Shared by the plugin worker (writes) and the host's main thread (reads): [length, ...UTF-8 bytes] of the running plugin's id.
const SIZE = 1024
const HEADER = 4

export const makeRunningBuffer = () => new SharedArrayBuffer(SIZE)

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const writeRunning = (buffer: SharedArrayBuffer, id: string | undefined) => {
  const length = new Int32Array(buffer, 0, 1)
  if (id === undefined) return Atomics.store(length, 0, 0)
  const bytes = encoder.encode(id).subarray(0, SIZE - HEADER)
  new Uint8Array(buffer, HEADER).set(bytes)
  Atomics.store(length, 0, bytes.length)
}

export const readRunning = (buffer: SharedArrayBuffer): string | null => {
  const size = Atomics.load(new Int32Array(buffer, 0, 1), 0)
  if (size === 0) return null
  return decoder.decode(new Uint8Array(buffer.slice(HEADER, HEADER + size)))
}
