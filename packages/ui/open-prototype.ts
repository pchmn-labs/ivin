import { fileURLToPath } from "node:url"
import type { BrowserCommand } from "vitest/node"
import { errorsOf, servePrototype } from "./scripts/prototype-page.ts"

// Its own server and page: Vitest's server does not serve the prototype's HTML, and its console holds the runner's lines.
export const openPrototype: BrowserCommand<[folder: string, text: string]> = async (
  { context },
  folder,
  text,
) => {
  const { url, close } = await servePrototype(fileURLToPath(new URL(folder, import.meta.url)))
  const page = await context.newPage()
  try {
    const errors = errorsOf(page)
    await page.goto(url)
    await page
      .frameLocator("iframe")
      .getByText(text)
      .waitFor({ timeout: 15_000 })
      .catch((error: unknown) => errors.push(String(error)))
    return [...errors]
  } finally {
    await page.close()
    await close()
  }
}
