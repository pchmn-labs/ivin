import { afterEach, beforeAll } from "vitest"
import { commands } from "vitest/browser"

declare module "vitest/browser" {
  interface BrowserCommands {
    waitForTestFrame: () => Promise<void>
  }
}

beforeAll(() => commands.waitForTestFrame())

// Files share one origin: a test that picked the Files tab would start the next file on it.
afterEach(() => localStorage.clear())
