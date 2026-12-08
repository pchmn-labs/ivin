import { expect, test } from "vitest"
import { isWebLink, linkPlace, linkViewParams, wantsOtherPlace } from "./web-link.ts"

test("a link opens where the setting says, and in the other place with ⌘", () => {
  expect(linkPlace("ivin", false)).toBe("ivin")
  expect(linkPlace("ivin", true)).toBe("defaultBrowser")
  expect(linkPlace("Default browser", false)).toBe("defaultBrowser")
  expect(linkPlace("Default browser", true)).toBe("ivin")
})

test("with no setting yet, a link opens in ivin", () => {
  expect(linkPlace(undefined, false)).toBe("ivin")
})

test("only an http or https link is a web link", () => {
  expect(isWebLink("https://github.com/a/b/pull/1")).toBe(true)
  expect(isWebLink("http://localhost:3000")).toBe(true)
  expect(isWebLink("mailto:a@b.c")).toBe(false)
  expect(isWebLink("src/main.ts")).toBe(false)
  expect(isWebLink(null)).toBe(false)
})

test("⌘-click on macOS, Ctrl-click elsewhere and a middle click ask for the other place", () => {
  const click = { metaKey: false, ctrlKey: false, button: 0 }
  expect(wantsOtherPlace({ ...click, metaKey: true }, true)).toBe(true)
  expect(wantsOtherPlace({ ...click, ctrlKey: true }, true)).toBe(false)
  expect(wantsOtherPlace({ ...click, ctrlKey: true }, false)).toBe(true)
  expect(wantsOtherPlace({ ...click, button: 1 }, false)).toBe(true)
  expect(wantsOtherPlace(click, true)).toBe(false)
})

test("a link selects the browser view that shows its address now, else opens a new one", () => {
  const issue = "https://github.com/a/b/issues/8"
  const moved = { params: { url: issue, pageId: "p1" }, address: "https://github.com/a/b/issues" }
  const there = { params: { url: "https://github.com/a/b", pageId: "p2" }, address: issue }
  expect(linkViewParams([moved, there], issue, () => "new")).toEqual(there.params)
  expect(linkViewParams([moved], issue, () => "new")).toEqual({ url: issue, pageId: "new" })
})

test("two spellings of one address are the same page", () => {
  const shown = { params: { url: "https://example.com" }, address: "https://EXAMPLE.com/" }
  expect(linkViewParams([shown], "https://example.com", () => "new")).toEqual(shown.params)
})
