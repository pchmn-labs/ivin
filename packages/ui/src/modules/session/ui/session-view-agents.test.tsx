import { RegistryProvider } from "@effect/atom-react"
import type { HarnessRunOptions } from "@ivin/contracts/session"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { render } from "vitest-browser-react"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { makeTestSession } from "../../../core/test-session.ts"
import { SessionView } from "./session-view.tsx"
import { composerText, mountSession } from "./session-view-test-helpers.tsx"
import { makeSessionServer } from "./test-session-server.ts"

const runOptions = (name: string) => page.getByRole("button", { name: `Run options: ${name}` })

test("a model that does not take the current effort moves it down, and greys out what it does not take", async () => {
  const server = await mountSession("idle")
  await runOptions("Sonnet 5.5, High, Manual").click()
  await page.getByTestId("run-option-effort-xhigh").click()
  await vi.waitFor(() => expect(server.sessions.get("s1")?.effort).toBe("xhigh"))
  await page.getByTestId("run-option-model-claude-opus-4-6").click()

  await vi.waitFor(() =>
    expect(server.sessions.get("s1")).toMatchObject({ model: "claude-opus-4-6", effort: "high" }),
  )
  await expect
    .element(page.getByTestId("run-option-effort-xhigh"))
    .toHaveAttribute("aria-disabled", "true")
})

test("keyboard only: open the menu, move to the effort column, pick low, and close back on the button", async () => {
  const server = await mountSession("idle")
  const trigger = runOptions("Sonnet 5.5, High, Manual")
  await expect.element(trigger).toBeVisible()
  trigger.element().focus()
  await userEvent.keyboard("{Enter}")
  await expect.element(page.getByTestId("run-option-effort-low")).toBeVisible()
  await userEvent.keyboard("{ArrowRight}{Home}{Enter}")

  await vi.waitFor(() => expect(server.sessions.get("s1")?.effort).toBe("low"))
  await userEvent.keyboard("{Escape}")
  await expect.element(runOptions("Sonnet 5.5, Low, Manual")).toHaveFocus()
})

test("each permission mode shows its description under its name, and models show none", async () => {
  await mountSession("idle")
  await runOptions("Sonnet 5.5, High, Manual").click()
  await expect
    .element(page.getByTestId("run-option-permissionMode-plan"))
    .toHaveAccessibleDescription("Reads and plans, changes nothing")
  await expect.element(page.getByText("For everyday tasks")).not.toBeInTheDocument()
})

// Twelve models over three providers, enough for the model column to offer a search.
const openCodeRunOptions: HarnessRunOptions = {
  model: {
    values: Array.from({ length: 12 }, (_, index) => ({
      value: `provider-${index % 3}/model-${index}`,
      name: `Model ${index}`,
      description: null,
      efforts: ["high"],
      older: false,
      group: `provider-${index % 3}`,
    })),
    default: "provider-0/model-0",
  },
  effort: { values: [{ value: "high", name: "High", description: null }], default: "high" },
  permissionMode: {
    values: [{ value: "build", name: "Build", description: null }],
    default: "build",
  },
}

const mountWithOpenCode = async (
  session: { started: boolean },
  openCode: HarnessRunOptions | null = openCodeRunOptions,
) => {
  const server = makeSessionServer({ otherHarnesses: [{ id: "opencode", runOptions: openCode }] })
  server.openProject("/p")
  server.sessions.set("s1", makeTestSession({ id: "s1", title: "t", status: "idle", ...session }))
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={builtinPlugins}>
        <SessionView projectPath="/p" sessionId="s1" />
      </PluginsProvider>
    </RegistryProvider>,
  )
  await runOptions("Sonnet 5.5, High, Manual").click()
  return server
}

