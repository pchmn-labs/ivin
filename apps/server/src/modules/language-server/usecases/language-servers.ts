import {
  type LanguageServerEvent,
  LanguageServerNotFound,
  type LanguageServerResolution,
} from "@ivin/contracts/language-server"
import type { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import {
  type Cause,
  Clock,
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Queue,
  Scope,
  Semaphore,
  Stream,
} from "effect"
import { ProjectTrust } from "../../project/usecases/project-trust.ts"
import { fileUri } from "../rules/file-uri.ts"
import { evictionCandidate, overBudget } from "../rules/eviction.ts"
import { frame, makeUnframer } from "../rules/lsp-framing.ts"
import { isInitializeRequest } from "../rules/initialize.ts"
import { hasGivenUp } from "../rules/restart-limit.ts"
import { type ChangedPath, LanguageServerFiles } from "./language-server-files.ts"
import { LanguageServerLauncher, type LanguageServerProcess } from "./language-server-process.ts"
import { TsgoFinder } from "./tsgo-finder.ts"

const MAX_RUNNING = 2
const IDLE_STOP = "60 seconds"
const MEMORY_CHECK = "1 minute"
// In kilobytes, as `ps` reports them: 1.5 GiB for all tsgo processes together.
const MEMORY_BUDGET = 1.5 * 1024 * 1024

type StopReason = LanguageServerExit | "shutdown" | "replaced" | "closed"

interface Run {
  readonly process: LanguageServerProcess
  readonly scope: Scope.Closeable
  readonly startedAt: number
  heard: boolean
  initialized: boolean
}

interface Entry {
  readonly id: string
  command: string
  version: string | null
  // Set while the command is ivin's own tsgo.
  bundledVersion: string | null
  run: Run | null
  readonly views: Set<string>
  // The sessions that resolved a file to it; it stops once all their tabs are closed.
  readonly sessions: Set<string>
  readonly subscribers: Set<Queue.Queue<LanguageServerEvent, Cause.Done>>
  exits: number[]
  lastUsedAt: number
  idle: Fiber.Fiber<void> | null
}

type RunEvent = { readonly data: Buffer } | { readonly exit: true }

export class LanguageServers extends Context.Service<
  LanguageServers,
  {
    readonly resolve: (
      sessionId: string,
      path: string,
    ) => Effect.Effect<LanguageServerResolution, SessionNotFound | WorkingFolderDeleted>
    readonly messages: (
      serverId: string,
    ) => Stream.Stream<LanguageServerEvent, LanguageServerNotFound>
    readonly send: (serverId: string, data: string) => Effect.Effect<void, LanguageServerNotFound>
    readonly show: (
      serverId: string,
      viewId: string,
      shown: boolean,
    ) => Effect.Effect<void, LanguageServerNotFound>
    // Stops and forgets the servers no other session uses, once these sessions' tabs are closed.
    readonly release: (sessionIds: readonly string[]) => Effect.Effect<void>
  }
>()("ivin/server/LanguageServers") {}

type LanguageServerExit = Extract<LanguageServerEvent, { _tag: "exited" }>["reason"]

// Created files are sent as changed (type 2): the feed does not say which paths are new.
const changedFiles = (changes: readonly ChangedPath[]) =>
  JSON.stringify({
    jsonrpc: "2.0",
    method: "workspace/didChangeWatchedFiles",
    params: {
      changes: changes.map(({ path, deleted }) => ({ uri: fileUri(path), type: deleted ? 3 : 2 })),
    },
  })

const bundledVersionOf = (found: { readonly bundled: boolean; readonly version: string | null }) =>
  found.bundled ? (found.version ?? "unknown") : null

const exitOf = (reason: StopReason): LanguageServerExit => {
  if (reason === "shutdown" || reason === "closed") return "idle"
  // The client it served gave way to a new one, which nothing should reconnect.
  if (reason === "replaced") return "evicted"
  return reason
}

export const layerLanguageServers = Layer.effect(LanguageServers)(
  Effect.gen(function* () {
    const trust = yield* ProjectTrust
    const finder = yield* TsgoFinder
    const files = yield* LanguageServerFiles
    const launcher = yield* LanguageServerLauncher
    const scope = yield* Effect.scope
    const entries = new Map<string, Entry>()
    const startLock = Semaphore.makeUnsafe(1)

    const entryOf = (serverId: string) => {
      const entry = entries.get(serverId)
      return entry === undefined
        ? Effect.fail(new LanguageServerNotFound({ serverId }))
        : Effect.succeed(entry)
    }

    const touch = (entry: Entry) =>
      Effect.map(Clock.currentTimeMillis, (now) => void (entry.lastUsedAt = now))

    const broadcast = (entry: Entry, event: LanguageServerEvent) =>
      Effect.sync(() => {
        for (const queue of entry.subscribers) Queue.offerUnsafe(queue, event)
      })

    const endSubscribers = (entry: Entry) =>
      Effect.gen(function* () {
        for (const queue of entry.subscribers) yield* Queue.end(queue)
        entry.subscribers.clear()
      })

    const cancelIdle = (entry: Entry) =>
      Effect.gen(function* () {
        const idle = entry.idle
        entry.idle = null
        if (idle !== null) yield* Fiber.interrupt(idle)
      })

    const stopRun = (entry: Entry, reason: StopReason) =>
      Effect.gen(function* () {
        const run = entry.run
        if (run === null) return
        entry.run = null
        yield* cancelIdle(entry)
        yield* Effect.logInfo(`language server stopped (${reason}): ${entry.id}`)
        yield* broadcast(entry, { _tag: "exited", reason: exitOf(reason) })
        yield* endSubscribers(entry)
        if (reason !== "crashed") yield* run.process.kill
        yield* Scope.close(run.scope, Exit.void)
      })

    const scheduleIdle = (entry: Entry) =>
      Effect.gen(function* () {
        yield* cancelIdle(entry)
        if (entry.run === null) return
        entry.idle = yield* Effect.sleep(IDLE_STOP).pipe(
          Effect.flatMap(() =>
            Effect.suspend(() => {
              entry.idle = null
              return stopRun(entry, "idle")
            }),
          ),
          Effect.forkIn(scope),
        )
      })

    const forwardChanges = (entry: Entry, run: Run) =>
      Stream.runForEach(files.changes(entry.id), (paths) =>
        run.process.write(frame(changedFiles(paths))),
      ).pipe(Effect.ignore, Effect.forkIn(run.scope))

    const checkMemory = Effect.gen(function* () {
      const running = [...entries.values()].flatMap((entry) =>
        entry.run === null ? [] : [{ entry, run: entry.run }],
      )
      if (running.length === 0) return
      const memory = yield* launcher.memory(running.map(({ run }) => run.process.pid))
      const measured = running.flatMap(({ entry, run }) => {
        const kilobytes = memory.get(run.process.pid)
        // One that stopped while `ps` ran no longer counts toward the budget.
        return kilobytes === undefined || entry.run !== run
          ? []
          : [
              {
                entry,
                run,
                id: entry.id,
                shown: entry.views.size > 0,
                lastUsedAt: entry.lastUsedAt,
                kilobytes,
              },
            ]
      })
      const total = measured.reduce((sum, server) => sum + server.kilobytes, 0)
      yield* Effect.logInfo(
        `language server memory: ${total} kB in all, ${measured.map((server) => `${server.id} ${server.kilobytes} kB`).join(", ")}`,
      )
      for (const id of overBudget(measured, MEMORY_BUDGET)) {
        const { entry, run } = measured.find((server) => server.id === id)!
        // It may have stopped, restarted or come on screen while `ps` ran.
        if (entry.run === run && entry.views.size === 0) yield* stopRun(entry, "evicted")
      }
    })

    const onOutput =
      (entry: Entry, run: Run, unframe: (chunk: Buffer) => string[]) => (chunk: Buffer) =>
        Effect.gen(function* () {
          for (const data of unframe(chunk)) {
            if (!run.heard) {
              run.heard = true
              const now = yield* Clock.currentTimeMillis
              yield* Effect.logInfo(
                `language server first answer after ${now - run.startedAt} ms: ${entry.id}`,
              )
              yield* forwardChanges(entry, run)
            }
            yield* broadcast(entry, { _tag: "message", data })
          }
        })

    const evictForRoom = (starting: Entry) =>
      Effect.gen(function* () {
        for (;;) {
          const running = [...entries.values()].filter(
            (entry) => entry.run !== null && entry !== starting,
          )
          if (running.length < MAX_RUNNING) return
          const victim = evictionCandidate(
            running.map((entry) => ({
              id: entry.id,
              shown: entry.views.size > 0,
              lastUsedAt: entry.lastUsedAt,
            })),
          )
          if (victim === null) return
          yield* stopRun(entries.get(victim.id)!, "evicted")
        }
      })

    const recordExit = (entry: Entry) =>
      Effect.map(Clock.currentTimeMillis, (now) => void entry.exits.push(now))

    const start = (entry: Entry) =>
      Effect.gen(function* () {
        // `release` forgot it while this waited for the lock: a process started now would be tracked by nothing.
        if (entries.get(entry.id) !== entry) return "forgotten" as const
        if (entry.run !== null) return "running" as const
        const now = yield* Clock.currentTimeMillis
        if (hasGivenUp(entry.exits, now)) return "gave-up" as const
        yield* evictForRoom(entry)
        const events = yield* Queue.unbounded<RunEvent>()
        // Uninterruptible once spawned: a child nobody holds in `entry.run` would never be killed.
        const attempt = yield* Effect.uninterruptibleMask((restore) =>
          Effect.gen(function* () {
            const spawned = yield* restore(
              launcher.spawn(entry.command, entry.id.replace(/\/$/, "") || "/", {
                onData: (data) => void Queue.offerUnsafe(events, { data }),
                onExit: () => void Queue.offerUnsafe(events, { exit: true }),
              }),
            ).pipe(Effect.result)
            if (spawned._tag === "Failure") return { failure: spawned.failure } as const
            const run: Run = {
              process: spawned.success,
              scope: yield* Scope.make(),
              startedAt: now,
              heard: false,
              initialized: false,
            }
            entry.run = run
            entry.lastUsedAt = now
            return { run } as const
          }),
        )
        if ("failure" in attempt) {
          yield* Effect.logWarning(
            `could not start the language server ${entry.command}`,
            attempt.failure,
          )
          yield* recordExit(entry)
          yield* broadcast(entry, { _tag: "exited", reason: "crashed" })
          yield* endSubscribers(entry)
          return "failed" as const
        }
        const { run } = attempt
        yield* Effect.logInfo(
          `language server started: ${entry.id}, tsgo ${entry.version ?? "of unknown version"}`,
        )
        const output = onOutput(entry, run, makeUnframer())
        yield* Stream.fromQueue(events).pipe(
          Stream.runForEach((event) =>
            "data" in event
              ? output(event.data)
              : Effect.suspend(() =>
                  entry.run !== run
                    ? Effect.void
                    : recordExit(entry).pipe(
                        Effect.andThen(stopRun(entry, "crashed")),
                        Effect.forkIn(scope),
                      ),
                ),
          ),
          Effect.forkIn(run.scope),
        )
        if (entry.views.size === 0) yield* scheduleIdle(entry)
        return "started" as const
      })

    yield* Effect.forever(Effect.sleep(MEMORY_CHECK).pipe(Effect.andThen(checkMemory))).pipe(
      Effect.forkIn(scope),
    )

    yield* Effect.addFinalizer(() =>
      Effect.forEach([...entries.values()], (entry) => stopRun(entry, "shutdown"), {
        concurrency: "unbounded",
        discard: true,
      }),
    )

    return {
      resolve: (sessionId, path) =>
        Effect.gen(function* () {
          const { file, root } = yield* files.locate(sessionId, path)
          if (!(yield* trust.isTrusted(file)))
            return { _tag: "unavailable", reason: "untrusted" } as const
          const found = yield* finder.find(file, root)
          if (found._tag === "none") return { _tag: "unavailable", reason: "none" } as const
          // Its `node_modules` can sit above the file's trusted folder.
          if (!(yield* trust.isTrusted(found.root)))
            return { _tag: "unavailable", reason: "untrusted" } as const
          let entry = entries.get(found.root)
          if (entry === undefined) {
            entry = {
              id: found.root,
              command: found.command,
              version: found.version,
              bundledVersion: bundledVersionOf(found),
              run: null,
              views: new Set(),
              sessions: new Set(),
              subscribers: new Set(),
              exits: [],
              lastUsedAt: 0,
              idle: null,
            }
            entries.set(found.root, entry)
          }
          if (entry.run === null) {
            entry.command = found.command
            entry.version = found.version
            entry.bundledVersion = bundledVersionOf(found)
          }
          entry.exits = []
          entry.sessions.add(sessionId)
          return {
            _tag: "server",
            serverId: found.root,
            root: found.root,
            bundledVersion: entry.bundledVersion,
          } as const
        }),
      messages: (serverId) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const entry = yield* entryOf(serverId)
            const queue = yield* Queue.unbounded<LanguageServerEvent, Cause.Done>()
            yield* Effect.addFinalizer(() => Effect.sync(() => entry.subscribers.delete(queue)))
            const result = yield* startLock.withPermits(1)(
              Effect.gen(function* () {
                // A new client sends its own `initialize`, which tsgo refuses once it has one.
                if (entry.run?.initialized) yield* stopRun(entry, "replaced")
                entry.subscribers.add(queue)
                return yield* start(entry)
              }),
            )
            if (result === "forgotten") {
              entry.subscribers.delete(queue)
              return yield* new LanguageServerNotFound({ serverId })
            }
            if (result === "gave-up") {
              entry.subscribers.delete(queue)
              Queue.offerUnsafe(queue, { _tag: "gave-up" })
              yield* Queue.end(queue)
            }
            return Stream.fromQueue(queue)
          }),
        ),
      send: (serverId, data) =>
        Effect.gen(function* () {
          const entry = yield* entryOf(serverId)
          yield* touch(entry)
          const result = yield* startLock.withPermits(1)(start(entry))
          const run = entry.run
          if (result === "gave-up" || result === "failed" || result === "forgotten" || run === null)
            return
          if (isInitializeRequest(data)) run.initialized = true
          yield* run.process.write(frame(data))
        }),
      show: (serverId, viewId, shown) =>
        Effect.gen(function* () {
          const entry = yield* entryOf(serverId)
          if (shown) {
            entry.views.add(viewId)
            yield* touch(entry)
            yield* cancelIdle(entry)
          } else {
            entry.views.delete(viewId)
            if (entry.views.size === 0) yield* scheduleIdle(entry)
          }
        }),
      // Uninterruptible: a forgotten entry's process is stopped by nothing else.
      release: (sessionIds) =>
        Effect.gen(function* () {
          const forgotten = yield* startLock.withPermits(1)(
            Effect.sync(() =>
              [...entries.values()].filter((entry) => {
                const used = entry.sessions.size > 0
                for (const sessionId of sessionIds) entry.sessions.delete(sessionId)
                if (!used || entry.sessions.size > 0) return false
                entries.delete(entry.id)
                return true
              }),
            ),
          )
          yield* Effect.forEach(forgotten, (entry) => stopRun(entry, "closed"), {
            concurrency: "unbounded",
            discard: true,
          })
        }).pipe(Effect.uninterruptible),
    }
  }),
)
