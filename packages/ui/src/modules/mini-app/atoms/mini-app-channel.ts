import {
  MiniAppRpcs,
  type MiniAppCommandEntry,
  type MiniAppTheme,
  type MiniAppWindowRequest,
} from "@ivin/contracts/mini-app"
import { Effect, Stream } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { notify } from "../../../core/components/notification/notification-manager.ts"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { commandsAtom } from "../../command/atoms/commands.ts"
import { addCommandHandler } from "../../command/atoms/run-command.ts"
import { openSessionOf } from "../../session/atoms/open-sessions.ts"
import { draftOf } from "../../session/atoms/draft.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { settingsPageOpenAtom } from "../../setting/atoms/settings-page.ts"
import { closeWindowView } from "../../view/atoms/window-view.ts"
import { openTabAtom } from "../../tab/atoms/open-tab.ts"
import { visibleCommands } from "../rules/command-sync.ts"
import type { Command } from "../../command/rules/command.ts"
import { miniAppCommandFailure } from "../rules/command-failure.ts"
import { withProposal } from "../rules/proposal.ts"

export const setMiniAppThemeAtom = serverRuntime.fn<MiniAppTheme>()(
  Effect.fnUntraced(function* (theme) {
    const client = yield* rpcClient(MiniAppRpcs)
    yield* client["miniApp.setTheme"]({ theme })
  }),
)

// Settings and a window view cover the session: close them first, the view asking as it does.
const showSession = async (registry: AtomRegistry.AtomRegistry, sessionId: string) => {
  if (!(await closeWindowView(registry))) return
  registry.set(settingsPageOpenAtom, false)
  registry.set(openTabAtom, { sessionId })
}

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
    action: { label: "Show", onClick: () => void showSession(registry, sessionId) },
  })
}

// The server refuses a mini-app's window calls while no window subscribes: mount it for the window's life.
export const miniAppWindowRequestsAtom = serverRuntime.atom(
  Effect.gen(function* () {
    const client = yield* rpcClient(MiniAppRpcs)
    const registry = yield* AtomRegistry.AtomRegistry
    yield* client["miniApp.windowRequests"]().pipe(
      Stream.runForEach((request) => Effect.sync(() => handleRequest(registry, request))),
    )
  }),
)

export const miniAppCommandsAtom = serverRuntime.atom(
  Effect.gen(function* () {
    const client = yield* rpcClient(MiniAppRpcs)
    const registry = yield* AtomRegistry.AtomRegistry
    // Only the records this feed added: a plugin's command with the same id is never touched.
    const owned = new Map<
      string,
      { readonly command: Command; readonly entry: MiniAppCommandEntry; readonly stop: () => void }
    >()
    let all: ReadonlyArray<MiniAppCommandEntry> = []

    const run = (id: string) => {
      const title = owned.get(id)?.entry.title ?? id
      const projectPath = registry.get(selectedProjectAtom)?.path
      void Effect.runPromise(
        client["miniApp.runCommand"]({
          command: id,
          args: null,
          ...(projectPath !== undefined && { projectPath }),
        }).pipe(
          Effect.catchTags({
            CommandFailed: (error) =>
              Effect.sync(() => notify({ message: miniAppCommandFailure(title, error) })),
            CommandNotFound: (error) =>
              Effect.sync(() => notify({ message: miniAppCommandFailure(title, error) })),
          }),
          Effect.catchCause(() =>
            Effect.sync(() =>
              notify({ message: `${title} failed: ivin's server did not answer.` }),
            ),
          ),
        ),
      )
    }
    const asCommand = (entry: MiniAppCommandEntry): Command => ({
      id: entry.id,
      title: entry.title,
      pluginId: null,
      group: entry.appName,
    })

    const apply = () => {
      const next = new Map(
        visibleCommands(all, registry.get(selectedProjectAtom)?.path ?? null).map((entry) => [
          entry.id,
          entry,
        ]),
      )
      let commands = registry.get(commandsAtom)
      for (const [id, mine] of owned) {
        const entry = next.get(id)
        if (entry === undefined) {
          commands = commands.filter((command) => command !== mine.command)
          mine.stop()
          owned.delete(id)
        } else if (entry.title !== mine.entry.title || entry.appName !== mine.entry.appName) {
          const command = asCommand(entry)
          commands = commands.map((existing) => (existing === mine.command ? command : existing))
          owned.set(id, { ...mine, command, entry })
        }
      }
      for (const entry of next.values()) {
        if (owned.has(entry.id) || commands.some((command) => command.id === entry.id)) continue
        const command = asCommand(entry)
        commands = [...commands, command]
        const stop = addCommandHandler(registry, entry.id, () => run(entry.id), null)
        owned.set(entry.id, { command, entry, stop })
      }
      registry.set(commandsAtom, commands)
    }

    const unsubscribe = registry.subscribe(selectedProjectAtom, apply)
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        unsubscribe()
        all = []
        apply()
      }),
    )
    yield* client["miniApp.commands"]().pipe(
      Stream.runForEach((entries) =>
        Effect.sync(() => {
          all = entries
          apply()
        }),
      ),
    )
  }),
)
