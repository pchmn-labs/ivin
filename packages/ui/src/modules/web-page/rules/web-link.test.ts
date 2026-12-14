import { expect, test } from "vitest"
import { isWebLink, linkPlace, linkViewParams, wantsOtherPlace } from "./web-link.ts"

const url = "https://www.figma.com/file/1"
const openLinksIn = (setting: unknown) => ({ openLinksIn: setting, linkRules: [] })

test("a link opens where the setting says, and in the other place with ⌘", () => {
  expect(linkPlace(openLinksIn("ivin"), url, false)).toBe("ivin")
  expect(linkPlace(openLinksIn("ivin"), url, true)).toBe("defaultBrowser")
  expect(linkPlace(openLinksIn("Default browser"), url, false)).toBe("defaultBrowser")
  expect(linkPlace(openLinksIn("Default browser"), url, true)).toBe("ivin")
})

test("with no setting yet, a link opens in ivin", () => {
  expect(linkPlace({ openLinksIn: undefined, linkRules: undefined }, url, false)).toBe("ivin")
})

test("the first rule that matches the address picks the place, before ⌘ swaps it", () => {
  const settings = {
    openLinksIn: "ivin",
    linkRules: [
      { pattern: "^https://(www\\.)?figma\\.com/", openIn: "Default browser" },
      { pattern: "figma", openIn: "ivin" },
    ],
  }
  expect(linkPlace(settings, url, false)).toBe("defaultBrowser")
  expect(linkPlace(settings, url, true)).toBe("ivin")
  expect(linkPlace(settings, "https://github.com/a/b", false)).toBe("ivin")
  const swapped = { ...settings, linkRules: [...settings.linkRules].reverse() }
  expect(linkPlace(swapped, url, false)).toBe("ivin")
})

test("a rule with an invalid or empty pattern is skipped, and the others still apply", () => {
  const settings = {
    openLinksIn: "ivin",
    linkRules: [
      { pattern: "(", openIn: "ivin" },
      { pattern: "", openIn: "ivin" },
      { pattern: "figma", openIn: "Default browser" },
    ],
  }
  expect(linkPlace(settings, url, false)).toBe("defaultBrowser")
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
