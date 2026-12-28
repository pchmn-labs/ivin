import type { ToolKind, TranscriptEvent } from "@ivin/contracts/transcript"

type ToolCallEvent = Extract<TranscriptEvent, { type: "tool_call" }>

// An event as plugins and mini-apps get it: a tool call says what its tool does.
export type EventWithToolKind =
  | Exclude<TranscriptEvent, ToolCallEvent>
  | (ToolCallEvent & { readonly kind: ToolKind })

export const withToolKind = (
  event: TranscriptEvent,
  toolKind: (name: string) => ToolKind,
): EventWithToolKind =>
  event.type === "tool_call" ? { ...event, kind: toolKind(event.name) } : event
