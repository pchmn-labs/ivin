import { ivinInstructions } from "@ivin/contracts/agent-tool"
import { Cause, Effect, Exit, Option, type Schema } from "effect"
import { createInterface } from "node:readline"
import { CommandFailed, type Command } from "./command.ts"
import { Server, socketPathOf, withServer } from "./connection.ts"
import { builtInTools } from "./mcp-built-in-tools.ts"
import { contentOf, toolsOf } from "./mcp-tools.ts"

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"]

interface Message {
  readonly id?: string | number | null
  readonly method?: string
  readonly params?: Record<string, unknown>
}

const errorMessageOf = (cause: Cause.Cause<unknown>) => {
  const error = Option.getOrUndefined(Cause.findErrorOption(cause)) as
    | {
        readonly _tag?: string
        readonly reason?: string
        readonly code?: string
        readonly id?: string
      }
    | undefined
  if (error?._tag === "CallFailed")
    return error.code === "not_found"
      ? `No plugin serves the tool ${error.id}.`
      : (error.reason ?? "The tool failed.")
  if (error?._tag === "CommandFailed") return error.reason ?? "The tool failed."
  if (error?._tag === "NotRunning") return "ivin is not running."
  if (error?._tag === "NoAnswer") return "ivin did not answer in time."
  return "ivin could not run the tool."
}

