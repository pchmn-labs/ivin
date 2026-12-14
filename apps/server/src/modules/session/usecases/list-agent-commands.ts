import { AgentCommandsNotListed, SessionNotFound } from "@ivin/contracts/session"
import { Harnesses } from "@ivin/harness"
import { Effect } from "effect"
import { extraDirectoriesOf } from "./extra-directories.ts"
import { logError } from "../../log/usecases/log-error.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { checkoutStart } from "../../worktree/rules/workspace-folder.ts"
import { awaitsWorkspaceFolder } from "../rules/workspace-start.ts"
import { sessionFolderTrusted } from "./session-trust.ts"
import { SessionStore } from "./session-store.ts"
import type { Session } from "@ivin/contracts/session"

// Until its first message or a pick, a workspace session's working folder is the .code-workspace file.
const listingFolders = (session: Session) =>
  Effect.gen(function* () {
    if (awaitsWorkspaceFolder(session) && session.workingFolder === session.projectPath) {
      const start = checkoutStart((yield* (yield* ProjectStore).folders(session.projectPath)) ?? [])
      if (start !== null) return start
    }
    return { cwd: session.workingFolder, extraDirectories: yield* extraDirectoriesOf(session) }
  })

export const listAgentCommands = (sessionId: string) =>
  Effect.gen(function* () {
    const session = yield* (yield* SessionStore).findById(sessionId)
    if (!session) return yield* new SessionNotFound({ sessionId })
    const harnesses = yield* Harnesses
    const provider = harnesses.of(session.harness)
    const listCommands = provider?.listCommands ?? null
    if (provider === null || listCommands === null || !(yield* harnesses.installed(provider)))
      return null
    if (!(yield* sessionFolderTrusted(session)))
      return yield* new AgentCommandsNotListed({ sessionId })
    const { cwd, extraDirectories } = yield* listingFolders(session)
    return yield* listCommands(cwd, extraDirectories).pipe(
      Effect.tapError((error) => logError("session.listAgentCommands", error)),
      Effect.mapError(() => new AgentCommandsNotListed({ sessionId })),
    )
  })
