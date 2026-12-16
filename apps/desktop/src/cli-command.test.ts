import { execFileSync } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { writeCliCommand } from "./cli-command.ts"

test("the ivin command runs the CLI entry with Electron as Node and the compile cache, passing its arguments through", () => {
  const folder = mkdtempSync(join(tmpdir(), "ivin it's-"))
  const entry = join(folder, "entry.js")
  writeFileSync(
    entry,
    "console.log(JSON.stringify({ args: process.argv.slice(2), asNode: process.env.ELECTRON_RUN_AS_NODE, cache: process.env.NODE_COMPILE_CACHE }))",
  )

  const cache = join(folder, "compile cache")
  const command = writeCliCommand(join(folder, "bin"), process.execPath, entry, cache)
  const output = execFileSync(command, ["doctor", "--json", "a b"], { encoding: "utf8" })

  expect(JSON.parse(output)).toEqual({ args: ["doctor", "--json", "a b"], asNode: "1", cache })
})