const serve = (env: NodeJS.ProcessEnv) =>
  Effect.callback<void>((resume) => {
    const socketPath = socketPathOf(env)
    const sessionId = env["IVIN_SESSION_ID"] || null
    const send = (message: object) =>
      process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`)
    const ask = <A>(
      use: Effect.Effect<A, unknown, Server>,
      seconds?: number | null,
      signal?: AbortSignal,
    ) =>
      socketPath === null
        ? Promise.resolve(Exit.fail("noSocket") as Exit.Exit<A, unknown>)
        : Effect.runPromiseExit(withServer(socketPath, use, seconds), { signal })
    // The tool calls still running, by request id; aborting one ends it in ivin too.
    const running = new Map<string | number, AbortController>()

    const listTools = async () => {
      if (sessionId === null) return new Map() as ReturnType<typeof toolsOf>
      const exit = await ask(
        Effect.flatMap(Server, ({ client }) => client["plugin.methods"]({ sessionId })),
      )
      return Exit.isSuccess(exit) ? toolsOf(exit.value) : (new Map() as ReturnType<typeof toolsOf>)
    }

    const readInstructions = async () => {
      if (sessionId === null) return ivinInstructions
      const exit = await ask(
        Effect.flatMap(Server, ({ client }) => client["plugin.agentInstructions"]({ sessionId })),
      )
      return Exit.isSuccess(exit) ? exit.value : ivinInstructions
    }

    const callBuiltIn = async (
      { run, waits }: NonNullable<ReturnType<typeof builtInTools.get>>,
      args: Schema.Json | undefined,
      signal: AbortSignal,
    ) => {
      if (sessionId === null)
        return {
          content: [{ type: "text", text: "This agent runs in no ivin session." }],
          isError: true,
        }
      const given =
        typeof args === "object" && args !== null && !Array.isArray(args)
          ? (args as Readonly<Record<string, unknown>>)
          : {}
      const exit = await ask(run(sessionId, given), waits === true ? null : undefined, signal)
      return Exit.isSuccess(exit)
        ? exit.value
        : { content: [{ type: "text", text: errorMessageOf(exit.cause) }], isError: true }
    }

    const callTool = async (name: string, args: Schema.Json | undefined, signal: AbortSignal) => {
      const builtIn = builtInTools.get(name)
      if (builtIn !== undefined) return callBuiltIn(builtIn, args, signal)
      const method = (await listTools()).get(name)?.method
      if (method === undefined || sessionId === null)
        return { content: [{ type: "text", text: `No tool named ${name}.` }], isError: true }
      const exit = await ask(
        Effect.flatMap(Server, ({ client }) =>
          client["plugin.callTool"]({ method, args: args ?? {}, sessionId }),
        ),
        // An agent tool may wait on the user's answer to an approval.
        null,
        signal,
      )
      return Exit.isSuccess(exit)
        ? { content: contentOf(exit.value) }
        : { content: [{ type: "text", text: errorMessageOf(exit.cause) }], isError: true }
    }

    const answer = async ({ id, method, params = {} }: Message) => {
      switch (method) {
        case "initialize": {
          const asked = params["protocolVersion"]
          return {
            protocolVersion:
              typeof asked === "string" && PROTOCOL_VERSIONS.includes(asked)
                ? asked
                : PROTOCOL_VERSIONS[0],
            capabilities: { tools: {} },
            serverInfo: { name: "ivin", version: "1" },
            instructions: await readInstructions(),
          }
        }
        case "ping":
          return {}
        case "tools/list":
          return {
            tools: [
              ...[...builtInTools.values()].map(({ tool }) => tool),
              ...[...(await listTools()).values()].map(({ tool }) => tool),
            ],
          }
        case "tools/call": {
          if (id === undefined || id === null) return undefined
          const controller = new AbortController()
          running.set(id, controller)
          const result = await callTool(
            String(params["name"]),
            params["arguments"] as Schema.Json | undefined,
            controller.signal,
          ).finally(() => {
            if (running.get(id) === controller) running.delete(id)
          })
          // A cancelled request gets no response.
          return controller.signal.aborted ? undefined : result
        }
        default:
          return id === undefined
            ? undefined
            : { error: { code: -32601, message: `No method ${method}` } }
      }
    }

    const reply = async (message: unknown) => {
      if (typeof message !== "object" || message === null || Array.isArray(message))
        return { id: null, error: { code: -32600, message: "Invalid request" } }
      const { id, method, params } = message as Message
      if (method === "notifications/cancelled") {
        const cancelled = params?.["requestId"]
        if (typeof cancelled === "string" || typeof cancelled === "number")
          running.get(cancelled)?.abort()
        return undefined
      }
      // A notification, such as notifications/initialized, gets no answer.
      if (id === undefined || id === null) return undefined
      const result = await answer(message)
      if (result === undefined) return undefined
      return "error" in result ? { id, ...result } : { id, result }
    }

    const lines = createInterface({ input: process.stdin })
    lines.on("line", (line) => {
      let message: unknown
      try {
        message = JSON.parse(line)
      } catch {
        send({ id: null, error: { code: -32700, message: "Parse error" } })
        return
      }
      if (!Array.isArray(message)) {
        void reply(message).then((answered) => answered && send(answered))
        return
      }
      void Promise.all(message.map(reply)).then((answers) => {
        const sent = answers.filter((answered) => answered !== undefined)
        if (sent.length > 0)
          process.stdout.write(
            `${JSON.stringify(sent.map((answered) => ({ jsonrpc: "2.0", ...answered })))}\n`,
          )
      })
    })
    lines.on("close", () => {
      for (const controller of running.values()) controller.abort()
      resume(Effect.void)
    })
  })

export const mcp: Command = {
  name: "mcp",
  summary: "Serve ivin's and the plugins' agent tools to the agent, as an MCP server over stdio",
  usage: "ivin mcp",
  description:
    "Speaks the Model Context Protocol on stdin and stdout, serving to the agent of the session IVIN_SESSION_ID the link, rename_session, list_sessions, read_session, send_to_session, list_harnesses and create_session tools, which do what ivin link, ivin session rename, list, read, send, harnesses and create do, the show_visual tool, which shows in the transcript a drawing the agent writes, and each agent tool the plugins registered. ivin starts it with every agent; you need not run it yourself.",
  options: {},
  maxArguments: 0,
  local: true,
  stdio: true,
  run: () =>
    serve(process.env).pipe(
      Effect.as({ ok: true, text: "", json: {} }),
      Effect.catchCause(() =>
        Effect.fail(new CommandFailed({ reason: "failed", message: "The MCP server stopped." })),
      ),
    ),
}
