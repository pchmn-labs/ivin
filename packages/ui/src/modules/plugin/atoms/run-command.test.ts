import { Cause, Exit } from "effect"
import { expect, test } from "vitest"
import { makeTestRegistry } from "../../../core/test-registry.ts"
import { runServerCommand } from "./run-command.ts"

const failedCommand = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? (Cause.squash(exit.cause) as { command?: string }).command : undefined

test("two commands run at once each get their own answer", async () => {
  const { server, registry } = makeTestRegistry()
  const first = server.holdNextCall("plugin.run")
  const a = runServerCommand(registry, "a.read", null)
  const b = runServerCommand(registry, "b.read", null)
  first.release()

  const [exitA, exitB] = await Promise.all([a, b])
  expect(failedCommand(exitA)).toBe("a.read")
  expect(failedCommand(exitB)).toBe("b.read")
})
