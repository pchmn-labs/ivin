import type { builtInAgentTools } from "@ivin/contracts/agent-tool"
import { Effect } from "effect"
import { CommandFailed, UsageError } from "./command.ts"
import type { Server } from "./connection.ts"
import { linkArgumentsOf, linkToSession } from "./link.ts"
import type { McpContent, McpTool } from "./mcp-tools.ts"
import { listOtherSessions, sessionLines } from "./session-list.ts"
import { limitOf, messageLines, readMessages } from "./session-read.ts"
import { renameSessionTo, titleOf } from "./session-rename.ts"
import { sendArgumentsOf, sendToSession } from "./session-send.ts"

type Arguments = Readonly<Record<string, unknown>>

export interface ToolResult {
  readonly content: McpContent[]
  readonly isError?: boolean
}

const textOf = (value: unknown) => (typeof value === "string" ? value : null)

// The agent reads the same message `ivin link` or `ivin session rename` prints.
const resultOf = <E, R>(effect: Effect.Effect<string, E | UsageError | CommandFailed, R>) =>
  effect.pipe(
    Effect.map((text): ToolResult => ({ content: [{ type: "text", text }] })),
    Effect.catchIf(
      (error) => error instanceof UsageError || error instanceof CommandFailed,
      (error) =>
        Effect.succeed<ToolResult>({
          content: [{ type: "text", text: error.message }],
          isError: true,
        }),
    ),
  )

const link = {
  tool: {
    name: "link",
    description:
      "Links a pull request or an issue to this session: a GitHub pull request or issue, or a GitLab merge request or issue, on any host. Call it, without being asked, when you create, review, resolve or work on one, or mention one as related; and when the user asks to link one. Linking the same URL again updates it.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "The URL of the pull request, merge request or issue" },
        as: {
          type: "string",
          enum: ["created", "referenced", "reviewed", "resolved"],
          description:
            "What this session's work did with it: created, referenced or reviewed for a pull request; created, referenced or resolved for an issue",
        },
        role: {
          type: "string",
          enum: ["subject", "related"],
          description:
            "subject when it is this session's work, related when it is only related to it. Defaults to related for referenced and subject otherwise.",
        },
      },
      required: ["url", "as"],
    },
  },
  run: (sessionId: string, args: Arguments) => {
    const parsed = linkArgumentsOf(
      textOf(args["url"]) ?? undefined,
      textOf(args["as"]),
      textOf(args["role"]),
    )
    return resultOf(
      parsed instanceof UsageError
        ? Effect.fail(parsed)
        : linkToSession(sessionId, parsed).pipe(Effect.map(({ text }) => text)),
    )
  },
}

const renameSession = {
  tool: {
    name: "rename_session",
    description:
      "Gives this session a title that names its work, shown on its tab and in the sidebar. Call it, without being asked, only when the work moves to another subject than the user's first message, not at each step. A few words under 60 characters, as the user would look for it among their tabs, with no trailing period. It fails when the user named the session themselves: keep their title and do not retry.",
    inputSchema: {
      type: "object",
      properties: { title: { type: "string", description: "The session's new title" } },
      required: ["title"],
    },
  },
  run: (sessionId: string, args: Arguments) => {
    const title = titleOf(textOf(args["title"]) ?? undefined)
    return resultOf(
      title instanceof UsageError
        ? Effect.fail(title)
        : renameSessionTo(sessionId, title).pipe(
            Effect.map(({ title: renamed }) => `Renamed this session to "${renamed}".`),
          ),
    )
  },
}

const listSessions = {
  tool: {
    name: "list_sessions",
    description:
      "Lists the other sessions of this session's project that are not archived: their id, status, branch and title. Call it to find a session to read with read_session or to write to with send_to_session.",
    inputSchema: { type: "object", properties: {} },
  },
  run: (sessionId: string) => resultOf(listOtherSessions(sessionId).pipe(Effect.map(sessionLines))),
}

const readSession = {
  tool: {
    name: "read_session",
    description:
      "Reads the last messages of another session of this project, oldest first: what the user or another session wrote to its agent, and what its agent answered.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "The session's id, from list_sessions" },
        limit: { type: "integer", description: "How many messages, 20 by default" },
      },
      required: ["sessionId"],
    },
  },
  run: (sessionId: string, args: Arguments) => {
    const target = textOf(args["sessionId"])
    const limit = limitOf(args["limit"])
    return resultOf(
      target === null || target.trim() === ""
        ? Effect.fail(new UsageError({ message: "sessionId is required." }))
        : limit instanceof UsageError
          ? Effect.fail(limit)
          : readMessages(target.trim(), sessionId, limit).pipe(Effect.map(messageLines)),
    )
  },
}

const sendToSessionTool = {
  tool: {
    name: "send_to_session",
    description:
      "Sends a message to another session of this project, whose agent then reads it as a message from this session; it waits behind that agent's running turn. The user may be asked to allow it first. Nothing comes back by itself: that agent answers, if at all, by sending a message of its own.",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "The session's id, from list_sessions" },
        text: { type: "string", description: "The message" },
      },
      required: ["sessionId", "text"],
    },
  },
  waits: true,
  run: (sessionId: string, args: Arguments) => {
    const parsed = sendArgumentsOf(
      textOf(args["sessionId"]) ?? undefined,
      textOf(args["text"]) ?? undefined,
    )
    return resultOf(
      parsed instanceof UsageError
        ? Effect.fail(parsed)
        : sendToSession(parsed.sessionId, sessionId, parsed.text).pipe(
            Effect.map((session) => `Sent the message to session ${session.id}.`),
          ),
    )
  },
}

export interface BuiltInTool {
  readonly tool: McpTool
  // Waits on the user's answer to an approval, so the call has no time limit.
  readonly waits?: boolean
  readonly run: (sessionId: string, args: Arguments) => Effect.Effect<ToolResult, unknown, Server>
}

export const builtInTools: ReadonlyMap<string, BuiltInTool> = new Map<
  (typeof builtInAgentTools)[number],
  BuiltInTool
>([
  ["link", link],
  ["rename_session", renameSession],
  ["list_sessions", listSessions],
  ["read_session", readSession],
  ["send_to_session", sendToSessionTool],
] as const)
