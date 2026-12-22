import { Effect, type Schema } from "effect"
import { CommandFailed, type Command, type Input, UsageError } from "./command.ts"
import { Server } from "./connection.ts"

const argumentsOf = ({ positionals, values }: Input) => {
  const method = positionals[0]?.trim() ?? ""
  if (method === "") return new UsageError({ message: "ivin run needs a method or a command." })
  const text = values["args"]
  if (typeof text !== "string") return { method, args: null as Schema.Json }
  try {
    return { method, args: JSON.parse(text) as Schema.Json }
  } catch {
    return new UsageError({ message: "ivin run --args needs JSON." })
  }
}

export const runMethod: Command = {
  name: "run",
  summary: "Call a plugin's method or run a mini-app's command",
  usage: "ivin run <method> [--args <json>]",
  description:
    "Calls a method a plugin registered (`ivin plugin methods` lists them), or runs a command a running mini-app declared (app.<folder>.<id>), with the JSON given to --args, null without it, and prints its result as JSON. When the call fails, --json gives its code as the reason: not_found, invalid_args, not_permitted, timed_out, failed, or a code of the method's own.",
  options: {
    args: { type: "string", value: "json", description: "The arguments, as JSON" },
  },
  maxArguments: 1,
  timeLimitSeconds: 300,
  check: (input) => {
    const parsed = argumentsOf(input)
    return parsed instanceof UsageError ? parsed : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const parsed = argumentsOf(input)
      if (parsed instanceof UsageError) return yield* parsed
      const { method, args } = parsed
      const { client } = yield* Server
      const sessionId = input.env["IVIN_SESSION_ID"]
      const result = yield* client["plugin.run"]({
        method,
        args,
        ...(sessionId === undefined || sessionId === "" ? {} : { sessionId }),
      }).pipe(
        Effect.catchTag("CallFailed", ({ code, reason }) =>
          Effect.fail(
            new CommandFailed({
              reason: code,
              message:
                code === "not_found"
                  ? `No plugin registered the method ${method}, and no running mini-app declares it as a command.`
                  : `${method} failed: ${reason}`,
            }),
          ),
        ),
      )
      return { ok: true, text: JSON.stringify(result), json: { method, result } }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
