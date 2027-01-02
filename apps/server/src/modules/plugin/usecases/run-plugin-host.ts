import type { HostCulprit, PluginGroup } from "@ivin/contracts/plugin"
import { Clock, Deferred, Duration, Effect, Queue, Stream } from "effect"
import { readManifest, type UiManifest } from "../rules/manifest.ts"
import { NO_PERMISSIONS, type Permissions } from "../rules/permissions.ts"
import { PLUGIN_GROUPS, isQuarantine, quarantineGroup } from "../rules/plugin-group.ts"
import { BuiltinPlugins, type BuiltinPlugin } from "./builtin-plugins.ts"
import { PluginHost } from "./plugin-host.ts"
import { ProjectPluginUpdates } from "./project-plugin-updates.ts"
import { PluginReloads, builtinKey, builtinKeyId, type ReloadRequest } from "./plugin-reloads.ts"
import { PluginSwitches, disabledPlugins } from "./plugin-switches.ts"
import { pluginFolders } from "./project-plugins.ts"
import { reportPluginFailure } from "./report-plugin-failure.ts"
import { routePluginHost } from "./route-plugin-host.ts"
import { serveHost } from "./serve-host.ts"
import { ServerHalves } from "./server-halves.ts"
import { UserPlugins, type PluginFolder } from "./user-plugins.ts"

export interface PluginHostTimings {
  readonly heartbeatEvery: Duration.Input
  // The ping interval of a group with no activation or dispatch in flight; `heartbeatEvery` when left out.
  readonly heartbeatIdleEvery?: Duration.Input
  readonly heartbeatTimeout: Duration.Input
  readonly restartDelay: Duration.Input
  readonly maxRestartDelay: Duration.Input
  // A host or a worker that stayed up this long starts the next restart delay over.
  readonly stableAfter: Duration.Input
  readonly activateLimit: Duration.Input
  // How long a worker asked to stop may take before the host process is killed, or the built-in plugins' worker abandoned.
  readonly stopLimit: Duration.Input
  // For a method a plugin, the window, a mini-app or the CLI calls and for a `ctx.fetch`.
  readonly callLimit: Duration.Input
  // Reloads after which a group's idle worker is replaced: each one leaves an old module in its memory.
  readonly maxReloads: number
  // How long a plugin whose files changed, or that blocked, runs alone in a worker before it goes back to `shared`.
  readonly quarantineFor: Duration.Input
  // A built-in plugin that blocks or stops its worker twice within this time is disabled.
  readonly secondBlockWithin: Duration.Input
}

export const defaultPluginHostTimings: PluginHostTimings = {
  heartbeatEvery: Duration.seconds(1),
  heartbeatIdleEvery: Duration.seconds(5),
  heartbeatTimeout: Duration.seconds(5),
  restartDelay: Duration.seconds(1),
  maxRestartDelay: Duration.seconds(60),
  stableAfter: Duration.seconds(60),
  activateLimit: Duration.seconds(15),
  stopLimit: Duration.seconds(3),
  callLimit: Duration.seconds(60),
  maxReloads: 20,
  quarantineFor: Duration.minutes(10),
  secondBlockWithin: Duration.minutes(10),
}

interface GroupDown {
  readonly group: PluginGroup
  readonly cause: "blocked" | "stopped"
  readonly reason: string
  readonly culprit: HostCulprit | null
}

type Work =
  | { readonly kind: "reload"; readonly request: ReloadRequest }
  | { readonly kind: "down"; readonly down: GroupDown }
  | { readonly kind: "rested"; readonly group: PluginGroup }
  | { readonly kind: "quarantine-over"; readonly id: string; readonly stamp: number }

const seconds = (input: Duration.Input) => Duration.toSeconds(Duration.fromInputUnsafe(input))

type Compiled =
  | { readonly kind: "none" }
  | {
      readonly kind: "compiled"
      readonly id: string
      readonly file: string
      readonly permissions: Permissions
      readonly protectedMethods: UiManifest["protectedMethods"]
    }
  | { readonly kind: "failed"; readonly id: string; readonly reason: string }

