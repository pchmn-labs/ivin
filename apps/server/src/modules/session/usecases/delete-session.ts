import { SessionNotFound } from "@ivin/contracts/session"
import { Effect } from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { removeTargetAnnotations } from "../../annotation/usecases/remove-target-annotations.ts"
import { clearReviewComments } from "../../review-comment/usecases/clear-review-comments.ts"
import { ImageStore } from "../../transcript/usecases/image-store.ts"
import { AttachedFileStore } from "../../transcript/usecases/attached-file-store.ts"
import { SessionFeed } from "./session-feed.ts"
import { SessionRecordings } from "./session-recordings.ts"
import { SessionRuns } from "./session-runs.ts"
import { SessionStore } from "./session-store.ts"
import { SessionMiniApps } from "./session-mini-apps.ts"
import { SessionLanguageServers } from "./session-language-servers.ts"
import { SessionTerminals } from "./session-terminals.ts"
import { SessionTabs } from "./session-tabs.ts"
import { WorktreeCleanup } from "./worktree-cleanup.ts"
import { SessionFileLists } from "./session-file-lists.ts"

export const deleteSession = (sessionId: string) =>
  Effect.gen(function* () {
    const store = yield* SessionStore
    const session = yield* store.findById(sessionId)
    if (!session) return yield* new SessionNotFound({ sessionId })
    const { projectPath } = session
    yield* (yield* SessionTerminals).closeAll(sessionId)
    yield* (yield* SessionLanguageServers).release([sessionId])
    yield* (yield* SessionMiniApps).stopEdits(sessionId)
    const tabs = yield* SessionTabs
    // Before the delete, which erases the tab the next selection is read from.
    yield* (yield* SessionRuns).close(
      sessionId,
      tabs.remove(sessionId).pipe(Effect.andThen(store.delete(sessionId))),
    )
    yield* (yield* ImageStore).removeSession(sessionId)
    // Copies left by a failure here are swept at the next start; the rest of the deletion must run.
    yield* (yield* AttachedFileStore).removeSession(sessionId).pipe(Effect.ignoreCause)
    yield* removeTargetAnnotations({ _tag: "session", sessionId }, projectPath)
    yield* clearReviewComments(sessionId)
    yield* (yield* SessionFileLists).forget(sessionId)
    yield* (yield* SessionRecordings).remove(sessionId)
    yield* (yield* SessionFeed).publishRemoved(projectPath, sessionId)
    yield* (yield* PluginBridge).publishLife({ kind: "session.deleted", sessionId, projectPath })
    yield* (yield* WorktreeCleanup).afterTabsClosed(projectPath, [sessionId], [session])
  })
