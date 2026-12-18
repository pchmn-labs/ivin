import { expect, test } from "vitest"
import { socketFolderFor } from "./socket-path.ts"

test("a socket goes in the first folder whose path stays under the OS's limit", () => {
  const long = `/Users/${"a".repeat(90)}/.ivin/run/apps`
  expect(socketFolderFor(["/home/me/.ivin/run/apps", "/tmp/ivin-501"], "x.sock")).toBe(
    "/home/me/.ivin/run/apps",
  )
  expect(socketFolderFor([long, "/tmp/ivin-501"], "x.sock")).toBe("/tmp/ivin-501")
  expect(socketFolderFor([long], "x.sock")).toBeNull()
})
