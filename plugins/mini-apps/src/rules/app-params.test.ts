import { expect, test } from "vitest"
import { appParamsOf, appViewParams, hueOf } from "./app-params.ts"

test("a view's parameters round-trip and leave the folder out when absent", () => {
  expect(appViewParams("/p/.ivin/apps/a", "/p")).toEqual({
    appId: "/p/.ivin/apps/a",
    project: "/p",
  })
  const params = appViewParams("/p/.ivin/apps/a", "/p", "/w")
  expect(appParamsOf(params)).toEqual({ appId: "/p/.ivin/apps/a", project: "/p", folder: "/w" })
})

test("the same mini-app always gets the same hue, from the six of the palette", () => {
  expect(hueOf("/p/.ivin/apps/pods")).toBe(hueOf("/p/.ivin/apps/pods"))
  expect([0, 1, 2, 3, 4, 5]).toContain(hueOf("anything"))
})
