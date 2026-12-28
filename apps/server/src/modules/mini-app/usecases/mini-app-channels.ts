import type {
  MiniAppAccent,
  MiniAppCommand,
  MiniAppCommandEntry,
  MiniAppPermission,
  MiniAppTheme,
  MiniAppWindowRequest,
} from "@ivin/contracts/mini-app"
import { AnnotationTarget } from "@ivin/contracts/annotation"
import { CallFailed, callNotFound, type PluginMethod } from "@ivin/contracts/plugin"
import { type Session, WorkingFolderChoice } from "@ivin/contracts/session"
import { ApprovalChoice } from "@ivin/contracts/transcript"
import {
  Context,
  Data,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  PubSub,
  Schema,
  Scope,
  Semaphore,
  Stream,
} from "effect"
import { apiValues } from "../../plugin/rules/api-values.ts"
import { readEventPage } from "../../plugin/rules/event-page.ts"
import { filterValueOf, readEventFilter } from "../../plugin/rules/event-filter.ts"
import {
  type PluginEvent,
  PluginBridge,
  type WatchedKind,
} from "../../plugin/usecases/plugin-bridge.ts"
import { makeAgentToolCalls } from "../../plugin/usecases/agent-tool-calls.ts"
import type { PluginServices } from "../../plugin/usecases/plugin-services.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { TabStore } from "../../tab/usecases/tab-store.ts"
import { themeWithAccent } from "../rules/accent-theme.ts"
import {
  ErrorCode,
  type MethodFailureData,
  type RequestId,
  appCommandId,
  checkChannelCall,
  errorLine,
  invalidMessage,
  notificationLine,
  readChannelLine,
  requestLine,
  resultLine,
} from "../rules/channel-protocol.ts"
import { type MiniAppConnection, MiniAppSockets } from "./mini-app-sockets.ts"

// How long ivin waits for a mini-app to answer a call before it fails.
export const MiniAppCallTimeout = Context.Reference<Duration.Input>(
  "ivin/server/MiniAppCallTimeout",
  { defaultValue: () => "10 seconds" },
)

export interface ChannelOwner {
  readonly appId: string
  readonly folder: string
  readonly user: boolean
  // The project the run acts in; null for a `background` user mini-app, which acts in every open project.
  readonly project: string | null
  readonly dir: string
}

export interface ChannelManifest {
  readonly name: string
  readonly accent: MiniAppAccent | null
  readonly permissions: ReadonlyArray<MiniAppPermission>
  readonly methods: ReadonlyArray<string>
  readonly commands: ReadonlyArray<MiniAppCommand>
}

export interface Channel {
  // What the run's process gets in its environment.
  readonly env: Readonly<Record<string, string>>
  // The manifest the run was launched with: its permissions are what the channel checks.
  // Ends the current connection first: the earlier process never holds the new permissions.
  readonly update: (manifest: ChannelManifest) => Effect.Effect<void>
  // Sends the theme again in the new accent, keeping the connection.
  readonly setAccent: (accent: MiniAppAccent | null) => Effect.Effect<void>
}

type Json = Schema.Json

type Answer =
  | { readonly kind: "result"; readonly result: unknown }
  | { readonly kind: "error"; readonly message: string }

interface ChannelState {
  readonly owner: ChannelOwner
  readonly token: string
  manifest: ChannelManifest
  connection: MiniAppConnection | null
  // Order of the latest accepted connection, so a command goes to the copy connected last.
  connectedAt: number
  nextId: number
  readonly pending: Map<RequestId, Deferred.Deferred<Answer>>
  // The connection's event subscriptions, by event name.
  readonly watchers: Map<string, Fiber.Fiber<void>>
  // By event name, the filter values the connection asked for, null for every event.
  readonly wanted: Map<string, Set<string | null>>
  readonly lock: Semaphore.Semaphore
}

class CallRefused extends Data.TaggedError("CallRefused")<{
  readonly code: number
  readonly message: string
  readonly data?: MethodFailureData
}> {}

const refuse = (code: number, message: string) => Effect.fail(new CallRefused({ code, message }))

const sameJson = <A>(a: A, b: A) => JSON.stringify(a) === JSON.stringify(b)

const MAX_CALLS_PER_CONNECTION = 32
type Services = PluginServices["Service"]

// `name` is one `checkChannelCall` let through.
const watchedKindOf = (name: string) =>
  name === "session.statusChanged" ? "session.changed" : (name as WatchedKind)

