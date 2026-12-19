import type {
  MiniAppAccent,
  MiniAppCommand,
  MiniAppCommandEntry,
  MiniAppPermission,
  MiniAppTheme,
  MiniAppWindowRequest,
} from "@ivin/contracts/mini-app"
import { CommandFailed, CommandNotFound } from "@ivin/contracts/plugin"
import type { Session, SessionStatus } from "@ivin/contracts/session"
import {
  Context,
  Data,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Layer,
  PubSub,
  type Schema,
  type Scope,
  Semaphore,
  Stream,
} from "effect"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { SessionFeed } from "../../session/usecases/session-feed.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { TabStore } from "../../tab/usecases/tab-store.ts"
import { themeWithAccent } from "../rules/accent-theme.ts"
import {
  ErrorCode,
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
  // Null for a user mini-app, whose project is every open project.
  readonly project: string | null
  readonly dir: string
}

export interface ChannelManifest {
  readonly name: string
  readonly accent: MiniAppAccent | null
  readonly permissions: ReadonlyArray<MiniAppPermission>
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
  watcher: Fiber.Fiber<void> | null
  readonly lock: Semaphore.Semaphore
}

class CallRefused extends Data.TaggedError("CallRefused")<{
  readonly code: number
  readonly message: string
}> {}

const refuse = (code: number, message: string) => Effect.fail(new CallRefused({ code, message }))

const sameJson = <A>(a: A, b: A) => JSON.stringify(a) === JSON.stringify(b)

const sessionView = (session: Session) => ({
  id: session.id,
  title: session.title,
  status: session.status,
  projectPath: session.projectPath,
  workingFolder: session.workingFolder,
})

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
    ) => Effect.Effect<Json, CommandNotFound | CommandFailed>
    readonly windowRequests: Stream.Stream<MiniAppWindowRequest>
    readonly setTheme: (theme: MiniAppTheme) => Effect.Effect<void>
  }
>()("ivin/server/MiniAppChannels") {}

export const layerMiniAppChannels = Layer.effect(MiniAppChannels)(
  Effect.gen(function* () {
    const sockets = yield* MiniAppSockets
    const sessions = yield* SessionStore
    const feed = yield* SessionFeed
    const tabs = yield* TabStore
    const projects = yield* ProjectStore
    const limit = yield* MiniAppCallTimeout
    const channels = new Set<ChannelState>()
    const changes = yield* PubSub.sliding<void>(16)
    const requests = yield* PubSub.unbounded<MiniAppWindowRequest>()
    let windows = 0
    let theme: MiniAppTheme | null = null
    let connections = 0

    const changed = () => void PubSub.publishUnsafe(changes, undefined)

    const sendTheme = (state: ChannelState) => {
      if (theme === null) return
      state.connection?.write(
        notificationLine("theme.changed", themeWithAccent(theme, state.manifest.accent)),
      )
    }

    const projectsOf = (owner: ChannelOwner) =>
      owner.project !== null
        ? Effect.succeed([owner.project])
        : Effect.map(projects.listOpen, ({ projects: open }) => open.map(({ path }) => path))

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
            return yield* refuse(
              ErrorCode.invalidParams,
              `No session ${JSON.stringify(sessionId)} in the mini-app's project.`,
            )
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

    const call = (
      state: ChannelState,
      method: MiniAppPermission,
      params: Record<string, unknown>,
    ) =>
      Effect.gen(function* () {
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
            return (yield* sessionsOf(state.owner)).map(sessionView)
        }
      })

    // Sends each status change of the project's sessions while the connection lasts.
    const watchStatuses = (state: ChannelState, connection: MiniAppConnection) =>
      Effect.gen(function* () {
        const last = new Map<string, SessionStatus>()
        for (const session of yield* sessionsOf(state.owner)) last.set(session.id, session.status)
        const streams = []
        for (const project of yield* projectsOf(state.owner)) {
          const current = sessions
            .listByProject(project)
            .pipe(
              Effect.map((list) =>
                list
                  .filter((session) => session.archivedAt === null)
                  .map((session) => ({ _tag: "changed" as const, session })),
              ),
            )
          streams.push(yield* feed.watch(project, current))
        }
        yield* Stream.mergeAll(streams, { concurrency: "unbounded" }).pipe(
          Stream.runForEach((change) =>
            Effect.sync(() => {
              if (change._tag !== "changed") return
              const { session } = change
              if (last.get(session.id) === session.status) return
              last.set(session.id, session.status)
              connection.write(
                notificationLine("session.statusChanged", {
                  sessionId: session.id,
                  title: session.title,
                  status: session.status,
                  projectPath: session.projectPath,
                }),
              )
            }),
          ),
        )
      }).pipe(Effect.scoped)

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
        const watcher = state.watcher
        state.watcher = null
        if (watcher !== null) yield* Fiber.interrupt(watcher)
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
          if (state.manifest.permissions.includes("sessions.list")) {
            state.watcher = yield* watchStatuses(state, connection).pipe(
              Effect.catchCause((cause) =>
                Effect.logWarning("a mini-app's status watch stopped", cause),
              ),
              Effect.forkDetach,
            )
          }
          changed()
        }),
      )

    const serve = (state: ChannelState) => (connection: MiniAppConnection) =>
      Effect.gen(function* () {
        let accepted = false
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
              const check = checkChannelCall(message.method, state.manifest.permissions)
              if (check.kind === "refused") {
                connection.write(errorLine(message.id, check.code, check.message))
                return
              }
              const answer = yield* call(state, check.method, message.params).pipe(
                Effect.map((result) => resultLine(message.id, result)),
                Effect.catch((refused) =>
                  Effect.succeed(errorLine(message.id, refused.code, refused.message)),
                ),
              )
              connection.write(answer)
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
    // user's. Then the project's before the user's, the own folder's copy, the one connected last.
    const channelFor = (command: string, projectPath: string | undefined) =>
      [...channels]
        .filter(
          (state) =>
            state.connection !== null &&
            (projectPath === undefined ||
              state.owner.project === null ||
              state.owner.project === projectPath) &&
            state.manifest.commands.some(({ id }) => appCommandId(state.owner.dir, id) === command),
        )
        .toSorted(
          (a, b) =>
            Number(b.owner.project !== null) - Number(a.owner.project !== null) ||
            Number(b.owner.folder === b.owner.appId) - Number(a.owner.folder === a.owner.appId) ||
            b.connectedAt - a.connectedAt,
        )[0]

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
            watcher: null,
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
      runCommand: (command, args, projectPath) =>
        Effect.gen(function* () {
          const state = channelFor(command, projectPath)
          const connection = state?.connection ?? null
          if (state === undefined || connection === null) {
            return yield* new CommandNotFound({ command })
          }
          const declared = state.manifest.commands.find(
            ({ id }) => appCommandId(state.owner.dir, id) === command,
          )!
          const id = state.nextId++
          const deferred = yield* Deferred.make<Answer>()
          state.pending.set(id, deferred)
          connection.write(requestLine(id, "command.run", { command: declared.id, args }))
          const answer = yield* Deferred.await(deferred).pipe(
            Effect.timeoutOption(limit),
            Effect.ensuring(Effect.sync(() => state.pending.delete(id))),
          )
          if (answer._tag === "None") {
            return yield* new CommandFailed({
              command,
              reason: `The mini-app did not answer in ${Duration.toSeconds(Duration.fromInputUnsafe(limit))} s.`,
            })
          }
          if (answer.value.kind === "error") {
            return yield* new CommandFailed({ command, reason: answer.value.message })
          }
          return (answer.value.result ?? null) as Json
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
    }
  }),
)
