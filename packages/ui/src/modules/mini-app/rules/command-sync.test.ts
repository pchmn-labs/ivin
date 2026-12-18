import { expect, test } from "vitest"
import { visibleCommands } from "./command-sync.ts"

const entry = (id: string, title = id, appName = "Demo", projectPath: string | null = null) => ({
  id,
  title,
  appName,
  projectPath,
})

test("the palette shows the selected project's commands and the user's, the project's winning a shared id", () => {
  const user = entry("app.demo.a", "User A", "User demo")
  const mine = entry("app.demo.a", "Mine A", "Demo", "/p")
  const other = entry("app.demo.b", "Other B", "Demo", "/q")
  expect(visibleCommands([user, mine, other], "/p")).toEqual([mine])
  expect(visibleCommands([user, mine, other], "/q")).toEqual([user, other])
  expect(visibleCommands([user, mine, other], null)).toEqual([user])
})
