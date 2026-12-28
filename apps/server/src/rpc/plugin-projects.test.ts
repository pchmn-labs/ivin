import { ivinInstructions } from "@ivin/contracts/agent-tool"
import { Effect, Stream } from "effect"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test, vi } from "vitest"
import { type PluginCtxClient as Client, withPluginServer } from "./plugin-ctx-server.ts"
import { packageJson, tempDir, writeFiles, writePlugin } from "./plugin-test-server.ts"
import { until } from "./test-waits.ts"

vi.setConfig({ testTimeout: 60_000 })

const writeSitePlugin = () => {
  const home = tempDir("home")
  writePlugin(home, "site", {
    "package.json": packageJson({
      id: "site",
      name: "Site",
      server: "src/server.ts",
      agentInstructions: "Visit with site_visit.",
    }),
    "src/server.ts": `export const activate = (ctx) => ctx.methods.register("visit", { agentTool: true, args: { type: "object" } }, () => "visited")`,
  })
  writePlugin(home, "toolless", {
    "package.json": packageJson({
      id: "toolless",
      server: "src/server.ts",
      agentInstructions: "Never sent.",
    }),
    "src/server.ts": "export const activate = () => {}",
  })
  return home
}

const onlyIn = (client: Client) =>
  client["plugin.onlyIn"]().pipe(
    Stream.take(1),
    Stream.runCollect,
    Effect.map((all) => all[0]),
  )

const toolsOf = (client: Client, sessionId: string) =>
  client["plugin.methods"]({ sessionId }).pipe(
    Effect.map((methods) => methods.map(({ method }) => method)),
  )

const instructionsOf = (client: Client, sessionId: string) =>
  client["plugin.agentInstructions"]({ sessionId })

const visit = (client: Client, sessionId: string) =>
  client["plugin.callTool"]({ method: "site.visit", args: {}, sessionId }).pipe(
    Effect.catchIf(
      (error) => error.code === "not_found",
      () => Effect.succeed("not found"),
    ),
  )

test("a plugin turned off in one project keeps its agent tools and instructions only in the others, and is off once no project is left", async () => {
  const home = writeSitePlugin()
  const [a, b] = [tempDir("a"), tempDir("b")]
  const outcome = await withPluginServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: a })
        yield* client["project.open"]({ path: b })
        yield* until(client["plugin.methods"]({}), (methods) =>
          methods.some(({ method }) => method === "site.visit"),
        )
        const inA = yield* client["session.create"]({ projectPath: a })
        const inB = yield* client["session.create"]({ projectPath: b })
        yield* client["plugin.setEnabled"]({ id: "site", enabled: false, project: b })
        const offInB = {
          onlyIn: yield* onlyIn(client),
          status: (yield* client["plugin.status"]())[0]?.projects,
          toolsInA: yield* toolsOf(client, inA.id),
          toolsInB: yield* toolsOf(client, inB.id),
          instructionsInA: yield* instructionsOf(client, inA.id),
          instructionsInB: yield* instructionsOf(client, inB.id),
          visitInA: yield* visit(client, inA.id),
          visitInB: yield* visit(client, inB.id),
        }
        yield* client["plugin.setEnabled"]({ id: "site", enabled: false, project: a })
        const offEverywhere = (yield* client["plugin.status"]())[0]
        yield* client["plugin.setEnabled"]({ id: "site", enabled: true, project: b })
        const onInB = yield* onlyIn(client)
        yield* client["plugin.setEnabled"]({ id: "site", enabled: true })
        const onEverywhere = yield* onlyIn(client)
        const unknown = yield* client["plugin.setEnabled"]({
          id: "site",
          enabled: false,
          project: "/nowhere",
        }).pipe(Effect.flip)
        return { offInB, offEverywhere, onInB, onEverywhere, unknown }
      }),
    { trusted: [a, b] },
  )
  expect(outcome.offInB).toEqual({
    onlyIn: [{ id: "site", projects: [a] }],
    status: [a],
    toolsInA: ["site.visit"],
    toolsInB: [],
    instructionsInA: `${ivinInstructions}\n\n## Site\n\nVisit with site_visit.`,
    instructionsInB: ivinInstructions,
    visitInA: "visited",
    visitInB: "not found",
  })
  expect(outcome.offEverywhere).toMatchObject({ ui: "disabled", server: "disabled" })
  expect(outcome.offEverywhere?.projects).toBeUndefined()
  expect(outcome.onInB).toEqual([{ id: "site", projects: [b] }])
  expect(outcome.onEverywhere).toEqual([])
  expect(outcome.unknown).toMatchObject({ _tag: "ProjectNotFound", path: "/nowhere" })
  expect(JSON.parse(readFileSync(join(home, "disabled-plugins.json"), "utf8"))).toEqual([])
  expect(JSON.parse(readFileSync(join(home, "plugin-projects.json"), "utf8"))).toEqual({})
})

test("a trusted project plugin is on only in the project that ships it, takes no project of the user's, and is in none once that project closes", async () => {
  const home = tempDir("home")
  const [shipping, other] = [tempDir("shipping"), tempDir("other")]
  writeFiles(join(shipping, ".ivin", "plugins", "mine"), {
    "package.json": packageJson({ id: "mine", server: "src/server.ts" }),
    "src/server.ts": `export const activate = (ctx) => ctx.methods.register("hi", {}, () => "hi")`,
  })
  const outcome = await withPluginServer(
    home,
    (client) =>
      Effect.gen(function* () {
        yield* client["project.open"]({ path: shipping })
        yield* client["project.open"]({ path: other })
        const offered = yield* client["plugin.projectPlugins"]().pipe(
          Stream.take(1),
          Stream.runCollect,
          Effect.map(([projects]) => projects?.[0]?.plugins[0]),
        )
        yield* client["plugin.trust"]({ project: shipping, id: "mine", hash: offered!.hash })
        const picked = yield* client["plugin.setEnabled"]({
          id: "mine",
          enabled: false,
          project: other,
        }).pipe(Effect.flip)
        const open = yield* onlyIn(client)
        yield* client["project.close"]({ path: shipping })
        return { onlyIn: open, closed: yield* onlyIn(client), picked }
      }),
    { trusted: [shipping, other] },
  )
  expect(outcome.onlyIn).toEqual([{ id: "mine", projects: [shipping] }])
  expect(outcome.closed).toEqual([{ id: "mine", projects: [] }])
  expect(outcome.picked).toMatchObject({ _tag: "PluginProjectsFixed", id: "mine" })
})