const compileHalf = (
  folder: PluginFolder,
  disabled: ReadonlySet<string>,
): Effect.Effect<Compiled> =>
  Effect.gen(function* () {
    const plugins = yield* UserPlugins
    if (plugins === null) return { kind: "none" } as const
    const reading = readManifest(folder.manifest)
    if (reading.kind === "invalid" || reading.manifest.server === null) {
      return { kind: "none" } as const
    }
    const { id, server, permissions, protectedMethods } = reading.manifest
    if (disabled.has(id)) return { kind: "none" } as const
    return yield* plugins.compile({ id, path: folder.path, entry: server, half: "server" }).pipe(
      Effect.map((file): Compiled => ({
        kind: "compiled",
        id,
        file: plugins.bundlePath(file),
        permissions,
        protectedMethods,
      })),
      Effect.catchTag("PluginNotCompiled", ({ reason }) =>
        Effect.succeed<Compiled>({ kind: "failed", id, reason }),
      ),
    )
  })

const keepDisabled = (id: string) =>
  Effect.gen(function* () {
    const switches = yield* PluginSwitches
    if (switches !== null && !switches.safe) yield* switches.setEnabled(id, false)
  })

interface Registry {
  // In load order: the built-in plugins first.
  readonly files: Map<string, string>
  readonly permissions: Map<string, Permissions>
  readonly protectedMethods: Map<string, UiManifest["protectedMethods"]>
  readonly groups: Map<string, PluginGroup>
  readonly idOfFolder: Map<string, string>
  readonly disabled: Set<string>
  // The plugins in quarantine, each with the stamp of its latest change or block: a timer that finds another stamp is stale.
  readonly quarantine: Map<string, number>
  // When each built-in plugin last blocked or stopped its worker, in epoch milliseconds.
  readonly lastBlocks: Map<string, number>
  // Puts a plugin in quarantine, or starts its time over; true when it was not in quarantine.
  readonly enterQuarantine: (id: string) => Effect.Effect<boolean>
  readonly leaveQuarantine: (id: string) => Effect.Effect<void>
}

interface Change {
  // The plugin whose running half goes, with no replacement under that id.
  readonly drop: string | null
  readonly start: string | null
  readonly erase?: string
}

const builtinHalf = (
  builtin: BuiltinPlugin | undefined,
  bundlePath: (name: string) => string,
  disabled: ReadonlySet<string>,
  registry: Registry,
  key: string,
): Compiled => {
  if (builtin?.server == null) return { kind: "none" }
  const reading = readManifest(builtin.manifest)
  if (reading.kind === "invalid" || disabled.has(reading.manifest.id)) return { kind: "none" }
  const { id, permissions, protectedMethods } = reading.manifest
  // A plugin with this id from a folder replaces the built-in one.
  const heldByFolder = [...registry.idOfFolder].some(([name, held]) => held === id && name !== key)
  return heldByFolder
    ? { kind: "none" }
    : { kind: "compiled", id, file: bundlePath(builtin.server), permissions, protectedMethods }
}

const resolve = (registry: Registry, { folder: folderName, force }: ReloadRequest) =>
  Effect.gen(function* () {
    const disabled = yield* disabledPlugins
    const folder = (yield* pluginFolders).find((f) => f.name === folderName)
    const known = registry.idOfFolder.get(folderName) ?? null
    const builtinId = builtinKeyId(folderName)
    const builtins = yield* BuiltinPlugins
    const compiled: Compiled =
      folder !== undefined
        ? yield* compileHalf(folder, disabled)
        : builtinId !== null && builtins !== null
          ? builtinHalf(
              builtins.plugins.find((plugin) => {
                const reading = readManifest(plugin.manifest)
                return reading.kind === "valid" && reading.manifest.id === builtinId
              }),
              builtins.bundlePath,
              disabled,
              registry,
              folderName,
            )
          : { kind: "none" }
    if (compiled.kind === "failed") {
      // The version that runs keeps running.
      yield* reportPluginFailure(compiled.id, compiled.reason)
      return { drop: null, start: null } satisfies Change
    }
    if (compiled.kind === "none") {
      if (known === null) return { drop: null, start: null } satisfies Change
      yield* registry.leaveQuarantine(known)
      registry.files.delete(known)
      registry.groups.delete(known)
      registry.idOfFolder.delete(folderName)
      // A project plugin's folder also vanishes on a branch switch, and its id may live in another checkout.
      const removed = folder === undefined && builtinId === null && !folderName.includes("/")
      const held = [...registry.idOfFolder.values()].includes(known)
      return {
        drop: known,
        start: null,
        ...(removed && !held ? { erase: known } : {}),
      } satisfies Change
    }
    // A save that left the compiled file as it was swaps nothing, but it still puts the plugin in quarantine.
    if (!force && registry.files.get(compiled.id) === compiled.file) {
      const failed = (yield* (yield* ServerHalves).get(compiled.id)) === "failed"
      if (folder === undefined || registry.disabled.has(compiled.id) || failed) {
        return { drop: null, start: null } satisfies Change
      }
      const entered = yield* registry.enterQuarantine(compiled.id)
      if (!entered) return { drop: null, start: null } satisfies Change
      return { drop: null, start: compiled.id } satisfies Change
    }
    registry.idOfFolder.set(folderName, compiled.id)
    registry.files.set(compiled.id, compiled.file)
    registry.permissions.set(compiled.id, compiled.permissions)
    registry.protectedMethods.set(compiled.id, compiled.protectedMethods)
    if (folder === undefined) {
      registry.groups.set(compiled.id, "builtin")
    } else {
      yield* registry.enterQuarantine(compiled.id)
    }
    registry.disabled.delete(compiled.id)
    // A folder that now holds another id leaves the old one nothing to run, nor a timer to bring it back.
    if (known !== null && known !== compiled.id) {
      yield* registry.leaveQuarantine(known)
      registry.files.delete(known)
      registry.groups.delete(known)
    }
    return {
      drop: known !== null && known !== compiled.id ? known : null,
      start: compiled.id,
    } satisfies Change
  })

