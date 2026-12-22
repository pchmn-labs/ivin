import {
  defaultSettingsFor,
  type PluginSettingDeclaration,
  SettingRpcs,
} from "@ivin/contracts/setting"
import { Effect, Layer, PubSub, Stream } from "effect"
import { expect, test } from "vitest"
import { PluginSettingDeclarations } from "../modules/setting/usecases/plugin-setting-declarations.ts"
import { SettingDefaults } from "../modules/setting/usecases/setting-defaults.ts"
import { SettingsFile } from "../modules/setting/usecases/settings-file.ts"
import { layerSettingServices, settingHandlers } from "./handlers/setting.ts"
import { layerPluginSettingDeclarations } from "./plugin-setting-declarations.ts"
import { type ClientOf, testBaseServerFor } from "./test-server-base.ts"

const { makeClient, serverLayer } = testBaseServerFor(
  SettingRpcs,
  settingHandlers,
  layerSettingServices.pipe(Layer.provideMerge(layerPluginSettingDeclarations)),
)
type Client = ClientOf<typeof SettingRpcs>
const withDeclarations = testBaseServerFor(SettingRpcs, settingHandlers, layerSettingServices)

const withFile = <A, E>(
  text: string | null,
  use: (client: Client, file: SettingsFile["Service"]) => Effect.Effect<A, E>,
  version = "1.2.3",
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* makeClient()
      return yield* use(client, yield* SettingsFile)
    }).pipe(
      Effect.provide(
        serverLayer({ settings: [text] }).pipe(
          Layer.provide(Layer.succeed(SettingDefaults)(defaultSettingsFor(version))),
        ),
      ),
      Effect.scoped,
    ),
  )

const text = `{
  // Keep agents running.
  "tabs": { "stopAgentOnClose": true },
}
`

test("setting.set writes the value, and setting.watch and setting.get then give it", async () => {
  const result = await withFile(text, (client, file) =>
    Effect.gen(function* () {
      yield* client["setting.set"]({ path: "tabs.stopAgentOnClose", value: false })
      const watched = yield* client["setting.watch"]().pipe(
        Stream.filter(({ settings }) => !settings.tabs.stopAgentOnClose),
        Stream.runHead,
      )
      return {
        text: yield* file.read,
        watched,
        leaf: yield* client["setting.get"]({ path: "tabs.stopAgentOnClose" }),
        section: yield* client["setting.get"]({ path: "tabs" }),
        all: yield* client["setting.get"]({ path: null }),
      }
    }),
  )

  expect(result.text).toBe(text.replace("true", "false"))
  expect(result.watched._tag).toBe("Some")
  expect(result.leaf).toBe(false)
  expect(result.section).toEqual({ stopAgentOnClose: false, newTabPosition: "end" })
  expect(result.all).toMatchObject({
    tabs: { stopAgentOnClose: false, newTabPosition: "end" },
    worktrees: { removeOnTabClose: true },
  })
})

test("a beta server gets beta versions until the file turns them off", async () => {
  const beta = await withFile(
    null,
    (client) => client["setting.get"]({ path: "updates.beta" }),
    "0.1.0-beta.0",
  )
  const off = await withFile(
    '{ "updates": { "beta": false } }',
    (client) =>
      client["setting.watch"]().pipe(
        Stream.filter(({ settings }) => !settings.updates.beta),
        Stream.runHead,
      ),
    "0.1.0-beta.0",
  )

  expect(beta).toBe(true)
  expect(off._tag).toBe("Some")
})

test("an unknown path or a value of the wrong type is refused, and the file is untouched", async () => {
  const result = await withFile(text, (client, file) =>
    Effect.gen(function* () {
      const unknown = yield* client["setting.set"]({ path: "tabs.nope", value: true }).pipe(
        Effect.flip,
      )
      const invalid = yield* client["setting.set"]({
        path: "tabs.stopAgentOnClose",
        value: "maybe",
      }).pipe(Effect.flip)
      const unknownGet = yield* client["setting.get"]({ path: "nope" }).pipe(Effect.flip)
      return { unknown, invalid, unknownGet, text: yield* file.read }
    }),
  )

  expect(result.unknown).toMatchObject({
    _tag: "SettingPathUnknown",
    path: "tabs.nope",
    knownPaths: expect.arrayContaining(["tabs.stopAgentOnClose", "files.file.placement"]),
  })
  expect(result.invalid).toMatchObject({
    _tag: "SettingValueInvalid",
    path: "tabs.stopAgentOnClose",
    expected: "boolean",
  })
  expect(result.unknownGet).toMatchObject({ _tag: "SettingPathUnknown", path: "nope" })
  expect(result.text).toBe(text)
})

test("a file that is not JSON is refused with its parse error and left as it is", async () => {
  const broken = `{\n  "tabs": {}\n  "worktrees": {}\n}`
  const result = await withFile(broken, (client, file) =>
    Effect.gen(function* () {
      const error = yield* client["setting.set"]({
        path: "tabs.stopAgentOnClose",
        value: false,
      }).pipe(Effect.flip)
      return { error, text: yield* file.read }
    }),
  )

  expect(result.error).toMatchObject({
    _tag: "SettingsFileInvalid",
    path: "/home/.ivin/settings.json",
    reason: "notJson",
    parseError: { code: "CommaExpected", line: 3, column: 3 },
  })
  expect(result.text).toBe(broken)
})

test("setting.watch sends the plugin settings again each time a plugin is added, changed or removed", async () => {
  const fold = {
    pluginId: "prs",
    pluginName: "Session PRs",
    key: "fold",
    type: "number",
    default: 2,
    title: "Fold after",
    description: "Rows before a fold.",
  } as const
  const compact = { ...fold, key: "compact", type: "boolean", default: false } as const
  const versions: ReadonlyArray<ReadonlyArray<PluginSettingDeclaration>> = [
    [],
    [fold],
    [fold, compact],
    [],
  ]
  let current = 0
  const changed = Effect.runSync(PubSub.unbounded<void>())
  const declarations = Layer.succeed(PluginSettingDeclarations)({
    current: Effect.sync(() => versions[current] ?? []),
    changed: Stream.fromPubSub(changed),
  })
  const seen = await Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* withDeclarations.makeClient()
      return yield* client["setting.watch"]().pipe(
        Stream.map(({ pluginSettings }) =>
          (pluginSettings ?? [])
            .map(({ key, value }) => `${key}=${JSON.stringify(value)}`)
            .join(","),
        ),
        Stream.take(versions.length),
        Stream.tap(() =>
          Effect.suspend(() => {
            current += 1
            return PubSub.publish(changed, undefined)
          }),
        ),
        Stream.runCollect,
      )
    }).pipe(
      Effect.provide(
        withDeclarations
          .serverLayer({ settings: [null] })
          .pipe(
            Layer.provide(declarations),
            Layer.provide(Layer.succeed(SettingDefaults)(defaultSettingsFor("1.2.3"))),
          ),
      ),
      Effect.scoped,
    ),
  )

  expect([...seen]).toEqual(["", "fold=2", "fold=2,compact=false", ""])
})
