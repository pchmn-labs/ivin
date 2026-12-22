import { expect, test } from "vitest"
import { commands } from "vitest/browser"

declare module "vitest/browser" {
  interface BrowserCommands {
    openPrototype: (folder: string, text: string) => Promise<ReadonlyArray<string>>
  }
}

// Never called: it makes `vitest --changed` run this test when the app changes.
export const imported = () => import("./frame.tsx")

test("the starter shows its example variant without a console error", async () => {
  expect(await commands.openPrototype("prototype-starter", "Example variant")).toEqual([])
}, 20_000)
