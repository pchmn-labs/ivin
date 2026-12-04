import { afterEach, beforeAll } from "vitest"
import { commands } from "vitest/browser"

declare module "vitest/browser" {
  interface BrowserCommands {
    waitForTestFrame: () => Promise<void>
    parkPointer: () => Promise<void>
  }
}

beforeAll(() => commands.waitForTestFrame())

// Test files share one localStorage, so a sidebar tab or a width kept by one would show in the next.
afterEach(() => localStorage.clear())

// Tests share one pointer: Chrome hovers what the next test draws under it, before the component listens.
afterEach(() => commands.parkPointer())
