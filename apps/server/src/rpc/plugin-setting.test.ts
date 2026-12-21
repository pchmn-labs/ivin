import { PluginRpcs } from "@ivin/contracts/plugin"
import { SettingRpcs } from "@ivin/contracts/setting"
import { Effect, Layer, Schedule, Stream } from "effect"
import { rmSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { layerFsUserPlugins } from "../modules/plugin/adapters/fs-user-plugins.ts"
import { SettingsFile } from "../modules/setting/usecases/settings-file.ts"
import { layerPluginDomainServices, pluginHandlers } from "./handlers/plugin.ts"
import { layerSettingServices, settingHandlers } from "./handlers/setting.ts"
import { layerPluginSettingDeclarations } from "./plugin-setting-declarations.ts"
import { packageJson, tempDir, writePlugin } from "./plugin-test-server.ts"
import { type ClientOf, testBaseServerFor } from "./test-server-base.ts"

const PluginSettingRpcs = PluginRpcs.merge(SettingRpcs)
type Client = ClientOf<typeof PluginSettingRpcs>
const { makeClient, serverLayer } = testBaseServerFor(
  PluginSettingRpcs,
  Layer.mergeAll(pluginHandlers, settingHandlers),
  layerSettingServices.pipe(
    Layer.provideMerge(layerPluginSettingDeclarations),
    Layer.provideMerge(layerPluginDomainServices),
  ),
)

const withPlugins = <A, E>(
  home: string,
  settingsText: string | null,
  use: (client: Client, file: SettingsFile["Service"]) => Effect.Effect<A, E>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* makeClient()
      return yield* use(client, yield* SettingsFile)
    }).pipe(
      Effect.provide(
        serverLayer({ settings: [settingsText] }).pipe(Layer.provide(layerFsUserPlugins(home))),
      ),
      Effect.scoped,
    ),
  )

const declared = {
  fold: { type: "number", default: 2, title: "Fold after", description: "Rows before a fold." },
  compact: { type: "boolean", default: false, title: "Compact", description: "Tighter rows." },
  layout: {
    type: "string",
    default: "rail",
    values: ["rail", "strip"],
    title: "Layout",
    description: "How rows sit.",
  },
}

const homeWithPlugin = () => {
  const home = tempDir("home")
  writePlugin(home, "prs", {
    "package.json": packageJson({
      id: "prs",
      name: "Session PRs",
      ui: "src/ui.tsx",
      settings: declared,
    }),
  })
  return home
}

const watchedPluginSettings = (client: Client) =>
  client["setting.watch"]().pipe(
    Stream.runHead,
    Effect.map((head) =>
      head._tag === "Some"
        ? head.value.pluginSettings?.filter(({ pluginId }) => !builtinIds.has(pluginId))
        : undefined,
    ),
  )

// The built-in files, changes, messages, tool-calls and terminal plugins declare placement settings of their own.
const builtinIds = new Set(["browser", "files", "changes", "messages", "tool-calls", "terminal"])

test("a user plugin's manifest settings are read, with their defaults over the file's values", async () => {
  const settings = await withPlugins(homeWithPlugin(), '{ "prs": { "fold": 5 } }', (client) =>
    watchedPluginSettings(client),
  )

  expect(
    settings?.map(({ pluginId, pluginName, key, title, value, ignored }) => ({
      pluginId,
      pluginName,
      key,
      title,
      value,
      ignored,
    })),
  ).toEqual([
    {
      pluginId: "prs",
      pluginName: "Session PRs",
      key: "fold",
      title: "Fold after",
      value: 5,
      ignored: false,
    },
    {
      pluginId: "prs",
      pluginName: "Session PRs",
      key: "compact",
      title: "Compact",
      value: false,
      ignored: false,
    },
    {
      pluginId: "prs",
      pluginName: "Session PRs",
      key: "layout",
      title: "Layout",
      value: "rail",
      ignored: false,
    },
  ])
})

