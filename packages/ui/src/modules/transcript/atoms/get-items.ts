import { TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect, Stream } from "effect"
import { Atom, AsyncResult, AtomRegistry } from "effect/reactivity"
import type { TranscriptDelta, TranscriptItem } from "@ivin/contracts/transcript"
import { makeFrameBatch } from "@ivin/state/frame-batch"
import { makeEntityList, type EntityList, type EntityWriter } from "@ivin/state/entity-list"
import { makeKeyedValues } from "@ivin/state/keyed-values"
import { strongFamily } from "@ivin/state/strong-family"
import { foldDeltas } from "../rules/fold-deltas.ts"
import { stableRows } from "../rules/stable-rows.ts"
import { keptOffScreen } from "../rules/off-screen.ts"
import type { TranscriptPlace } from "../rules/transcript-place.ts"
import {
  lastTurnRowId,
  shownRows,
  transcriptRows,
  turnWork,
  type TranscriptRow,
  type TurnWork,
} from "../rules/turns.ts"
import { rpcClient, serverRuntime } from "../../../core/server-client.ts"
import type { TranscriptRowDecision } from "@ivin/plugin-api/ui"
import { transcriptFilterListAtom } from "../../plugin/atoms/contributions.ts"
import { filterDecision } from "../rules/filter-rows.ts"
import { jumpTargetOf } from "./jump-target.ts"

export const PAGE_SIZE = 50
export const OFF_SCREEN_FLUSH_MS = 250

const scheduleFrame = (run: () => void): void => {
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(run)
  else setTimeout(run, 16)
}

interface Paging {
  readonly loaded: boolean
  readonly hasBefore: boolean
}

export const sameItems = (a: ReadonlyArray<TranscriptItem>, b: ReadonlyArray<TranscriptItem>) =>
  a.length === b.length && a.every((item, i) => item === b[i])

const unloaded: Paging = { loaded: false, hasBefore: false }
const NO_DECISIONS: ReadonlyMap<string, TranscriptRowDecision> = new Map()

const applyDeltas = (writer: EntityWriter<TranscriptItem>, batch: ReadonlyArray<TranscriptDelta>) =>
  Effect.gen(function* () {
    const held = new Map<string, TranscriptItem | undefined>()
    for (const { itemId } of batch) {
      if (!held.has(itemId)) held.set(itemId, yield* writer.get(itemId))
    }
    yield* writer.upsert(foldDeltas((id) => held.get(id), batch, Date.now()))
  })

// Kept alive outside the family: the feed writes them before anything reads them, and an unread
// node is dropped; one map each, so dropping a session's transcript leaves no node behind.
export const pagings = makeKeyedValues<Paging>(unloaded)
export const places = makeKeyedValues<TranscriptPlace | null>(null)
export const leftAts = makeKeyedValues<number | null>(null)

