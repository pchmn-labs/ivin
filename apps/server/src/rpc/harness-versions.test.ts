import { ServerRpcs, type HarnessVersion } from "@ivin/contracts/server"
import { HarnessError, type ProgramUpdates } from "@ivin/harness"
import { Deferred, Effect, Layer, Option, Stream } from "effect"
import { expect, test } from "vitest"
import { HarnessVersions } from "../modules/server/usecases/harness-versions.ts"
import { CurrentSettings } from "../modules/setting/usecases/current-settings.ts"
import { SkillInstallation } from "../modules/skill/usecases/skill-installation.ts"
import { layerProjectServices } from "./handlers/project.ts"
import { layerServerServices, serverHandlers } from "./handlers/server.ts"
import { layerSettingServices } from "./handlers/setting.ts"
import { testServerFor } from "./test-server.ts"

const { withServer } = testServerFor(
  ServerRpcs,
  serverHandlers,
  Layer.mergeAll(
    layerServerServices.pipe(Layer.provideMerge(layerSettingServices)),
    layerProjectServices,
    Layer.succeed(SkillInstallation)(Effect.succeed([])),
  ),
)

const program = { name: "agent", path: "/bin/agent", install: "" }
const offline = Effect.fail(new HarnessError({ message: "offline" }))

// A program at 1.0.0 whose latest version is 1.1.0.
const fakeProgram = (overrides: Partial<ProgramUpdates> = {}) => {
  const state = { installed: "1.0.0", requests: 0 }
  const updates: ProgramUpdates = {
    installedVersion: Effect.sync(() => state.installed),
    latestVersion: () =>
      Effect.sync(() => {
        state.requests++
        return "1.1.0"
      }),
    update: Effect.sync(() => {
      state.installed = "1.1.0"
    }),
    ...overrides,
  }
  return { state, scripted: { program, updates } }
}

const outdated: HarnessVersion = {
  harness: "scripted",
  installed: "1.0.0",
  available: "1.1.0",
  updating: false,
  failure: null,
}

const check = (scripted: ReturnType<typeof fakeProgram>["scripted"]) =>
  withServer((client) => client["server.checkHarnessUpdates"](), { scripted })

// The version the window shows once the update the user asked for ended.
const updateAndWait = (scripted: ReturnType<typeof fakeProgram>["scripted"]) =>
  withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["server.checkHarnessUpdates"]()
        yield* client["server.updateHarness"]({ harness: "scripted" })
        const ended = yield* client["server.watchHarnessVersions"]().pipe(
          Stream.filter(([version]) => version?.updating === false),
          Stream.runHead,
        )
        return Option.getOrThrow(ended)[0]
      }),
    { scripted },
  )

test("a check finds a newer version, and none for a program already at the latest", async () => {
  const { scripted, state } = fakeProgram()
  expect(await check(scripted)).toEqual([outdated])

  state.installed = "1.1.0"
  expect(await check(scripted)).toEqual([{ ...outdated, installed: "1.1.0", available: null }])
})

test("an update leaves the new version installed and nothing available", async () => {
  expect(await updateAndWait(fakeProgram().scripted)).toEqual({
    ...outdated,
    installed: "1.1.0",
    available: null,
  })
})

test("an update that fails, or installs nothing newer, says so and can be tried again", async () => {
  expect(await updateAndWait(fakeProgram({ update: offline }).scripted)).toEqual({
    ...outdated,
    failure: "update",
  })
  expect(await updateAndWait(fakeProgram({ update: Effect.void }).scripted)).toEqual({
    ...outdated,
    failure: "unchanged",
  })
})

test("an update after which the program tells no version failed", async () => {
  let broken = false
  const { scripted } = fakeProgram({
    installedVersion: Effect.suspend(() => (broken ? offline : Effect.succeed("1.0.0"))),
    update: Effect.sync(() => void (broken = true)),
  })
  expect(await updateAndWait(scripted)).toEqual({
    ...outdated,
    installed: null,
    available: null,
    failure: "update",
  })
})

test("an update to a version short of the latest is no failure", async () => {
  const { scripted, state } = fakeProgram({
    update: Effect.sync(() => void (state.installed = "1.0.5")),
  })
  expect(await updateAndWait(scripted)).toEqual({ ...outdated, installed: "1.0.5" })
})

test("an automatic check that succeeds clears the failure of an earlier check", async () => {
  let online = true
  const { scripted } = fakeProgram({
    latestVersion: () => Effect.suspend(() => (online ? Effect.succeed("1.1.0") : offline)),
  })
  await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["server.checkHarnessUpdates"]()
        online = false
        expect(yield* client["server.checkHarnessUpdates"]()).toEqual([
          { ...outdated, failure: "check" },
        ])
        online = true
        expect(yield* (yield* HarnessVersions).checkAutomatically).toEqual([outdated])
      }),
    { scripted },
  )
})

test("a second update asked for while one runs starts nothing", async () => {
  let runs = 0
  const started = Deferred.makeUnsafe<void>()
  const { scripted } = fakeProgram({
    update: Effect.andThen(
      Effect.suspend(() => {
        runs++
        return Deferred.succeed(started, undefined)
      }),
      Effect.never,
    ),
  })
  await withServer(
    (client) =>
      Effect.gen(function* () {
        yield* client["server.updateHarness"]({ harness: "scripted" })
        yield* client["server.updateHarness"]({ harness: "scripted" })
        yield* Deferred.await(started)
        // A check leaves alone a program its update is replacing.
        const [version] = yield* client["server.checkHarnessUpdates"]()
        expect(version?.updating).toBe(true)
      }),
    { scripted },
  )
  expect(runs).toBe(1)
})

test("a failed check is shown when the user asked for it, and not when ivin checked by itself", async () => {
  const { scripted } = fakeProgram({ latestVersion: () => offline })
  expect(await check(scripted)).toEqual([{ ...outdated, available: null, failure: "check" }])

  const automatic = await withServer(
    () => Effect.flatMap(HarnessVersions, ({ checkAutomatically }) => checkAutomatically),
    { scripted },
  )
  expect(automatic).toEqual([{ ...outdated, available: null }])
})

test("with automatic checks off, ivin reads the installed version and sends no request", async () => {
  const { scripted, state } = fakeProgram()
  const automatic = await withServer(
    () =>
      Effect.gen(function* () {
        // The settings file is read in the background when the server starts.
        yield* (yield* CurrentSettings).changes.pipe(
          Stream.filter(({ settings }) => !settings.updates.automaticCheck),
          Stream.runHead,
        )
        return yield* (yield* HarnessVersions).checkAutomatically
      }),
    { scripted, settings: [`{ "updates": { "automaticCheck": false } }`] },
  )

  expect(automatic).toEqual([{ ...outdated, available: null }])
  expect(state.requests).toBe(0)
})