test("switching the agent before the first message lists the new agent's models, under their providers", async () => {
  const server = await mountWithOpenCode({ started: false })
  await page.getByTestId("run-option-harness-opencode").click()

  await vi.waitFor(() =>
    expect(server.sessions.get("s1")).toMatchObject({
      harness: "opencode",
      model: "provider-0/model-0",
      permissionMode: "build",
    }),
  )
  await expect.element(page.getByTestId("run-option-model-provider-1/model-4")).toBeVisible()
  await expect.element(page.getByText("provider-2", { exact: true })).toBeVisible()
  await expect.element(page.getByTestId("run-option-model-claude-opus-4-6")).not.toBeInTheDocument()
})

test("typing in the menu searches a long model list; Escape clears the search, then closes", async () => {
  await mountWithOpenCode({ started: false })
  await page.getByTestId("run-option-harness-opencode").click()
  await expect.element(page.getByTestId("run-option-model-provider-0/model-0")).toBeVisible()

  await userEvent.keyboard("model 11")
  await expect.element(page.getByRole("textbox", { name: "Search models" })).toHaveValue("model 11")
  await expect.element(page.getByTestId("run-option-model-provider-2/model-11")).toBeVisible()
  await expect
    .element(page.getByTestId("run-option-model-provider-0/model-0"))
    .not.toBeInTheDocument()

  await userEvent.keyboard("{Escape}")
  await expect.element(page.getByTestId("run-option-model-provider-0/model-0")).toBeVisible()
  await userEvent.keyboard("{Escape}")
  await expect
    .element(page.getByTestId("run-option-model-provider-0/model-0"))
    .not.toBeInTheDocument()
})

test("a started session keeps its agent, and says so in the agent column", async () => {
  await mountWithOpenCode({ started: true })
  await expect
    .element(page.getByTestId("run-option-harness-opencode"))
    .toHaveAttribute("aria-disabled", "true")
  await expect.element(page.getByText("Set when the session started.")).toBeVisible()
})

test("an agent whose program is not installed cannot be picked, and says why", async () => {
  await mountWithOpenCode({ started: false }, null)
  const openCode = page.getByTestId("run-option-harness-opencode")
  await expect.element(openCode).toHaveAttribute("aria-disabled", "true")
  await expect.element(openCode).toHaveAccessibleDescription("Not installed")
})

test("switching to an agent whose models are still loading shows a loading state, then reveals the selected model", async () => {
  const manyOpenCode: HarnessRunOptions = {
    model: {
      values: Array.from({ length: 60 }, (_, index) => ({
        value: `openrouter/model-${index}`,
        name: `Model ${index}`,
        description: null,
        efforts: ["high"],
        older: false,
        group: "openrouter",
      })),
      default: "openrouter/model-45",
    },
    effort: { values: [{ value: "high", name: "High", description: null }], default: "high" },
    permissionMode: {
      values: [{ value: "build", name: "Build", description: null }],
      default: "build",
    },
  }
  const server = makeSessionServer({
    otherHarnesses: [{ id: "opencode", runOptions: manyOpenCode }],
  })
  server.openProject("/p")
  server.sessions.set(
    "s1",
    makeTestSession({ id: "s1", title: "t", status: "idle", started: false }),
  )
  await render(
    <div style={{ height: 600, display: "flex", flexDirection: "column" }}>
      <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
        <PluginsProvider plugins={builtinPlugins}>
          <SessionView projectPath="/p" sessionId="s1" />
        </PluginsProvider>
      </RegistryProvider>
    </div>,
  )
  await runOptions("Sonnet 5.5, High, Manual").click()
  const heldSwitch = server.holdNextCall("session.setHarness")
  const heldOptions = server.holdNextCall("server.getRunOptions")

  await page.getByTestId("run-option-harness-opencode").click()
  await expect.element(page.getByText("Loading models…")).toBeVisible()
  await expect.element(page.getByTestId("run-options")).toHaveAttribute("aria-busy", "true")
  await expect.element(page.getByTestId("run-option-model-sonnet")).not.toBeInTheDocument()

  heldSwitch.release()
  await expect.element(page.getByText("Loading models…")).toBeVisible()

  heldOptions.release()
  await expect.element(page.getByText("Loading models…")).not.toBeInTheDocument()
  await expect.element(page.getByTestId("run-options")).not.toHaveAttribute("aria-busy")
  const search = page.getByRole("textbox", { name: "Search models" })
  await vi.waitFor(() => {
    const modelColumn = document
      .querySelectorAll(".iv-column-menu__column")[1]!
      .getBoundingClientRect()
    const selected = page
      .getByTestId("run-option-model-openrouter/model-45")
      .element()
      .getBoundingClientRect()
    expect(selected.top).toBeGreaterThanOrEqual(search.element().getBoundingClientRect().bottom)
    expect(selected.bottom).toBeLessThanOrEqual(modelColumn.bottom)
  })
})

