import { FileRpcs } from "@ivin/contracts/file"
import { LanguageServerRpcs } from "@ivin/contracts/language-server"
import { Effect, Fiber, Stream } from "effect"
import { Atom, AtomRegistry } from "effect/reactivity"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import { makeRelay, type Relay } from "../rules/relay.ts"

export type LanguageConnection =
  | { readonly kind: "starting" }
  | { readonly kind: "on"; readonly relay: Relay }
  | { readonly kind: "not-initialized" }
  | { readonly kind: "ended"; readonly reason: EndReason }
  | { readonly kind: "gave-up" }

export type EndReason = "idle" | "evicted" | "crashed" | "not-found" | "lost"

const RECONNECT_DELAY_MS = 250
const RERESOLVE_DELAY_MS = 1000

export const connectionOf = Atom.family((_key: string) =>
  Atom.make<LanguageConnection>({ kind: "starting" }),
)

// The views on screen that use the server: only they keep it running, and reconnect it when it exits.
const shownViewsFamily = Atom.family((_key: string) => Atom.make<ReadonlyArray<string>>([]))

// The client outlives the views: a server that runs gets its `initialize` once, not once per view.
const runnerFamily = Atom.family((serverId: string) => {
  return serverRuntime.atom(
    Effect.gen(function* () {
      const registry = yield* AtomRegistry.AtomRegistry
      const client = yield* rpcClient(LanguageServerRpcs)
      const context = yield* Effect.context<never>()
      const connection = connectionOf(serverId)
      let carryOn = true
      while (carryOn) {
        const relay = makeRelay((data) =>
          Effect.runFork(
            client["languageServer.send"]({ serverId, data }).pipe(
              Effect.ignore,
              Effect.provideContext(context),
            ),
          ),
        )
        const outcome = { ended: "lost" as EndReason | "gave-up" }
        const streaming = yield* Effect.forkChild(
          client["languageServer.messages"]({ serverId }).pipe(
            Stream.runForEachWhile((event) =>
              Effect.sync(() => {
                if (event._tag === "message") {
                  relay.deliver(event.data)
                  return true
                }
                outcome.ended = event._tag === "exited" ? event.reason : "gave-up"
                return false
              }),
            ),
            Effect.catchTag("LanguageServerNotFound", () =>
              Effect.sync(() => void (outcome.ended = "not-found")),
            ),
            Effect.exit,
          ),
        )
        relay.onInitializeFailed = () => {
          const current = registry.get(connection)
          if (current.kind === "on" && current.relay === relay)
            registry.set(connection, { kind: "not-initialized" })
        }
        // The client sends its first message once it sees `on`, after the call that starts the process.
        yield* Effect.yieldNow
        registry.set(connection, { kind: "on", relay })
        yield* Fiber.join(streaming).pipe(Effect.ensuring(Effect.sync(() => relay.close())))
        if (outcome.ended === "gave-up") {
          registry.set(connection, { kind: "gave-up" })
          break
        }
        registry.set(connection, { kind: "ended", reason: outcome.ended })
        // `idle` and `evicted` wait for a view to show again: reconnecting here could evict another server forever.
        carryOn = outcome.ended === "crashed" && registry.get(shownViewsFamily(serverId)).length > 0
        if (carryOn) yield* Effect.sleep(RECONNECT_DELAY_MS)
      }
      // Dropped from outside the runner, which dropping interrupts.
      setTimeout(() => dropIfUnused(registry, serverId), 0)
    }),
  )
})

// The servers whose client is held in a registry, with what releases it; a server that stopped with no view on
// screen is released, so closed worktrees leave nothing behind.
const held = new WeakMap<AtomRegistry.AtomRegistry, Map<string, () => void>>()

const hold = (registry: AtomRegistry.AtomRegistry, serverId: string) => {
  let servers = held.get(registry)
  if (servers === undefined) {
    servers = new Map()
    held.set(registry, servers)
  }
  if (servers.has(serverId)) return
  const releases = [
    registry.mount(connectionOf(serverId)),
    registry.mount(shownViewsFamily(serverId)),
    registry.mount(runnerFamily(serverId)),
  ]
  servers.set(serverId, () => {
    for (const release of releases) release()
  })
}