// `params` are ones `checkChannelCall` let through.
const filterOf = (params: Record<string, unknown>) => {
  const filter = readEventFilter(params["event"] as string, params)
  return "value" in filter ? filter.value : null
}

const annotationNs = (dir: string) => `app.${dir}`

export class MiniAppChannels extends Context.Service<
  MiniAppChannels,
  {
    // The run's channel until the scope closes; null when the server gives mini-apps no channel.
    readonly open: (
      owner: ChannelOwner,
      manifest: ChannelManifest,
    ) => Effect.Effect<Channel | null, never, Scope.Scope>
    readonly commands: Stream.Stream<ReadonlyArray<MiniAppCommandEntry>>
    readonly runCommand: (
      command: string,
      args: Json,
      // The project the user or agent acts in, when known.
      projectPath?: string,
    ) => Effect.Effect<Json, CallFailed>
    // The declared commands with an `input` schema, as agent tools; with `sessionId`, those its
    // project can call, each with the declaration `callTool` would reach.
    readonly tools: (sessionId?: string) => Effect.Effect<ReadonlyArray<PluginMethod>>
    // No time limit, as for a plugin's agent tool.
    readonly callTool: (
      command: string,
      args: Json,
      sessionId: string,
    ) => Effect.Effect<Json, CallFailed>
    readonly windowRequests: Stream.Stream<MiniAppWindowRequest>
    readonly setTheme: (theme: MiniAppTheme) => Effect.Effect<void>
    // Set once the services above the mini-app module are built.
    readonly connect: (services: Services) => void
  }
>()("ivin/server/MiniAppChannels") {}

