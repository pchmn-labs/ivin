import { Effect } from "effect"
import { expect, test, vi } from "vitest"
import { withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { until } from "./test-waits.ts"

vi.setConfig({ testTimeout: 60_000 })

const url = "https://github.com/acme/shop/pull/1"

test("a server half hears of the annotations of the kind it asked for, with the previous data, and of each one removed", async () => {
  const home = tempDir("home")
  writePlugin(home, "listener", {
    "package.json": packageJson({ id: "listener", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => {
  const seen = []
  ctx.events.on("annotation.changed", { kind: "pr" }, async ({ annotation, previous }) => {
    seen.push(["changed", annotation.ns, annotation.data.checks ?? null, previous?.data.checks ?? null])
    if (annotation.ns === "listener") return
    // The same data each time, in another order of keys: only the first write is a change.
    const { url, relation } = annotation.data
    await ctx.annotations.add(annotation.target, { kind: "pr", data: seen.length % 2 ? { url, relation } : { relation, url } })
    seen.push(["written"])
  })
  ctx.events.on("annotation.removed", ({ annotation: { ns, kind, data } }) => seen.push(["removed", ns, kind, data]))
  ctx.commands.register("listener.seen", () => seen)
}`,
  })
  type Line = ReadonlyArray<unknown>
  const { seen, note } = await withPluginServer(home, (client) =>
    Effect.gen(function* () {
      yield* until(client["plugin.status"](), (s) => s.some((p) => p.server === "active"))
      const { id: sessionId } = yield* client["session.create"]({ projectPath: "/p" })
      const target = { _tag: "session", sessionId } as const
      const heard = (done: (seen: ReadonlyArray<Line>) => boolean) =>
        until(
          client["plugin.run"]({ command: "listener.seen", args: null }).pipe(
            Effect.map((seen) => seen as unknown as ReadonlyArray<Line>),
            Effect.orElseSucceed((): ReadonlyArray<Line> => []),
          ),
          done,
        )
      const write = (checks: "pending" | "failing") =>
        client["annotation.add"]({
          target,
          ns: "github",
          kind: "pr",
          data: { url, relation: "created", checks },
        })
      const written = (count: number) =>
        heard((seen) => seen.filter(([what]) => what === "written").length === count)
      yield* write("pending")
      yield* written(1)
      yield* write("pending")
      const note = { target, ns: "cli", kind: "note", data: { text: "hi" } }
      const { id } = yield* client["annotation.add"](note)
      yield* write("failing")
      yield* written(2)
      yield* client["annotation.remove"]({ id })
      yield* client["session.delete"]({ sessionId })
      const seen = yield* heard((seen) => seen.filter(([what]) => what === "removed").length === 3)
      return { seen, note }
    }),
  )
  const of = (what: string) => seen.filter(([first]) => first === what)
  expect(of("changed")).toEqual([
    ["changed", "github", "pending", null],
    ["changed", "listener", null, null],
    ["changed", "github", "failing", "pending"],
  ])
  expect(of("removed")).toEqual([
    ["removed", "cli", "note", note.data],
    ["removed", "github", "pr", { url, relation: "created", checks: "failing" }],
    ["removed", "listener", "pr", { url, relation: "created" }],
  ])
})
