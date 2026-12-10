import { expect, test } from "vitest"
import { fakeCtx, makeSession } from "../test-ctx.ts"
import { readProjectAccount, setProjectAccount } from "./project-account.ts"
import { spawnEnv } from "./spawn-env.ts"
import { newState } from "./state.ts"

test("setting a project's account keeps it in the plugin's storage, also for a .code-workspace", async () => {
  const workspace = "/dev/shop.code-workspace"
  const fake = fakeCtx({
    sessions: [makeSession("s1", { projectPath: workspace })],
    replies: [["gh auth token --hostname github.com --user bob", "tok-bob\n"]],
  })
  const github = newState(fake.ctx)
  await setProjectAccount(github, { projectPath: workspace, login: "bob" })
  expect(fake.storage.get(`account:${workspace}`)).toEqual({ login: "bob" })
  expect(fake.calls.filter((c) => c.program === "git")).toEqual([])
  expect(await spawnEnv(github, "s1")).toEqual({ env: { GH_TOKEN: "tok-bob" } })
  expect(await setProjectAccount(github, { projectPath: workspace, login: null })).toEqual({
    login: null,
  })
  expect(await spawnEnv(github, "s1")).toBeUndefined()
  await expect(
    setProjectAccount(github, { projectPath: workspace, login: "--evil" }),
  ).rejects.toThrow()
})

test("an account chosen back when it was kept in the repo's git config is still read", async () => {
  const github = newState(
    fakeCtx({ replies: [["git -C /shop config --local ivin.githubUser", "alice\n"]] }).ctx,
  )
  expect(await readProjectAccount(github, "/shop")).toBe("alice")
  expect(await readProjectAccount(github, "/blog")).toBeNull()
  await setProjectAccount(github, { projectPath: "/shop", login: null })
  expect(await readProjectAccount(github, "/shop")).toBeNull()
})
