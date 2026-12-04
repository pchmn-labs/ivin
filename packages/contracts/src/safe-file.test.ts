import { expect, test } from "vitest"
import { isSafeToOpenWithSystem } from "./safe-file.ts"

test("only the listed document, media and image types are safe to open with the system", () => {
  for (const path of ["/a/b.png", "/a/B.PDF", "/a/notes.md", "/a/x.tar.json"])
    expect(isSafeToOpenWithSystem(path)).toBe(true)
  for (const path of [
    "/a/run.command",
    "/a/ivin.app",
    "/a/build.sh",
    "/a/x.desktop",
    "/a/page.html",
    "/a/logo.svg",
    "/a/png",
    "/a/.png",
    "/a.png/run",
  ])
    expect(isSafeToOpenWithSystem(path)).toBe(false)
})
