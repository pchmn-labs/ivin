import { spawn } from "node:child_process"
import { once } from "node:events"
import { expect, test } from "vitest"
import { signalGroup, stopGroup } from "./stop-group.ts"

test.each([
  ["a signal", "kill -KILL $$"],
  ["a code", "exit 0"],
])("a child that outlived a leader ended by %s stops with its group", async (_, end) => {
  const leader = spawn("sh", ["-c", `sleep 30 & ${end}`], {
    stdio: ["ignore", "pipe", "ignore"],
    detached: true,
  })
  const closed = once(leader, "close")
  try {
    await once(leader, "exit")
    leader.stdout.resume()
    stopGroup(leader)
    // `sleep` holds the leader's stdout, so it closes only once `sleep` is gone.
    // The group itself may still take signals: on Linux a dead child stays in it until it is reaped.
    await expect(closed).resolves.toBeDefined()
  } finally {
    signalGroup(leader.pid!, "SIGKILL")
  }
})
