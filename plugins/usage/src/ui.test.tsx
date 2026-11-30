import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { testUiHost } from "../../../packages/ui/src/app/test-ui-host.ts"
import { activatePlugin } from "../../../packages/ui/src/app/test-plugin-mount.ts"
import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { SessionUsage } from "@ivin/plugin-api/ui"
import { activate } from "./ui.tsx"

const mountStatus = async (total: SessionUsage) => {
  const Status = activatePlugin(activate, "usage")("composer.status")
  const host = {
    ...testUiHost,
    useUsage: () => total,
  }
  await render(
    <UiHostProvider host={host}>
      <Status sessionId="s1" />
    </UiHostProvider>,
  )
}

const usage = {
  contextTokens: 51_200,
  contextSize: 200_000,
  model: "claude-sonnet-5-5",
  inputTokens: 1000,
  outputTokens: 340,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: 1.234,
}

test("the status line shows the context's tokens and share with a ring, then the cost", async () => {
  await mountStatus(usage)
  await expect.element(page.getByText("51.2k tokens (26%) • $1.23")).toBeVisible()
  expect(document.querySelector('[data-testid="usage-ring"]')?.getAttribute("data-share")).toBe(
    String(51_200 / 200_000),
  )
})

test("the status line has no ring and no share while the context size is unknown", async () => {
  await mountStatus({ ...usage, contextSize: null })
  await expect.element(page.getByText("51.2k tokens • $1.23")).toBeVisible()
  expect(document.querySelector('[data-testid="usage-ring"]')).toBeNull()
})

test("the status line is empty without usage", async () => {
  await mountStatus(null)
  expect(document.querySelector('[data-testid="usage-status"]')).toBeNull()
})