const dropIfUnused = (registry: AtomRegistry.AtomRegistry, serverId: string) => {
  const servers = held.get(registry)
  const release = servers?.get(serverId)
  if (release === undefined) return
  const { kind } = registry.get(connectionOf(serverId))
  if (
    (kind !== "ended" && kind !== "gave-up") ||
    registry.get(shownViewsFamily(serverId)).length > 0
  )
    return
  servers!.delete(serverId)
  release()
}

const reportShownAtom = serverRuntime
  .fn<{ readonly serverId: string; readonly viewId: string; readonly shown: boolean }>()(
    Effect.fnUntraced(function* (input) {
      const client = yield* rpcClient(LanguageServerRpcs)
      yield* client["languageServer.show"](input).pipe(Effect.ignore)
    }),
    { concurrent: true },
  )
  .pipe(Atom.keepAlive)

// Starts the server's client when none runs, and tells the server this view is on screen; the result tells it is off.
export const showLanguageServerView = (
  registry: AtomRegistry.AtomRegistry,
  serverId: string,
  viewId: string,
): (() => void) => {
  hold(registry, serverId)
  const shown = shownViewsFamily(serverId)
  registry.set(shown, [...registry.get(shown), viewId])
  registry.set(reportShownAtom, { serverId, viewId, shown: true })
  restartLanguageServer(registry, serverId, "gave-up")
  return () => {
    registry.set(
      shown,
      registry.get(shown).filter((id) => id !== viewId),
    )
    registry.set(reportShownAtom, { serverId, viewId, shown: false })
    dropIfUnused(registry, serverId)
  }
}

// Connects again a server whose client ended; when a file view opens, also one that gave up, as the server clears its
// limit then, or that refused `initialize`, which a new process may accept.
export const restartLanguageServer = (
  registry: AtomRegistry.AtomRegistry,
  serverId: string,
  restart: "ended" | "gave-up",
) => {
  const runner = runnerFamily(serverId)
  hold(registry, serverId)
  const connection = connectionOf(serverId)
  const { kind } = registry.get(connection)
  if (
    kind === "ended" ||
    (restart === "gave-up" && (kind === "gave-up" || kind === "not-initialized"))
  ) {
    registry.set(connection, { kind: "starting" })
    registry.refresh(runner)
  }
}

// null when the path is not a file the session can read as text.
export const readLanguageFileAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly workingFolder: string
  readonly uri: string
}>()(
  Effect.fnUntraced(function* ({ sessionId, workingFolder, uri }) {
    const { fileLink } = yield* Effect.promise(() => import("../../file/rules/file-link.ts"))
    const link = fileLink(uri, workingFolder)
    if (link.kind === "none") return null
    const client = yield* rpcClient(FileRpcs)
    const read =
      link.kind === "file"
        ? client["file.readFile"]({ sessionId, path: link.path })
        : client["file.readOutsideFile"]({ sessionId, path: link.path })
    const content = yield* read.pipe(Effect.orElseSucceed(() => null))
    return content?.kind === "text" ? content.text : null
  }),
)

// After the server process restarted, its entry is gone until a file resolves again.
export const reresolveLanguageServerAtom = serverRuntime.fn<{
  readonly sessionId: string
  readonly path: string
}>()(
  Effect.fnUntraced(function* ({ sessionId, path }) {
    yield* Effect.sleep(RERESOLVE_DELAY_MS)
    const client = yield* rpcClient(LanguageServerRpcs)
    yield* client["languageServer.resolve"]({ sessionId, path }).pipe(Effect.ignore)
  }),
)

const NO_SERVER = { _tag: "unavailable", reason: "none" } as const

export const languageServerOf = Atom.family((key: string) => {
  const [sessionId = "", , path = ""] = key.split("\n")
  return serverRuntime.atom(
    Effect.gen(function* () {
      const client = yield* rpcClient(LanguageServerRpcs)
      return yield* client["languageServer.resolve"]({ sessionId, path }).pipe(
        Effect.orElseSucceed(() => NO_SERVER),
      )
    }),
  )
})

export const languageServerKeyOf = (sessionId: string, workingFolder: string, path: string) =>
  `${sessionId}\n${workingFolder}\n${path}`