test("a wrong value in settings.json falls back to the default and is flagged", async () => {
  const settings = await withPlugins(
    homeWithPlugin(),
    '{ "prs": { "fold": "many", "layout": "grid" } }',
    (client) => watchedPluginSettings(client),
  )

  expect(settings?.map(({ key, value, ignored }) => [key, value, ignored])).toEqual([
    ["fold", 2, true],
    ["compact", false, false],
    ["layout", "rail", true],
  ])
})

test("a plugin setting is read and written like the app's own", async () => {
  const result = await withPlugins(
    homeWithPlugin(),
    '{ "tabs": { "stopAgentOnClose": true } }',
    (client, file) =>
      Effect.gen(function* () {
        const before = yield* client["setting.get"]({ path: "prs.fold" })
        yield* client["setting.set"]({ path: "prs.fold", value: 7 })
        yield* client["setting.set"]({ path: "prs.layout", value: "strip" })
        const wrong = yield* client["setting.set"]({ path: "prs.fold", value: "7" }).pipe(
          Effect.flip,
        )
        const outside = yield* client["setting.set"]({ path: "prs.layout", value: "grid" }).pipe(
          Effect.flip,
        )
        const unknown = yield* client["setting.set"]({ path: "prs.nope", value: 1 }).pipe(
          Effect.flip,
        )
        return {
          before,
          after: yield* client["setting.get"]({ path: "prs.fold" }),
          section: yield* client["setting.get"]({ path: "prs" }),
          wrong,
          outside,
          unknown,
          text: yield* file.read,
        }
      }),
  )

  expect(result.before).toBe(2)
  expect(result.after).toBe(7)
  expect(result.section).toEqual({ fold: 7, compact: false, layout: "strip" })
  expect(JSON.parse(result.text ?? "")).toEqual({
    tabs: { stopAgentOnClose: true },
    prs: { fold: 7, layout: "strip" },
  })
  expect(result.wrong).toMatchObject({
    _tag: "SettingValueInvalid",
    path: "prs.fold",
    expected: "number",
  })
  expect(result.outside).toMatchObject({
    _tag: "SettingValueInvalid",
    expected: "oneOf",
    allowed: ["rail", "strip"],
  })
  expect(result.unknown).toMatchObject({ _tag: "SettingPathUnknown", path: "prs.nope" })
  expect(result.unknown._tag === "SettingPathUnknown" && result.unknown.knownPaths).toContain(
    "prs.compact",
  )
})

test("a manifest with a malformed setting is refused and logged, and declares nothing", async () => {
  const home = tempDir("home")
  writePlugin(home, "bad", {
    "package.json": packageJson({
      id: "bad",
      ui: "src/ui.tsx",
      settings: { fold: { type: "date", default: 1, title: "t", description: "d" } },
    }),
  })

  const result = await withPlugins(home, null, (client) =>
    Effect.gen(function* () {
      const plugins = yield* client["plugin.list"]().pipe(Stream.take(1), Stream.runCollect)
      return {
        plugins: [...plugins],
        log: yield* client["plugin.readLog"]({ id: "bad" }),
        settings: yield* watchedPluginSettings(client),
      }
    }),
  )

  expect(result.plugins).toMatchObject([{ _tag: "failed", id: "bad" }])
  expect(result.log.join("\n")).toContain("ivin.settings.fold.type")
  expect(result.settings).toEqual([])
})

test("a user plugin with a built-in plugin's id replaces its settings", async () => {
  const home = tempDir("home")
  writePlugin(home, "usage", {
    "package.json": packageJson({ id: "usage", ui: "src/ui.tsx", settings: declared }),
  })
  const settings = await withPlugins(home, null, (client) => watchedPluginSettings(client))
  expect(settings?.map(({ pluginId, key }) => `${pluginId}.${key}`)).toEqual([
    "usage.fold",
    "usage.compact",
    "usage.layout",
  ])
})

