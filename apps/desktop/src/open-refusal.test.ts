import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { openRefusal } from "./open-refusal.ts"

test("the system opens a png and a pdf, and is refused anything else", async () => {
  const folder = mkdtempSync(join(tmpdir(), "open-refusal-"))
  const make = (name: string, mode: number) => {
    const path = join(folder, name)
    writeFileSync(path, "x", { mode })
    return path
  }
  expect(await openRefusal(make("a.png", 0o644))).toBeNull()
  expect(await openRefusal(make("a.pdf", 0o644))).toBeNull()
  for (const name of ["a.command", "a.sh", "a.desktop", "a.html", "a.svg"])
    expect(await openRefusal(make(name, 0o644))).not.toBeNull()
  expect(await openRefusal(make("b.png", 0o755))).not.toBeNull()
  expect(await openRefusal(join(folder, "a.app"))).not.toBeNull()
})