const millis = (input: Duration.Input) => Duration.toMillis(Duration.fromInputUnsafe(input))

const disableBlamed = (registry: Registry, id: string, reason: string) =>
  Effect.gen(function* () {
    yield* registry.leaveQuarantine(id)
    registry.lastBlocks.delete(id)
    registry.disabled.add(id)
    yield* keepDisabled(id)
    // The reason is logged before the state changes, so whoever sees "disabled" can read why.
    yield* reportPluginFailure(id, reason)
    yield* (yield* ServerHalves).set(id, "disabled")
  })

// Returns the plugin moved to quarantine instead of disabled, if any.
const blame = (registry: Registry, down: GroupDown, timings: PluginHostTimings) =>
  Effect.gen(function* () {
    const what =
      down.cause === "blocked"
        ? `its server half blocked its plugin worker: ${down.reason}`
        : `its server half made its plugin worker stop (${down.reason})`
    if (down.culprit === null) {
      yield* Effect.logWarning(
        `the ${down.group} plugin worker stopped with no plugin to blame: ${what}`,
      )
      return null
    }
    const { id, activity } = down.culprit
    const cause = `${what}, in code started by ${activity}`
    const verb = down.cause === "blocked" ? "blocking" : "stopping"
    if (down.group === "shared") {
      yield* registry.enterQuarantine(id)
      yield* reportPluginFailure(
        id,
        `Moved to quarantine, a plugin worker of its own, for ${verb} the shared plugin worker: ${cause}.`,
      )
      return id
    }
    if (down.group === "builtin") {
      const now = yield* Clock.currentTimeMillis
      const last = registry.lastBlocks.get(id)
      registry.lastBlocks.set(id, now)
      if (last === undefined || now - last > millis(timings.secondBlockWithin)) {
        yield* reportPluginFailure(
          id,
          `Not disabled for ${verb} its plugin worker once, but it will be if it does so again within ${seconds(timings.secondBlockWithin) / 60} min: ${cause}.`,
        )
        return null
      }
    }
    yield* disableBlamed(registry, id, `Disabled for ${verb} its plugin worker: ${cause}.`)
    return null
  })