test("setting.watch sends again when a plugin is added, declares a new setting or is removed", async () => {
  const home = tempDir("home")
  const prs = (settings: Record<string, unknown>) => ({
    "package.json": packageJson({ id: "prs", ui: "src/ui.tsx", settings }),
  })
  const keysOf = (settings: ReadonlyArray<{ pluginId: string; key: string }> | undefined) =>
    (settings ?? [])
      .filter(({ pluginId }) => !builtinIds.has(pluginId))
      .map(({ pluginId, key }) => `${pluginId}.${key}`)
      .join(",")
  // Each step runs once the window has seen the previous one.
  const addPlugin = () => writePlugin(home, "prs", prs({ fold: declared.fold }))
  const nextSteps = [
    () => writePlugin(home, "prs", prs(declared)),
    () => rmSync(join(home, "plugins", "prs"), { recursive: true }),
  ]
  let advanced = false
  const seen = await withPlugins(home, null, (client) =>
    client["setting.watch"]().pipe(
      Stream.map(({ pluginSettings }) => keysOf(pluginSettings)),
      Stream.changes,
      Stream.take(4),
      Stream.zipWithIndex,
      Stream.tap(([, index]) =>
        index === 0
          ? // The plugins folder's watcher may still be opening: the plugin is written until the window sees it.
            Effect.sync(() => {
              if (!advanced) addPlugin()
            }).pipe(
              Effect.repeat({ until: () => advanced, schedule: Schedule.spaced("200 millis") }),
              Effect.forkChild,
            )
          : Effect.sync(() => {
              advanced = true
              nextSteps[index - 1]?.()
            }),
      ),
      Stream.map(([keys]) => keys),
      Stream.runCollect,
    ),
  )

  expect([...seen]).toEqual(["", "prs.fold", "prs.fold,prs.compact,prs.layout", ""])
  // Each step waits for the folder watcher's quiet period.
}, 10_000)

const homeWithListPlugin = () => {
  const home = tempDir("home")
  writePlugin(home, "links", {
    "package.json": packageJson({
      id: "links",
      ui: "src/ui.tsx",
      settings: {
        rules: {
          type: "list",
          items: {
            pattern: { type: "string", title: "Pattern", format: "regex" },
            openIn: { type: "string", title: "Open in", values: ["ivin", "Default browser"] },
          },
          default: [],
          title: "Rules",
          description: "Where links open.",
        },
      },
    }),
  })
  return home
}

test("a list setting is written in place, keeping the file's comments, and a wrong shape is refused", async () => {
  const rules = [{ pattern: "figma", openIn: "Default browser" }]
  const result = await withPlugins(
    homeWithListPlugin(),
    '{\n  // Mine.\n  "tabs": { "stopAgentOnClose": true }\n}\n',
    (client, file) =>
      Effect.gen(function* () {
        yield* client["setting.set"]({ path: "links.rules", value: rules })
        const wrong = yield* client["setting.set"]({
          path: "links.rules",
          value: [{ pattern: "figma", openIn: "Safari" }],
        }).pipe(Effect.flip)
        return {
          wrong,
          value: yield* client["setting.get"]({ path: "links.rules" }),
          text: yield* file.read,
        }
      }),
  )

  expect(result.value).toEqual(rules)
  expect(result.text).toContain("// Mine.")
  expect(result.wrong).toMatchObject({
    _tag: "SettingValueInvalid",
    expected: "list",
    items: [{ key: "pattern" }, { key: "openIn" }],
  })
})

test.each([
  ["a list of rules", [{ pattern: "a", openIn: "ivin" }], false],
  ["an object", { pattern: "a", openIn: "ivin" }, true],
  ["an item missing a field", [{ pattern: "a" }], true],
  ["an item with an unknown field", [{ pattern: "a", openIn: "ivin", flags: "i" }], true],
])(
  "%s edited by hand in settings.json is read as a list setting (ignored: %s)",
  async (_name, value, ignored) => {
    const settings = await withPlugins(
      homeWithListPlugin(),
      JSON.stringify({ links: { rules: value } }),
      (client) => watchedPluginSettings(client),
    )

    expect(settings?.map((setting) => [setting.value, setting.ignored])).toEqual([
      [ignored ? [] : value, ignored],
    ])
  },
)
