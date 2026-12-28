import type { Harness } from "@ivin/contracts/harness"
import {
  TranscriptEvent,
  TranscriptItem,
  type ImageMediaType,
  type ImageRef,
} from "@ivin/contracts/transcript"
import { DateTime, Effect, Layer } from "effect"
import type { DatabaseSync, SQLInputValue } from "node:sqlite"
import { Database } from "../../../shared/adapters/database.ts"
import {
  makeRowDecoding,
  parseJson,
  rowDecoder,
  type Report,
} from "../../../shared/adapters/row-decoding.ts"
import { MAIN_AGENT, type ItemState } from "../rules/derive-items.ts"
import { TranscriptStore } from "../usecases/transcript-store.ts"

interface EventRow {
  id: string
  session_id: string
  sequence: number
  type: string
  at: number
  payload: string
}

// Reads run on the server's thread: past this many characters, a page of events ends.
const EVENTS_PAGE_CHARACTERS = 1_000_000
const EVENT_COLUMNS = "id, session_id, sequence, type, at, payload"
// A subagent's steps load with its task, so a page of them alone would show an empty transcript.
const TOP_LEVEL = "parent_tool_call_id IS NULL"

const decodeEvent = rowDecoder(TranscriptEvent, "transcript event")
const decodeItem = rowDecoder(TranscriptItem, "transcript item")

const toEvent = (row: EventRow, report: Report) => {
  const payload = parseJson(row.payload, "transcript event", row.id, report)
  if (payload === undefined) return undefined
  return decodeEvent(
    {
      ...(payload as object),
      id: row.id,
      sessionId: row.session_id,
      sequence: row.sequence,
      type: row.type,
      at: row.at,
    },
    row.id,
    report,
  )
}

const toItem = (row: { id: string; payload: string }, report: Report) => {
  const payload = parseJson(row.payload, "transcript item", row.id, report)
  return payload === undefined ? undefined : decodeItem(payload, row.id, report)
}

type UserMessageEvent = Extract<TranscriptEvent, { type: "user_message" }>
type ToolCallItem = Extract<TranscriptItem, { type: "tool_call" }>
type OpenRequest = Extract<TranscriptItem, { type: "approval" | "question" }>
type OpenTask = Extract<TranscriptItem, { type: "task" }>
type OpenCompaction = Extract<TranscriptItem, { type: "compaction" }>

// Images are stored with the type they were sent in; compression and deletion change them afterwards.
const storedImages = (
  db: DatabaseSync,
  of: { readonly sessionId: string } | { readonly projectPath: string },
) => {
  const scope =
    "sessionId" in of
      ? "session_id = ?"
      : "session_id IN (SELECT id FROM sessions WHERE project_path = ?)"
  const changed = new Map(
    (
      db
        .prepare(
          `SELECT id, compressed_media_type, deleted_at FROM images
           WHERE ${scope} AND (compressed_media_type IS NOT NULL OR deleted_at IS NOT NULL)`,
        )
        .all("sessionId" in of ? of.sessionId : of.projectPath) as {
        id: string
        compressed_media_type: ImageMediaType | null
        deleted_at: number | null
      }[]
    ).map((row) => [row.id, row]),
  )
  return (images: readonly ImageRef[]) =>
    changed.size === 0
      ? images
      : images.map((image) => {
          const row = changed.get(image.id)
          if (!row) return image
          return {
            ...image,
            mediaType: row.compressed_media_type ?? image.mediaType,
            ...(row.deleted_at === null ? {} : { deleted: true }),
          }
        })
}

const inTransaction = (db: DatabaseSync, body: () => void) => {
  db.exec("BEGIN IMMEDIATE")
  try {
    body()
    db.exec("COMMIT")
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  }
}

