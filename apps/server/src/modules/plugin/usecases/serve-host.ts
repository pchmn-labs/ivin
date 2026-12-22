import type { Harness } from "@ivin/contracts/harness"
import { AnnotationTarget } from "@ivin/contracts/annotation"
import { CommandFailed, CommandNotFound, type HostCall } from "@ivin/contracts/plugin"
import { WorkingFolderChoice } from "@ivin/contracts/session"
import { ApprovalChoice } from "@ivin/contracts/transcript"
import type { WebPageDriverRequest } from "@ivin/contracts/web-page"
import { Cause, Duration, Effect, Option, Queue, Schema, Stream } from "effect"
import { apiValues } from "../rules/api-values.ts"
import { filterValueOf, readEventFilter } from "../rules/event-filter.ts"
import { settingChanges } from "../rules/plugin-setting-changes.ts"
import { PluginFetchRequest } from "@ivin/contracts/plugin-fetch"
import type { Permissions, PluginCall } from "../rules/permissions.ts"
import { checkPluginCall } from "./check-plugin-call.ts"
import { fetchForPlugin } from "./fetch-for-plugin.ts"
import {
  type PluginEvent,
  type SpawnOutcome,
  PluginBridge,
  type WatchedKind,
} from "./plugin-bridge.ts"
import type { RunningPluginHost } from "./plugin-host.ts"
import { LoginShellPath } from "../../../shared/usecases/login-shell-path.ts"
import { PluginCallFailed, PluginServices } from "./plugin-services.ts"
import { PluginStorage } from "./plugin-storage.ts"
import { makeAgentToolCalls } from "./agent-tool-calls.ts"
import { makePollScheduler } from "./poll-scheduler.ts"
import { reportPluginFailure } from "./report-plugin-failure.ts"

const BEFORE_SPAWN_LIMIT = Duration.seconds(2)

const BRIDGE_KINDS = [
  "transcript.event",
  "session.created",
  "session.changed",
  "session.started",
  "session.archived",
  "session.restored",
  "session.deleted",
  "tab.opened",
  "tab.closed",
  "annotation.changed",
  "annotation.removed",
] as const satisfies ReadonlyArray<WatchedKind>

type EventName = WatchedKind | "setting.changed"

const isBridgeKind = (name: string): name is WatchedKind =>
  (BRIDGE_KINDS as ReadonlyArray<string>).includes(name)

const isEventName = (name: string): name is EventName =>
  name === "setting.changed" || isBridgeKind(name)

const objectOf = (event: PluginEvent): object => {
  if (event.kind === "session.deleted") return { sessionId: event.sessionId }
  if (event.kind === "annotation.changed")
    return { annotation: event.annotation, previous: event.previous }
  if (event.kind === "annotation.removed") return { annotation: event.annotation }
  const { kind: _kind, ...object } = event
  return object
}

type Json = Schema.Json
type Args = { readonly [key: string]: Json }

const argsOf = (value: Json): Args =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Args) : {}

const fail = (reason: string) => new PluginCallFailed({ reason })

const stringArg = (args: Args, name: string): Effect.Effect<string, PluginCallFailed> => {
  const value = args[name]
  return typeof value === "string"
    ? Effect.succeed(value)
    : Effect.fail(fail(`${name} must be a string`))
}

const targetArg = (args: Args): Effect.Effect<AnnotationTarget, PluginCallFailed> =>
  Option.match(Schema.decodeUnknownOption(AnnotationTarget)(args["target"]), {
    onNone: () => Effect.fail(fail("target is not an annotation target")),
    onSome: Effect.succeed,
  })

