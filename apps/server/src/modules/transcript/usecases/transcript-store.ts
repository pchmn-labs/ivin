import type {
  SessionUsage,
  TranscriptEvent,
  TranscriptItem,
  TranscriptPage,
} from "@ivin/contracts/transcript"
import type { Harness } from "@ivin/contracts/harness"
import { Context, type DateTime, type Effect } from "effect"
import type { ItemState } from "../rules/derive-items.ts"

type UserMessageEvent = Extract<TranscriptEvent, { type: "user_message" }>

export interface DerivedItems {
  readonly items: readonly TranscriptItem[]
  readonly openMessageId: string | null
}

// `after` is the sequence to start past; null starts at the first event.
export interface EventPageRequest {
  readonly type: string | null
  readonly after: number | null
  readonly limit: number | null
}

export class TranscriptStore extends Context.Service<
  TranscriptStore,
  {
    readonly append: (
      event: TranscriptEvent,
      change: { readonly items: readonly TranscriptItem[]; readonly openMessageId: string | null },
      // Written to the session's last activity in the same transaction.
      touchedAt: DateTime.Utc | null,
    ) => Effect.Effect<void>
    // Null for a session that no longer exists.
    readonly harnessOf: (sessionId: string) => Effect.Effect<Harness | null>
    readonly lastSequence: (sessionId: string) => Effect.Effect<number>
    // Returns the position the turn's items started at; null when the session holds no such message.
    readonly dropTurn: (sessionId: string, messageId: string) => Effect.Effect<number | null>
    readonly userMessages: (sessionId: string) => Effect.Effect<readonly UserMessageEvent[]>
    // Across the project's sessions, newest first.
    readonly lastUserMessages: (
      projectPath: string,
      limit: number,
    ) => Effect.Effect<readonly UserMessageEvent[]>
    // Replaces the session's items with `derive`'s unless they were derived at `version`.
    readonly ensureItems: (
      sessionId: string,
      version: number,
      derive: (events: readonly TranscriptEvent[]) => DerivedItems,
    ) => Effect.Effect<void>
    // `position: null` anchors the page at the end of the transcript.
    readonly itemsPage: (
      sessionId: string,
      position: number | null,
      before: number,
      after: number,
    ) => Effect.Effect<TranscriptPage>
    // Undefined for an item no page holds.
    readonly itemPosition: (sessionId: string, itemId: string) => Effect.Effect<number | undefined>
    // The main agent's messages, in order.
    readonly messageItems: (sessionId: string) => Effect.Effect<readonly TranscriptItem[]>
    // The main agent's messages and tool calls that hold `text` anywhere, in order.
    readonly itemsNaming: (
      sessionId: string,
      text: string,
    ) => Effect.Effect<readonly TranscriptItem[]>
    readonly itemsOfTask: (
      sessionId: string,
      toolCallId: string,
    ) => Effect.Effect<readonly TranscriptItem[]>
    readonly item: (sessionId: string, itemId: string) => Effect.Effect<TranscriptItem | undefined>
    readonly event: (eventId: string) => Effect.Effect<TranscriptEvent | undefined>
    // In order, those of every type when `type` is null.
    readonly events: (
      sessionId: string,
      type: TranscriptEvent["type"] | null,
    ) => Effect.Effect<readonly TranscriptEvent[]>
    // In order; a page of large events ends before `limit`. `next` is null when none is left.
    readonly eventsPage: (
      sessionId: string,
      page: EventPageRequest & { readonly limit: number },
    ) => Effect.Effect<{
      readonly events: readonly TranscriptEvent[]
      readonly next: number | null
    }>
    // In order, a task's steps included, those of every type when `type` is null.
    readonly items: (
      sessionId: string,
      type: TranscriptItem["type"] | null,
    ) => Effect.Effect<readonly TranscriptItem[]>
    readonly usageTotal: (sessionId: string) => Effect.Effect<SessionUsage>
    readonly itemState: (sessionId: string) => Effect.Effect<ItemState>
  }
>()("ivin/server/TranscriptStore") {}
