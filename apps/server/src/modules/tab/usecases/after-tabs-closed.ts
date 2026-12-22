import { Effect } from "effect"
import { markClosedTabsSeen } from "../../session/usecases/mark-seen.ts"
import { SessionLanguageServers } from "../../session/usecases/session-language-servers.ts"
import { SessionTerminals } from "../../session/usecases/session-terminals.ts"
import { stopAgentOnTabClose } from "../../session/usecases/stop-agent-on-tab-close.ts"
import { WorktreeCleanup } from "../../session/usecases/worktree-cleanup.ts"
import { ImageCompression } from "./image-compression.ts"

export const afterTabsClosed = (projectPath: string, sessionIds: readonly string[]) =>
  Effect.gen(function* () {
    yield* stopAgentOnTabClose(sessionIds)
    // After the stop, whose idle status would mark a working session unseen.
    yield* markClosedTabsSeen(sessionIds)
    const terminals = yield* SessionTerminals
    yield* Effect.forEach(sessionIds, terminals.closeAll, { discard: true })
    yield* (yield* SessionLanguageServers).release(sessionIds)
    yield* (yield* WorktreeCleanup).afterTabsClosed(projectPath, sessionIds)
    yield* (yield* ImageCompression).afterTabsClosed(sessionIds)
  })
