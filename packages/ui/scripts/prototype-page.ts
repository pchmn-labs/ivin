import { join } from "node:path"
import type { Page } from "playwright"
import { createServer } from "vite"
import { settle } from "../../../tools/capture/capture.ts"

export const servePrototype = async (root: string) => {
  const vite = await createServer({
    root,
    configFile: join(root, "vite.config.ts"),
    logLevel: "error",
  })
  await vite.listen()
  return { url: vite.resolvedUrls!.local[0]!, close: () => vite.close() }
}

export const errorsOf = (page: Page): ReadonlyArray<string> => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (line) => {
    if (line.type() === "error") errors.push(`${line.text()} (${line.location().url})`)
  })
  return errors
}

// Opens the app of a prototype without the page around it, and waits until the case shows.
export const openFrame = async (page: Page, url: string) => {
  await page.goto(url, { waitUntil: "networkidle" })
  await page.locator("html[data-ready]").waitFor({ state: "attached", timeout: 15_000 })
  await settle(page)
}
