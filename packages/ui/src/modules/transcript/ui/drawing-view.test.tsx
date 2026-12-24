import { RegistryProvider } from "@effect/atom-react"
import type { TranscriptItem } from "@ivin/contracts/transcript"
import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { cleanup, render } from "vitest-browser-react"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { fakeAnnotationSlice } from "../../../core/fake-server/annotation.ts"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { fakeSessionSlice } from "../../../core/fake-server/session.ts"
import { fakeSettingSlice } from "../../../core/fake-server/setting.ts"
import { fakeTranscriptSlice } from "../../../core/fake-server/transcript.ts"
import { showThemeCss } from "../../../core/theme/theme-style.ts"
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
const drawing = (html = "<p>Queue</p>"): TranscriptItem => ({
  ...base("d1"),
  type: "drawing",
  drawing: { title: "Jobs", html },
})

const shownFrame = async (html: string) => {
  await mount([message("go", "user"), drawing(html)], false)
  const frame = page.getByTitle("Jobs")
  await vi.waitFor(() => expect((frame.element() as HTMLIFrameElement).style.height).not.toBe(""))
  const element = frame.element() as HTMLIFrameElement
  return { element, content: () => element.contentDocument!, box: element.closest("figure")! }
}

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

test("a drawing is as high as its content, and one too high or too wide scrolls in its own box", async () => {
  const small = await shownFrame(`<div style="height:120px;min-width:100vw"></div>`)
  expect(small.element.clientHeight).toBe(120)
  expect(small.element.clientWidth).toBe(small.box.clientWidth)
  await cleanup()
  const large = await shownFrame(`<div style="height:9000px;width:4000px"></div>`)
  expect(large.element.clientHeight).toBe(9000)
  expect(large.box.clientHeight).toBe(1600)
  expect(document.documentElement.scrollWidth).toBe(innerWidth)
})

test("a height taken from the view's does not make the frame grow", async () => {
  const { element } = await shownFrame(`<div style="min-height:100vh;padding:20px"></div>`)
  await new Promise((resolve) => setTimeout(resolve, 200))
  expect(element.clientHeight).toBe(40)
})

test.each(["height: 0", "transform: translateX(100%)", "transform: translateY(60px)"])(
  "a card that comes in from { %s } has its final size at once",
  async (from) => {
    const { element, box, content } = await shownFrame(
      `<style>@keyframes in { from { ${from} } } p { margin: 0; height: 100px; animation: in 20s }</style><p>Queue</p>`,
    )
    expect(element.clientHeight).toBe(100)
    expect(element.clientWidth).toBe(box.clientWidth)
    expect(content().getAnimations()[0]!.currentTime).toBeLessThan(10_000)
  },
)

test("a drawing's variables follow the theme, and its own colours stay", async () => {
  const { content } = await shownFrame(
    `<p id="theme" style="color:var(--text)">a</p><p id="own" style="color:rgb(1, 2, 3)">b</p>`,
  )
  const colorOf = (id: string) => getComputedStyle(content().getElementById(id)!).color
  expect(colorOf("theme")).not.toBe("rgb(0, 0, 0)")
  showThemeCss(":root:root:root { --iv-text: #0a141e }")
  await vi.waitFor(() => expect(colorOf("theme")).toBe("rgb(10, 20, 30)"))
  expect(colorOf("own")).toBe("rgb(1, 2, 3)")
  showThemeCss("")
})

test("keys, clicks and the wheel in a drawing reach the window, and a file dragged over it does too", async () => {
  const { element, content } = await shownFrame(`<p>Queue</p>`)
  const seen: string[] = []
  const note = (event: Event) => {
    seen.push(event.type)
    if (event.type === "keydown") event.preventDefault()
  }
  const types = ["keydown", "pointerdown", "pointerup", "wheel"]
  for (const type of types) window.addEventListener(type, note)
  await userEvent.click(page.getByTitle("Jobs"))
  await userEvent.keyboard("k")
  const wheel = new WheelEvent("wheel", { deltaY: -10, bubbles: true })
  content().body.dispatchEvent(wheel)
  for (const type of types) window.removeEventListener(type, note)
  expect(new Set(seen)).toEqual(new Set(types))

  content().body.dispatchEvent(new DragEvent("dragenter", { bubbles: true }))
  expect(getComputedStyle(element).pointerEvents).toBe("none")
  window.dispatchEvent(new PointerEvent("pointermove"))
  expect(getComputedStyle(element).pointerEvents).toBe("auto")
})

test("text in a drawing can be selected, and a block that unfolds makes the frame higher", async () => {
  const { element, content } = await shownFrame(
    `<details><summary>More</summary><div style="height:300px">inside</div></details>`,
  )
  const before = element.clientHeight
  const summary = page.frameLocator(page.getByTitle("Jobs")).getByText("More")
  await userEvent.click(summary)
  await vi.waitFor(() => expect(element.clientHeight).toBe(before + 300))
  await userEvent.dblClick(page.frameLocator(page.getByTitle("Jobs")).getByText("inside"))
  expect(content().getSelection()!.toString().trim()).toBe("inside")
})

// The server takes all of this out; the frame must hold without it.
test("a script, a refresh, a form and a link out of the frame do nothing in the frame", async () => {
  Object.assign(window, { ran: 0 })
  const { content } = await shownFrame(
    `<script>top.ran++</script><img src="data:," onerror="top.ran++"><meta http-equiv="refresh" content="0;url=data:text/html,gone">
    <a id="top" target="_top" href="about:blank">top</a><form action="data:text/html,gone"><button>send</button></form><p>still here</p>`,
  )
  content().querySelector("form")!.requestSubmit()
  content().getElementById("top")!.click()
  await new Promise((resolve) => setTimeout(resolve, 300))
  expect(content().body.textContent).toContain("still here")
  expect(window).toMatchObject({ ran: 0 })
})

test("a running turn shows its drawing once when the step that drew it is no longer among the last", async () => {
  await mount(
    [
      message("go", "user"),
      message("drawing", "assistant"),
      call("show"),
      drawing(),
      ...["one", "two", "three", "four"].flatMap((name) => [
        message(name, "assistant"),
        call(`call-${name}`),
      ]),
    ],
    true,
  )
  await expect.element(page.getByText("four", { exact: true })).toBeVisible()
  await expect.element(page.getByText("drawing", { exact: true })).not.toBeInTheDocument()
  await vi.waitFor(() => expect(page.getByTestId("drawing").elements()).toHaveLength(1))
})

test("a drawing drawn for a to-do that a long list no longer shows stays in the running turn", async () => {
  await mount(
    [
      message("go", "user"),
      todos("list", 0),
      message("drawing", "assistant"),
      call("show"),
      drawing(),
      todos("later", 7),
      message("now", "assistant"),
      call("next"),
    ],
    true,
  )
  await expect.element(page.getByText("To-do 7")).toBeVisible()
  await expect.element(page.getByText("To-do 0")).not.toBeInTheDocument()
  expect(page.getByTestId("drawing").elements()).toHaveLength(1)
})

test("the export button saves the drawing as a web page named after it", async () => {
  await mount([message("go", "user"), drawing()], false)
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