test("a failed relaunch docks a sheet above the composer, puts the message back and offers the previous model", async () => {
  const server = await mountSession("idle")
  await runOptions("Sonnet 5.5, High, Manual").click()
  await page.getByTestId("run-option-model-haiku").click()
  await vi.waitFor(() => expect(server.sessions.get("s1")?.model).toBe("haiku"))
  await userEvent.keyboard("{Escape}")

  server.failRelaunch("s1", {
    previous: { model: "sonnet", effort: "high", permissionMode: "manual" },
    message: "fix the tests",
    error: "There's an issue with the selected model",
  })

  const sheet = page.getByTestId("composer-relaunch-failure")
  await expect.element(sheet.getByText("There's an issue with the selected model")).toBeVisible()
  await expect.element(sheet).toHaveAttribute("role", "alert")
  await vi.waitFor(() =>
    expect(sheet.element().textContent).toContain("The agent did not start with Haiku 5.5."),
  )
  await vi.waitFor(() => expect(composerText()).toBe("fix the tests"))

  await sheet.getByRole("button", { name: "Pick another" }).click()
  await expect.element(page.getByRole("listbox", { name: "Model" })).toBeVisible()
  await userEvent.keyboard("{Escape}")

  await sheet.getByRole("button", { name: "Back to Sonnet 5.5" }).click()
  await expect.element(runOptions("Sonnet 5.5, High, Manual")).toBeVisible()
  await expect.element(sheet).not.toBeInTheDocument()
  await vi.waitFor(() => expect(composerText()).toBe("fix the tests"))
})

test("a model change the server did not take goes back, says so above the composer and retries", async () => {
  const server = await mountSession("idle")
  server.failNextCall("session.setRunOptions")
  await runOptions("Sonnet 5.5, High, Manual").click()
  await page.getByTestId("run-option-model-opus").click()
  await userEvent.keyboard("{Escape}")

  const alert = page.getByTestId("composer-alert")
  await vi.waitFor(() =>
    expect(alert.element().textContent).toContain("The model was not changed."),
  )
  await expect.element(runOptions("Sonnet 5.5, High, Manual")).toBeVisible()

  await alert.getByRole("button", { name: "Retry" }).click()
  await vi.waitFor(() => expect(server.sessions.get("s1")?.model).toBe("opus"))
  await expect.element(alert).not.toBeInTheDocument()
})

test("stopping the agent before it read the messages sent while it worked puts them back in the empty composer", async () => {
  const server = await mountSession("working")
  await page.getByRole("textbox").fill("also check the logs")
  await userEvent.keyboard("{Enter}")
  await vi.waitFor(() => expect(server.sessions.get("s1")?.pendingMessages).toHaveLength(1))
  await page.getByRole("textbox").fill("and the config")
  await userEvent.keyboard("{Enter}")
  await vi.waitFor(() => expect(server.sessions.get("s1")?.pendingMessages).toHaveLength(2))
  await vi.waitFor(() => expect(composerText()).toBe(""))

  await page.getByRole("button", { name: "Interrupt" }).click()

  await vi.waitFor(() => expect(composerText()).toBe("also check the logs\n\nand the config"))
})

