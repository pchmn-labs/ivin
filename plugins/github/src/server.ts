import { defineServer, type ServerContext, type Session } from "@ivin/plugin-api/server"
import { projectPathArg } from "./rules/command-args.ts"
import { followToolCalls } from "./usecases/follow-tool-calls.ts"
import { listAccounts } from "./usecases/list-accounts.ts"
import { listReferences } from "./usecases/list-references.ts"
import { lookUpBranchPr } from "./usecases/look-up-branch-pr.ts"
import { readProjectAccount, setProjectAccount } from "./usecases/project-account.ts"
import { readReferenceStatuses } from "./usecases/read-reference-statuses.ts"
import { readReference } from "./usecases/read-reference.ts"
import { refresh } from "./usecases/refresh.ts"
import { spawnEnv } from "./usecases/spawn-env.ts"
import { newState, report } from "./usecases/state.ts"
import { sweepOnce } from "./usecases/sweep.ts"

const SWEEP_EVERY = 60_000

export const activate = defineServer(async (ctx: ServerContext) => {
  const github = newState(ctx)
  const lookUpBranch = (session: Session) => {
    lookUpBranchPr(github, session).catch((error) => report("branch lookup", error))
  }

  ctx.sessions.onCreated(lookUpBranch)
  ctx.sessions.onChanged(lookUpBranch)
  ctx.transcript.onEvent((session, event) => followToolCalls(github, session, event))

  ctx.commands.register("github.accounts", () => listAccounts(github))
  ctx.commands.register("github.refresh", (args) => refresh(github, args))
  ctx.commands.register("github.reference", (args) => readReference(github, args))
  ctx.commands.register("github.references", (args) => listReferences(github, args))
  ctx.commands.register("github.referenceStatuses", (args) => readReferenceStatuses(github, args))
  ctx.commands.register("github.projectAccount", async (args) => ({
    login: await readProjectAccount(github, projectPathArg(args)),
  }))
  ctx.commands.register("github.setProjectAccount", (args) => setProjectAccount(github, args))

  ctx.harness.beforeSpawn(({ sessionId }) => spawnEnv(github, sessionId))

  ctx.poll("github:sweep", () => sweepOnce(github), { every: SWEEP_EVERY })
  void sweepOnce(github)
})
