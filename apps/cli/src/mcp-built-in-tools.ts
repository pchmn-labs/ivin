import type { builtInAgentTools } from "@ivin/contracts/agent-tool"
import { DIAGRAM_LIMITS, DiagramIcon } from "@ivin/contracts/diagram"
import { Effect } from "effect"
import { CommandFailed, UsageError } from "./command.ts"
import type { Server } from "./connection.ts"
import { linkArgumentsOf, linkToSession } from "./link.ts"
import { createArgumentsOf, createChild, createdLine } from "./session-create.ts"
import { harnessLines, listHarnesses } from "./session-harnesses.ts"
import type { McpContent, McpTool } from "./mcp-tools.ts"
import { listOtherSessions, sessionLines } from "./session-list.ts"
import { drawDiagram } from "./diagram.ts"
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
    description:
      "Draws a diagram of cards and links in this session's transcript, where the user sees it. Use it when the user asks for a diagram, or when a picture explains better than text how parts work together: where data goes, which service calls which, what the steps are. Describe the cards and the links; ivin places them from left to right along the links and draws them in the user's theme, so give no coordinates, HTML or SVG, and colours only when the user asks for a style. It returns a picture of the result: look at it, and call the tool again with the same title to correct the diagram. Keep texts short, and do not repeat the diagram as text or ASCII art in your answer.",
    inputSchema: {
      type: "object",
      properties: {
        title: {
          type: "string",
          description: `What the diagram shows, up to ${DIAGRAM_LIMITS.title} characters. Screen readers read it and it names the exported file; it is not drawn.`,
        },
        cards: {
          type: "array",
          maxItems: DIAGRAM_LIMITS.cards,
          items: {
            type: "object",
            properties: {
              id: { type: "string", description: "A short name the links use" },
              title: { type: "string", description: "One to three words" },
              icon: {
                type: "string",
                enum: DiagramIcon.literals,
                description: "Required, except on the main card, which shows none",
              },
              text: {
                type: "string",
                description: `One short sentence, up to ${DIAGRAM_LIMITS.text} characters. Not with lines.`,
              },
              lines: {
                type: "array",
                maxItems: DIAGRAM_LIMITS.lines,
                description: "A list in place of the text, such as the collections of a database",
                items: {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    category: {
                      type: "string",
                      description:
                        "Shows as a coloured dot, the same colour in every card, to follow one thing from card to card",
                    },
                  },
                  required: ["text"],
                },
              },
              main: {
                type: "boolean",
                description: "The card the diagram is about, filled with colour. One at most.",
              },
              steps: {
                type: "array",
                maxItems: DIAGRAM_LIMITS.steps,
                items: { type: "string" },
                description: "What the main card does, in order; numbered. Only on the main card.",
              },
            },
            required: ["id", "title"],
          },
        },
        links: {
          type: "array",
          maxItems: DIAGRAM_LIMITS.links,
          items: {
            type: "object",
            properties: {
              from: { type: "string", description: "The id of a card" },
              to: { type: "string", description: "The id of another card" },
              label: { type: "string", description: "One to four words" },
              dashed: {
                type: "boolean",
                description: "For a link that is occasional or of another kind",
              },
            },
            required: ["from", "to"],
          },
        },
        colors: {
          type: "object",
          description:
            "Only when the user asks for a style, such as \"in the style of our site\": find that style's real colours, in the project's code for instance, and give them as #rrggbb. ivin works out the others.",
          properties: {
            background: { type: "string", description: "The ground behind the cards" },
            text: { type: "string", description: "Must be easy to read on the background" },
            accent: {
              type: "string",
              description:
                "The main card, the icons and the links; must stand out on the background",
            },
          },
          required: ["background", "text", "accent"],
        },
        export: {
          type: "boolean",
          description:
            "Writes the diagram to an HTML file instead of the transcript, to put it in a web page you publish. The answer gives the file's path.",
        },
      },
      required: ["title", "cards"],
    },
    annotations: readOnly,
  },
  run: (sessionId: string, { export: exported, ...diagram }: Arguments) =>
    answerOf(
      exported === undefined || typeof exported === "boolean"
        ? drawDiagram(sessionId, diagram, exported === true)
        : Effect.fail(new UsageError({ message: "export must be true or false." })),
    ),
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