export const transcriptOf = strongFamily((sessionId: string) => {
  const paging = pagings.of(sessionId)
  const place = places.of(sessionId)
  const leftAt = leftAts.of(sessionId)
  const trim = Effect.gen(function* () {
    const registry = yield* AtomRegistry.AtomRegistry
    // A jump has loaded the pages up to its target, which the view has yet to scroll to.
    if (registry.get(jumpTargetOf(sessionId)) !== null) return
    const kept = keptOffScreen(
      registry.get(list.items),
      registry.get(place),
      PAGE_SIZE,
      registry.get(leftAt),
    )
    if (!kept.placeKept) registry.set(place, null)
    if (kept.dropped.length === 0) return
    yield* list.removeMany(kept.dropped)
    yield* Atom.update(paging, (w) => ({ ...w, hasBefore: true }))
  })
  const leave = Effect.gen(function* () {
    const registry = yield* AtomRegistry.AtomRegistry
    registry.set(leftAt, registry.get(list.items).at(-1)?.position ?? null)
    yield* trim
  })
  const isShown = (registry: AtomRegistry.AtomRegistry) => registry.getNodes().has(view)
  // The view on screen is never trimmed: rows above the viewport would move under the reader.
  const trimOffScreen = Effect.gen(function* () {
    if (!isShown(yield* AtomRegistry.AtomRegistry)) yield* trim
  })
  let applyWaitingDeltas = () => {}
  const list: EntityList<TranscriptItem> = makeEntityList({
    id: (item: TranscriptItem) => item.id,
    compare: (a, b) => a.position - b.position,
    feed: {
      runtime: serverRuntime,
      run: (writer) =>
        Effect.gen(function* () {
          const client = yield* rpcClient(TranscriptRpcs)
          const registry = yield* AtomRegistry.AtomRegistry
          const deltas = makeFrameBatch<TranscriptDelta>({
            // A frame recalculates the style of every running spinner, so text no one sees asks for none.
            schedule: (run) => {
              if (isShown(registry)) scheduleFrame(run)
              else setTimeout(run, OFF_SCREEN_FLUSH_MS)
            },
            flush: (batch) =>
              Effect.runFork(
                applyDeltas(writer, batch).pipe(
                  Effect.andThen(trimOffScreen),
                  Effect.provideService(AtomRegistry.AtomRegistry, registry),
                ),
              ),
          })
          applyWaitingDeltas = deltas.flushNow
          // Stored items replace the provisional text, so their pending deltas are stale.
          const dropDeltasOf = (items: ReadonlyArray<TranscriptItem>) => {
            const ids = new Set(items.map((item) => item.id))
            deltas.drop((delta) => ids.has(delta.itemId))
          }

          yield* client["transcript.watchItems"]({ sessionId, before: PAGE_SIZE }).pipe(
            Stream.runForEach((change) => {
              if (change.type === "delta") {
                deltas.push(change)
                return Effect.void
              }
              if (change.type === "upsert") {
                dropDeltasOf([change.item])
                return writer.upsert([change.item]).pipe(Effect.andThen(trimOffScreen))
              }
              if (change.type === "truncate") {
                deltas.drop((delta) => delta.position >= change.position)
                const gone = registry
                  .get(list.items)
                  .filter((item) => item.position >= change.position)
                return writer.removeMany(gone.map((item) => item.id))
              }
              dropDeltasOf(change.page.items)
              return writer.upsert(change.page.items).pipe(
                Effect.andThen(
                  Atom.update(paging, (w) => ({
                    ...w,
                    loaded: true,
                    hasBefore: change.page.hasBefore,
                  })),
                ),
              )
            }),
            // The list is dropped with the feed, so a page loaded before no longer describes it.
            Effect.onInterrupt(() =>
              Atom.set(paging, unloaded).pipe(
                Effect.andThen(Atom.set(place, null)),
                Effect.andThen(Atom.set(leftAt, null)),
              ),
            ),
            // A feed started again can bring the finished item, whose text these deltas would repeat.
            Effect.ensuring(Effect.sync(() => deltas.drop(() => true))),
          )
        }),
    },
  })
  // The same rows while the turns keep their shape, so the list does not re-render.
  let shown: { rows: ReadonlyArray<TranscriptRow>; prepended: number } = { rows: [], prepended: 0 }
  const rows = Atom.readable((get) => {
    shown = stableRows(shown, transcriptRows(get(list.items)))
    return shown
  })
  const view = Atom.readable((get) => {
    // Read after the feed starts: its first write to `paging` would otherwise rebuild this atom, and the feed with it.
    const { rows: shown, prepended } = get(rows)
    const status = get(list.status)
    return {
      ...get(paging),
      // A retry in flight is waiting, not failed.
      failed: status !== undefined && AsyncResult.isFailure(status) && !status.waiting,
      rows: shown,
      prepended,
      oldestId: get(list.ids)[0],
    }
  })
  const lastTurnRow = Atom.readable((get) => lastTurnRowId(get(rows).rows))
  let previousDecisions: ReadonlyMap<string, TranscriptRowDecision> = NO_DECISIONS
  const decisions = Atom.readable((get): ReadonlyMap<string, TranscriptRowDecision> => {
    const filters = get(transcriptFilterListAtom)
    if (filters.length === 0) {
      previousDecisions = NO_DECISIONS
      return NO_DECISIONS
    }
    const next = new Map<string, TranscriptRowDecision>()
    for (const item of get(list.items)) {
      const decision = filterDecision(item, filters)
      if (decision !== "show") next.set(item.id, decision)
    }
    if (
      next.size === previousDecisions.size &&
      [...next].every(([id, decision]) => previousDecisions.get(id) === decision)
    ) {
      return previousDecisions
    }
    previousDecisions = next
    return next
  })
  // `live`: the session's agent is working.
  const work = Atom.family((live: boolean) =>
    Atom.family((rowId: string) => {
      let previous: {
        items: ReadonlyArray<TranscriptItem>
        turn: ReadonlyArray<TranscriptItem>
        holdsTodos: boolean
        work: TurnWork
      } | null = null
      return Atom.readable((get) => {
        const row = shownRows(get(rows).rows, live).find((r) => r.id === rowId)
        if (row?.type !== "work") return null
        const items = (ids: ReadonlyArray<string>) =>
          ids.flatMap((id) => {
            const item = get(list.item(id))
            return item ? [item] : []
          })
        const workItems = items(row.itemIds)
        const turnItems = items(row.turnIds)
        // A new item elsewhere rebuilds `rows`; the turn's work stays the same object while its items do.
        const holdsTodos = row.holdsTodos === true
        if (
          previous &&
          previous.holdsTodos === holdsTodos &&
          sameItems(previous.items, workItems) &&
          sameItems(previous.turn, turnItems)
        )
          return previous.work
        const all = turnWork(rowId, workItems, turnItems)
        // The agent changed the list in a later turn, where it shows from then on.
        const built = holdsTodos ? all : { ...all, todoList: null }
        previous = { items: workItems, turn: turnItems, holdsTodos, work: built }
        return built
      })
    }),
  )
  return {
    list,
    paging,
    place,
    view,
    work,
    lastTurnRow,
    decisions,
    leave,
    enter: () => applyWaitingDeltas(),
  }
})
