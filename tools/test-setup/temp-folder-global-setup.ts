import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// Test files leave their temp folders behind: the run's own TMPDIR, inherited by the workers, removes them all.
export default function setup() {
  const previous = process.env["TMPDIR"]
  const folder = mkdtempSync(join(tmpdir(), "ivin-test-"))
  process.env["TMPDIR"] = folder
  return () => {
    if (previous === undefined) delete process.env["TMPDIR"]
    else process.env["TMPDIR"] = previous
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  }
}
