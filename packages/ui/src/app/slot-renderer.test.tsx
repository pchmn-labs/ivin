import { RegistryProvider } from "@effect/atom-react"
import { lazy } from "react"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { defineUi } from "@ivin/plugin-api/ui"
import { makeFakeServer } from "../core/fake-server-client.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import { makeTestSession } from "../core/test-session.ts"
import { PluginsProvider } from "./plugin-host.tsx"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { Slot } from "./slot-renderer.tsx"

const plugin = (id: string, text: string, options = {}): UiPluginEntry => ({
  manifest: { id },
  activate: defineUi((ctx) => {
    ctx.slots.add("composer.status", () => <span>{text}</span>, { name: "status", ...options })
  }),
})

const app = (plugins: ReadonlyArray<UiPluginEntry>, server = makeFakeServer()) => (
  <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
    <PluginsProvider plugins={plugins}>
      <div data-testid="status">
        <Slot slot="composer.status" props={{ sessionId: "s1" }} />
      </div>
    </PluginsProvider>
  </RegistryProvider>
)

const status = () => document.querySelector('[data-testid="status"]')!.textContent

test("contributions render in order", async () => {
  await render(app([plugin("a", "A", { order: 2 }), plugin("b", "B", { order: 1 })]))
  await vi.waitFor(() => expect(status()).toBe("BA"))
})

test("a contribution that replaces another takes its place", async () => {
  await render(
    app([plugin("a", "A"), plugin("b", "B", { replaces: "a/status" }), plugin("c", "C")]),
  )
  await vi.waitFor(() => expect(status()).toBe("BC"))
})

test("a contribution that throws shows an error naming its plugin and the others still render", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const broken: UiPluginEntry = {
    manifest: { id: "prs" },
    activate: defineUi((ctx) => {
      ctx.slots.add("composer.status", () => {
        throw new Error("boom")
      })
    }),
  }
  await render(app([plugin("a", "A"), broken, plugin("c", "C")]))
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("plugin prs failed — see ivin plugin logs prs")
  expect(status()).toContain("A")
  expect(status()).toContain("C")
})

test("deactivating a plugin removes its contributions", async () => {
  const a = plugin("a", "A")
  const b = plugin("b", "B")
  const { rerender } = await render(app([a, b]))
  await vi.waitFor(() => expect(status()).toBe("AB"))
  await rerender(app([a]))
  await vi.waitFor(() => expect(status()).toBe("A"))
})

test("a tool-call contribution with a tool name renders only for that tool", async () => {
  const bash: UiPluginEntry = {
    manifest: { id: "bash" },
    activate: defineUi((ctx) => {
      ctx.slots.add("transcript.toolCall", () => <span>bash view</span>, { tool: "Bash" })
    }),
  }
  const item = (name: string) =>
    ({
      id: "t",
      sessionId: "s1",
      position: 0,
      at: 0,
      type: "tool_call",
      toolCallId: "c",
      name,
      kind: "other",
      input: null,
      status: "done",
      output: null,
    }) as const
  await render(
    <RegistryProvider>
      <PluginsProvider plugins={[bash]}>
        <div data-testid="status">
          <Slot
            slot="transcript.toolCall"
            tool="Bash"
            props={{ item: item("Bash"), sessionId: "s1" }}
          />
          <Slot
            slot="transcript.toolCall"
            tool="Read"
            props={{ item: item("Read"), sessionId: "s1" }}
          />
        </div>
      </PluginsProvider>
    </RegistryProvider>,
  )
  await vi.waitFor(() => expect(status()).toBe("bash view"))
})

test("a contribution that throws while rendering is reported to its plugin's log", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const server = makeFakeServer()
  const broken: UiPluginEntry = {
    manifest: { id: "prs" },
    activate: defineUi((ctx) => {
      ctx.slots.add("composer.status", () => {
        throw new Error("boom")
      })
    }),
  }
  await render(app([broken], server))
  await vi.waitFor(() => expect(server.pluginFailures).toHaveLength(1))
  expect(server.pluginFailures[0]).toMatchObject({ id: "prs" })
  expect(server.pluginFailures[0]?.reason).toContain("boom")
})

