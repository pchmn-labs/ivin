import { expect, test } from "vitest"
import { isWebLink, linkPlace, wantsOtherPlace } from "./web-link.ts"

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
