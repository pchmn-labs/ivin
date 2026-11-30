import { expect, test } from "vitest"
import type { Terminal } from "@ivin/contracts/terminal"
import { keepUnchanged } from "./same-terminal.ts"

const terminal = (id: string, title = "zsh"): Terminal => ({
  id,
  sessionId: "s1",
  projectPath: "/p",
  folder: "/p",
  title,
  renamed: false,
  busy: false,
  state: { _tag: "running" },
})

test("an unchanged terminal keeps its object and a changed one gets the new one", () => {
  const before = [terminal("a"), terminal("b")]
  const after = keepUnchanged(before, [terminal("a"), terminal("b", "vite")])
  expect(after[0]).toBe(before[0])
  expect(after[1]).not.toBe(before[1])
  expect(after[1]?.title).toBe("vite")
})
