import { Effect, Fiber, Layer, Stream } from "effect"
import { expect, test } from "vitest"
import { Pty } from "./pty.ts"
import { TerminalLaunchOf } from "./terminal-launch.ts"
import { layerPluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { layerTerminals, Terminals } from "./terminals.ts"

const CHUNK = "x".repeat(64 * 1024)

// A shell that answers any input with 3 MB of output, then a last line.
const floodingPty = Layer.succeed(Pty)({
  spawn: (_options, { onData }) =>
    Effect.succeed({
      write: () =>
        Effect.sync(() => {
          for (let i = 0; i < 48; i++) onData(CHUNK)
          onData("end-2\r\n")
        }),
      resize: () => Effect.void,
      foreground: Effect.succeed("sh"),
      kill: Effect.void,
    }),
})

const layer = layerTerminals.pipe(
  Layer.provide(layerPluginBridge),
  Layer.provide(floodingPty),
  Layer.provide(Layer.succeed(TerminalLaunchOf)(() => ({ command: "/bin/sh", args: [], env: {} }))),
)

test("a reader too far behind gets the screen again in place of the chunks", async () => {
  const events = await Effect.runPromise(
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const terminal = yield* terminals.open({
        sessionId: "s1",
        projectPath: "/p",
        folder: "/p",
        cols: 80,
        rows: 24,
      })
      yield* terminals.resize(terminal.id, 80, 24)
      let stalled = false
      const tags: string[] = []
      yield* terminals.output(terminal.id).pipe(
        Stream.tap((event) => {
          tags.push(`${event._tag}:${event.data.length}`)
          if (event._tag === "reset" && !stalled) {
            stalled = true
            return terminals
              .write(terminal.id, "go\n")
              .pipe(Effect.andThen(Effect.sleep("50 millis")))
          }
          return Effect.void
        }),
        Stream.scan(
          () => "",
          (screen, event) => (event._tag === "reset" ? event.data : screen + event.data),
        ),
        Stream.takeUntil((screen) => /end-2\r\n/.test(screen)),
        Stream.runDrain,
        Effect.timeout("5 seconds"),
      )
      return tags
    }).pipe(Effect.provide(layer), Effect.scoped),
  )

  expect(events[0]).toBe("reset:0")
  expect(events.slice(1).some((event) => event.startsWith("reset:"))).toBe(true)
})

// The screen sends its size only once it shows the terminal, which it learns from the watch.
test("a new terminal is watched before its shell starts", async () => {
  const listed = await Effect.runPromise(
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const lists = yield* terminals
        .watch("s1")
        .pipe(Stream.take(2), Stream.runCollect, Effect.timeout("500 millis"), Effect.forkScoped)
      yield* Effect.yieldNow
      yield* terminals.open({
        sessionId: "s1",
        projectPath: "/p",
        folder: "/p",
        cols: 80,
        rows: 24,
      })
      return yield* Fiber.join(lists)
    }).pipe(Effect.provide(layer), Effect.scoped),
  )

  expect(listed.map((terminals) => terminals.length)).toEqual([0, 1])
})
