import { DateTime, Effect, Stream } from "effect"
import { Atom } from "effect/reactivity"
import type { Session } from "@ivin/contracts/session"
import { makeEntityList } from "@ivin/state/entity-list"
import { strongFamily } from "@ivin/state/strong-family"
import { ServerClient, serverRuntime } from "../../../core/server-client.ts"

const newestActivityFirst = (a: Session, b: Session) =>
  DateTime.toEpochMillis(b.lastActivityAt) - DateTime.toEpochMillis(a.lastActivityAt)

export const sessionsOf = strongFamily((projectPath: string) => {
  // Being archived: a change published while the agent stops must not list it again.
  const archiving = Atom.make<ReadonlyArray<string>>([]).pipe(Atom.keepAlive)
  // The watch feed never completes, and an empty project emits no chunk, so the list reply also marks it loaded.
  const loaded = Atom.make(false).pipe(Atom.keepAlive)
  const list = makeEntityList({
    id: (session: Session) => session.id,
    compare: newestActivityFirst,
    feed: {
      runtime: serverRuntime,
      run: (writer) =>
        Effect.gen(function* () {
          const client = yield* ServerClient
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
          // An empty project emits no watch chunk; its first list reply both marks it loaded and seeds it.
          const seed = client["session.list"]({ projectPath }).pipe(
            Effect.flatMap((sessions) =>
              writer
                .upsert(
                  sessions.filter((session) => session.archivedAt === null),
                  { keepExisting: true },
                )
                .pipe(Effect.andThen(Atom.set(loaded, true))),
            ),
            Effect.catch(() => Effect.void),
          )
          yield* Effect.all([watch, seed], { concurrency: "unbounded" })
        }),
    },
  })
  return { ...list, archiving, loaded }
})
