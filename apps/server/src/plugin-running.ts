import type { HostCulprit } from "@ivin/contracts/plugin"

// Shared by the plugin worker (writes) and the host's main thread (reads): [length, ...UTF-8 bytes] of the running code's label.
const SIZE = 1024
const HEADER = 4

export const makeRunningBuffer = () => new SharedArrayBuffer(SIZE)

// The id comes first, so a label cut at the buffer's size still names the plugin.
export const runningLabel = ({ id, activity }: HostCulprit) => `${id}\n${activity}`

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

// Runs on every async hook of the worker: it allocates nothing once a label is cached.
export const writeRunning = (buffer: SharedArrayBuffer, label: string | undefined) => {
  const writer = writerOf(buffer)
  if (writer.current === label) return
  writer.current = label
  if (label === undefined) return Atomics.store(writer.length, 0, 0)
  let bytes = encoded.get(label)
  if (bytes === undefined) {
    bytes = encoder.encode(label).subarray(0, SIZE - HEADER)
    encoded.set(label, bytes)
  }
  writer.body.set(bytes)
  Atomics.store(writer.length, 0, bytes.length)
}

export const readRunning = (buffer: SharedArrayBuffer): HostCulprit | null => {
  const size = Atomics.load(new Int32Array(buffer, 0, 1), 0)
  if (size === 0) return null
  const label = decoder.decode(new Uint8Array(buffer.slice(HEADER, HEADER + size)))
  const end = label.indexOf("\n")
  return { id: label.slice(0, end), activity: label.slice(end + 1) }
}
