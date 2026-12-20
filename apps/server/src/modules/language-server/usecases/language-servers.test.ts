import { Effect, Layer, Stream } from "effect"
import { TestClock } from "effect/testing"
import { expect, test } from "vitest"
import { ProjectTrust } from "../../project/usecases/project-trust.ts"
import { LanguageServerFiles } from "./language-server-files.ts"
import { LanguageServerLauncher } from "./language-server-process.ts"
import { LanguageServers, layerLanguageServers } from "./language-servers.ts"
import { TsgoFinder } from "./tsgo-finder.ts"

const GIB = 1024 * 1024

// Each session works in its own repository, `/r/<sessionId>`, whose tsgo uses `rss` kilobytes.
const withServers = <A>(
  use: (
    servers: typeof LanguageServers.Service,
    fake: { readonly rss: Map<string, number>; readonly killed: string[] },
  ) => Effect.Effect<A>,
) => {
  const rss = new Map<string, number>()
  const killed: string[] = []
  const pids = new Map<number, string>()
  const fakes = Layer.mergeAll(
    Layer.succeed(ProjectTrust)({
      isTrusted: () => Effect.succeed(true),
      trust: () => Effect.void,
    }),
    Layer.succeed(TsgoFinder)({
      find: (_file, root) =>
        Effect.succeed({ _tag: "found", command: "tsgo", root, version: "7", bundled: false }),
    }),
    Layer.succeed(LanguageServerFiles)({
      locate: (sessionId, path) =>
        Effect.succeed({ file: `/r/${sessionId}/${path}`, root: `/r/${sessionId}` }),
      changes: () => Stream.never,
    }),
    Layer.succeed(LanguageServerLauncher)({
      spawn: (_command, cwd) =>
        Effect.sync(() => {
          const pid = pids.size + 1
          pids.set(pid, cwd)
          return {
            pid,
            write: () => Effect.void,
            kill: Effect.sync(() => void killed.push(cwd)),
          }
        }),
      memory: (asked) =>
        Effect.sync(
          () =>
            new Map(
              asked.flatMap((pid) => {
                const kilobytes = rss.get(pids.get(pid) ?? "")
                return kilobytes === undefined ? [] : [[pid, kilobytes] as const]
              }),
            ),
        ),
    }),
  )
  return Effect.runPromise(
    Effect.flatMap(LanguageServers, (servers) => use(servers, { rss, killed })).pipe(
      Effect.provide(layerLanguageServers.pipe(Layer.provide(fakes))),
      Effect.provide(TestClock.layer()),
      Effect.scoped,
    ),
  )
}

const started = (servers: typeof LanguageServers.Service, sessionId: string) =>
  Effect.gen(function* () {
    const resolution = yield* servers.resolve(sessionId, "a.ts").pipe(Effect.orDie)
    if (resolution._tag !== "server") throw new Error("no server")
    yield* servers.send(resolution.serverId, "{}").pipe(Effect.orDie)
    return resolution.serverId
  })

// The memory check runs each minute from the start; a hidden server stops 60 seconds after it starts.
test("over the memory budget, the least recently used server with no view on screen stops", () =>
  withServers((servers, { rss, killed }) =>
    Effect.gen(function* () {
      const shown = yield* started(servers, "a")
      yield* servers.show(shown, "view", true).pipe(Effect.orDie)
      yield* TestClock.adjust("30 seconds")
      const hidden = yield* started(servers, "b")
      rss.set(shown, 1 * GIB)
      rss.set(hidden, 0.75 * GIB)

      yield* TestClock.adjust("30 seconds")

      expect(killed).toEqual([hidden])
    }),
  ))

test("under the memory budget, or with every server on screen, nothing stops", () =>
  withServers((servers, { rss, killed }) =>
    Effect.gen(function* () {
      const first = yield* started(servers, "a")
      yield* servers.show(first, "one", true).pipe(Effect.orDie)
      yield* TestClock.adjust("30 seconds")
      const second = yield* started(servers, "b")
      rss.set(first, 0.7 * GIB)
      rss.set(second, 0.7 * GIB)
      yield* TestClock.adjust("30 seconds")
      const under = [...killed]
      yield* servers.show(second, "two", true).pipe(Effect.orDie)
      rss.set(first, 2 * GIB)
      yield* TestClock.adjust("1 minute")

      expect({ under, shown: killed }).toEqual({ under: [], shown: [] })
    }),
  ))
