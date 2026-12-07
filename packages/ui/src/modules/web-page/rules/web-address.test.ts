import { expect, test } from "vitest"
import { addressOf, addressParts } from "./web-address.ts"

test("an address typed without a scheme opens as https", () => {
  expect(addressOf("github.com/acme/shop")).toBe("https://github.com/acme/shop")
  expect(addressOf("  localhost:5173 ")).toBe("https://localhost:5173/")
  expect(addressOf("http://localhost:5173/a")).toBe("http://localhost:5173/a")
})

test("an empty address, or one that is not a web address, loads nothing", () => {
  expect(addressOf("   ")).toBeNull()
  expect(addressOf("file:///etc/passwd")).toBeNull()
  expect(addressOf("javascript://alert(1)")).toBeNull()
  expect(addressOf("not an address")).toBeNull()
})

test("the bar splits the host from the path", () => {
  expect(addressParts("https://github.com/acme/shop/pull/7?w=1")).toEqual({
    host: "github.com",
    rest: "/acme/shop/pull/7?w=1",
  })
  expect(addressParts("https://example.com/")).toEqual({ host: "example.com", rest: "" })
})
