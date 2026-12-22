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

  ctx.events.on("session.created", ({ session }) => lookUpBranch(session))
  ctx.events.on("session.changed", ({ session }) => lookUpBranch(session))
  for (const type of ["tool_call", "tool_result"]) {
    ctx.events.on("transcript.event", { type }, ({ session, event }) =>
      followToolCalls(github, session, event),
    )
  }

  ctx.commands.register("github.accounts", () => listAccounts(github), {
    description:
      "No arguments. Returns { accounts: [{ host, login, active }] }, the accounts gh is logged in to, or { error, missing? }.",
  })
  ctx.commands.register("github.refresh", (args) => refresh(github, args), {
    description:
      "{ sessionId? }. Reads again the pull requests and issues of that session, or of every session; returns null.",
  })
  ctx.commands.register("github.reference", (args) => readReference(github, args), {
    description:
      "{ sessionId, number } or { sessionId, url }. Returns the issue or pull request { url, repo, number, kind, state, title, excerpt, author, updatedAt, labels, otherRepository }, or null.",
  })
  ctx.commands.register("github.references", (args) => listReferences(github, args), {
    description:
      "{ sessionId, repositoryFolders? }. Returns { repositories: [{ name, items, cut } or { name, error }] }, the latest issues and pull requests of the session's repositories.",
  })
  ctx.commands.register("github.referenceStatuses", (args) => readReferenceStatuses(github, args), {
    description:
      "{ sessionId, repositoryFolders? }. Returns { statuses: [{ repository, number, status }] }, the checks and review state of the repositories' open pull requests.",
  })
  ctx.commands.register(
    "github.projectAccount",
    async (args) => ({ login: await readProjectAccount(github, projectPathArg(args)) }),
    {
      description:
        "{ projectPath }. Returns { login }, the gh account the project uses, or null for gh's active account. Run gh as it with GH_TOKEN from `gh auth token --user <login>`.",
    },
  )
  ctx.commands.register("github.setProjectAccount", (args) => setProjectAccount(github, args), {
    description:
      "{ projectPath, login }. Sets the project's gh account, null for gh's active one; returns { login }.",
  })

  ctx.harness.beforeSpawn(({ sessionId }) => spawnEnv(github, sessionId))

  ctx.poll("github:sweep", () => sweepOnce(github), { every: SWEEP_EVERY })
  void sweepOnce(github)
})
