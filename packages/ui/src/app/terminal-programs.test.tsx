import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { makeShopServer, mountApp, terminalReady } from "./test-app.tsx"
import { fakeDesktop, openLinksIn, prUrl } from "./web-links-test-helpers.tsx"

// Drawn on the DOM, so the tests can read the rows.
vi.mock("@xterm/addon-webgl", () => ({
  WebglAddon: class {
    constructor() {
      throw new Error("no WebGL")
    }
  },
}))

const card = () => page.getByRole("region", { name: "Open files" })

const openTerminal = async () => {
  const desktop = fakeDesktop()
  const server = makeShopServer()
  server.openTab("s1")
  server.setUserSettings(openLinksIn("Default browser"))
  await mountApp(server, { height: 800 })
  await terminalReady()
  await userEvent.keyboard("{Control>}`{/Control}")
  await vi.waitFor(() => expect(server.terminals.list("s1")).toHaveLength(1))
  const id = server.terminals.list("s1")[0]!.id
  await vi.waitFor(() => expect(document.querySelector(".xterm-helper-textarea")).not.toBeNull())
  return {
    desktop,
    output: (data: string) => server.terminals.output(id, data),
    written: () => server.terminals.written.map((write) => write.data).join(""),
  }
}

beforeEach(async () => {
  localStorage.clear()
  await page.viewport(1400, 800)
})
afterEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute("data-theme")
  vi.unstubAllGlobals()
})

test("a link a program puts on a text opens without a dialog, and shows its address on hover", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false)
  const { desktop, output } = await openTerminal()
  output(`\x1b]8;;${prUrl}\x1b\\PR #7\x1b]8;;\x1b\\\r\n`)
  const link = card().getByText("PR #7")
  await link.hover({ force: true })
  await expect.poll(() => document.querySelector(".xterm")?.getAttribute("title")).toBe(prUrl)
  await link.click({ force: true, button: "right" })
  await link.click({ force: true })
  await expect.poll(() => desktop.openExternal.mock.calls).toEqual([[prUrl]])
  expect(confirm).not.toHaveBeenCalled()
})

test("Shift+Enter sends a line break, and Enter a return", async () => {
  const { written } = await openTerminal()
  document.querySelector<HTMLElement>(".xterm-helper-textarea")!.focus()
  await userEvent.keyboard("a{Shift>}{Enter}{/Shift}b{Enter}")
  await expect.poll(written).toBe("a\x1b\rb\r")
})

const luminance = (color: string) => {
  const [r, g, b] = color.match(/[\d.]+/g)!.map((part) => {
    const value = Number(part) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

test("text a program writes in black stays readable on a dark theme", async () => {
  document.documentElement.setAttribute("data-theme", "forest-dark")
  const { output } = await openTerminal()
  output("\x1b[30mblack text\x1b[0m\r\n")
  const text = card().getByText("black text")
  await expect.element(text).toBeVisible()
  const front = luminance(getComputedStyle(text.element()).color)
  const back = luminance(
    getComputedStyle(document.querySelector(".iv-terminal-surface")!).backgroundColor,
  )
  expect((front + 0.05) / (back + 0.05)).toBeGreaterThanOrEqual(4.4)
})

test("a program that reads the wheel gets one report per line scrolled", async () => {
  const { output, written } = await openTerminal()
  output("\x1b[?1000h\x1b[?1006hready\r\n")
  await expect.element(card().getByText("ready")).toBeVisible()
  const screen = document.querySelector(".xterm-screen")!
  const box = screen.getBoundingClientRect()
  const lineHeight = document.querySelector(".xterm-rows > div")!.getBoundingClientRect().height
  screen.dispatchEvent(
    new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: lineHeight * 2.5,
      clientX: box.left + 5,
      clientY: box.top + 5,
    }),
  )
  await expect.poll(written).toBe("\x1b[<65;1;1M".repeat(2))
})