const lazyPlugin = (load: () => Promise<{ default: () => React.ReactNode }>): UiPluginEntry => ({
  manifest: { id: "heavy" },
  activate: defineUi((ctx) => {
    ctx.slots.add("composer.status", lazy(load), { name: "status" })
  }),
})

test("a slot whose code is still loading shows the loading indicator, then its content", async () => {
  let arrive: (module: { default: () => React.ReactNode }) => void = () => {}
  await render(app([lazyPlugin(() => new Promise((resolve) => (arrive = resolve)))]))
  await expect.element(page.getByRole("status", { name: "Loading" })).toBeVisible()

  arrive({ default: () => <span>Heavy panel</span> })
  await expect.element(page.getByText("Heavy panel")).toBeVisible()
  expect(page.getByRole("status", { name: "Loading" }).elements()).toHaveLength(0)
})

test("a session header contribution shows nothing while its code loads", async () => {
  type Module = { default: () => React.ReactNode }
  let arrive: ((module: Module) => void) | undefined
  const header: UiPluginEntry = {
    manifest: { id: "heavy" },
    activate: defineUi((ctx) => {
      ctx.slots.add(
        "session.header",
        lazy(() => new Promise<Module>((resolve) => (arrive = resolve))),
        {
          name: "header",
        },
      )
    }),
  }
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, makeFakeServer().layer]]}>
      <PluginsProvider plugins={[header]}>
        <Slot
          slot="session.header"
          props={{ session: makeTestSession({ id: "s1", title: "Session" }) }}
        />
      </PluginsProvider>
    </RegistryProvider>,
  )
  await vi.waitFor(() => expect(arrive).toBeDefined())
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(page.getByRole("status", { name: "Loading" }).elements()).toHaveLength(0)

  arrive!({ default: () => <span>Header part</span> })
  await expect.element(page.getByText("Header part")).toBeVisible()
})

test("a failing session header contribution renders nothing and reports it", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const server = makeFakeServer()
  const broken: UiPluginEntry = {
    manifest: { id: "broken" },
    activate: defineUi((ctx) => {
      ctx.slots.add(
        "session.header",
        () => {
          throw new Error("boom")
        },
        { name: "header" },
      )
    }),
  }
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={[broken]}>
        <Slot
          slot="session.header"
          props={{ session: makeTestSession({ id: "s1", title: "Session" }) }}
        />
      </PluginsProvider>
    </RegistryProvider>,
  )
  await vi.waitFor(() => expect(server.pluginFailures[0]?.id).toBe("broken"))
  expect(page.getByRole("alert").elements()).toHaveLength(0)
})

test("a slot whose code fails to load shows the slot's failure and reports it", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const server = makeFakeServer()
  await render(app([lazyPlugin(() => Promise.reject(new Error("chunk missing")))], server))
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("plugin heavy failed — see ivin plugin logs heavy")
  await vi.waitFor(() => expect(server.pluginFailures[0]?.id).toBe("heavy"))
})

test("a plugin off in a session's project adds nothing to its slot, and what it replaces shows again", async () => {
  const server = makeFakeServer()
  server.pluginsOnlyIn.push({ id: "b", projects: ["/a"] })
  const header = (projectPath: string, testId: string) => (
    <div data-testid={testId}>
      <Slot
        slot="session.header"
        props={{ session: makeTestSession({ id: testId, title: "t", projectPath }) }}
      />
    </div>
  )
  const plugins = [
    {
      manifest: { id: "a" },
      activate: defineUi((ctx) => {
        ctx.slots.add("session.header", () => <span>A</span>, { name: "h" })
      }),
    },
    {
      manifest: { id: "b" },
      activate: defineUi((ctx) => {
        ctx.slots.add("session.header", () => <span>B</span>, { replaces: "a/h" })
      }),
    },
  ]
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={plugins}>
        {header("/a", "in-a")}
        {header("/b", "in-b")}
      </PluginsProvider>
    </RegistryProvider>,
  )
  const text = (testId: string) => document.querySelector(`[data-testid="${testId}"]`)!.textContent
  await vi.waitFor(() => expect([text("in-a"), text("in-b")]).toEqual(["B", "A"]))
})
