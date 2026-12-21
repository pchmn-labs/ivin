import { expect, test } from "vitest"
import {
  allowedHostsFromSetting,
  hostOf,
  pageIdOfKey,
  sessionPrefix,
  withAllowedHost,
} from "./site.ts"

test("hostOf extracts lowercase hostname for http and https only", () => {
  expect(hostOf("https://Example.COM/path?q=1")).toBe("example.com")
  expect(hostOf("http://127.0.0.1:8080/test")).toBe("127.0.0.1")
  expect(hostOf("file:///etc/passwd")).toBeNull()
  expect(hostOf("javascript:alert(1)")).toBeNull()
  expect(hostOf("not a url")).toBeNull()
})

test("allowedHostsFromSetting and withAllowedHost normalize and deduplicate hosts", () => {
  const initial = [{ host: " Example.COM " }, { host: "" }, { host: "example.com" }, null]
  expect(allowedHostsFromSetting(initial)).toEqual(["example.com"])
  expect(withAllowedHost(initial, "DOCS.EXAMPLE.COM")).toEqual([
    { host: "example.com" },
    { host: "docs.example.com" },
  ])
  expect(withAllowedHost(initial, "example.com")).toEqual([{ host: "example.com" }])
})

test("pageIdOfKey extracts trailing pageId from browser page keys", () => {
  expect(pageIdOfKey("s1", `${sessionPrefix("s1")}https://example.com\np-1`)).toBe("p-1")
  expect(pageIdOfKey("s1", `${sessionPrefix("s1")}https://example.com`)).toBe("https://example.com")
})
