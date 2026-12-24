import { RegistryProvider } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { expect, test, vi } from "vitest"
import { page } from "vitest/browser"
import { render } from "vitest-browser-react"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { serverClientLayerAtom } from "../../../core/server-client.ts"
import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { TranscriptView } from "./transcript-view.tsx"

let position = 0
const base = (id: string) => ({ id, sessionId: "s1", position: position++, at: Date.now() })
const message = (id: string, role: "user" | "assistant"): TranscriptItem => ({
  ...base(id),
  type: "message",
  role,
  text: id,
  images: [],
  steer: false,
})
const call = (id: string): TranscriptItem => ({
  ...base(id),
  type: "tool_call",
  toolCallId: id,
  name: id,
  kind: "command",
  input: {},
  status: "done",
  output: "",
})
const todos = (id: string, doing: number): TranscriptItem =>
  ({
    ...call(id),
    kind: "todo",
    todos: Array.from({ length: 9 }, (_, i) => ({
      id: `${i}`,
      text: `To-do ${i}`,
      status: i < doing ? "completed" : i === doing ? "in_progress" : "pending",
    })),
  }) as TranscriptItem
const diagram = (): TranscriptItem => ({
  ...base("d1"),
  type: "diagram",
  diagram: {
    title: "Jobs",
    cards: [
      { id: "a", title: "Queue", icon: "table", lines: [{ text: "Order", category: "orders" }] },
      { id: "b", title: "Worker", main: true, steps: ["reads", "stores"] },
    ],
    links: [{ from: "a", to: "b", label: "feeds" }],
  },
})

const mount = async (items: TranscriptItem[], live: boolean) => {
  const transcript = fakeTranscriptSlice()
  const server = composeFakeServer(
    fakeSessionSlice({ transcript: transcript.shared }),
    transcript,
    fakeSettingSlice(),
    fakeAnnotationSlice(),
    fakePluginSlice(),
  )
  server.seedItems("s1", items)
  await render(
    <RegistryProvider initialValues={[[serverClientLayerAtom, server.layer]]}>
      <div style={{ height: 700 }}>
        <PluginsProvider plugins={builtinPlugins}>
          <TranscriptView sessionId="s1" live={live} />
        </PluginsProvider>
      </div>
    </RegistryProvider>,
  )
}

test("a diagram reads as lists of its cards and links", async () => {
  await mount([message("go", "user"), diagram(), message("Done", "assistant")], false)
  const cards = page.getByRole("figure", { name: "Jobs" }).getByRole("list", { name: "Cards" })
  await expect.element(cards).toHaveTextContent("Queue: Order (orders)Worker: 1. reads, 2. stores")
  await expect
    .element(page.getByRole("list", { name: "Links" }))
    .toHaveTextContent("Queue to Worker: feeds")
})

test("a running turn shows its diagram once when the step that drew it is no longer among the last", async () => {
  await mount(
    [
      message("go", "user"),
      message("drawing", "assistant"),
      call("show"),
      diagram(),
      ...["one", "two", "three", "four"].flatMap((name) => [
        message(name, "assistant"),
        call(`call-${name}`),
      ]),
    ],
    true,
  )
  await expect.element(page.getByText("four", { exact: true })).toBeVisible()
  await expect.element(page.getByText("drawing", { exact: true })).not.toBeInTheDocument()
  await vi.waitFor(() => expect(page.getByTestId("diagram").elements()).toHaveLength(1))
})

test("a diagram drawn for a to-do that a long list no longer shows stays in the running turn", async () => {
  await mount(
    [
      message("go", "user"),
      todos("list", 0),
      message("drawing", "assistant"),
      call("show"),
      diagram(),
      todos("later", 7),
      message("now", "assistant"),
      call("next"),
    ],
    true,
  )
  await expect.element(page.getByText("To-do 7")).toBeVisible()
  await expect.element(page.getByText("To-do 0")).not.toBeInTheDocument()
  expect(page.getByTestId("diagram").elements()).toHaveLength(1)
})

test("the export button saves the diagram as a web page named after it", async () => {
  await mount([message("go", "user"), diagram()], false)
  let saved: { name: string; url: string } | null = null
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved = { name: this.download, url: this.href }
  })
  await page.getByRole("button", { name: "Export as an HTML file" }).click()
  click.mockRestore()
  expect(saved!.name).toBe("Jobs.html")
  expect(await (await fetch(saved!.url)).text()).toContain("<title>Jobs</title>")
})
