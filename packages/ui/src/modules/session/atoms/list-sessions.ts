import { SessionRpcs } from "@ivin/contracts/session"
import { DateTime, Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import type { Session } from "@ivin/contracts/session"
import { makeEntityList } from "@ivin/state/entity-list"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { strongFamily } from "@ivin/state/strong-family"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"

const newestActivityFirst = (a: Session, b: Session) =>
  DateTime.toEpochMillis(b.lastActivityAt) - DateTime.toEpochMillis(a.lastActivityAt)

// Being archived: a change published while the agent stops must not list it again.
const archivings = makeKeyedValues<ReadonlyArray<string>>([])
// The watch feed never completes, and an empty project emits no chunk.
const loadeds = makeKeyedValues(false)

export const sessionsOf = strongFamily((projectPath: string) => {
  const archiving = archivings.of(projectPath)
  const loaded = loadeds.of(projectPath)
  const list = makeEntityList({
    id: (session: Session) => session.id,
    compare: newestActivityFirst,
    feed: {
      runtime: serverRuntime,
      run: (writer) =>
        Effect.gen(function* () {
          const client = yield* rpcClient(SessionRpcs)
          yield* Atom.set(loaded, false)
          const watch = client["session.watch"]({ projectPath }).pipe(
            // A chunk at a time: one write per session would re-sort the whole list for each.
            Stream.runForEachArray((changes) =>
              Effect.gen(function* () {
                yield* Atom.set(loaded, true)
                const ids = yield* Atom.get(archiving)
                let changed: Array<Session> = []
                for (const change of changes) {
                  if (change._tag === "changed") {
                    if (!ids.includes(change.session.id)) changed.push(change.session)
                    continue
                  }
                  if (changed.length > 0) yield* writer.upsert(changed)
                  changed = []
                  yield* writer.remove(change.sessionId)
                }
                if (changed.length > 0) yield* writer.upsert(changed)
              }),
            ),
          )
          // Only spots an empty project: the watch feed sends every other project's sessions.
          const emptyCheck = client["session.list"]({ projectPath }).pipe(
            Effect.map((sessions) => sessions.every((session) => session.archivedAt !== null)),
            Effect.catchCause(() => Effect.succeed(true)),
            Effect.flatMap((empty) => (empty ? Atom.set(loaded, true) : Effect.void)),
          )
          yield* Effect.all([watch, emptyCheck], { concurrency: "unbounded" })
        }),
    },
  })
  return { ...list, archiving, loaded }
})

export const dropSessionsOfAtom = Atom.writable(
  () => undefined,
  (ctx, projectPath: string) => {
    const ofProject = (key: string) => key === projectPath
    sessionsOf.drop(ofProject)
    ctx.set(archivings.drop, ofProject)
    ctx.set(loadeds.drop, ofProject)
  },
)