test("messages sent while the agent works wait in a sheet on the composer, and Send now starts a turn with them", async () => {
  const server = await mountSession("working")
  await page.getByRole("textbox").fill("also check the logs")
  await userEvent.keyboard("{Enter}")
  await page.getByRole("textbox").fill("and the config")
  await userEvent.keyboard("{Enter}")

  const sheet = page.getByTestId("composer-pending")
  await expect.element(sheet.getByText("2 messages sent to the agent")).toBeVisible()
  await expect.element(sheet.getByText("also check the logs")).toBeVisible()
  await expect.element(sheet.getByText("and the config")).toBeVisible()

  await sheet.getByRole("button", { name: "Send now" }).click()

  await expect.element(sheet).not.toBeInTheDocument()
  // The view scrolls to the last message sent, which pushes the first one above it.
  await expect.element(page.getByText("and the config")).toBeVisible()
  await vi.waitFor(() => expect(server.sessions.get("s1")?.pendingMessages).toEqual([]))
})

test("Edit on a message sent while the agent works takes it out of the sheet and back into the composer", async () => {
  const server = await mountSession("working")
  await page.getByRole("textbox").fill("also check the logs")
  await userEvent.keyboard("{Enter}")
  await page.getByRole("textbox").fill("and the config")
  await userEvent.keyboard("{Enter}")
  const sheet = page.getByTestId("composer-pending")
  await expect.element(sheet.getByText("2 messages sent to the agent")).toBeVisible()

  await sheet.getByRole("button", { name: "Edit" }).first().click()

  await vi.waitFor(() => expect(composerText()).toBe("also check the logs"))
  await expect.element(sheet.getByText("Sent to the agent")).toBeVisible()
  expect(server.sessions.get("s1")?.pendingMessages.map((m) => m.text)).toEqual(["and the config"])
})

test("unread messages come back before a draft the user typed in the meantime, and a message of images alone still shows in the sheet", async () => {
  const server = await mountSession("working")
  const pending = [
    { id: "p1", text: "also check the logs", images: [] },
    { id: "p2", text: "", images: [{ id: "img-1", number: 1, mediaType: "image/png" as const }] },
  ]
  server.sessions.set("s1", { ...server.sessions.get("s1")!, pendingMessages: pending })
  server.setStatus("s1", "waiting")
  await expect.element(page.getByTestId("composer-pending").getByText("[Image #1]")).toBeVisible()
  await page.getByRole("textbox").fill("one more thing")

  server.sessions.set("s1", {
    ...server.sessions.get("s1")!,
    pendingMessages: [],
    unreadMessages: [pending[0]!],
  })
  server.setStatus("s1", "idle")

  await vi.waitFor(() => expect(composerText()).toBe("also check the logs\n\none more thing"))
})

test("after switching the agent, the / menu lists that agent's commands", async () => {
  const server = await mountWithOpenCode({ started: false })
  await userEvent.keyboard("{Escape}")
  const message = page.getByRole("textbox", { name: "Message" })
  await message.click()
  await userEvent.keyboard("/")
  await expect.element(page.getByTestId("completion-sheet")).not.toBeInTheDocument()
  await userEvent.keyboard("{Backspace}")

  server.agentCommands = [
    { name: "opencode-only", description: "", argumentHint: null, kind: "command", source: null },
  ]
  await runOptions("Sonnet 5.5, High, Manual").click()
  await page.getByTestId("run-option-harness-opencode").click()
  await vi.waitFor(() => expect(server.sessions.get("s1")).toMatchObject({ harness: "opencode" }))
  await userEvent.keyboard("{Escape}")
  await message.click()
  await userEvent.keyboard("/")

  await expect
    .element(page.getByTestId("completion-sheet").getByText("/opencode-only"))
    .toBeVisible()
})
