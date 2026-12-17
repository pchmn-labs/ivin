import { Effect, Stream } from "effect"
import { appNameOf, resolveApp } from "./app-find.ts"
import { CommandFailed, type Command, UsageError } from "./command.ts"
import { Server } from "./connection.ts"

const KEPT = 64 * 1024
const MATCHED = 4 * 1024

// A terminal cannot replace what it printed: a `reset` prints what follows the printed tail, or a new run.
export const followed = (
  printed: string | null,
  event: { readonly _tag: "data" | "reset"; readonly data: string },
) => {
  if (event._tag === "data" || printed === null || printed === "") {
    return { write: event.data, printed: (printed ?? "").concat(event.data).slice(-KEPT) }
  }
  const tail = printed.slice(-MATCHED)
  const at = event.data.lastIndexOf(tail)
  const write = at === -1 ? `\n--- new run ---\n${event.data}` : event.data.slice(at + tail.length)
  return { write, printed: event.data.slice(-KEPT) }
}

export const appLogs: Command = {
  name: "app logs",
  summary: "Print the output of a mini-app's process",
  usage: "ivin app logs <name> [--follow]",
  description:
    "Prints what the mini-app's process wrote to its output, as far as ivin kept it. With --follow it keeps printing new output until interrupted. From a git worktree, it reads the worktree's own copy of a project mini-app.",
  options: { follow: { type: "boolean", description: "Keep printing new output" } },
  maxArguments: 1,
  timeLimitSeconds: 7 * 24 * 3600,
  check: (input) => {
    const name = appNameOf(input, "logs")
    return name instanceof UsageError ? name : null
  },
  run: (input) =>
    Effect.gen(function* () {
      const name = appNameOf(input, "logs")
      if (name instanceof UsageError) return yield* name
      const follow = input.values["follow"] === true
      const { client } = yield* Server
      const { ref } = yield* resolveApp(name, process.cwd())
      const output = client["miniApp.output"](ref).pipe(
        Stream.catchTags({
          MiniAppNotFound: () =>
            Stream.fail(
              new CommandFailed({
                reason: "appNotFound",
                message: `No mini-app is named ${name}.`,
              }),
            ),
          MiniAppRunNotFound: () =>
            Stream.fail(
              new CommandFailed({
                reason: "notRunning",
                message: `Mini-app ${name} has no run: start it with \`ivin app start ${name}\`.`,
              }),
            ),
        }),
      )
      if (follow) {
        let printed: string | null = null
        yield* output.pipe(
          Stream.runForEach((event) =>
            Effect.sync(() => {
              const next = followed(printed, event)
              process.stdout.write(next.write)
              printed = next.printed
            }),
          ),
        )
        return { ok: true, text: "", json: { name } }
      }
      const first = yield* output.pipe(Stream.take(1), Stream.runCollect)
      const text = first.map((event) => event.data).join("")
      return {
        ok: true,
        text: text === "" ? `${name} has written no output.` : text.trimEnd(),
        json: { name, output: text },
      }
    }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
}
