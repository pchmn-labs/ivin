import { afterEach, expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { activatePlugin, testUiHost } from "@ivin/ui/plugin-testing"
import { UiHostProvider } from "@ivin/plugin-api/ui"
import type { AccountUsageReading, AgentCommand, Session, UiHost } from "@ivin/plugin-api/ui"
import { activate } from "./ui.tsx"

const AGY = `### Session
- Context: 0 / 1048576 tokens (0%)

### Quota
- **Gemini Models**
  - Weekly Limit Remaining: 76% (resets 2026-12-27 20:35 CET)
  - Five Hour Limit Remaining: 8% (resets 2026-12-21 01:35 CET)`

const usageCommand: AgentCommand = {
  name: "usage",
  description: "Show plan usage limits",
  argumentHint: null,
  kind: "command",
  source: null,
}

afterEach(() => localStorage.clear())

const mount = async ({
  commands = [usageCommand],
  reading = { kind: "loading" },
  refresh = () => {},
}: {
  commands?: ReadonlyArray<AgentCommand>
  reading?: AccountUsageReading
  refresh?: () => void
}) => {
  const Status = activatePlugin(activate, "usage")("composer.status")
  const host: UiHost = {
    ...testUiHost,
    useSession: () => ({ id: "s1", harness: "agy" }) as Session,
    useAgentCommands: () => ({ listing: { kind: "listed", commands }, refresh: () => {} }),
    useAccountUsage: () => ({ reading, refresh }),
  }
  await render(
    <UiHostProvider host={host}>
      <Status sessionId="s1" />
    </UiHostProvider>,
  )
}

test("a harness without /usage offers no account usage", async () => {
  await mount({ commands: [] })
  expect(page.getByTestId("account-usage").query()).toBeNull()
})

test("reading the usage shows the account's limits, and keeps the fullest for the harness", async () => {
  await mount({ reading: { kind: "read", text: AGY } })
  const button = page.getByTestId("account-usage")
  await expect.element(button).toHaveTextContent("Usage")
  await button.click()
  await expect.element(page.getByText("Five hour · Gemini")).toBeVisible()
  expect(page.getByText("Context").query()).toBeNull()
  await expect.element(button).toHaveTextContent("92%")
  expect(button.element().getAttribute("data-tone")).toBe("danger")
  expect(JSON.parse(localStorage.getItem("ivin.usage.last-read.agy")!)).toMatchObject({
    text: AGY,
  })
})

const keep = (harness: string, text: string) =>
  localStorage.setItem(
    `ivin.usage.last-read.${harness}`,
    JSON.stringify({ text, readAt: Date.now() }),
  )

test("a new session shows the last read of its own harness before any read", async () => {
  keep("claude", "Current session: 12% used\nCurrent week: 5% used")
  keep("agy", "Current session: 64% used\nCurrent week: 5% used")
  await mount({})
  const button = page.getByTestId("account-usage")
  await expect.element(button).toHaveTextContent("64%")
  expect(button.element().getAttribute("data-tone")).toBe("attention")
})

test("while reading again, the popup shows the last read's limits", async () => {
  keep("agy", AGY)
  await mount({})
  await page.getByTestId("account-usage").click()
  await expect.element(page.getByText("Five hour · Gemini")).toBeVisible()
  expect(page.getByText("Reading the usage…", { exact: true }).query()).toBeNull()
  await expect.element(page.getByRole("button", { name: "Reading the usage…" })).toBeDisabled()
})

test("a failed read offers Retry, which reads again", async () => {
  let reads = 0
  await mount({
    reading: {
      kind: "failed",
      failure: { text: "Antigravity did not report the usage in time.", retryable: true },
    },
    refresh: () => reads++,
  })
  await page.getByTestId("account-usage").click()
  await expect
    .element(page.getByText("Antigravity did not report the usage in time."))
    .toBeVisible()
  await page.getByRole("button", { name: "Retry" }).click()
  expect(reads).toBe(1)
})

test("an answer ivin does not draw as limits shows as Markdown", async () => {
  await mount({ reading: { kind: "read", text: "Usage this month: **42%** of your plan." } })
  await page.getByTestId("account-usage").click()
  await expect.element(page.getByText("42%", { exact: true })).toBeVisible()
  expect(localStorage.getItem("ivin.usage.last-read.agy")).toBeNull()
})
