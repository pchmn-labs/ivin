import { expect, test } from "vitest"
import { isBusy, isInsideFolder, loginShell, terminalEnv } from "./terminal-launch.ts"

test("the shell is the user's, else the platform's", () => {
  expect(loginShell({ SHELL: "/bin/fish" }, "linux")).toEqual({
    command: "/bin/fish",
    args: ["-l"],
  })
  expect(loginShell({}, "darwin").command).toBe("/bin/zsh")
  expect(loginShell({ SHELL: "" }, "linux").command).toBe("/bin/sh")
})

test("the environment drops the server's own variables and names the session", () => {
  const env = terminalEnv(
    {
      PATH: "/a",
      ELECTRON_RUN_AS_NODE: "1",
      IVIN_HARNESS: "scripted",
      IVIN_SOCKET: "/s",
      IVIN_SESSION_ID: "other",
      TERM: "dumb",
    },
    "s1",
  )
  expect(env).toEqual({
    PATH: "/a",
    IVIN_SOCKET: "/s",
    IVIN_SESSION_ID: "s1",
    TERM: "xterm-256color",
    COLORTERM: "truecolor",
  })
})

test("a terminal is busy when something else than the shell runs", () => {
  expect(isBusy("zsh", "/bin/zsh")).toBe(false)
  expect(isBusy("-zsh", "/bin/zsh")).toBe(false)
  expect(isBusy("vim", "/bin/zsh")).toBe(true)
})

test("a folder is inside itself and its subfolders only", () => {
  expect(isInsideFolder("/w", "/w")).toBe(true)
  expect(isInsideFolder("/w/a", "/w")).toBe(true)
  expect(isInsideFolder("/wx", "/w")).toBe(false)
})
