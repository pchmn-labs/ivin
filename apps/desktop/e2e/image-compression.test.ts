import { expect, test } from "@playwright/test"
import { launchPackagedApp, makeTempDir } from "./launch-app.ts"

const onePixelPng =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"

test("the packaged WebP worker compresses a PNG and makes its thumbnail from outside the asar archive", async () => {
  const app = await launchPackagedApp(makeTempDir("user-data"))
  try {
    const outputs = await app.evaluate(async ({ app }, png) => {
      const { Worker } = process.getBuiltinModule("node:worker_threads")
      const path = process.getBuiltinModule("node:path")
      const file = path.join(`${app.getAppPath()}.unpacked`, "server/webp-worker.js")
      const bytes = new Uint8Array(Buffer.from(png, "base64"))
      const worker = new Worker(file)
      const run = (id: number, task: string) =>
        new Promise<string>((resolve, reject) => {
          const onMessage = (out: { id: number; bytes?: Uint8Array; error?: string }) => {
            if (out.id !== id) return
            worker.off("message", onMessage)
            if (out.bytes) resolve(Buffer.from(out.bytes).toString("latin1"))
            else reject(new Error(out.error))
          }
          worker.on("message", onMessage)
          worker.once("error", reject)
          worker.postMessage({ id, task, bytes: bytes.slice(), mediaType: "image/png" })
        })
      try {
        return [await run(0, "compress"), await run(1, "thumbnail")]
      } finally {
        await worker.terminate()
      }
    }, onePixelPng)
    for (const webp of outputs) expect(webp.slice(8, 12)).toBe("WEBP")
  } finally {
    await app.close()
  }
})
