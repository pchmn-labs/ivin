import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import { fakeCtx } from "../test-ctx.ts"
import { listAccounts } from "./list-accounts.ts"
import { newState } from "./state.ts"

test("the accounts gh knows are listed, and a gh that cannot run is an error", async () => {
  const fake = fakeCtx({
    replies: [
      [
        "gh auth status",
        readFileSync(new URL("../rules/fixtures/auth-status.stdout.txt", import.meta.url), "utf8"),
      ],
    ],
  })
  const github = newState(fake.ctx)
  expect(await listAccounts(github)).toEqual({
    accounts: [
      { host: "github.com", login: "pchmn", active: true },
      { host: "github.com", login: "paulchemin-silbo", active: false },
    ],
  })
  fake.reply("gh auth status", {
    exitCode: 1,
    stderr: "You are not logged into any GitHub hosts. To log in, run: gh auth login",
  })
  expect(await listAccounts(github)).toEqual({ accounts: [] })
  fake.reply("gh auth status", new Error("spawn gh ENOENT"))
  expect(await listAccounts(github)).toEqual({
    error:
      "gh is not installed, or not on the PATH ivin reads, so the pull request's status cannot be read.",
    missing: true,
  })
})
