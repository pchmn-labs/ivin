import { chmodSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import { expect, test } from "vitest"
import { readInstalledVersion, runUpdate } from "./program-version.ts"

const program = (body: string) => {
  const path = join(mkdtempSync(join(tmpdir(), "ivin-program-")), "agent")
  writeFileSync(path, `#!/bin/sh\n${body}`)
  chmodSync(path, 0o755)
  return path
}

test.each([
  ["2.1.354 (Claude Code)", "2.1.354"],
  ["opencode v2.6.6", "2.6.6"],
  ["1.6.1", "1.6.1"],
  ["agent 2.0.0-beta.3 (build 12)", "2.0.0-beta.3"],
])("the version is read out of %j", async (output, version) => {
  expect(await Effect.runPromise(readInstalledVersion(program(`echo "${output}"`)))).toBe(version)
})

test("an update that exits with an error fails with what it printed", async () => {
  const error = await Effect.runPromise(
    Effect.flip(runUpdate(program("echo 'no write access' >&2; exit 3"), ["update"])),
  )

  expect(error.message).toContain("exited with 3: no write access")
})