// Answers the plugins' `ctx` calls and tells them what happens, for as long as `host` runs.
export const serveHost = (
  host: RunningPluginHost,
  plugins: {
    // The ids of the running plugins, in load order.
    readonly order: () => ReadonlyArray<string>
    readonly permissions: (id: string) => Permissions
    readonly callLimit: Duration.Input
  },
) =>
  Effect.gen(function* () {
    const bridge = yield* PluginBridge
    const services = yield* PluginServices
    const storage = yield* PluginStorage
    const loginShellPath = yield* LoginShellPath
    // By event then plugin id: the filter values the plugin asked for, null for every event.
    const subscriptions = new Map<EventName, Map<string, Set<string | null>>>()
    const spawnHooks = new Set<string>()
    const commands = new Map<
      string,
      {
        readonly owner: string
        readonly description: string | null
        // The JSON schema of an agent tool's arguments.
        readonly input: Json | undefined
      }
    >()

    const toolCalls = yield* makeAgentToolCalls

    const timeLimitReason = `It took more than ${Duration.toSeconds(Duration.fromInputUnsafe(plugins.callLimit))} s.`

    const dispatch = (
      id: string,
      kind: Parameters<typeof host.dispatch>[0]["kind"],
      payload: Json,
    ) => host.dispatch({ id, kind, payload })

    const dispatchEvent = (id: string, name: EventName, event: Json) =>
      dispatch(id, "event", { name, event })

    const subscribe = (id: string, name: EventName, filter: string | null) => {
      const byPlugin = subscriptions.get(name) ?? new Map<string, Set<string | null>>()
      subscriptions.set(name, byPlugin)
      byPlugin.set(id, (byPlugin.get(id) ?? new Set()).add(filter))
      if (isBridgeKind(name)) bridge.watch(name, true)
    }
    const dropPlugin = (id: string, name: EventName) => {
      const byPlugin = subscriptions.get(name)
      if (byPlugin?.delete(id) === true && byPlugin.size === 0 && isBridgeKind(name))
        bridge.watch(name, false)
    }
    const unsubscribe = (id: string, name: EventName, filter: string | null) => {
      const filters = subscriptions.get(name)?.get(id)
      if (filters?.delete(filter) === true && filters.size === 0) dropPlugin(id, name)
    }
    const hears = (id: string, event: PluginEvent) => {
      const filters = subscriptions.get(event.kind)?.get(id)
      return filters !== undefined && (filters.has(null) || filters.has(filterValueOf(event)))
    }

    const scheduler = yield* makePollScheduler(bridge.windowVisible, (plugin, key) =>
      dispatch(plugin, "poll", { key }).pipe(
        Effect.map((result) => {
          const every = argsOf(result)["every"]
          return typeof every === "number" ? every : null
        }),
        Effect.catchTag("PluginHandlerFailed", ({ reason }) =>
          reportPluginFailure(plugin, `A poll of ${key} failed: ${reason}`).pipe(Effect.as(null)),
        ),
      ),
    )

    const dispatchCommand = (
      owner: string,
      command: string,
      args: Json,
      sessionId: string | null,
      call: string | null = null,
    ) => dispatch(owner, "command", { command, args, sessionId, call })

    const runCommand = (command: string, args: Json, sessionId: string | null) =>
      Effect.gen(function* () {
        const owner = commands.get(command)?.owner
        if (owner === undefined) return yield* new CommandNotFound({ command })
        return yield* dispatchCommand(owner, command, args, sessionId).pipe(
          Effect.timeoutOrElse({
            duration: plugins.callLimit,
            orElse: () => Effect.fail(new CommandFailed({ command, reason: timeLimitReason })),
          }),
          Effect.catchTag("PluginHandlerFailed", ({ reason }) =>
            Effect.fail(new CommandFailed({ command, reason })),
          ),
        )
      })

    const callTool = (command: string, args: Json, sessionId: string | null) =>
      Effect.gen(function* () {
        const tool = commands.get(command)
        if (tool?.input === undefined) return yield* new CommandNotFound({ command })
        return yield* toolCalls.run((call) =>
          dispatchCommand(tool.owner, command, args, sessionId, call).pipe(
            Effect.catchTag("PluginHandlerFailed", ({ reason }) =>
              Effect.fail(new CommandFailed({ command, reason })),
            ),
          ),
        )
      })

    const beforeSpawn = (sessionId: string, harness: Harness) =>
      Effect.gen(function* () {
        let env: Record<string, string> = {}
        const warnings: string[] = []
        for (const id of plugins.order().filter((plugin) => spawnHooks.has(plugin))) {
          const answer = yield* dispatch(id, "beforeSpawn", { sessionId, harness }).pipe(
            Effect.timeoutOption(BEFORE_SPAWN_LIMIT),
            Effect.map(
              Option.match({
                onNone: () => ({
                  warning: `${id}: its beforeSpawn hook took over 2 s and was skipped.`,
                }),
                onSome: (patch) => ({ patch }),
              }),
            ),
            Effect.catchTag("PluginHandlerFailed", ({ reason }) =>
              Effect.succeed({
                warning: `${id}: its beforeSpawn hook failed and was skipped: ${reason}`,
              }),
            ),
          )
          if ("warning" in answer) {
            warnings.push(answer.warning)
            yield* reportPluginFailure(id, answer.warning)
            continue
          }
          const added = argsOf(argsOf(answer.patch)["env"] ?? null)
          env = {
            ...env,
            ...Object.fromEntries(
              Object.entries(added).filter(
                (entry): entry is [string, string] => typeof entry[1] === "string",
              ),
            ),
          }
        }
        return { env, warnings } satisfies SpawnOutcome
      })

    const listCommands = Effect.sync(() =>
      [...commands]
        .map(([command, { owner, description, input }]) => ({
          command,
          plugin: owner,
          description,
          ...(input === undefined ? {} : { input }),
        }))
        .toSorted((a, b) => a.command.localeCompare(b.command)),
    )

    bridge.connect({ beforeSpawn, runCommand, callTool, listCommands })
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        bridge.connect(null)
        for (const kind of BRIDGE_KINDS) bridge.watch(kind, false)
      }),
    )

    const handle = (
      call: HostCall,
    ): Effect.Effect<Json, PluginCallFailed | CommandNotFound | CommandFailed> => {
      const { id, method } = call
      const args = argsOf(call.args)
      switch (method) {
        case "beforeSpawn.subscribe":
          return Effect.sync(() => {
            spawnHooks.add(id)
            return null
          })
        case "events.subscribe":
        case "events.unsubscribe":
          return Effect.gen(function* () {
            const name = yield* stringArg(args, "name")
            if (!isEventName(name)) return yield* fail(`ivin has no event named ${name}.`)
            const filter = readEventFilter(name, args)
            if ("refusal" in filter) return yield* fail(filter.refusal)
            const change = method === "events.subscribe" ? subscribe : unsubscribe
            change(id, name, filter.value)
            return null
          }).pipe(
            // `events.on` returns no promise, so the plugin's code never sees the refusal.
            Effect.tapError(({ reason }) =>
              method === "events.subscribe" ? reportPluginFailure(id, reason) : Effect.void,
            ),
          )
        case "annotations.add":
          return Effect.gen(function* () {
            const target = yield* targetArg(args)
            const kind = yield* stringArg(args, "kind")
            return (yield* services.addAnnotation(id, target, kind, args["data"] ?? null)) as Json
          })
        case "annotations.remove":
          return stringArg(args, "id").pipe(
            Effect.flatMap((annotation) => services.removeAnnotation(id, annotation)),
            Effect.as(null),
          )
        case "annotations.list":
          return Effect.gen(function* () {
            const target = yield* targetArg(args)
            const kind = typeof args["kind"] === "string" ? args["kind"] : null
            return (yield* services.listAnnotations(id, target, kind)) as Json
          })
        case "annotations.listAll":
          return Effect.gen(function* () {
            const target = yield* targetArg(args)
            const kind = typeof args["kind"] === "string" ? args["kind"] : null
            return (yield* services.listAllAnnotations(target, kind)) as Json
          })
        case "sessions.list":
          return services.listSessions.pipe(Effect.map((all) => all as Json))
        case "sessions.get":
          return stringArg(args, "sessionId").pipe(
            Effect.flatMap((sessionId) => services.getSession(sessionId)),
            Effect.map((session) =>
              session === null ? { missing: true } : { value: session as Json },
            ),
          )
        case "sessions.send":
          return Effect.gen(function* () {
            yield* checkPluginCall(id, plugins.permissions(id), { member: "sessions.send" })
            const sessionId = yield* stringArg(args, "sessionId")
            const text = yield* stringArg(args, "text")
            return (yield* services.sendMessage(sessionId, text, {
              _tag: "plugin",
              pluginId: id,
            })) as Json
          })
        case "sessions.create":
          return Effect.gen(function* () {
            yield* checkPluginCall(id, plugins.permissions(id), { member: "sessions.create" })
            const projectPath = yield* stringArg(args, "projectPath")
            const text = args["text"]
            const workingFolder = args["workingFolder"]
            if (text !== null && typeof text !== "string")
              return yield* Effect.fail(fail("text must be a string"))
            const decoded =
              workingFolder === undefined
                ? undefined
                : Option.getOrUndefined(
                    Schema.decodeUnknownOption(WorkingFolderChoice)(workingFolder),
                  )
            if (workingFolder !== undefined && decoded === undefined)
              return yield* Effect.fail(fail("workingFolder is not a working folder choice"))
            return (yield* services.createSession({
              projectPath,
              text,
              workingFolder: decoded,
              sender: { _tag: "plugin", pluginId: id },
            })) as Json
          })
        case "transcript.getEvent":
          return stringArg(args, "eventId").pipe(
            Effect.flatMap((eventId) => services.getTranscriptEvent(eventId)),
            Effect.map((event) => (event === null ? { missing: true } : { value: event as Json })),
          )
        case "storage.get":
          return stringArg(args, "key").pipe(
            Effect.flatMap((key) => storage.get(id, key)),
            // Undefined has no JSON form: the host reads it back as missing.
            Effect.map((value) => (value === undefined ? { missing: true } : { value })),
          )
        case "storage.set":
          return stringArg(args, "key").pipe(
            Effect.flatMap((key) => storage.set(id, key, args["value"] ?? null)),
            Effect.as(null),
          )
        case "settings.get":
          return stringArg(args, "key").pipe(
            Effect.flatMap((key) =>
              services.pluginSettings.pipe(
                Effect.map((all) => all.find((s) => s.pluginId === id && s.key === key)),
                Effect.map((setting) =>
                  setting === undefined ? { missing: true } : { value: setting.value },
                ),
              ),
            ),
          )
        case "settings.set":
          return stringArg(args, "key").pipe(
            Effect.flatMap((key) => services.setPluginSetting(id, key, args["value"] ?? null)),
            Effect.as(null),
          )
        case "views.open":
          return Effect.gen(function* () {
            const sessionId = yield* stringArg(args, "sessionId")
            const view = yield* stringArg(args, "view")
            const params = argsOf(args["params"] ?? null)
            yield* services.openSubView(sessionId, { view, params })
            return null
          })
        case "webPages.drive":
          return services
            .driveWebPage(args as unknown as WebPageDriverRequest)
            .pipe(Effect.map((result) => (result === undefined ? null : (result as Json))))
        case "commands.register":
          return stringArg(args, "command").pipe(
            Effect.map((command) => {
              const description = args["description"]
              const input = args["input"]
              commands.set(command, {
                owner: id,
                description: typeof description === "string" ? description : null,
                input:
                  typeof input === "object" && input !== null && !Array.isArray(input)
                    ? input
                    : undefined,
              })
              return null
            }),
          )
        case "commands.unregister":
          return stringArg(args, "command").pipe(
            Effect.map((command) => {
              if (commands.get(command)?.owner === id) commands.delete(command)
              return null
            }),
          )
        case "commands.run":
          return stringArg(args, "command").pipe(
            Effect.flatMap((command) => runCommand(command, args["args"] ?? null, null)),
          )
        case "approvals.request":
          return Effect.gen(function* () {
            const sessionId = yield* stringArg(args, "sessionId")
            const title = yield* stringArg(args, "title")
            const detail = args["detail"]
            const choices = yield* Option.match(
              Schema.decodeUnknownOption(Schema.NonEmptyArray(ApprovalChoice))(args["choices"]),
              {
                onNone: () =>
                  Effect.fail(fail("choices must be a non-empty list of { id, label, deny? }")),
                onSome: Effect.succeed,
              },
            )
            if (new Set(choices.map((choice) => choice.id)).size < choices.length)
              return yield* fail("each choice needs an id of its own")
            const choice = yield* toolCalls.untilCancelled(
              args["call"],
              services.askApproval(sessionId, {
                plugin: id,
                title,
                detail: typeof detail === "string" ? detail : null,
                choices,
              }),
            )
            return { choice }
          })
        case "poll.register": {
          const every = args["every"]
          return stringArg(args, "key").pipe(
            Effect.flatMap((key) =>
              typeof every === "number" && every > 0
                ? scheduler.register(id, key, every)
                : Effect.fail(fail("every must be a positive number of milliseconds")),
            ),
            Effect.as(null),
          )
        }
        case "poll.unregister":
          return stringArg(args, "key").pipe(
            Effect.flatMap((key) => scheduler.stop(id, key)),
            Effect.as(null),
          )
        case "permission.check": {
          const call = args["call"] as unknown as PluginCall
          const checked = checkPluginCall(id, plugins.permissions(id), call)
          if (call?.member !== "exec") return checked.pipe(Effect.as(null))
          // A worker of the server may have started before the read: it takes the PATH agents get.
          return checked.pipe(
            Effect.andThen(loginShellPath.ready),
            Effect.map(() => ({ path: process.env["PATH"] ?? null })),
          )
        }
        case "fetch":
          return Option.match(Schema.decodeUnknownOption(PluginFetchRequest)(args["request"]), {
            onNone: () => Effect.fail(fail("request is not a fetch request")),
            onSome: (request) =>
              fetchForPlugin(id, plugins.permissions(id), request) as Effect.Effect<
                Json,
                PluginCallFailed
              >,
          })
        default:
          return Effect.fail(fail(`ctx has no call named ${method}`))
      }
    }

    yield* host.calls.pipe(
      Stream.runForEach((call) =>
        handle(call).pipe(
          Effect.matchEffect({
            onSuccess: (value) => host.reply({ callId: call.callId, failure: null, value }),
            onFailure: (error) =>
              host.reply({
                callId: call.callId,
                failure:
                  "reason" in error
                    ? error.reason
                    : error._tag === "CommandNotFound"
                      ? `No command named ${error.command}.`
                      : String(error),
                value: null,
              }),
          }),
          Effect.forkScoped,
        ),
      ),
      Effect.forkScoped,
    )

    yield* Queue.take(bridge.events).pipe(
      Effect.flatMap((event) =>
        Effect.forEach(
          plugins.order(),
          (id) =>
            // Read at its turn: it may have unsubscribed while an earlier plugin handled the event.
            Effect.suspend(() =>
              hears(id, event)
                ? dispatchEvent(id, event.kind, apiValues(objectOf(event)) as Json)
                : Effect.succeed(null),
            ).pipe(
              Effect.catchTag("PluginHandlerFailed", ({ reason }) =>
                reportPluginFailure(id, reason),
              ),
              // Any other failure would end this loop, and no plugin would hear of an event again.
              Effect.catchCause((cause) =>
                reportPluginFailure(
                  id,
                  `A ${event.kind} event could not reach it: ${Cause.pretty(cause)}`,
                ),
              ),
            ),
          { discard: true },
        ),
      ),
      Effect.forever,
      Effect.forkScoped,
    )

    let before: Parameters<typeof settingChanges>[0] | null = null
    yield* services.pluginSettingChanges.pipe(
      Stream.runForEach((current) =>
        Effect.gen(function* () {
          const previous = before
          before = current
          if (previous === null) return
          for (const change of settingChanges(previous, current)) {
            if (!subscriptions.get("setting.changed")?.has(change.pluginId)) continue
            yield* dispatchEvent(change.pluginId, "setting.changed", {
              key: change.key,
              value: change.value,
            }).pipe(
              Effect.catchTag("PluginHandlerFailed", ({ reason }) =>
                reportPluginFailure(change.pluginId, reason),
              ),
            )
          }
        }),
      ),
      Effect.forkScoped,
    )

    return {
      // What a plugin registered goes with its deactivation: its handlers die in the host.
      forget: (id: string) =>
        Effect.suspend(() => {
          for (const name of subscriptions.keys()) dropPlugin(id, name)
          spawnHooks.delete(id)
          for (const [command, { owner }] of commands) if (owner === id) commands.delete(command)
          return scheduler.stopPlugin(id)
        }),
    }
  })