export const layerMiniAppChannels = Layer.effect(MiniAppChannels)(
  Effect.gen(function* () {
    const sockets = yield* MiniAppSockets
    const sessions = yield* SessionStore
    const bridge = yield* PluginBridge
    const tabs = yield* TabStore
    const projects = yield* ProjectStore
    const limit = yield* MiniAppCallTimeout
    const channels = new Set<ChannelState>()
    const toolCalls = yield* makeAgentToolCalls
    const changes = yield* PubSub.sliding<void>(16)
    const requests = yield* PubSub.sliding<MiniAppWindowRequest>(256)
    let windows = 0
    let theme: MiniAppTheme | null = null
    let connections = 0
    let services: Services | null = null

    const servicesReady = Effect.suspend(() =>
      services === null
        ? refuse(ErrorCode.failed, "ivin is still starting.")
        : Effect.succeed(services),
    )

    const changed = () => void PubSub.publishUnsafe(changes, undefined)

    const sendTheme = (state: ChannelState) => {
      if (theme === null) return
      state.connection?.write(
        notificationLine("theme.changed", themeWithAccent(theme, state.manifest.accent)),
      )
    }

    // A run whose project closed keeps running but reaches no project until it opens again.
    const projectsOf = (owner: ChannelOwner) =>
      Effect.map(projects.listOpen, ({ projects: open }) =>
        open
          .map(({ path }) => path)
          .filter((path) => owner.project === null || path === owner.project),
      )

    const sessionsOf = (owner: ChannelOwner) =>
      Effect.gen(function* () {
        const list: Session[] = []
        for (const project of yield* projectsOf(owner)) {
          for (const session of yield* sessions.listByProject(project)) {
            if (session.archivedAt === null) list.push(session)
          }
        }
        return list
      })

    const inScope = (owner: ChannelOwner, projectPath: string) =>
      Effect.map(projectsOf(owner), (list) => list.includes(projectPath))

    const view = (session: Session) =>
      Effect.map(tabs.find(session.id), (tab) => ({
        ...(apiValues(session) as object),
        tabOpen: tab !== null,
      }))

    const noSession = (sessionId: unknown) =>
      refuse(
        ErrorCode.invalidParams,
        `No session ${JSON.stringify(sessionId)} in the mini-app's project.`,
      )

    const sessionInScope = (owner: ChannelOwner, sessionId: unknown) =>
      Effect.gen(function* () {
        const session = typeof sessionId === "string" ? yield* sessions.findById(sessionId) : null
        if (
          session === null ||
          session.archivedAt !== null ||
          !(yield* inScope(owner, session.projectPath))
        ) {
          return yield* noSession(sessionId)
        }
        return session
      })

    const targetInScope = (owner: ChannelOwner, value: unknown) =>
      Effect.gen(function* () {
        const target = Option.getOrNull(Schema.decodeUnknownOption(AnnotationTarget)(value))
        if (target === null) {
          return yield* refuse(ErrorCode.invalidParams, "target is not an annotation target.")
        }
        return yield* checkTarget(owner, target)
      })

    const checkTarget = (owner: ChannelOwner, target: AnnotationTarget) =>
      Effect.gen(function* () {
        if (target._tag === "session") yield* sessionInScope(owner, target.sessionId)
        else if (!(yield* inScope(owner, target.projectPath))) {
          return yield* refuse(
            ErrorCode.invalidParams,
            `The project ${target.projectPath} is not the mini-app's.`,
          )
        }
        return target
      })

    const optionalText = (params: Record<string, unknown>, name: string) => {
      const value = params[name]
      if (value === undefined) return Effect.succeed(null)
      return typeof value === "string"
        ? Effect.succeed(value)
        : refuse(ErrorCode.invalidParams, `${name} must be a string.`)
    }

    const failed = (error: { readonly reason: string }) =>
      new CallRefused({ code: ErrorCode.failed, message: error.reason })

    const toWindow = (request: MiniAppWindowRequest) =>
      Effect.gen(function* () {
        if (windows === 0) {
          return yield* refuse(ErrorCode.failed, "ivin's window is not open.")
        }
        yield* PubSub.publish(requests, request)
      })

    const textParam = (params: Record<string, unknown>, name: string) => {
      const value = params[name]
      return typeof value === "string" && value.trim() !== ""
        ? Effect.succeed(value)
        : refuse(ErrorCode.invalidParams, `${name} must be a non-empty string.`)
    }

    const pickSession = (state: ChannelState, sessionId: unknown) =>
      Effect.gen(function* () {
        const list = yield* sessionsOf(state.owner)
        if (sessionId !== undefined) {
          const found = list.find((session) => session.id === sessionId)
          if (found === undefined) {
            return yield* noSession(sessionId)
          }
          return found
        }
        const byActivity = list.toSorted(
          (a, b) => b.lastActivityAt.epochMilliseconds - a.lastActivityAt.epochMilliseconds,
        )
        for (const session of byActivity) {
          if ((yield* tabs.find(session.id)) !== null) return session
        }
        const latest = byActivity[0]
        if (latest === undefined) {
          return yield* refuse(ErrorCode.failed, "The mini-app's project has no session.")
        }
        return latest
      })

    // `listed`: the protected methods of the manifest the call was checked against.
    const call = (
      state: ChannelState,
      method: string,
      params: Record<string, unknown>,
      listed: ReadonlyArray<string>,
    ) =>
      Effect.gen(function* () {
        const { owner } = state
        switch (method) {
          case "notify": {
            const message = yield* textParam(params, "message")
            yield* toWindow({ _tag: "notify", appName: state.manifest.name, message })
            return null
          }
          case "composer.propose": {
            const text = yield* textParam(params, "text")
            const session = yield* pickSession(state, params["sessionId"])
            yield* toWindow({
              _tag: "propose",
              appName: state.manifest.name,
              sessionId: session.id,
              text,
            })
            return { sessionId: session.id }
          }
          case "sessions.list":
            return yield* Effect.forEach(yield* sessionsOf(owner), view)
          case "sessions.get": {
            const session =
              typeof params["sessionId"] === "string"
                ? yield* sessions.findById(params["sessionId"])
                : null
            if (
              session === null ||
              session.archivedAt !== null ||
              !(yield* inScope(owner, session.projectPath))
            ) {
              return null
            }
            return yield* view(session)
          }
          case "sessions.send": {
            const session = yield* sessionInScope(owner, params["sessionId"])
            const text = yield* textParam(params, "text")
            yield* (yield* servicesReady)
              .sendMessage(session.id, text, { _tag: "miniApp", name: state.manifest.name })
              .pipe(Effect.mapError(failed))
            return yield* view((yield* sessions.findById(session.id)) ?? session)
          }
          case "sessions.create": {
            const projectPath = params["projectPath"] ?? owner.project
            if (typeof projectPath !== "string" || !(yield* inScope(owner, projectPath))) {
              return yield* refuse(
                ErrorCode.invalidParams,
                projectPath === null
                  ? "projectPath is needed: the mini-app acts in every open project."
                  : `The project ${JSON.stringify(projectPath)} is not the mini-app's.`,
              )
            }
            const text = yield* optionalText(params, "text")
            const workingFolder =
              params["workingFolder"] === undefined
                ? undefined
                : Option.getOrNull(
                    Schema.decodeUnknownOption(WorkingFolderChoice)(params["workingFolder"]),
                  )
            if (workingFolder === null) {
              return yield* refuse(
                ErrorCode.invalidParams,
                "workingFolder must be { kind: checkout | new_worktree | existing_worktree }.",
              )
            }
            const created = (yield* (yield* servicesReady)
              .createSession({
                projectPath,
                text,
                workingFolder,
                sender: { _tag: "miniApp", name: state.manifest.name },
              })
              .pipe(Effect.mapError(failed))) as { readonly id: string }
            const session = yield* sessions.findById(created.id)
            return session === null ? created : yield* view(session)
          }
          case "transcript.getEvent": {
            const eventId = yield* textParam(params, "eventId")
            const event = (yield* (yield* servicesReady).getTranscriptEvent(eventId)) as {
              readonly sessionId?: string
            } | null
            if (event === null || typeof event.sessionId !== "string") return null
            const session = yield* sessions.findById(event.sessionId)
            return session !== null && (yield* inScope(owner, session.projectPath)) ? event : null
          }
          case "transcript.listEvents": {
            const sessionId = yield* textParam(params, "sessionId")
            const session = yield* sessions.findById(sessionId)
            if (session === null || !(yield* inScope(owner, session.projectPath))) {
              return yield* noSession(sessionId)
            }
            const page = readEventPage(params)
            if ("refusal" in page) return yield* refuse(ErrorCode.invalidParams, page.refusal)
            return yield* (yield* servicesReady)
              .listTranscriptEvents(sessionId, page.value)
              .pipe(Effect.mapError(failed))
          }
          case "annotations.list":
          case "annotations.listAll": {
            const target = yield* targetInScope(owner, params["target"])
            const kind = typeof params["kind"] === "string" ? params["kind"] : null
            const ready = yield* servicesReady
            return yield* (
              method === "annotations.list"
                ? ready.listAnnotations(annotationNs(owner.dir), target, kind)
                : ready.listAllAnnotations(target, kind)
            ).pipe(Effect.mapError(failed))
          }
          case "annotations.add": {
            const target = yield* targetInScope(owner, params["target"])
            const kind = yield* textParam(params, "kind")
            return yield* (yield* servicesReady)
              .addAnnotation(
                annotationNs(owner.dir),
                target,
                kind,
                (params["data"] ?? null) as Json,
              )
              .pipe(Effect.mapError(failed))
          }
          case "annotations.remove": {
            const id = yield* textParam(params, "id")
            // Two projects' runs of one user mini-app share its namespace; an archived session's
            // annotations stay removable.
            const allowed = (target: AnnotationTarget) =>
              target._tag === "session"
                ? Effect.flatMap(sessions.findById(target.sessionId), (session) =>
                    session === null ? Effect.succeed(false) : inScope(owner, session.projectPath),
                  )
                : inScope(owner, target.projectPath)
            yield* (yield* servicesReady)
              .removeAnnotation(annotationNs(owner.dir), id, allowed)
              .pipe(Effect.mapError(failed))
            return null
          }
          case "approvals.request": {
            const session = yield* sessionInScope(owner, params["sessionId"])
            const title = yield* textParam(params, "title")
            const detail = yield* optionalText(params, "detail")
            const choices = Option.getOrNull(
              Schema.decodeUnknownOption(Schema.NonEmptyArray(ApprovalChoice))(params["choices"]),
            )
            if (choices === null || new Set(choices.map(({ id }) => id)).size < choices.length) {
              return yield* refuse(
                ErrorCode.invalidParams,
                "choices must be a non-empty list of { id, label, deny? } with ids of their own.",
              )
            }
            const choice = yield* toolCalls.untilCancelled(
              params["call"],
              (yield* servicesReady).askApproval(session.id, {
                plugin: state.manifest.name,
                title,
                detail,
                choices,
              }),
            )
            return { choice }
          }
          case "methods.call": {
            const id = yield* textParam(params, "method")
            const args = (params["args"] ?? null) as Json
            const projectPath = Option.getOrNull(
              Schema.decodeUnknownOption(Schema.Struct({ projectPath: Schema.String }))(args),
            )?.projectPath
            // A mini-app's permission stays in its project (ADR-0036), and the method cannot tell which that is.
            if (
              listed.includes(id) &&
              projectPath !== undefined &&
              !(yield* inScope(owner, projectPath))
            ) {
              return yield* new CallRefused({
                code: ErrorCode.failed,
                message: `The project ${projectPath} is not the mini-app's.`,
                data: { code: "not_permitted" },
              })
            }
            const caller = { kind: "miniApp", id: owner.appId } as const
            return yield* bridge.callMethod(id, args, caller, listed).pipe(
              Effect.catchIf(
                ({ code }) => code === "not_found",
                () => runCommand(id, args, owner.project ?? undefined),
              ),
              Effect.mapError(
                ({ code, reason, details }) =>
                  new CallRefused({
                    code: ErrorCode.failed,
                    message: reason,
                    data: { code, ...(details !== undefined && { details }) },
                  }),
              ),
            )
          }
          case "events.subscribe":
            yield* subscribe(state, params["event"] as string, filterOf(params))
            return null
          case "events.unsubscribe":
            yield* unsubscribe(state, params["event"] as string, filterOf(params))
            return null
          default:
            return yield* refuse(ErrorCode.methodNotFound, `ivin has no call named ${method}.`)
        }
      })

    // An event of the mini-app's projects as its notification's params, or null for none.
    const eventParams = (
      owner: ChannelOwner,
      name: string,
      event: PluginEvent,
    ): Effect.Effect<unknown> =>
      Effect.gen(function* () {
        // The bridge sends every listened kind to each listener.
        if (event.kind !== watchedKindOf(name)) return null
        switch (event.kind) {
          case "session.deleted":
            return (yield* inScope(owner, event.projectPath))
              ? { sessionId: event.sessionId }
              : null
          case "tab.opened":
          case "tab.closed":
            return (yield* inScope(owner, event.tab.projectPath)) ? { tab: event.tab } : null
          case "annotation.changed":
          case "annotation.removed": {
            // Not looked up by session: a deleted session's annotations are removed after it.
            const { annotation, projectPath } = event
            if (projectPath === null || !(yield* inScope(owner, projectPath))) return null
            return apiValues(
              event.kind === "annotation.changed"
                ? { annotation, previous: event.previous }
                : { annotation },
            )
          }
          default:
            break
        }
        const { session } = event
        if (!(yield* inScope(owner, session.projectPath))) return null
        switch (event.kind) {
          case "session.changed":
            if (name === "session.statusChanged") {
              return event.previous.status === session.status
                ? null
                : {
                    sessionId: session.id,
                    title: session.title,
                    status: session.status,
                    projectPath: session.projectPath,
                  }
            }
            return { session: yield* view(session), previous: yield* view(event.previous) }
          case "transcript.event":
            return { session: yield* view(session), event: apiValues(event.event) }
          default:
            return { session: yield* view(session) }
        }
      })

    // Sends the event to the connection until it drops; a reconnect subscribes again from now.
    const subscribe = (state: ChannelState, name: string, filter: string | null) =>
      Effect.gen(function* () {
        const connection = state.connection
        if (connection === null) return
        state.wanted.set(name, (state.wanted.get(name) ?? new Set()).add(filter))
        if (state.watchers.has(name)) return
        const wants = (event: PluginEvent) => {
          const filters = state.wanted.get(name)
          return filters !== undefined && (filters.has(null) || filters.has(filterValueOf(event)))
        }
        // Subscribed before the call answers, so an event right after the answer is not missed.
        const scope = yield* Scope.make()
        const subscription = yield* bridge.listen([watchedKindOf(name)]).pipe(Scope.provide(scope))
        // A restart or a newer hello may have dropped the connection while this waited.
        if (state.connection !== connection || state.watchers.has(name)) {
          return yield* Scope.close(scope, Exit.void)
        }
        const fiber = yield* Stream.fromSubscription(subscription).pipe(
          Stream.filter(wants),
          Stream.runForEach((event) =>
            eventParams(state.owner, name, event).pipe(
              Effect.map((params) => {
                if (params !== null) connection.write(notificationLine(name, params))
              }),
            ),
          ),
          Effect.catchCause((cause) =>
            Effect.logWarning(`a mini-app's ${name} feed stopped`, cause),
          ),
          Effect.ensuring(Scope.close(scope, Exit.void)),
          Effect.forkDetach,
        )
        // While the feed forked, the connection may have dropped or unsubscribed.
        if (
          state.connection !== connection ||
          state.watchers.has(name) ||
          !state.wanted.has(name)
        ) {
          return yield* Fiber.interrupt(fiber)
        }
        state.watchers.set(name, fiber)
      })

    const unsubscribe = (state: ChannelState, name: string, filter: string | null) =>
      Effect.gen(function* () {
        const filters = state.wanted.get(name)
        if (filters?.delete(filter) !== true || filters.size > 0) return
        state.wanted.delete(name)
        const watcher = state.watchers.get(name)
        state.watchers.delete(name)
        if (watcher !== undefined) yield* Fiber.interrupt(watcher)
      })

    const dropConnection = (state: ChannelState, connection: MiniAppConnection) =>
      Effect.gen(function* () {
        if (state.connection !== connection) return
        state.connection = null
        for (const deferred of state.pending.values()) {
          yield* Deferred.succeed(deferred, {
            kind: "error",
            message: "The mini-app's channel closed before it answered.",
          })
        }
        state.pending.clear()
        const watchers = [...state.watchers.values()]
        state.watchers.clear()
        state.wanted.clear()
        yield* Effect.forEach(watchers, Fiber.interrupt, { discard: true })
        changed()
      })

    // Serialized per channel: two hellos at once must not both take the connection.
    const accept = (state: ChannelState, connection: MiniAppConnection, id: RequestId) =>
      state.lock.withPermits(1)(
        Effect.gen(function* () {
          const previous = state.connection
          if (previous !== null) yield* dropConnection(state, previous)
          previous?.close()
          state.connection = connection
          state.connectedAt = ++connections
          connection.write(resultLine(id, { name: state.manifest.name }))
          sendTheme(state)
          changed()
        }),
      )

    const serve = (state: ChannelState) => (connection: MiniAppConnection) =>
      Effect.gen(function* () {
        let accepted = false
        let inFlight = 0
        yield* connection.lines.pipe(
          Stream.runForEach((line) =>
            Effect.gen(function* () {
              const message = readChannelLine(line)
              switch (message.kind) {
                case "invalid":
                  connection.write(
                    errorLine(message.id, message.code, invalidMessage(message.code)),
                  )
                  return
                case "notification":
                  return
                case "result":
                case "error": {
                  const deferred = state.pending.get(message.id)
                  if (deferred === undefined || state.connection !== connection) return
                  state.pending.delete(message.id)
                  const answer: Answer =
                    message.kind === "result"
                      ? { kind: "result", result: message.result }
                      : { kind: "error", message: message.message }
                  yield* Deferred.succeed(deferred, answer)
                  return
                }
                case "request":
                  break
              }
              if (!accepted) {
                const good = message.method === "hello" && message.params["token"] === state.token
                if (good) {
                  accepted = true
                  return yield* accept(state, connection, message.id)
                }
                connection.write(
                  errorLine(
                    message.id,
                    ErrorCode.unauthorized,
                    message.method === "hello"
                      ? "Wrong token: send the IVIN_APP_TOKEN ivin gave the process."
                      : "Send hello with IVIN_APP_TOKEN first.",
                  ),
                )
                return connection.close()
              }
              if (state.connection !== connection) {
                connection.write(
                  errorLine(
                    message.id,
                    ErrorCode.unauthorized,
                    "A newer connection replaced this one.",
                  ),
                )
                return
              }
              const { permissions, methods } = state.manifest
              const check = checkChannelCall(message.method, message.params, permissions)
              if (check.kind === "refused") {
                connection.write(errorLine(message.id, check.code, check.message, check.data))
                return
              }
              const failedData = message.method === "methods.call" ? { code: "failed" } : undefined
              if (inFlight >= MAX_CALLS_PER_CONNECTION) {
                connection.write(
                  errorLine(
                    message.id,
                    ErrorCode.failed,
                    "Too many calls at once: wait for one.",
                    failedData,
                  ),
                )
                return
              }
              inFlight++
              // Apart from the line loop: an approval waits for the user, and a command's answer
              // from this same connection must still be read meanwhile.
              yield* call(state, message.method, message.params, methods).pipe(
                Effect.map((result) => resultLine(message.id, result)),
                Effect.catch((refused) =>
                  Effect.succeed(
                    errorLine(
                      message.id,
                      refused.code,
                      refused.message,
                      refused.data ?? failedData,
                    ),
                  ),
                ),
                Effect.flatMap((answer) => Effect.sync(() => connection.write(answer))),
                Effect.catchCause((cause) =>
                  Effect.sync(() =>
                    connection.write(
                      errorLine(message.id, ErrorCode.failed, "ivin failed the call.", failedData),
                    ),
                  ).pipe(Effect.andThen(Effect.logWarning("a mini-app's call failed", cause))),
                ),
                Effect.ensuring(Effect.sync(() => void inFlight--)),
                Effect.forkDetach,
              )
            }),
          ),
          Effect.ensuring(Effect.suspend(() => dropConnection(state, connection))),
        )
      })

    const entries = Effect.sync(() => {
      const byKey = new Map<string, MiniAppCommandEntry>()
      for (const state of channels) {
        if (state.connection === null) continue
        const projectPath = state.owner.project
        for (const command of state.manifest.commands) {
          const id = appCommandId(state.owner.dir, command.id)
          const key = `${projectPath ?? ""}\0${id}`
          if (!byKey.has(key)) {
            byKey.set(key, { id, title: command.title, appName: state.manifest.name, projectPath })
          }
        }
      }
      return [...byKey.values()].toSorted(
        (a, b) =>
          a.id.localeCompare(b.id) || (a.projectPath ?? "").localeCompare(b.projectPath ?? ""),
      )
    })

    // Two projects' mini-apps may share a folder name: `projectPath` keeps that project's and the
    // user's. Then the project's before the user's, a run in the project before a `background` one,
    // the own folder's copy, the one connected last.
    const channelFor = (command: string, projectPath: string | undefined, tool = false) =>
      [...channels]
        .filter(
          (state) =>
            state.connection !== null &&
            (projectPath === undefined ||
              state.owner.project === null ||
              state.owner.project === projectPath) &&
            state.manifest.commands.some(
              ({ id, input }) =>
                appCommandId(state.owner.dir, id) === command && (!tool || input !== undefined),
            ),
        )
        .toSorted(
          (a, b) =>
            Number(!b.owner.user) - Number(!a.owner.user) ||
            Number(b.owner.project !== null) - Number(a.owner.project !== null) ||
            Number(b.owner.folder === b.owner.appId) - Number(a.owner.folder === a.owner.appId) ||
            b.connectedAt - a.connectedAt,
        )[0]

    // The session an agent tool is called from, while its project is open.
    const toolSession = (sessionId: string) =>
      Effect.gen(function* () {
        const session = yield* sessions.findById(sessionId)
        if (session === null) return null
        const { projects: open } = yield* projects.listOpen
        return open.some(({ path }) => path === session.projectPath) ? session : null
      })

    const declaredIn = (state: ChannelState, command: string) =>
      state.manifest.commands.find(({ id }) => appCommandId(state.owner.dir, id) === command)

    // `limited`: fails after `MiniAppCallTimeout`, which an agent tool never does.
    const sendCommand = (
      command: string,
      args: Json,
      projectPath: string | undefined,
      limited: boolean,
      call: string | null = null,
    ): Effect.Effect<Json, CallFailed> =>
      Effect.gen(function* () {
        const state = channelFor(command, projectPath, !limited)
        const connection = state?.connection ?? null
        if (state === undefined || connection === null) {
          return yield* callNotFound(command)
        }
        const declared = declaredIn(state, command)!
        const id = state.nextId++
        const deferred = yield* Deferred.make<Answer>()
        state.pending.set(id, deferred)
        // A drop while this waited has failed the pending calls already, not this one.
        if (state.connection !== connection) {
          state.pending.delete(id)
          return yield* new CallFailed({
            id: command,
            code: "failed",
            reason: "The mini-app's channel closed before it answered.",
          })
        }
        connection.write(
          requestLine(id, "command.run", {
            command: declared.id,
            args,
            ...(call === null ? {} : { call }),
          }),
        )
        const waited = Deferred.await(deferred).pipe(Effect.map(Option.some))
        const answer = yield* (
          limited ? Effect.timeoutOption(Deferred.await(deferred), limit) : waited
        ).pipe(
          Effect.onInterrupt(() =>
            Effect.sync(() => {
              if (call !== null) connection.write(notificationLine("command.cancel", { id }))
            }),
          ),
          Effect.ensuring(Effect.sync(() => state.pending.delete(id))),
        )
        if (Option.isNone(answer)) {
          return yield* new CallFailed({
            id: command,
            code: "timed_out",
            reason: `The mini-app did not answer in ${Duration.toSeconds(Duration.fromInputUnsafe(limit))} s.`,
          })
        }
        if (answer.value.kind === "error") {
          return yield* new CallFailed({
            id: command,
            code: "failed",
            reason: answer.value.message,
          })
        }
        return (answer.value.result ?? null) as Json
      })

    const runCommand = (command: string, args: Json, projectPath?: string) =>
      sendCommand(command, args, projectPath, true)

    return {
      open: (owner, manifest) =>
        Effect.gen(function* () {
          if (sockets === null) return null
          const state: ChannelState = {
            owner,
            token: crypto.randomUUID(),
            manifest,
            connection: null,
            connectedAt: 0,
            nextId: 1,
            pending: new Map(),
            watchers: new Map(),
            wanted: new Map(),
            lock: Semaphore.makeUnsafe(1),
          }
          const listening = yield* sockets
            .listen(serve(state))
            .pipe(
              Effect.catch((error) =>
                Effect.logWarning(`no channel for the mini-app ${owner.appId}`, error).pipe(
                  Effect.as(null),
                ),
              ),
            )
          if (listening === null) return null
          channels.add(state)
          yield* Effect.addFinalizer(() =>
            Effect.gen(function* () {
              channels.delete(state)
              const connection = state.connection
              if (connection !== null) yield* dropConnection(state, connection)
            }),
          )
          return {
            env: { IVIN_APP_SOCKET: listening.path, IVIN_APP_TOKEN: state.token },
            update: (next) =>
              state.lock.withPermits(1)(
                Effect.gen(function* () {
                  const connection = state.connection
                  if (connection !== null) {
                    yield* dropConnection(state, connection)
                    connection.close()
                  }
                  state.manifest = next
                  changed()
                }),
              ),
            setAccent: (accent) =>
              state.lock.withPermits(1)(
                Effect.sync(() => {
                  if (state.manifest.accent === accent) return
                  state.manifest = { ...state.manifest, accent }
                  sendTheme(state)
                }),
              ),
          }
        }),
      commands: Stream.unwrap(
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(changes)
          return Stream.fromEffect(entries).pipe(
            Stream.concat(
              Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => entries)),
            ),
            Stream.changesWith(sameJson),
          )
        }),
      ),
      runCommand,
      tools: (sessionId) =>
        Effect.gen(function* () {
          const session = sessionId === undefined ? null : yield* toolSession(sessionId)
          if (sessionId !== undefined && session === null) return []
          const projectPath = session?.projectPath
          const ids = new Set<string>()
          for (const state of channels) {
            for (const command of state.manifest.commands) {
              if (command.input !== undefined) ids.add(appCommandId(state.owner.dir, command.id))
            }
          }
          const tools: PluginMethod[] = []
          for (const id of ids) {
            const state = channelFor(id, projectPath, true)
            const declared = state === undefined ? undefined : declaredIn(state, id)
            if (state === undefined || declared?.input === undefined) continue
            tools.push({
              method: id,
              plugin: annotationNs(state.owner.dir),
              description: declared.description ?? declared.title,
              args: declared.input,
              agentTool: true,
            })
          }
          return tools.toSorted((a, b) => a.method.localeCompare(b.method))
        }),
      callTool: (command, args, sessionId) =>
        Effect.gen(function* () {
          if (channelFor(command, undefined, true) === undefined) {
            return yield* callNotFound(command)
          }
          const session = yield* toolSession(sessionId)
          // Without its session, the call has no project to keep it in.
          if (session === null) {
            return yield* new CallFailed({
              id: command,
              code: "failed",
              reason: `No session ${sessionId} in an open project.`,
            })
          }
          return yield* toolCalls.run((call) =>
            sendCommand(command, args, session.projectPath, false, call),
          )
        }),
      windowRequests: Stream.unwrap(
        Effect.gen(function* () {
          const subscription = yield* PubSub.subscribe(requests)
          windows++
          yield* Effect.addFinalizer(() => Effect.sync(() => void windows--))
          return Stream.fromSubscription(subscription)
        }),
      ),
      setTheme: (next) =>
        Effect.sync(() => {
          theme = next
          for (const state of channels) sendTheme(state)
        }),
      connect: (given) => void (services = given),
    }
  }),
)
