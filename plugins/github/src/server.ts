import {
  defineServer,
  MethodError,
  type ServerContext,
  type Session,
} from "@ivin/plugin-api/server"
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
import { runQuery } from "./usecases/run-query.ts"
import { sweepOnce } from "./usecases/sweep.ts"

const SWEEP_EVERY = 60_000

const REPOSITORIES_ARGS = {
  type: "object",
  properties: {
    sessionId: { type: "string" },
    repositoryFolders: {
      type: "array",
      items: { type: "string", pattern: "^/" },
      description: "Absolute paths; without any, the session's working folder.",
    },
  },
  required: ["sessionId"],
}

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

  ctx.methods.register<"github.accounts">(
    "accounts",
    {
      description:
        "No arguments. Returns { accounts: [{ host, login, active }] }, the accounts gh is logged in to, or { error, missing? }.",
    },
    () => listAccounts(github),
  )
  ctx.methods.register<"github.refresh">(
    "refresh",
    {
      description:
        "Reads again the pull requests and issues of that session, or of every session; returns null.",
      args: { type: ["object", "null"], properties: { sessionId: { type: "string" } } },
    },
    (args) => refresh(github, args?.sessionId ?? null),
  )
  ctx.methods.register<"github.reference">(
    "reference",
    {
      description:
        "By its number in the session's repository, or by its URL. Returns the issue or pull request { url, repo, number, kind, state, title, excerpt, author, updatedAt, labels, otherRepository }, or null.",
      args: {
        type: "object",
        properties: {
          sessionId: { type: "string" },
          number: { type: "integer", minimum: 1 },
          url: { type: "string" },
        },
        required: ["sessionId"],
        anyOf: [{ required: ["number"] }, { required: ["url"] }],
      },
    },
    (args) => readReference(github, args),
  )
  ctx.methods.register<"github.references">(
    "references",
    {
      description:
        "Returns { repositories: [{ name, items, cut } or { name, error }] }, the latest issues and pull requests of the session's repositories.",
      args: REPOSITORIES_ARGS,
    },
    (args) => listReferences(github, args),
  )
  ctx.methods.register<"github.referenceStatuses">(
    "referenceStatuses",
    {
      description:
        "Returns { statuses: [{ repository, number, status }] }, the checks and review state of the repositories' open pull requests.",
      args: REPOSITORIES_ARGS,
    },
    (args) => readReferenceStatuses(github, args),
  )
  ctx.methods.register<"github.projectAccount">(
    "projectAccount",
    {
      description:
        "Returns { login }, the gh account the project uses, or null for gh's active account. Run gh as it with GH_TOKEN from `gh auth token --user <login>`.",
      args: {
        type: "object",
        properties: { projectPath: { type: "string", minLength: 1 } },
        required: ["projectPath"],
      },
    },
    async ({ projectPath }) => ({ login: await readProjectAccount(github, projectPath) }),
  )
  ctx.methods.register<"github.setProjectAccount">(
    "setProjectAccount",
    {
      description:
        "Sets the project's gh account, null for gh's active one; returns { login }. Refuses a plugin or a mini-app with not_allowed: the choice is the user's.",
      args: {
        type: "object",
        properties: {
          projectPath: { type: "string", minLength: 1 },
          // No leading dash: `gh auth token --user` would read it as an option.
          login: { type: ["string", "null"], pattern: "^[A-Za-z0-9_][\\w.-]*$" },
        },
        required: ["projectPath", "login"],
      },
    },
    (args, { caller }) => {
      // `github.query` reads as this account: its caller must not pick another one.
      if (caller.kind === "plugin" || caller.kind === "miniApp") {
        throw new MethodError("not_allowed", "Only the user chooses a project's GitHub account.")
      }
      return setProjectAccount(github, args)
    },
  )

  ctx.methods.register<"github.query">(
    "query",
    {
      description:
        "Runs a GraphQL query as the project's gh account and returns its data. Refuses a mutation or a subscription. Fails with rate_limited and { until } (epoch milliseconds) while the account has no GraphQL points left.",
      args: {
        type: "object",
        properties: {
          projectPath: { type: "string", minLength: 1 },
          query: { type: "string", minLength: 1 },
          variables: { type: "object" },
        },
        required: ["projectPath", "query"],
      },
    },
    (args) => runQuery(github, args),
  )

  ctx.harness.beforeSpawn(({ sessionId }) => spawnEnv(github, sessionId))

  ctx.poll("github:sweep", () => sweepOnce(github), { every: SWEEP_EVERY })
  void sweepOnce(github)
})
