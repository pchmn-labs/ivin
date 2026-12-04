import type { BrowserCommand } from "vitest/node"

export const parkPointer: BrowserCommand<[]> = async ({ page }) => {
  await page.mouse.move(-1, -1)
}
