import type {
  MiniAppCommandEntry,
  MiniAppTheme,
  MiniAppWindowRequest,
} from "@ivin/contracts/mini-app"
import { Effect, Stream } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"
import { commandsAtom } from "../../command/atoms/commands.ts"
import { addCommandHandler } from "../../command/atoms/run-command.ts"
import { openSessionOf } from "../../session/atoms/open-sessions.ts"
import { draftOf } from "../../session/atoms/draft.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { openTabAtom } from "../../tab/atoms/open-tab.ts"
import { syncCommands } from "../rules/command-sync.ts"
import { miniAppCommandFailure } from "../rules/command-failure.ts"
import { withProposal } from "../rules/proposal.ts"

export const setMiniAppThemeAtom = serverRuntime.fn<MiniAppTheme>()(
  Effect.fnUntraced(function* (theme) {
    const client = yield* ServerClient
    yield* client["miniApp.setTheme"]({ theme })
  }),
)

const handleRequest = (registry: AtomRegistry.AtomRegistry, request: MiniAppWindowRequest) => {
  if (request._tag === "notify") {
    notify({ kind: "info", message: `${request.appName}: ${request.message}` })
    return
  }
  const { sessionId } = request
  const draft = draftOf(sessionId)
  registry.set(draft, withProposal(registry.get(draft), request.text))
  const title = registry.get(openSessionOf(sessionId))?.title ?? "a session"
  notify({
    kind: "info",
    message: `${request.appName} put a message in the composer of “${title}”.`,
    action: { label: "Show", onClick: () => registry.set(openTabAtom, { sessionId }) },
  })
}

// The server refuses a mini-app's window calls while no window subscribes: mount it for the window's life.
export const miniAppWindowRequestsAtom = serverRuntime.atom(
  Effect.gen(function* () {
    const client = yield* ServerClient
    const registry = yield* AtomRegistry.AtomRegistry
    yield* client["miniApp.windowRequests"]().pipe(
      Stream.runForEach((request) => Effect.sync(() => handleRequest(registry, request))),
    )
  }),
)

export const miniAppCommandsAtom = serverRuntime.atom(
  Effect.gen(function* () {
    const client = yield* ServerClient
    const registry = yield* AtomRegistry.AtomRegistry
    const handlers = new Map<string, () => void>()
    let listed: ReadonlyArray<MiniAppCommandEntry> = []

    const run = (id: string) => {
      const title = () => listed.find((entry) => entry.id === id)?.title ?? id
      const projectPath = registry.get(selectedProjectAtom)?.path
      void Effect.runPromise(
        client["miniApp.runCommand"]({
          command: id,
          args: null,
          ...(projectPath !== undefined && { projectPath }),
        }).pipe(
          Effect.catchTags({
            CommandFailed: (error) =>
              Effect.sync(() => notify({ message: miniAppCommandFailure(title(), error) })),
            CommandNotFound: (error) =>
              Effect.sync(() => notify({ message: miniAppCommandFailure(title(), error) })),
          }),
          Effect.catchCause(() =>
            Effect.sync(() =>
              notify({ message: `${title()} failed: ivin's server did not answer.` }),
            ),
          ),
        ),
      )
    }
    const asCommand = (entry: MiniAppCommandEntry) => ({
      id: entry.id,
      title: entry.title,
      pluginId: null,
      group: entry.appName,
    })

    const apply = (next: ReadonlyArray<MiniAppCommandEntry>) => {
      const { added, changed, removed } = syncCommands(listed, next)
      const gone = new Set(removed)
      const retitled = new Map(changed.map((entry) => [entry.id, entry]))
      registry.set(commandsAtom, [
        ...registry
          .get(commandsAtom)
          .filter((command) => !gone.has(command.id))
          .map((command) => {
            const entry = retitled.get(command.id)
            return entry === undefined ? command : asCommand(entry)
          }),
        ...added.map(asCommand),
      ])
      for (const id of removed) {
        handlers.get(id)?.()
        handlers.delete(id)
      }
      for (const entry of added) {
        handlers.set(
          entry.id,
          addCommandHandler(registry, entry.id, () => run(entry.id), null),
        )
      }
      listed = next
    }

    yield* Effect.addFinalizer(() => Effect.sync(() => apply([])))
    yield* client["miniApp.commands"]().pipe(
      Stream.runForEach((entries) => Effect.sync(() => apply(entries))),
    )
  }),
)
