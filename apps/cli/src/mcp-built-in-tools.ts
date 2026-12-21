import type { builtInAgentTools } from "@ivin/contracts/agent-tool"
import { Effect } from "effect"
import { CommandFailed, UsageError } from "./command.ts"
import type { Server } from "./connection.ts"
import { linkArgumentsOf, linkToSession } from "./link.ts"
import type { McpContent, McpTool } from "./mcp-tools.ts"
import { renameSessionTo, titleOf } from "./session-rename.ts"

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

export interface BuiltInTool {
  readonly tool: McpTool
  readonly run: (sessionId: string, args: Arguments) => Effect.Effect<ToolResult, unknown, Server>
}

export const builtInTools: ReadonlyMap<string, BuiltInTool> = new Map<
  (typeof builtInAgentTools)[number],
  BuiltInTool
>([
  ["link", link],
  ["rename_session", renameSession],
] as const)
