import type { builtInAgentTools } from "@ivin/contracts/agent-tool"
import { DRAWING_LIMITS, DRAWING_VARIABLES, DRAWING_WIDTH } from "@ivin/contracts/drawing"
import { Effect } from "effect"
import { CommandFailed, UsageError } from "./command.ts"
import type { Server } from "./connection.ts"
import { linkArgumentsOf, linkToSession } from "./link.ts"
import { createArgumentsOf, createChild, createdLine } from "./session-create.ts"
import { harnessLines, listHarnesses } from "./session-harnesses.ts"
import type { McpContent, McpTool } from "./mcp-tools.ts"
import { listOtherSessions, sessionLines } from "./session-list.ts"
import { showDrawing } from "./drawing.ts"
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
  answerOf(effect.pipe(Effect.map((text): McpContent[] => [{ type: "text", text }])))

const answerOf = <E, R>(effect: Effect.Effect<McpContent[], E | UsageError | CommandFailed, R>) =>
  effect.pipe(
    Effect.map((content): ToolResult => ({ content })),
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

const readOnly = { readOnlyHint: true }

const listSessions = {
  tool: {
    name: "list_sessions",
    description:
      "Lists the other sessions of this session's project that are not archived: their id, status, branch and title. Call it to find a session to read with read_session or to write to with send_to_session.",
    inputSchema: { type: "object", properties: {} },
    annotations: readOnly,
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
    annotations: readOnly,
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
    // Claude Code refuses or asks for any other tool in Plan mode, where a child must still report; ivin asks for the sends that need it.
    annotations: readOnly,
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

const listHarnessesTool = {
  tool: {
    name: "list_harnesses",
    description:
      "Lists the installed harnesses (coding agents) a session can run on, with the models, efforts and permission modes each offers. Call it before create_session to pick values it takes.",
    inputSchema: { type: "object", properties: {} },
    annotations: readOnly,
  },
  run: () => resultOf(listHarnesses.pipe(Effect.map(harnessLines))),
}

const optional = (description: string) => ({ type: "string", description })

const createSessionTool = {
  tool: {
    name: "create_session",
    description:
      "Creates a child session of this session in the same project, on any installed harness and model, and sends it its first message; returns its id. Use it to have another model review or implement something, when the user asks for it or agreed to it. The child starts with no knowledge of this conversation, so the message must hold all it needs. The user may be asked to allow it first. The child is told to message this session when it is done or blocked; until then nothing comes back, so do not wait or poll for it.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "The child's first message" },
        harness: optional("The harness's id, from list_harnesses; a new session's when left out"),
        model: optional("A model's id, from list_harnesses; the user's default when left out"),
        effort: optional("An effort the model takes; the user's default when left out"),
        permissionMode: optional(
          "A permission mode's id, from list_harnesses; the user's default when left out",
        ),
        worktree: {
          type: "string",
          enum: ["default-branch", "last-commit"],
          description:
            "Runs the child in a new worktree, started from the default branch of origin or from this session's last commit, without its uncommitted changes. Left out, the child works in this session's folder, on the same files.",
        },
      },
      required: ["text"],
    },
  },
  waits: true,
  run: (sessionId: string, args: Arguments) => {
    const parsed = createArgumentsOf({
      text: args["text"],
      harness: args["harness"],
      model: args["model"],
      effort: args["effort"],
      permissionMode: args["permissionMode"],
      worktree: args["worktree"],
    })
    return resultOf(
      parsed instanceof UsageError
        ? Effect.fail(parsed)
        : createChild(sessionId, parsed).pipe(Effect.map(createdLine)),
    )
  },
}

const showVisual = {
  tool: {
    name: "show_visual",
    description: `Shows a drawing you write in HTML, SVG and CSS in this session's transcript, where the user sees it: a diagram, a timeline, a chart, a mock-up of a screen. Use it when the user asks for one, or when a picture explains better than text. It returns a picture of the result: look at it, and call the tool again with the same title to correct the drawing. Do not repeat the drawing as text in your answer.

The drawing is a still page: scripts, links, forms, SMIL animations and remote files are taken out, so use CSS animations and \`data:\` images. It is as wide as the chat, ${DRAWING_WIDTH}px at most and about 400px in a narrow window, and as high as its content.

Advice:
- Colours: use the CSS variables ${DRAWING_VARIABLES.join(", ")}. They follow the user's light or dark theme; set no background of your own with them. When the user asks for other colours, such as those of their app, find the real ones in the project and write them, with the background.
- Lay text out with HTML (grid, flex) rather than SVG text, which does not wrap.
- A diagram's default look: rounded cards (12px) on var(--bg-raised) with a 1px var(--border), a bold title over a muted line, the card it is about filled with var(--accent) and var(--accent-contrast), thin links with short labels that cross no card.
- Show the direction of a link with an arrowhead, not with motion alone.`,
    inputSchema: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: `What the drawing shows, up to ${DRAWING_LIMITS.title} characters. Screen readers read it and it names the exported file; it is not shown.`,
        },
        html: {
          type: "string",
          description: `The drawing: HTML with its <style> and SVG, up to ${DRAWING_LIMITS.html} characters.`,
        },
        export: {
          type: "boolean",
          description:
            "Writes the drawing to an HTML file instead of the transcript, to put it in a web page you publish. The answer gives the file's path.",
        },
      },
      required: ["title", "html"],
    },
    annotations: readOnly,
  },
  run: (sessionId: string, { title, html, export: exported }: Arguments) => {
    if (typeof title !== "string" || typeof html !== "string")
      return answerOf(Effect.fail(new UsageError({ message: "title and html must be texts." })))
    if (exported !== undefined && typeof exported !== "boolean")
      return answerOf(Effect.fail(new UsageError({ message: "export must be true or false." })))
    return answerOf(showDrawing(sessionId, title, html, exported === true))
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
  ["list_harnesses", listHarnessesTool],
  ["create_session", createSessionTool],
  ["show_visual", showVisual],
] as const)