export const layerSqliteTranscriptStore = Layer.effect(TranscriptStore)(
  Effect.gen(function* () {
    const db = yield* Database
    const decoding = makeRowDecoding()
    const upsertItem = db.prepare(
      `INSERT INTO transcript_items (id, session_id, position, type, payload) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET payload = excluded.payload`,
    )
    const writeItem = (item: TranscriptItem) =>
      upsertItem.run(item.id, item.sessionId, item.position, item.type, JSON.stringify(item))

    const readEvents = (
      report: Report,
      sessionId: string,
      type: TranscriptEvent["type"] | null = null,
    ) => {
      const rows = (type === "user_message"
        ? // Without statistics SQLite picks the (session_id, sequence) index and reads every event of the session.
          // The type stays a literal: a bound one cannot use the partial index.
          db
            .prepare(
              `SELECT ${EVENT_COLUMNS} FROM transcript_events INDEXED BY user_messages_by_session
                 WHERE session_id = ? AND type = 'user_message' ORDER BY sequence`,
            )
            .all(sessionId)
        : db
            .prepare(
              `SELECT ${EVENT_COLUMNS} FROM transcript_events
                 WHERE session_id = ? AND (? IS NULL OR type = ?) ORDER BY sequence`,
            )
            .all(sessionId, type, type)) as unknown as EventRow[]
      return toEvents(rows, report, sessionId)
    }

    const toEvents = (rows: readonly EventRow[], report: Report, sessionId: string) => {
      const images = rows.some((row) => row.type === "user_message")
        ? storedImages(db, { sessionId })
        : (refs: readonly ImageRef[]) => refs
      return rows
        .map((row) => toEvent(row, report))
        .filter((event) => event !== undefined)
        .map((event) =>
          event.type === "user_message" && event.images
            ? { ...event, images: images(event.images) }
            : event,
        )
    }

    const readItems = (report: Report, sql: string, ...params: SQLInputValue[]) =>
      (db.prepare(sql).all(...params) as { id: string; payload: string }[])
        .map((row) => toItem(row, report))
        .filter((item) => item !== undefined)

    return {
      append: ({ id, sessionId, sequence, at, ...body }, { items, openMessageId }, touchedAt) =>
        Effect.sync(() =>
          inTransaction(db, () => {
            db.prepare(
              `INSERT INTO transcript_events (${EVENT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)`,
            ).run(
              id,
              sessionId,
              sequence,
              body.type,
              DateTime.toEpochMillis(at),
              JSON.stringify(body),
            )
            for (const item of items) writeItem(item)
            db.prepare(
              "UPDATE transcript_item_states SET open_message_id = ? WHERE session_id = ?",
            ).run(openMessageId, sessionId)
            if (touchedAt)
              db.prepare("UPDATE sessions SET last_activity_at = ? WHERE id = ?").run(
                DateTime.toEpochMillis(touchedAt),
                sessionId,
              )
          }),
        ),
      harnessOf: (sessionId) =>
        Effect.sync(() => {
          const row = db.prepare("SELECT harness FROM sessions WHERE id = ?").get(sessionId) as
            | { harness: Harness }
            | undefined
          return row?.harness ?? null
        }),
      lastSequence: (sessionId) =>
        Effect.sync(() => {
          const row = db
            .prepare("SELECT MAX(sequence) AS sequence FROM transcript_events WHERE session_id = ?")
            .get(sessionId) as { sequence: number | null }
          return row.sequence ?? 0
        }),
      dropTurn: (sessionId, messageId) =>
        Effect.sync(() => {
          const row = db
            .prepare(
              `SELECT sequence FROM transcript_events
               WHERE session_id = ? AND id = ? AND type = 'user_message'`,
            )
            .get(sessionId, messageId) as { sequence: number } | undefined
          if (row === undefined) return null
          inTransaction(db, () => {
            db.prepare(
              `DELETE FROM transcript_events
               WHERE session_id = ? AND sequence >= ? AND type <> 'context'`,
            ).run(sessionId, row.sequence)
            db.prepare("DELETE FROM transcript_items WHERE session_id = ? AND position >= ?").run(
              sessionId,
              row.sequence,
            )
            db.prepare(
              "UPDATE transcript_item_states SET open_message_id = NULL WHERE session_id = ?",
            ).run(sessionId)
          })
          return row.sequence
        }),
      userMessages: (sessionId) =>
        decoding((report) =>
          readEvents(report, sessionId, "user_message").filter(
            (event): event is UserMessageEvent => event.type === "user_message",
          ),
        ),
      lastUserMessages: (projectPath, limit) =>
        decoding((report) => {
          const rows = db
            .prepare(
              `SELECT e.id, e.session_id, e.sequence, e.type, e.at, e.payload
               FROM transcript_events e JOIN sessions s ON s.id = e.session_id
               WHERE e.type = 'user_message' AND s.project_path = ?
               ORDER BY e.at DESC, e.sequence DESC LIMIT ?`,
            )
            .all(projectPath, limit) as unknown as EventRow[]
          const images = storedImages(db, { projectPath })
          return rows.flatMap((row) => {
            const event = toEvent(row, report)
            if (event?.type !== "user_message") return []
            return [event.images ? { ...event, images: images(event.images) } : event]
          })
        }),
      ensureItems: (sessionId, version, derive) =>
        decoding((report) => {
          const stored = db
            .prepare("SELECT version FROM transcript_item_states WHERE session_id = ?")
            .get(sessionId) as { version: number } | undefined
          if (stored?.version === version) return
          const { items, openMessageId } = derive(readEvents(report, sessionId))
          inTransaction(db, () => {
            db.prepare("DELETE FROM transcript_items WHERE session_id = ?").run(sessionId)
            for (const item of items) writeItem(item)
            db.prepare(
              `INSERT INTO transcript_item_states (session_id, version, open_message_id)
               VALUES (?, ?, ?)
               ON CONFLICT (session_id) DO UPDATE SET
                 version = excluded.version, open_message_id = excluded.open_message_id`,
            ).run(sessionId, version, openMessageId)
          })
        }),
      itemsPage: (sessionId, position, before, after) =>
        decoding((report) => {
          const earlier = readItems(
            report,
            `SELECT id, payload FROM transcript_items
             WHERE session_id = ? AND position < ? AND ${TOP_LEVEL}
             ORDER BY position DESC LIMIT ?`,
            sessionId,
            position ?? Number.MAX_SAFE_INTEGER,
            before + 1,
          )
          const later =
            position === null
              ? []
              : readItems(
                  report,
                  `SELECT id, payload FROM transcript_items
                   WHERE session_id = ? AND position >= ? AND ${TOP_LEVEL}
                   ORDER BY position LIMIT ?`,
                  sessionId,
                  position,
                  after + 1,
                )
          const items = [...earlier.slice(0, before).toReversed(), ...later.slice(0, after)]
          const images = storedImages(db, { sessionId })
          return {
            items: items.map((item) =>
              item.type === "message" && item.images.length > 0
                ? { ...item, images: images(item.images) }
                : item,
            ),
            hasBefore: earlier.length > before,
            hasAfter: later.length > after,
          }
        }),
      itemPosition: (sessionId, itemId) =>
        Effect.sync(() => {
          const row = db
            .prepare(
              `SELECT position FROM transcript_items
               WHERE session_id = ? AND id = ? AND ${TOP_LEVEL}`,
            )
            .get(sessionId, itemId) as { position: number } | undefined
          return row?.position
        }),
      messageItems: (sessionId) =>
        decoding((report) =>
          readItems(
            report,
            `SELECT id, payload FROM transcript_items
             WHERE session_id = ? AND type = 'message' AND ${TOP_LEVEL} ORDER BY position`,
            sessionId,
          ),
        ),
      itemsNaming: (sessionId, text) =>
        decoding((report) =>
          readItems(
            report,
            `SELECT id, payload FROM transcript_items
             WHERE session_id = ? AND type IN ('message', 'tool_call') AND ${TOP_LEVEL}
               AND instr(payload, ?) > 0 ORDER BY position`,
            sessionId,
            text,
          ),
        ),
      itemsOfTask: (sessionId, toolCallId) =>
        decoding((report) =>
          readItems(
            report,
            `SELECT id, payload FROM transcript_items
             WHERE session_id = ? AND parent_tool_call_id = ? ORDER BY position`,
            sessionId,
            toolCallId,
          ),
        ),
      item: (sessionId, itemId) =>
        decoding(
          (report) =>
            readItems(
              report,
              "SELECT id, payload FROM transcript_items WHERE session_id = ? AND id = ?",
              sessionId,
              itemId,
            )[0],
        ),
      event: (eventId) =>
        decoding((report) => {
          const row = db
            .prepare(`SELECT ${EVENT_COLUMNS} FROM transcript_events WHERE id = ?`)
            .get(eventId) as EventRow | undefined
          return row === undefined ? undefined : toEvent(row, report)
        }),
      events: (sessionId, type) => decoding((report) => readEvents(report, sessionId, type)),
      eventsPage: (sessionId, { type, after, limit }) =>
        decoding((report) => {
          const ofType = type === null ? "" : "AND type = ?"
          const found = db
            .prepare(
              `SELECT ${EVENT_COLUMNS} FROM transcript_events
               WHERE session_id = ? ${ofType} AND sequence > ? ORDER BY sequence`,
            )
            .iterate(
              ...(type === null ? [sessionId, after ?? 0] : [sessionId, type, after ?? 0]),
            ) as Iterable<unknown> as Iterable<EventRow>
          const rows: EventRow[] = []
          let characters = 0
          let more = false
          for (const row of found) {
            if (rows.length === limit || characters >= EVENTS_PAGE_CHARACTERS) {
              more = true
              break
            }
            rows.push(row)
            characters += row.payload.length
          }
          return {
            events: toEvents(rows, report, sessionId),
            // From the rows read, since one that cannot be decoded is left out of the events.
            next: more ? rows.at(-1)!.sequence : null,
          }
        }),
      items: (sessionId, type) =>
        decoding((report) =>
          readItems(
            report,
            `SELECT id, payload FROM transcript_items
             WHERE session_id = ? AND (? IS NULL OR type = ?) ORDER BY position`,
            sessionId,
            type,
            type,
          ),
        ),
      usageTotal: (sessionId) =>
        Effect.sync(() => {
          const sums = db
            .prepare(
              `SELECT COUNT(*) AS count,
                      COALESCE(SUM(payload ->> '$.inputTokens'), 0) AS inputTokens,
                      COALESCE(SUM(payload ->> '$.outputTokens'), 0) AS outputTokens,
                      COALESCE(SUM(payload ->> '$.cacheReadTokens'), 0) AS cacheReadTokens,
                      COALESCE(SUM(payload ->> '$.cacheWriteTokens'), 0) AS cacheWriteTokens,
                      SUM(payload ->> '$.costUsd') AS costUsd
               FROM transcript_events WHERE session_id = ? AND type = 'usage'`,
            )
            .get(sessionId) as {
            count: number
            inputTokens: number
            outputTokens: number
            cacheReadTokens: number
            cacheWriteTokens: number
            costUsd: number | null
          }
          const latest = (type: "usage" | "context") =>
            db
              .prepare(
                `SELECT sequence, payload FROM transcript_events
                 WHERE session_id = ? AND type = ? ORDER BY sequence DESC LIMIT 1`,
              )
              .get(sessionId, type) as { sequence: number; payload: string } | undefined
          const usageRow = latest("usage")
          // A turn that reports no size (an aborted one) keeps the last size reported.
          const sized =
            usageRow !== undefined &&
            (JSON.parse(usageRow.payload) as { contextSize?: number | null }).contextSize != null
              ? usageRow
              : (db
                  .prepare(
                    `SELECT payload FROM transcript_events
                     WHERE session_id = ? AND type = 'usage' AND payload ->> '$.contextSize' IS NOT NULL
                     ORDER BY sequence DESC LIMIT 1`,
                  )
                  .get(sessionId) as { payload: string } | undefined)
          const sizedUsage = (sized ? JSON.parse(sized.payload) : {}) as {
            contextSize?: number | null
            model?: string | null
          }
          const lastContext = latest("context")
          if (!usageRow && !lastContext) return null
          const pricedContexts = db
            .prepare(
              `SELECT payload ->> '$.costUsd' AS costUsd,
                      payload ->> '$.costSessionId' AS costSessionId
               FROM transcript_events
               WHERE session_id = ? AND type = 'context' AND payload ->> '$.costUsd' IS NOT NULL
               ORDER BY sequence ASC`,
            )
            .all(sessionId) as Array<{ costUsd: number; costSessionId: string | null }>
          const contextCostBySession = new Map<string, number>()
          for (const row of pricedContexts) {
            contextCostBySession.set(row.costSessionId ?? "", row.costUsd)
          }
          let contextCostUsd = 0
          for (const cost of contextCostBySession.values()) contextCostUsd += cost
          const lastUsage = (usageRow ? JSON.parse(usageRow.payload) : {}) as {
            inputTokens?: number
            cacheReadTokens?: number
            cacheWriteTokens?: number
          }
          const sizedBy = lastContext ?? usageRow
          // A failed compaction left the history as it was.
          const compaction = db
            .prepare(
              `SELECT sequence, payload ->> '$.afterTokens' AS afterTokens FROM transcript_events
               WHERE session_id = ? AND type = 'compaction_ended'
                 AND payload ->> '$.outcome' = 'completed'
               ORDER BY sequence DESC LIMIT 1`,
            )
            .get(sessionId) as { sequence: number; afterTokens: number | null } | undefined
          const compactedSince =
            compaction !== undefined &&
            compaction.afterTokens === null &&
            (sizedBy === undefined || compaction.sequence > sizedBy.sequence)
          const contextTokens = compactedSince
            ? null
            : lastContext
              ? (JSON.parse(lastContext.payload) as { tokens: number }).tokens
              : (lastUsage.inputTokens ?? 0) +
                (lastUsage.cacheReadTokens ?? 0) +
                (lastUsage.cacheWriteTokens ?? 0)
          const costUsd =
            sums.costUsd === null && pricedContexts.length === 0
              ? null
              : (sums.costUsd ?? 0) + contextCostUsd
          return {
            contextTokens,
            contextSize: sizedUsage.contextSize ?? null,
            model: sizedUsage.model ?? null,
            inputTokens: sums.inputTokens,
            outputTokens: sums.outputTokens,
            cacheReadTokens: sums.cacheReadTokens,
            cacheWriteTokens: sums.cacheWriteTokens,
            costUsd,
          }
        }),
      itemState: (sessionId) =>
        decoding((report): ItemState => {
          const open = readItems(
            report,
            `SELECT id, payload FROM transcript_items WHERE session_id = ? AND (
               (type = 'tool_call' AND status = 'running')
               OR (type = 'approval' AND decision IS NULL)
               OR (type = 'question' AND status = 'open')
               OR (type = 'task' AND status = 'running')
               OR (type = 'compaction' AND status = 'running')
             ) ORDER BY position`,
            sessionId,
          )
          const [openMessage] = readItems(
            report,
            `SELECT i.id, i.payload FROM transcript_item_states s
             JOIN transcript_items i ON i.id = s.open_message_id WHERE s.session_id = ?`,
            sessionId,
          )
          // Read by the partial index only when its condition is written the same way.
          const todoLists = readItems(
            report,
            `SELECT id, payload, MAX(position) FROM transcript_items
             WHERE session_id = ? AND type = 'tool_call' AND payload ->> '$.todos' IS NOT NULL
             GROUP BY parent_tool_call_id`,
            sessionId,
          ).filter((item): item is ToolCallItem => item.type === "tool_call")
          const turn = db
            .prepare(
              `SELECT sequence FROM transcript_events
               WHERE session_id = ? AND type = 'user_message' AND payload ->> '$.steer' IS NOT 1
               ORDER BY at DESC, sequence DESC LIMIT 1`,
            )
            .get(sessionId) as { sequence: number } | undefined
          const drawings = readItems(
            report,
            `SELECT id, payload FROM transcript_items
             WHERE session_id = ? AND type = 'drawing' AND position > ? ORDER BY position`,
            sessionId,
            turn?.sequence ?? 0,
          )
          return {
            openMessage: openMessage?.type === "message" ? openMessage : null,
            openToolCalls: new Map(
              open
                .filter((item): item is ToolCallItem => item.type === "tool_call")
                .map((item) => [item.toolCallId, item]),
            ),
            openRequests: new Map(
              open
                .filter(
                  (item): item is OpenRequest =>
                    item.type === "approval" || item.type === "question",
                )
                .map((item) => [item.requestId, item]),
            ),
            openTasks: new Map(
              open
                .filter((item): item is OpenTask => item.type === "task")
                .map((item) => [item.taskId, item]),
            ),
            openCompaction:
              open.findLast((item): item is OpenCompaction => item.type === "compaction") ?? null,
            failedCompactionReason: null,
            todoLists: new Map(
              todoLists.map((item) => [item.parentToolCallId ?? MAIN_AGENT, item]),
            ),
            turnAt: turn?.sequence ?? 0,
            drawings: new Map(
              drawings.flatMap((item) =>
                item.type === "drawing" ? [[item.drawing.title, item] as const] : [],
              ),
            ),
          }
        }),
    }
  }),
)
