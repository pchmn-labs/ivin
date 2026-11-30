import { Layer } from "effect"
import { ProjectTerminals } from "../../project/usecases/project-terminals.ts"
import { SessionTerminals } from "../../session/usecases/session-terminals.ts"
import { OpenTerminals } from "../../worktree/usecases/open-terminals.ts"
import { layerTerminals, Terminals } from "./terminals.ts"

export const layerProjectTerminals = Layer.effect(ProjectTerminals)(
  Terminals.useSync((terminals) => ({
    closeAll: (projectPath) =>
      terminals.closeWhere((terminal) => terminal.projectPath === projectPath),
  })),
)

export const layerSessionTerminals = Layer.effect(SessionTerminals)(
  Terminals.useSync((terminals) => ({
    closeAll: (sessionId) => terminals.closeWhere((terminal) => terminal.sessionId === sessionId),
    closeOutside: (sessionId, folder) =>
      terminals.closeWhere(
        (terminal) => terminal.sessionId === sessionId && terminal.folder !== folder,
      ),
  })),
)

export const layerOpenTerminals = Layer.effect(OpenTerminals)(
  Terminals.useSync(({ isOpenIn }) => ({ isOpenIn })),
)

export const layerTerminalPorts = Layer.mergeAll(
  layerProjectTerminals,
  layerSessionTerminals,
  layerOpenTerminals,
).pipe(Layer.provideMerge(layerTerminals))
