import { expect, test } from "vitest"
import { browserUserAgent, isWebUrl, linkTarget, pageLinkTarget } from "./link-target.ts"

const packagedPage = "file:///Applications/ivin.app/Contents/Resources/app.asar/renderer/index.html"
const devPage = "http://localhost:5173"

test("a web link follows the user's choice of browser, a mail link goes to the system", () => {
  expect(linkTarget("https://github.com/pchmn-labs/ivin/pull/1", packagedPage)).toBe("web")
  expect(linkTarget("http://example.com", devPage)).toBe("web")
  expect(linkTarget("http://localhost:5173/src/main.ts", devPage)).toBe("web")
  expect(linkTarget("mailto:someone@example.com", packagedPage)).toBe("system")
})

test("the app's own page stays in the window, whatever its query or hash", () => {
  expect(linkTarget(`${packagedPage}#section`, packagedPage)).toBe("app")
  expect(linkTarget("http://localhost:5173/?reload=1", devPage)).toBe("app")
})

test("a page of the browser view cannot load the app's own page", () => {
  expect(pageLinkTarget(packagedPage, packagedPage)).toBe("nowhere")
  expect(pageLinkTarget("http://localhost:5173/?reload=1", devPage)).toBe("nowhere")
  expect(pageLinkTarget("https://github.com", devPage)).toBe("web")
})

test("another file of the app's folder opens nowhere", () => {
  expect(linkTarget("file:///etc/passwd", packagedPage)).toBe("nowhere")
  expect(linkTarget(packagedPage.replace("index.html", "notes.md"), packagedPage)).toBe("nowhere")
})

test("another scheme or no URL opens nowhere", () => {
  expect(linkTarget("javascript:alert(1)", packagedPage)).toBe("nowhere")
  expect(linkTarget("vscode://file/tmp/a.ts", packagedPage)).toBe("nowhere")
  expect(linkTarget("not a url", packagedPage)).toBe("nowhere")
})

test("only an http or https URL is a web URL", () => {
  expect(isWebUrl("https://github.com")).toBe(true)
  expect(isWebUrl("http://localhost:3000")).toBe(true)
  expect(isWebUrl("file:///etc/passwd")).toBe(false)
  expect(isWebUrl("javascript:alert(1)")).toBe(false)
  expect(isWebUrl(42)).toBe(false)
})

test("the pages' user agent names Chrome and Safari, not Electron or ivin", () => {
  expect(
    browserUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ivin/0.4.0 Chrome/142.0.7444.0 Electron/45.4.1 Safari/537.36",
    ),
  ).toBe(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.7444.0 Safari/537.36",
  )
})
