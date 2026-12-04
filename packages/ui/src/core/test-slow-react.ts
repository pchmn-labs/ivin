const DELAY_MS = 40

// Kept from before a test fakes the timers.
const later = globalThis.setTimeout

// React's scheduler posts each of its tasks to itself through a MessageChannel it creates on load.
globalThis.MessageChannel = class {
  port1: { onmessage: ((event: { data: unknown }) => void) | null } = { onmessage: null }
  port2 = {
    postMessage: (data: unknown) => void later(() => this.port1.onmessage?.({ data }), DELAY_MS),
  }
} as unknown as typeof MessageChannel
