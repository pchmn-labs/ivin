import { expect, test } from "vitest"
import {
  browserRequestHeaders,
  chromeClientHints,
  chromeUserAgent,
  takesClientHints,
} from "./browser-identity.ts"

const electronUserAgent =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ivin/0.4.0 Chrome/142.0.7444.0 Electron/45.4.1 Safari/537.36"
const reducedChrome =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"

test("the pages' user agent is Chrome's reduced one, without Electron or ivin", () => {
  expect(chromeUserAgent(electronUserAgent)).toBe(reducedChrome)
})

test("the user agent stays the same when it is already Chrome's", () => {
  expect(chromeUserAgent(reducedChrome)).toBe(reducedChrome)
})

test("the client hints name Chromium and the platform as Chrome sends them", () => {
  expect(chromeClientHints("120.0.6099.71", "darwin")).toEqual({
    "sec-ch-ua": `"Not_A Brand";v="8", "Chromium";v="120"`,
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": `"macOS"`,
  })
  expect(chromeClientHints("141.0.0.0", "linux")["sec-ch-ua"]).toBe(
    `"Chromium";v="141", "Not?A_Brand";v="8"`,
  )
  expect(chromeClientHints("142.0.7444.0", "win32")["sec-ch-ua-platform"]).toBe(`"Windows"`)
})

test("only secure pages take client hints", () => {
  expect(takesClientHints("https://accounts.google.com/signin")).toBe(true)
  expect(takesClientHints("http://localhost:5173")).toBe(true)
  expect(takesClientHints("http://127.0.0.1:3000")).toBe(true)
  expect(takesClientHints("http://example.com")).toBe(false)
  expect(takesClientHints("not a url")).toBe(false)
})

test("requests to Google sign-in keep Electron's user agent while other pages keep Chrome's", () => {
  const clientHints = chromeClientHints("142.0.7444.0", "darwin")
  expect(
    browserRequestHeaders(
      { "User-Agent": reducedChrome },
      {
        url: "https://accounts.google.com/v3/signin/identifier",
        resourceType: "xhr",
        clientHints,
        electronUserAgent,
      },
    ),
  ).toEqual({ "User-Agent": electronUserAgent })

  expect(
    browserRequestHeaders(
      { "User-Agent": reducedChrome },
      {
        url: "https://accounts.google.com/signin",
        resourceType: "mainFrame",
        clientHints,
        electronUserAgent,
      },
    ),
  ).toEqual({ "User-Agent": electronUserAgent, ...clientHints })

  expect(
    browserRequestHeaders(
      { "User-Agent": reducedChrome },
      {
        url: "https://example.com/api",
        resourceType: "xhr",
        clientHints,
        electronUserAgent,
      },
    ),
  ).toBeNull()
})
