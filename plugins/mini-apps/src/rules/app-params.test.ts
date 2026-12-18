import { expect, test } from "vitest"
import { appParamsOf, appViewParams } from "./app-params.ts"

test("a view's parameters round-trip and leave the folder out when absent", () => {
  expect(appViewParams("/p/.ivin/apps/a", "/p")).toEqual({
    appId: "/p/.ivin/apps/a",
    project: "/p",
  })
  const params = appViewParams("/p/.ivin/apps/a", "/p", "/w")
  expect(appParamsOf(params)).toEqual({ appId: "/p/.ivin/apps/a", project: "/p", folder: "/w" })
})
