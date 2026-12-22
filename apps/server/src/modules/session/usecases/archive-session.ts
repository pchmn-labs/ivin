import { SessionNotFound } from "@ivin/contracts/session"
import { DateTime, Effect } from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"
import { SessionMiniApps } from "./session-mini-apps.ts"
import { SessionLanguageServers } from "./session-language-servers.ts"
import { SessionTerminals } from "./session-terminals.ts"
import { SessionTabs } from "./session-tabs.ts"
import { WorktreeCleanup } from "./worktree-cleanup.ts"
import { SessionFileLists } from "./session-file-lists.ts"
import { SessionMessageGrants } from "./session-message-grants.ts"

export const archiveSession = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const session = yield* store.findById(sessionId)
    if (!session) return yield* new SessionNotFound({ sessionId })
    const at = yield* DateTime.now
    yield* (yield* SessionRuns).close(sessionId, store.setArchivedAt(sessionId, at))
    yield* (yield* SessionTerminals).closeAll(sessionId)
    yield* (yield* SessionLanguageServers).release([sessionId])
    yield* (yield* SessionMiniApps).stopEdits(sessionId)
    yield* (yield* SessionTabs).remove(sessionId)
    yield* (yield* SessionFileLists).forget(sessionId)
    yield* (yield* SessionMessageGrants).forget(sessionId)
    yield* (yield* SessionFeed).publish(sessionId)
    const archived = yield* store.findById(sessionId)
    if (archived)
      yield* (yield* PluginBridge).publishLife({ kind: "session.archived", session: archived })
    yield* (yield* WorktreeCleanup).afterTabsClosed(session.projectPath, [sessionId])
  })
