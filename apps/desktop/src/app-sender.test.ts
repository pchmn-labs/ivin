import { expect, test } from "vitest"
import { isAppSender } from "./app-sender.ts"

const page = "file:///Applications/ivin.app/renderer/index.html"
const frame = (url: string) => ({ url })
const windowWith = (url: string) => {
  const mainFrame = frame(url)
  return { sender: { mainFrame }, senderFrame: mainFrame }
}

test("the app window's main frame at the app page passes", () => {
  const event = windowWith(`${page}#/session/1`)
  expect(isAppSender(event, event.sender, page)).toBe(true)
})

test.each([
  ["another renderer", () => windowWith(page), () => windowWith(page).sender],
  ["a sub frame of the window", () => ({ ...windowWith(page), senderFrame: frame(page) }), null],
  ["a destroyed frame", () => ({ ...windowWith(page), senderFrame: null }), null],
  ["the window on another page", () => windowWith("https://evil.example/"), null],
])("refuses %s", (_name, make, appOf) => {
  const event = make()
  expect(isAppSender(event, appOf ? appOf() : event.sender, page)).toBe(false)
})

test("refuses every call before the window exists", () => {
  expect(isAppSender(windowWith(page), null, page)).toBe(false)
})
