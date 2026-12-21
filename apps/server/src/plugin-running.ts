// Shared by the plugin worker (writes) and the host's main thread (reads): [length, ...UTF-8 bytes] of the running plugin's id.
const SIZE = 1024
const HEADER = 4

export const makeRunningBuffer = () => new SharedArrayBuffer(SIZE)

const encoder = new TextEncoder()
const decoder = new TextDecoder()

interface Writer {
  readonly length: Int32Array
  readonly body: Uint8Array
  current: string | undefined
}

const writers = new WeakMap<SharedArrayBuffer, Writer>()
const encoded = new Map<string, Uint8Array>()

const writerOf = (buffer: SharedArrayBuffer): Writer => {
  let writer = writers.get(buffer)
  if (writer === undefined) {
    writer = {
      length: new Int32Array(buffer, 0, 1),
      body: new Uint8Array(buffer, HEADER),
      current: undefined,
    }
    writers.set(buffer, writer)
  }
  return writer
}

// Runs on every async hook of the worker: it allocates nothing once an id is cached.
export const writeRunning = (buffer: SharedArrayBuffer, id: string | undefined) => {
  const writer = writerOf(buffer)
  if (writer.current === id) return
  writer.current = id
  if (id === undefined) return Atomics.store(writer.length, 0, 0)
  let bytes = encoded.get(id)
  if (bytes === undefined) {
    bytes = encoder.encode(id).subarray(0, SIZE - HEADER)
    encoded.set(id, bytes)
  }
  writer.body.set(bytes)
  Atomics.store(writer.length, 0, bytes.length)
}

export const readRunning = (buffer: SharedArrayBuffer): string | null => {
  const size = Atomics.load(new Int32Array(buffer, 0, 1), 0)
  if (size === 0) return null
  return decoder.decode(new Uint8Array(buffer.slice(HEADER, HEADER + size)))
}
