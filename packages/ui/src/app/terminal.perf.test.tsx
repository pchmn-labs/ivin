import { expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeShopServer, mountApp } from "./test-app.tsx"

// The DOM renderer is the slower one, so the frame rate holds on the WebGL one too.
vi.mock("@xterm/addon-webgl", () => ({
  WebglAddon: class {
    constructor() {
      throw new Error("no WebGL")
    }
  },
}))

// Shared CI runners measure 25-30 fps here; a real stall falls far below 20.
const MIN_FPS = 20
const MEGABYTES = 10
const CHUNK = 16 * 1024
const CHUNKS_PER_TURN = 50

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

test("10 MB of output streamed to a terminal keeps the frame rate and ends on the last line", async () => {
  const server = makeShopServer()
  server.openTab("s1")
  await page.viewport(1400, 800)
  await mountApp(server, { height: 800 })
  await expect.element(page.getByTestId("composer-status")).toBeInTheDocument()
  // A view opens only for a session of the project's list, which the sidebar shows.
  await expect
    .element(
      page.getByRole("region", { name: "Sessions" }).getByRole("button", { name: /Checkout flow/ }),
    )
    .toBeVisible()
  await userEvent.keyboard("{Control>}`{/Control}")
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  const id = server.terminals.list("s1")[0]!.id
  await vi.waitFor(() => expect(document.querySelector(".xterm-screen")).not.toBeNull())

  const line = "build output line with some text and 0123456789 digits to fill the row\r\n"
  const chunk = line.repeat(Math.ceil(CHUNK / line.length))
  const total = Math.ceil((MEGABYTES * 1024 * 1024) / chunk.length)

  let frames = 0
  const start = await nextFrame()
  let last = start
  let finished = false
  const count = (async () => {
    while (!finished) {
      last = await nextFrame()
      frames++
    }
  })()
  for (let sent = 0; sent < total;) {
    for (let i = 0; i < CHUNKS_PER_TURN && sent < total; i++, sent++)
      server.terminals.output(id, chunk)
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  server.terminals.output(id, "THE LAST LINE\r\n")
  await expect.element(page.getByText("THE LAST LINE"), { timeout: 60_000 }).toBeVisible()
  finished = true
  await count

  const fps = (frames * 1000) / (last - start)
  expect(fps).toBeGreaterThan(MIN_FPS)
})
