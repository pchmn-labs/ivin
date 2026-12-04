import { expect, test } from "vitest"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { connectionAtom } from "./connection.ts"
import { serverStateAtom } from "./server-state.ts"

test("the connection is restarting while the desktop app restarts the server", () => {
  const { registry } = makeTestRegistry()
  registry.mount(connectionAtom)
  registry.set(serverStateAtom, { kind: "restarting" })

  expect(registry.get(connectionAtom)).toEqual({
    state: "restarting",
    text: "ivin's server stopped. Restarting it…",
  })
})

test("the connection fails with the log's path once the desktop app gives up, and can be restarted", () => {
  const { registry } = makeTestRegistry()
  registry.mount(connectionAtom)
  registry.set(serverStateAtom, { kind: "gave-up", logPath: "/home/.ivin/logs/ivin.log" })

  expect(registry.get(connectionAtom)).toEqual({
    state: "failed",
    text: "ivin's server keeps stopping. Its log is at /home/.ivin/logs/ivin.log.",
    canRestart: true,
  })
})

test("a database error is shown with the log's path, and offers to move the file aside only when it cannot be opened", () => {
  const { registry } = makeTestRegistry()
  registry.mount(connectionAtom)
  const logPath = "/home/.ivin/logs/ivin.log"
  registry.set(serverStateAtom, {
    kind: "gave-up",
    logPath,
    database: {
      message: "ivin's database cannot be opened: file is not a database",
      canMoveAside: true,
    },
  })
  expect(registry.get(connectionAtom)).toEqual({
    state: "failed",
    text: `ivin's database cannot be opened: file is not a database Its log is at ${logPath}.`,
    canRestart: true,
    canMoveDatabaseAside: true,
  })

  registry.set(serverStateAtom, {
    kind: "gave-up",
    logPath,
    database: { message: "The database is from a newer ivin.", canMoveAside: false },
  })
  expect(registry.get(connectionAtom)).not.toHaveProperty("canMoveDatabaseAside")
})
