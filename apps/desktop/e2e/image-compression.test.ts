import { expect, test } from "@playwright/test"
import { launchPackagedApp, makeTempDir } from "./launch-app.ts"

const onePixelPng =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC"

test("the packaged WebP worker encodes a PNG from outside the asar archive", async () => {
  const app = await launchPackagedApp(makeTempDir("user-data"))
  try {
    const webp = await app.evaluate(async ({ app }, png) => {
      const { Worker } = process.getBuiltinModule("node:worker_threads")
      const path = process.getBuiltinModule("node:path")
      const file = path.join(`${app.getAppPath()}.unpacked`, "server/webp-worker.js")
      const bytes = new Uint8Array(Buffer.from(png, "base64"))
      return new Promise<string>((resolve, reject) => {
        const worker = new Worker(file, { workerData: { bytes, mediaType: "image/png" } })
        worker.once("message", (out: Uint8Array) => resolve(Buffer.from(out).toString("latin1")))
        worker.once("error", reject)
        worker.once("exit", (code) => reject(new Error(`the WebP worker exited with code ${code}`)))
      })
    }, onePixelPng)
    expect(webp.slice(8, 12)).toBe("WEBP")
  } finally {
    await app.close()
  }
})
