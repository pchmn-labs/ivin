import { RegistryProvider } from "@effect/atom-react"
import { Slot, defineUi, useContributions } from "@ivin/plugin-api/ui"
import { DateTime } from "effect"
import { expect, test } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { makeFakeServer } from "../core/fake-server-client.ts"
import type { FakeServer } from "../core/fake-server/types.ts"
import { serverClientLayerAtom } from "../core/server-client.ts"
import type { UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { PluginsProvider } from "./plugin-host.tsx"
import { Slot as HostSlot } from "./slot-renderer.tsx"

declare module "@ivin/plugin-api/ui" {
  interface SlotProps {
    "test.row-end": { readonly sessionId: string }
  }
}

const makeServer = () =>
  makeFakeServer({ project: { path: "/p", name: "p", lastOpenedAt: DateTime.makeUnsafe(0) } })

const mount = async (server: FakeServer, plugins: ReadonlyArray<UiPluginEntry>) => {
  const tree = (list: ReadonlyArray<UiPluginEntry>) => (
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <PluginsProvider plugins={list}>
        <span className="mark" data-testid="host">
          host
        </span>
        <HostSlot slot="sidebar.bottom" props={{}} />
      </PluginsProvider>
    </RegistryProvider>
  )
  const screen = await render(tree(plugins))
  return { rerender: (list: ReadonlyArray<UiPluginEntry>) => screen.rerender(tree(list)) }
}

// Declares `test.row-end` and draws it.
const declaring: UiPluginEntry = {
  manifest: { id: "test", slots: ["test.row-end"] },
  activate: defineUi((ctx) =>
    ctx.slots.add("sidebar.bottom", () => (
      <section aria-label="Row">
        <Slot slot="test.row-end" props={{ sessionId: "s1" }} />
      </section>
    )),
  ),
}

const adding: UiPluginEntry = {
  manifest: { id: "guest" },
  activate: defineUi((ctx) =>
    ctx.slots.add("test.row-end", ({ sessionId }) => <span>Guest for {sessionId}</span>),
  ),
}

test("a plugin's slot shows another plugin's contribution, and nothing with nothing logged once the plugin is off", async () => {
  const server = makeServer()
  const screen = await mount(server, [declaring, adding])
  await expect.element(page.getByRole("region", { name: "Row" })).toHaveTextContent("Guest for s1")

  await screen.rerender([adding])
  await expect.element(page.getByRole("region", { name: "Row" })).not.toBeInTheDocument()
  expect(page.getByText("Guest for s1").query()).toBeNull()
  expect(server.pluginFailures).toEqual([])
})

test("a contribution to a slot no active plugin declares is written once to its plugin's log", async () => {
  const server = makeServer()
  const lost: UiPluginEntry = {
    manifest: { id: "lost" },
    activate: defineUi((ctx) => {
      ctx.slots.add("test.nope" as "test.row-end", () => <span>Lost</span>)
      ctx.slots.add("test.nope" as "test.row-end", () => <span>Lost again</span>, { name: "b" })
    }),
  }
  await mount(server, [declaring, lost])
  await expect.element(page.getByRole("region", { name: "Row" })).toBeInTheDocument()
  await expect.poll(() => server.pluginFailures.map((failure) => failure.id)).toEqual(["lost"])
  expect(server.pluginFailures[0]?.reason).toContain("test.nope")
  expect(page.getByText("Lost").query()).toBeNull()
})

const listing: UiPluginEntry = {
  manifest: { id: "test", slots: ["test.row-end"] },
  activate: defineUi((ctx) =>
    ctx.slots.add("sidebar.bottom", function List() {
      const contributions = useContributions("test.row-end")
      return (
        <ul aria-label="Contributions">
          {contributions.map((contribution) => (
            <li key={contribution.id} aria-label={contribution.title}>
              <Slot slot="test.row-end" props={{ sessionId: "s1" }} only={contribution.id} />
            </li>
          ))}
        </ul>
      )
    }),
  ),
}

const titled = (
  id: string,
  title: string,
  options: { order?: number; replaces?: string } = {},
) => ({
  manifest: { id },
  activate: defineUi((ctx) =>
    ctx.slots.add("test.row-end", () => <span>{title} drawn</span>, { title, ...options }),
  ),
})

const items = () =>
  page
    .getByRole("list", { name: "Contributions" })
    .getByRole("listitem")
    .elements()
    .map((item) => item.getAttribute("aria-label"))

test("useContributions follows order and replaces, and changes as plugins turn on and off", async () => {
  const a = titled("a", "A", { order: 2 })
  const b = titled("b", "B", { order: 1 })
  const c = titled("c", "C", { order: 3, replaces: "a/test.row-end" })
  const screen = await mount(makeServer(), [listing, a, b, c])
  await expect.poll(items).toEqual(["B", "C"])
  await expect.element(page.getByRole("listitem", { name: "B" })).toHaveTextContent("B drawn")

  await screen.rerender([listing, a, b])
  await expect.poll(items).toEqual(["B", "A"])
  await expect.element(page.getByRole("listitem", { name: "A" })).toHaveTextContent("A drawn")
})

test("<Slot only> draws one contribution, and its failure leaves the others drawn", async () => {
  const failing: UiPluginEntry = {
    manifest: { id: "broken" },
    activate: defineUi((ctx) =>
      ctx.slots.add(
        "test.row-end",
        () => {
          throw new Error("no row")
        },
        { title: "Broken", order: 0 },
      ),
    ),
  }
  await mount(makeServer(), [listing, titled("b", "B", { order: 1 }), failing])
  await expect
    .element(page.getByRole("listitem", { name: "Broken" }))
    .toHaveTextContent("plugin broken failed — see ivin plugin logs broken")
  await expect.element(page.getByRole("listitem", { name: "B" })).toHaveTextContent("B drawn")
  expect(page.getByText("B drawn").elements()).toHaveLength(1)
})

const paddingOf = (testId: string) =>
  getComputedStyle(page.getByTestId(testId).element()).paddingLeft

test("a plugin's stylesheet styles its own elements only, and goes with the plugin", async () => {
  const styled: UiPluginEntry = {
    manifest: { id: "styled", slots: ["styled.inner"], style: ".mark { padding-left: 13px; }" },
    activate: defineUi((ctx) =>
      ctx.slots.add("sidebar.bottom", () => (
        <div>
          <span className="mark" data-testid="styled">
            styled
          </span>
          <Slot slot={"styled.inner" as "test.row-end"} props={{ sessionId: "s1" }} />
        </div>
      )),
    ),
  }
  const plain: UiPluginEntry = {
    manifest: { id: "plain" },
    activate: defineUi((ctx) => {
      ctx.slots.add("sidebar.bottom", () => (
        <span className="mark" data-testid="plain">
          plain
        </span>
      ))
      ctx.slots.add(
        "styled.inner" as "test.row-end",
        () => (
          <span className="mark" data-testid="nested">
            nested
          </span>
        ),
        { name: "inner" },
      )
    }),
  }
  const sheets = document.adoptedStyleSheets.length
  const screen = await mount(makeServer(), [styled, plain])
  await expect.element(page.getByTestId("nested")).toBeVisible()
  expect(paddingOf("styled")).toBe("13px")
  expect(paddingOf("plain")).toBe("0px")
  expect(paddingOf("nested")).toBe("0px")
  expect(paddingOf("host")).toBe("0px")

  await screen.rerender([plain])
  await expect.element(page.getByTestId("styled")).not.toBeInTheDocument()
  expect(document.adoptedStyleSheets).toHaveLength(sheets)
  expect(paddingOf("plain")).toBe("0px")
})

test("a declared slot's props type its contributions and its <Slot>", () => {
  defineUi((ctx) => {
    ctx.slots.add("test.row-end", ({ sessionId }) => <span>{sessionId}</span>)
    // @ts-expect-error the slot gives a sessionId, not a turnId
    ctx.slots.add("test.row-end", ({ turnId }: { turnId: string }) => <span>{turnId}</span>)
  })
  // @ts-expect-error the slot's props need a sessionId
  expect(<Slot slot="test.row-end" props={{}} />).toBeDefined()
  expect(<Slot slot="test.row-end" props={{ sessionId: "s1" }} />).toBeDefined()
})