const supervise = (registry: Registry, inbox: Queue.Queue<Work>, timings: PluginHostTimings) =>
  Effect.gen(function* () {
    const states = yield* ServerHalves
    const reloads = yield* PluginReloads
    const launcher = yield* PluginHost
    if (launcher === null) return yield* Effect.never
    const routed = yield* routePluginHost(launcher)
    const inFlight = new Map<PluginGroup, number>()
    const tracking = <A, E, R>(group: PluginGroup | undefined, work: Effect.Effect<A, E, R>) =>
      group === undefined
        ? work
        : Effect.acquireUseRelease(
            Effect.sync(() => inFlight.set(group, (inFlight.get(group) ?? 0) + 1)),
            () => work,
            () => Effect.sync(() => inFlight.set(group, (inFlight.get(group) ?? 1) - 1)),
          )
    const host: typeof routed = {
      ...routed,
      activate: (plugin) => tracking(plugin.group, routed.activate(plugin)),
      dispatch: (dispatch) => tracking(registry.groups.get(dispatch.id), routed.dispatch(dispatch)),
    }
    yield* Effect.forkScoped(
      host.logs.pipe(Stream.runForEach(({ id, line }) => reportPluginFailure(id, line))),
    )
    const served = yield* serveHost(host, {
      order: () => [...registry.files.keys()],
      permissions: (id) => registry.permissions.get(id) ?? NO_PERMISSIONS,
      protection: (id, name) => {
        const methods = registry.protectedMethods.get(id) ?? {}
        return Object.hasOwn(methods, name) ? methods[name]! : null
      },
      callLimit: timings.callLimit,
    })
    const startedAt = yield* Clock.currentTimeMillis
    interface GroupState {
      // Done from the moment the worker is known blocked or stopped until it is replaced.
      down: Deferred.Deferred<void>
      // Between a worker's end and the start of its replacement.
      resting: boolean
      reloads: number
      delay: number
      startedAt: number
      beating: boolean
      // Stuck in a synchronous native call: no worker replaces it until the server restarts.
      abandoned: boolean
    }
    const groups = new Map<PluginGroup, GroupState>()
    const stateOf = (group: PluginGroup) => {
      let state = groups.get(group)
      if (state === undefined) {
        state = {
          down: Deferred.makeUnsafe<void>(),
          resting: false,
          reloads: 0,
          delay: millis(timings.restartDelay),
          startedAt,
          beating: false,
          abandoned: false,
        }
        groups.set(group, state)
      }
      return state
    }
    const groupsInUse = () => new Set<PluginGroup>([...PLUGIN_GROUPS, ...registry.groups.values()])
    const runs = (group: PluginGroup) => {
      const state = stateOf(group)
      return !state.abandoned && !state.resting && !Deferred.isDoneUnsafe(state.down)
    }
    const membersOf = (group: PluginGroup) =>
      [...registry.files.keys()].filter((id) => registry.groups.get(id) === group)
    const hasLoaded = (group: PluginGroup) =>
      membersOf(group).some((id) => !registry.disabled.has(id))
    // The plugins to activate, taken in load order once their group runs.
    const waiting = new Set<string>()

    const reportDown = (down: GroupDown) =>
      Effect.suspend(() => {
        if (!groups.has(down.group) || !runs(down.group)) return Effect.void
        return Deferred.succeed(stateOf(down.group).down, undefined).pipe(
          Effect.andThen(Queue.offer(inbox, { kind: "down", down })),
        )
      })
    const heartbeat = (group: PluginGroup) =>
      Effect.gen(function* () {
        const own = stateOf(group)
        const idleTicks = Math.max(
          1,
          Math.round(
            millis(timings.heartbeatIdleEvery ?? timings.heartbeatEvery) /
              millis(timings.heartbeatEvery),
          ),
        )
        let idleSince = 0
        while (groups.get(group) === own) {
          yield* Effect.sleep(timings.heartbeatEvery)
          if (groups.get(group) !== own || !runs(group) || !hasLoaded(group)) continue
          // A call that starts during an idle stretch is pinged on the next tick.
          idleSince += 1
          if ((inFlight.get(group) ?? 0) === 0 && idleSince < idleTicks) continue
          idleSince = 0
          const pinged = stateOf(group).down
          const answered = yield* host
            .ping(group)
            .pipe(Effect.timeoutOption(timings.heartbeatTimeout))
          // A worker replaced during the ping leaves the ping to its old worker unanswered.
          if (answered._tag === "Some" || stateOf(group).down !== pinged) continue
          // A host too stuck to answer this one has no plugin to blame.
          const culprit = yield* host.culprit(group).pipe(
            Effect.timeoutOption(timings.heartbeatEvery),
            Effect.map((found) => (found._tag === "Some" ? found.value : null)),
          )
          yield* reportDown({
            group,
            cause: "blocked",
            reason: `no answer to the heartbeat for ${seconds(timings.heartbeatTimeout)} s`,
            culprit,
          })
        }
      })
    const beat = (group: PluginGroup) =>
      Effect.suspend(() => {
        const state = stateOf(group)
        if (state.beating) return Effect.void
        state.beating = true
        return Effect.forkScoped(heartbeat(group)).pipe(Effect.asVoid)
      })
    for (const group of PLUGIN_GROUPS) yield* beat(group)
    yield* Effect.forkScoped(
      host.stopped.pipe(
        Stream.runForEach(({ group, culprit, reason }) =>
          reportDown({ group, cause: "stopped", reason, culprit }),
        ),
      ),
    )

    const activate = (id: string) =>
      Effect.gen(function* () {
        const file = registry.files.get(id)
        const group = registry.groups.get(id)
        if (file === undefined || group === undefined || registry.disabled.has(id)) return
        if (!runs(group)) return void waiting.add(id)
        yield* beat(group)
        // Outside the activate limit: a slow host start is no fault of the plugin.
        if (!(yield* host.prepare(group))) return void waiting.add(id)
        const dataDir = (yield* UserPlugins)?.dataFolder(id) ?? null
        const outcome = yield* host.activate({ id, file, group, dataDir }).pipe(
          Effect.as(null),
          Effect.catchTag("PluginActivateFailed", ({ reason }) => Effect.succeed(reason)),
          Effect.timeoutOption(timings.activateLimit),
          Effect.raceFirst(Effect.as(Deferred.await(stateOf(group).down), "down" as const)),
        )
        // Activated again with its group, unless it is the one blamed.
        if (outcome === "down") return void waiting.add(id)
        if (outcome._tag === "Some" && outcome.value === null) {
          yield* states.set(id, "active")
          return
        }
        yield* reportPluginFailure(
          id,
          outcome._tag === "Some"
            ? `Its server half failed to activate: ${outcome.value}`
            : `Disabled for not finishing activating: it did not finish activating within ${seconds(timings.activateLimit)} s`,
        )
        yield* states.set(id, "failed")
        if (outcome._tag === "Some") return
        // Still pending in the host: stop it, and keep it off until the user enables it.
        yield* host.deactivate(id).pipe(Effect.timeoutOption(timings.activateLimit))
        yield* served.forget(id)
        registry.disabled.add(id)
        yield* registry.leaveQuarantine(id)
        yield* keepDisabled(id)
      })

    // A plugin outside the built-in group that may still run: the host process stays for it.
    const needsProcess = Effect.gen(function* () {
      for (const [id, group] of registry.groups) {
        if (group === "builtin" || registry.disabled.has(id) || !registry.files.has(id)) continue
        if ((yield* states.get(id)) !== "failed") return true
      }
      return false
    })

    const queueMembers = (group: PluginGroup) =>
      Effect.gen(function* () {
        for (const id of membersOf(group)) {
          // A half that failed to activate stays failed until its files change or the server restarts.
          if (!registry.disabled.has(id) && (yield* states.get(id)) !== "failed") waiting.add(id)
        }
      })

    const abandon = (group: PluginGroup, culprit: string | null) =>
      Effect.gen(function* () {
        stateOf(group).abandoned = true
        const held = culprit === null ? "" : `, held by ${culprit}`
        yield* Effect.logError(
          `the ${group} plugin worker did not stop within ${seconds(timings.stopLimit)} s${held}: its server halves stay off until ivin restarts`,
        )
        // A retry needs a new worker: left enabled, it could take every built-in server half down at each launch.
        if (culprit !== null && !registry.disabled.has(culprit)) {
          yield* disableBlamed(
            registry,
            culprit,
            `Disabled for blocking its plugin worker: the worker did not stop within ${seconds(timings.stopLimit)} s.`,
          )
        }
        for (const id of membersOf(group)) {
          waiting.delete(id)
          yield* served.forget(id)
          if (registry.disabled.has(id)) continue
          yield* reportPluginFailure(
            id,
            `Its server half is off until ivin restarts: the ${group} plugin worker did not stop within ${seconds(timings.stopLimit)} s${held}.`,
          )
          yield* states.set(id, "failed")
        }
      })

    // Ends the group's worker, or abandons it, when it does not stop in time.
    const stopGroup = (group: PluginGroup, culprit: string | null) =>
      Effect.gen(function* () {
        const stopped = yield* host
          .restartGroup(group)
          .pipe(Effect.timeoutOption(timings.stopLimit))
        if (stopped._tag === "Some") return true
        if (group === "builtin") {
          yield* abandon(group, culprit)
          return false
        }
        yield* Effect.logWarning(
          `the plugin host process is killed: its ${group} worker did not stop within ${seconds(timings.stopLimit)} s`,
        )
        yield* host.kill(group, `the plugin host process was killed for its ${group} worker`)
        return true
      })

    const replace = (group: PluginGroup, down: GroupDown | null) =>
      Effect.gen(function* () {
        const state = stateOf(group)
        const members = membersOf(group)
        const moved = down === null ? null : yield* blame(registry, down, timings)
        if (moved !== null) waiting.add(moved)
        if (!(yield* stopGroup(group, down?.culprit?.id ?? null))) return
        for (const id of new Set([...members, ...membersOf(group)])) yield* served.forget(id)
        if (moved !== null) yield* served.forget(moved)
        if (isQuarantine(group) && down?.culprit != null) {
          groups.delete(group)
          return
        }
        state.down = yield* Deferred.make<void>()
        state.reloads = 0
        if (down === null) {
          yield* queueMembers(group)
          return
        }
        const now = yield* Clock.currentTimeMillis
        if (now - state.startedAt >= millis(timings.stableAfter)) {
          state.delay = millis(timings.restartDelay)
        }
        state.resting = true
        yield* Effect.forkScoped(
          Effect.sleep(state.delay).pipe(
            Effect.andThen(Queue.offer(inbox, { kind: "rested", group })),
          ),
        )
        state.delay =
          down.culprit === null
            ? Math.min(state.delay * 2, millis(timings.maxRestartDelay))
            : millis(timings.restartDelay)
      })

    const reload = (request: ReloadRequest) =>
      Effect.gen(function* () {
        const change: Change = yield* resolve(registry, request)
        if (change.drop !== null) {
          waiting.delete(change.drop)
          yield* host.deactivate(change.drop)
          yield* served.forget(change.drop)
          if (change.erase !== undefined) {
            const plugins = yield* UserPlugins
            if (plugins !== null) yield* plugins.removeData(change.erase)
          }
          yield* states.set(change.drop, "none")
        }
        if (change.start !== null) {
          const group = registry.groups.get(change.start)!
          if (runs(group)) stateOf(group).reloads++
          yield* host.deactivate(change.start)
          yield* served.forget(change.start)
          yield* activate(change.start)
        }
        yield* reloads.complete(request.folder)
        // The descriptions of protected methods are those of the version that runs from now on.
        yield* (yield* ProjectPluginUpdates).publish
        for (const group of groups.keys()) {
          if (isQuarantine(group) && membersOf(group).length === 0) yield* closeGroup(group)
        }
      })

    const closeGroup = (group: PluginGroup) =>
      Effect.gen(function* () {
        groups.delete(group)
        yield* stopGroup(group, null)
      })

    const quarantineOver = (id: string, stamp: number) =>
      Effect.gen(function* () {
        const group = registry.groups.get(id)
        if (registry.quarantine.get(id) !== stamp || group === undefined) return
        yield* registry.leaveQuarantine(id)
        registry.groups.set(id, "shared")
        yield* host.deactivate(id)
        yield* served.forget(id)
        if (!registry.disabled.has(id) && (yield* states.get(id)) !== "failed") waiting.add(id)
        if (membersOf(group).length === 0) yield* closeGroup(group)
      })

    const supervision = Effect.gen(function* () {
      for (const group of groupsInUse()) yield* queueMembers(group)
      while (true) {
        const next = [...registry.files.keys()].find(
          (id) => waiting.has(id) && runs(registry.groups.get(id)!),
        )
        if (next !== undefined) {
          waiting.delete(next)
          yield* activate(next)
          continue
        }
        const worn = [...groups.keys()].find(
          (group) => runs(group) && stateOf(group).reloads >= timings.maxReloads,
        )
        if (worn !== undefined && (yield* Queue.size(inbox)) === 0) {
          yield* replace(worn, null)
          continue
        }
        if (!(yield* needsProcess)) yield* host.stopProcess
        const work = yield* Queue.take(inbox)
        if (work.kind === "reload") {
          yield* reload(work.request)
        } else if (work.kind === "quarantine-over") {
          yield* quarantineOver(work.id, work.stamp)
        } else if (!groups.has(work.kind === "down" ? work.down.group : work.group)) {
          continue
        } else if (work.kind === "down") {
          yield* replace(work.down.group, work.down)
        } else {
          const state = stateOf(work.group)
          state.resting = false
          state.startedAt = yield* Clock.currentTimeMillis
          yield* queueMembers(work.group)
        }
      }
    })
    return yield* supervision
  })

