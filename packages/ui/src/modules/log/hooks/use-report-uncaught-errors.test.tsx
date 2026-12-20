import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { useEffect, useState } from "react"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import type { UserPlugin } from "@ivin/contracts/plugin"
import { composeFakeServer } from "../../../core/fake-server/core.ts"
import { fakeLogSlice } from "../../../core/fake-server/log.ts"
import { fakePluginSlice } from "../../../core/fake-server/plugin.ts"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { listPluginsAtom } from "../../plugin/atoms/list-plugins.ts"
import { useReportUncaughtErrors } from "./use-report-uncaught-errors.ts"

function Reporter() {
  useReportUncaughtErrors()
  const listed = useAtomValue(listPluginsAtom)
  const [listening, setListening] = useState(false)
  useEffect(() => setListening(true), [])
  // The list streams in: it is first empty, then holds each plugin as the server sends it.
  return (
    <p>
      {listening && listed._tag === "Success" ? `reporting ${listed.value.length}` : "starting"}
    </p>
  )
}

const mount = async (plugins: ReadonlyArray<UserPlugin> = []) => {
  const { server, registry } = makeTestRegistry(
    composeFakeServer(fakeLogSlice(), fakePluginSlice()),
  )
  server.userPlugins.push(...plugins)
  const screen = await render(
    <RegistryContext.Provider value={registry}>
      <Reporter />
    </RegistryContext.Provider>,
  )
  await expect.element(screen.getByText(`reporting ${plugins.length}`)).toBeVisible()
  return server
}

test("an uncaught error outside a plugin is reported to the server", async () => {
  const server = await mount()
  const error = new TypeError("x is undefined")

  window.dispatchEvent(
    new ErrorEvent("error", {
      error,
      message: error.message,
      filename: "http://localhost/src/app/app.tsx",
    }),
  )

  await vi.waitFor(() =>
    expect(server.errorReports).toEqual([
      {
        action: "uncaught error",
        type: "TypeError",
        message: "x is undefined",
        stack: error.stack,
      },
    ]),
  )
})

test("a rejected promise nobody handles is reported to the server", async () => {
  const server = await mount()
  const promise = Promise.reject(new Error("lost"))
  promise.catch(() => {})

  window.dispatchEvent(
    new PromiseRejectionEvent("unhandledrejection", { promise, reason: new Error("lost") }),
  )

  await vi.waitFor(() =>
    expect(server.errorReports).toMatchObject([
      { action: "unhandled rejection", type: "Error", message: "lost" },
    ]),
  )
})

test("an error or rejection from a user plugin's bundle goes to its log, not the app's", async () => {
  const server = await mount([
    { _tag: "compiled", id: "notes", name: "Notes", bundle: "n.js", views: [] },
  ])
  const url = "ivin-plugin-bundle://cache/n.js"

  window.dispatchEvent(
    new ErrorEvent("error", {
      error: new Error("handler bug"),
      message: "handler bug",
      filename: url,
    }),
  )
  const reason = new Error("late")
  reason.stack = `Error: late\n    at later (${url}:1:1)`
  const promise = Promise.reject(reason)
  promise.catch(() => {})
  window.dispatchEvent(new PromiseRejectionEvent("unhandledrejection", { promise, reason }))
  // Reports reach the server in order, so the app error arriving shows the others were routed away.
  window.dispatchEvent(
    new ErrorEvent("error", {
      error: new Error("app bug"),
      message: "app bug",
      filename: "http://localhost/src/app/app.tsx",
    }),
  )

  await vi.waitFor(() => expect(server.errorReports).toHaveLength(1))
  expect(server.errorReports).toMatchObject([{ message: "app bug" }])
  await vi.waitFor(() => expect(server.pluginFailures).toHaveLength(2))
  expect(server.pluginFailures).toMatchObject([
    { id: "notes", reason: expect.stringContaining("handler bug") },
    { id: "notes", reason: expect.stringContaining("late") },
  ])
})
