import { Effect, Layer } from "effect"
import { ProjectFileLists } from "../../project/usecases/project-file-lists.ts"
import { SessionFileLists } from "../../session/usecases/session-file-lists.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { ChangeFeed } from "./change-feed.ts"

export const layerSessionFileLists = Layer.effect(SessionFileLists)(
  ChangeFeed.useSync((feed) => ({ forget: feed.forgetSession })),
)

export const layerProjectFileLists = Layer.effect(ProjectFileLists)(
  Effect.gen(function* () {
    const feed = yield* ChangeFeed
    const store = yield* SessionStore
    return {
      forget: (projectPath) =>
        store.listByProject(projectPath).pipe(
          Effect.flatMap((sessions) =>
            Effect.forEach(sessions, (session) => feed.forgetSession(session.id), {
              discard: true,
            }),
          ),
        ),
    }
  }),
)

export const layerFileListPorts = Layer.mergeAll(layerSessionFileLists, layerProjectFileLists)