export const runPluginHost = (timings: PluginHostTimings = defaultPluginHostTimings) =>
  Effect.gen(function* () {
    if ((yield* PluginHost) === null) return
    const plugins = yield* UserPlugins
    const builtins = yield* BuiltinPlugins
    if (plugins === null && builtins === null) return
    const states = yield* ServerHalves
    const reloads = yield* PluginReloads
    // Held across host launches, so a request made while the host restarts is served by the next one.
    const inbox = yield* Queue.unbounded<Work>()
    const hostScope = yield* Effect.scope
    const quarantine = new Map<string, number>()
    let lastStamp = 0
    const registry: Registry = {
      files: new Map(),
      permissions: new Map(),
      protectedMethods: new Map(),
      groups: new Map(),
      idOfFolder: new Map(),
      disabled: new Set(),
      quarantine,
      lastBlocks: new Map(),
      enterQuarantine: (id) =>
        Effect.gen(function* () {
          const entered = !quarantine.has(id)
          lastStamp += 1
          const stamp = lastStamp
          quarantine.set(id, stamp)
          registry.groups.set(id, quarantineGroup(id))
          yield* states.setQuarantined(id, true)
          // Forked in this scope, so a restart of the plugin host does not cancel it.
          yield* Effect.forkIn(
            Effect.sleep(timings.quarantineFor).pipe(
              Effect.andThen(Queue.offer(inbox, { kind: "quarantine-over", id, stamp })),
            ),
            hostScope,
          )
          return entered
        }),
      leaveQuarantine: (id) =>
        Effect.suspend(() => {
          quarantine.delete(id)
          return states.setQuarantined(id, false)
        }),
    }
    const requests = yield* reloads.subscribe
    yield* Effect.forkScoped(
      requests.pipe(
        Stream.runForEach((request) => Queue.offer(inbox, { kind: "reload", request })),
      ),
    )
    const disabled = yield* disabledPlugins
    const userFolders = plugins === null ? [] : yield* pluginFolders
    const userIds = new Set(
      userFolders.flatMap((folder) => {
        const reading = readManifest(folder.manifest)
        return reading.kind === "valid" ? [reading.manifest.id] : []
      }),
    )
    // Loaded first, and replaced as a whole by a user plugin with the same id.
    for (const builtin of builtins?.plugins ?? []) {
      const reading = readManifest(builtin.manifest)
      if (reading.kind === "invalid" || builtin.server === null) continue
      if (userIds.has(reading.manifest.id) || disabled.has(reading.manifest.id)) continue
      registry.files.set(reading.manifest.id, builtins!.bundlePath(builtin.server))
      registry.permissions.set(reading.manifest.id, reading.manifest.permissions)
      registry.protectedMethods.set(reading.manifest.id, reading.manifest.protectedMethods)
      registry.groups.set(reading.manifest.id, "builtin")
      registry.idOfFolder.set(builtinKey(reading.manifest.id), reading.manifest.id)
    }
    const seen = new Set<string>()
    for (const folder of userFolders) {
      const reading = readManifest(folder.manifest)
      // plugin.list reports a duplicate id for the UI half.
      if (reading.kind === "valid") {
        if (seen.has(reading.manifest.id)) continue
        seen.add(reading.manifest.id)
      }
      const compiled = yield* compileHalf(folder, disabled)
      if (compiled.kind === "compiled") {
        registry.files.set(compiled.id, compiled.file)
        registry.permissions.set(compiled.id, compiled.permissions)
        registry.protectedMethods.set(compiled.id, compiled.protectedMethods)
        registry.groups.set(compiled.id, "shared")
        registry.idOfFolder.set(folder.name, compiled.id)
      } else if (compiled.kind === "failed") {
        registry.idOfFolder.set(folder.name, compiled.id)
        yield* reportPluginFailure(compiled.id, compiled.reason)
        yield* states.set(compiled.id, "failed")
      }
    }
    yield* Effect.scoped(supervise(registry, inbox, timings))
  })
