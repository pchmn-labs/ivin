import type { DatabaseSync } from "node:sqlite"
import type { Session, SessionRpcs } from "@ivin/contracts/session"
import type { HarnessOutput, TranscriptRpcs } from "@ivin/contracts/transcript"
import { Effect } from "effect"
import type { ClientOf } from "./test-server.ts"
import { until } from "./test-waits.ts"

type SessionClient = Pick<
  ClientOf<typeof SessionRpcs>,
  "session.list" | "session.sendMessage" | "session.interrupt"
>
type TranscriptClient = Pick<ClientOf<typeof TranscriptRpcs>, "transcript.getItems">

export const said = (text: string): HarnessOutput => ({
  type: "assistant_text",
  text,
  raw: null,
})
export const running: HarnessOutput = { type: "status", status: "running", raw: null }
export const idle: HarnessOutput = { type: "status", status: "idle", raw: null }

// Makes the turn too far along to drop, so an interrupt stops it.
export const calledTool: HarnessOutput = {
  type: "tool_call",
  toolCallId: "t0",
  name: "Bash",
  input: { command: "ls" },
  raw: null,
}

export const askedApproval: HarnessOutput = {
  type: "approval_request",
  requestId: "r1",
  toolCallId: "t1",
  name: "ls",
  input: { path: "." },
  raw: null,
}

export const sessionOf = (
  client: Pick<SessionClient, "session.list">,
  id: string,
  projectPath = "/p",
) =>
  client["session.list"]({ projectPath }).pipe(
    Effect.map((sessions) => sessions.find((s) => s.id === id)!),
  )

// Stops the turn the session shows, as the user's Stop does.
export const interruptShown = (
  client: Pick<SessionClient, "session.list" | "session.interrupt">,
  id: string,
  projectPath = "/p",
) =>
  sessionOf(client, id, projectPath).pipe(
    Effect.flatMap((session) => client["session.interrupt"]({ sessionId: id, turn: session.turn })),
  )

export const untilSession = (
  client: Pick<SessionClient, "session.list">,
  id: string,
  done: (session: Session) => boolean,
) => until(sessionOf(client, id), done)

export const itemsOf = (client: TranscriptClient, sessionId: string) =>
  client["transcript.getItems"]({ sessionId, position: null, before: 100, after: 100 }).pipe(
    Effect.map((page) => page.items),
  )

export const typesOf = (db: DatabaseSync, sessionId: string) =>
  (
    db
      .prepare("SELECT type FROM transcript_events WHERE session_id = ? ORDER BY sequence")
      .all(sessionId) as { type: string }[]
  ).map((row) => row.type)

export const untilClosed = (closed: string[], sessionId: string) =>
  until(
    Effect.sync(() => closed),
    (all) => all.includes(sessionId),
  )

export const send = (
  client: Pick<SessionClient, "session.sendMessage">,
  sessionId: string,
  messageId: string,
) => client["session.sendMessage"]({ sessionId, messageId, text: "go" })
