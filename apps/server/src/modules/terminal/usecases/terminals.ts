import {
  type Terminal,
  type TerminalOutput,
  TerminalNotFound,
  type TerminalState,
} from "@ivin/contracts/terminal"
import {
  type Cause,
  Context,
  Deferred,
  Effect,
  Exit,
  Layer,
  PubSub,
  Queue,
  Schedule,
  Scope,
  Stream,
  SubscriptionRef,
} from "effect"
import { PluginBridge } from "../../plugin/usecases/plugin-bridge.ts"
import { type Scrollback, scrollback } from "../rules/scrollback.ts"
import { isBusy, isInsideFolder, shellName } from "../rules/terminal-launch.ts"
import { Pty, type PtyProcess } from "./pty.ts"
import { TerminalLaunchOf } from "./terminal-launch.ts"

const SCROLLBACK_LIMIT = 2 * 1024 * 1024
// A subscriber this far behind gets the screen again instead of the chunks.
const BEHIND_LIMIT = 1024 * 1024
const BATCH_WINDOW = "16 millis"
const FOREGROUND_POLL = "500 millis"
// How long a new shell waits for its screen's size before it starts at the size it was opened with.
const SIZE_WAIT = "1 second"

export interface OpenInput {
  readonly sessionId: string
  readonly projectPath: string
  readonly folder: string
  readonly cols: number
  readonly rows: number
}

interface Queued {
  readonly event: TerminalOutput
  readonly size: number
}

interface Subscriber {
  readonly queue: Queue.Queue<Queued, Cause.Done>
  queued: number
}

type RunEvent = { readonly data: string } | { readonly exit: number | null }

interface Entry {
  readonly id: string
  readonly input: OpenInput
  state: TerminalState
  customTitle: string | null
  foreground: string
  busy: boolean
  shell: string
  // Whether the shell wrote anything, or was written to: a shell that did neither and failed never started.
  heard: boolean
  run: Scope.Closeable | null
  process: PtyProcess | null
  buffer: Scrollback
  readonly subscribers: Set<Subscriber>
  // Until the first shell starts: the size its screen sends, and what is typed before.
  readonly sized: Deferred.Deferred<{ readonly cols: number; readonly rows: number }>
  started: boolean
  readonly early: string[]
}

const viewOf = (entry: Entry): Terminal => ({
  id: entry.id,
  sessionId: entry.input.sessionId,
  projectPath: entry.input.projectPath,
  folder: entry.input.folder,
  title: entry.customTitle ?? entry.foreground,
  renamed: entry.customTitle !== null,
  busy: entry.busy,
  state: entry.state,
})

export class Terminals extends Context.Service<
  Terminals,
  {
    readonly open: (input: OpenInput) => Effect.Effect<Terminal>
    // A running terminal is returned as it is.
    readonly restart: (
      terminalId: string,
      cols: number,
      rows: number,
    ) => Effect.Effect<Terminal, TerminalNotFound>
    readonly write: (terminalId: string, data: string) => Effect.Effect<void, TerminalNotFound>
    readonly resize: (
      terminalId: string,
      cols: number,
      rows: number,
    ) => Effect.Effect<void, TerminalNotFound>
    readonly rename: (
      terminalId: string,
      title: string | null,
    ) => Effect.Effect<Terminal, TerminalNotFound>
    // An unknown id is already closed.
    readonly close: (terminalId: string) => Effect.Effect<void>
    readonly closeWhere: (matches: (terminal: Terminal) => boolean) => Effect.Effect<void>
    readonly isOpenIn: (folder: string) => Effect.Effect<boolean>
    readonly watch: (sessionId: string) => Stream.Stream<readonly Terminal[]>
    readonly output: (terminalId: string) => Stream.Stream<TerminalOutput, TerminalNotFound>
  }
>()("ivin/server/Terminals") {}

export const layerTerminals = Layer.effect(Terminals)(
  Effect.gen(function* () {
    const pty = yield* Pty
    const launchOf = yield* TerminalLaunchOf
    const untilWindowVisible = SubscriptionRef.changes((yield* PluginBridge).windowVisible).pipe(
      Stream.filter((visible) => visible),
      Stream.take(1),
      Stream.runDrain,
    )
    const scope = yield* Effect.scope
    const entries = new Map<string, Entry>()
    const changes = yield* PubSub.sliding<string>(16)
    const changed = (entry: Entry) => PubSub.publishUnsafe(changes, entry.input.sessionId)

    const entryOf = (terminalId: string) => {
      const entry = entries.get(terminalId)
      return entry === undefined
        ? Effect.fail(new TerminalNotFound({ terminalId }))
        : Effect.succeed(entry)
    }

    const publishData = (entry: Entry, data: string) =>
      Effect.gen(function* () {
        entry.heard = true
        entry.buffer.append(data)
        for (const subscriber of entry.subscribers) {
          if (subscriber.queued + data.length > BEHIND_LIMIT) {
            yield* Queue.clear(subscriber.queue)
            subscriber.queued = 0
            Queue.offerUnsafe(subscriber.queue, {
              event: { _tag: "reset", data: entry.buffer.read() },
              size: 0,
            })
          } else {
            subscriber.queued += data.length
            Queue.offerUnsafe(subscriber.queue, {
              event: { _tag: "data", data },
              size: data.length,
            })
          }
        }
      })

    const resetSubscribers = (entry: Entry, data: string) =>
      Effect.gen(function* () {
        for (const subscriber of entry.subscribers) {
          yield* Queue.clear(subscriber.queue)
          subscriber.queued = 0
          Queue.offerUnsafe(subscriber.queue, { event: { _tag: "reset", data }, size: 0 })
        }
      })

    const settle = (entry: Entry, batch: readonly RunEvent[], events: Queue.Queue<RunEvent>) =>
      Effect.gen(function* () {
        const data = batch.map((event) => ("data" in event ? event.data : "")).join("")
        if (data !== "") yield* publishData(entry, data)
        const ended = batch.find((event) => "exit" in event)
        if (ended === undefined || !("exit" in ended)) return
        entry.state =
          ended.exit !== 0 && !entry.heard
            ? { _tag: "failed", shell: entry.shell }
            : { _tag: "exited", code: ended.exit }
        entry.process = null
        entry.busy = false
        entry.foreground = shellName(entry.shell)
        changed(entry)
        yield* Queue.shutdown(events)
      })

    const watchForeground = (entry: Entry, process: PtyProcess) =>
      Effect.gen(function* () {
        yield* untilWindowVisible
        const name = shellName(yield* process.foreground)
        if (entry.process !== process || name === "") return
        const busy = isBusy(name, entry.shell)
        if (name === entry.foreground && busy === entry.busy) return
        entry.foreground = name
        entry.busy = busy
        changed(entry)
      }).pipe(
        Effect.repeat({
          schedule: Schedule.spaced(FOREGROUND_POLL),
          while: () => entry.process === process,
        }),
      )

    const startRun = (entry: Entry, cols: number, rows: number) =>
      Effect.gen(function* () {
        const launch = launchOf(entry.input.sessionId)
        entry.shell = launch.command
        entry.foreground = shellName(launch.command)
        entry.busy = false
        entry.heard = false
        const events = yield* Queue.unbounded<RunEvent>()
        const spawned = yield* pty
          .spawn(
            {
              command: launch.command,
              args: launch.args,
              cwd: entry.input.folder,
              env: launch.env,
              cols,
              rows,
            },
            {
              onData: (data) => void Queue.offerUnsafe(events, { data }),
              onExit: (code) => void Queue.offerUnsafe(events, { exit: code }),
            },
          )
          .pipe(
            Effect.map((process) => ({ process }) as const),
            Effect.catch((error) =>
              Effect.logWarning(`could not start ${launch.command}`, error).pipe(
                Effect.as({ failure: error.message } as const),
              ),
            ),
          )
        if ("failure" in spawned) {
          entry.state = { _tag: "failed", shell: launch.command }
          changed(entry)
          return
        }
        const run = yield* Scope.make()
        yield* Scope.addFinalizer(run, spawned.process.kill)
        entry.run = run
        entry.process = spawned.process
        entry.state = { _tag: "running" }
        yield* Stream.fromQueue(events).pipe(
          Stream.groupedWithin(Number.MAX_SAFE_INTEGER, BATCH_WINDOW),
          Stream.runForEach((batch) => settle(entry, batch, events)),
          Effect.forkIn(run),
        )
        yield* watchForeground(entry, spawned.process).pipe(Effect.forkIn(run))
        changed(entry)
      })

    // A shell started before its screen's size formats its first lines for the wrong width (zsh's `%` mark).
    const startWhenSized = (entry: Entry) =>
      Effect.gen(function* () {
        const size = yield* Deferred.await(entry.sized).pipe(Effect.timeoutOption(SIZE_WAIT))
        if (!entries.has(entry.id)) return
        const { cols, rows } = size._tag === "Some" ? size.value : entry.input
        yield* startRun(entry, cols, rows)
        entry.started = true
        const early = entry.early.splice(0).join("")
        if (early === "" || entry.process === null) return
        entry.heard = true
        yield* entry.process.write(early)
      })

    const closeEntry = (entry: Entry) =>
      Effect.gen(function* () {
        entries.delete(entry.id)
        const run = entry.run
        entry.run = null
        entry.process = null
        if (run !== null) yield* Scope.close(run, Exit.void)
        for (const subscriber of entry.subscribers) yield* Queue.end(subscriber.queue)
        entry.subscribers.clear()
        changed(entry)
      })

    yield* Effect.addFinalizer(() =>
      Effect.forEach([...entries.values()], closeEntry, {
        concurrency: "unbounded",
        discard: true,
      }),
    )

    const terminalsOf = (sessionId: string) =>
      [...entries.values()].filter((entry) => entry.input.sessionId === sessionId).map(viewOf)

    return {
      open: (input) =>
        Effect.gen(function* () {
          const entry: Entry = {
            id: crypto.randomUUID(),
            input,
            state: { _tag: "running" },
            customTitle: null,
            foreground: "",
            busy: false,
            shell: "",
            heard: false,
            run: null,
            process: null,
            buffer: scrollback(SCROLLBACK_LIMIT),
            subscribers: new Set(),
            sized: yield* Deferred.make<{ readonly cols: number; readonly rows: number }>(),
            started: false,
            early: [],
          }
          entries.set(entry.id, entry)
          entry.foreground = shellName(launchOf(input.sessionId).command)
          changed(entry)
          yield* startWhenSized(entry).pipe(Effect.forkIn(scope))
          return viewOf(entry)
        }),
      restart: (terminalId, cols, rows) =>
        Effect.gen(function* () {
          const entry = yield* entryOf(terminalId)
          if (entry.state._tag === "running") return viewOf(entry)
          if (entry.run !== null) yield* Scope.close(entry.run, Exit.void)
          entry.run = null
          entry.buffer.clear()
          yield* resetSubscribers(entry, "")
          yield* startRun(entry, cols, rows)
          return viewOf(entry)
        }),
      write: (terminalId, data) =>
        Effect.flatMap(entryOf(terminalId), (entry) => {
          entry.heard = true
          if (!entry.started) return Effect.sync(() => void entry.early.push(data))
          return entry.process?.write(data) ?? Effect.void
        }),
      resize: (terminalId, cols, rows) =>
        Effect.flatMap(entryOf(terminalId), (entry) =>
          entry.started
            ? (entry.process?.resize(cols, rows) ?? Effect.void)
            : Deferred.succeed(entry.sized, { cols, rows }),
        ),
      rename: (terminalId, title) =>
        Effect.gen(function* () {
          const entry = yield* entryOf(terminalId)
          entry.customTitle = title === null || title.trim() === "" ? null : title.trim()
          changed(entry)
          return viewOf(entry)
        }),
      close: (terminalId) =>
        Effect.flatMap(
          Effect.sync(() => entries.get(terminalId)),
          (entry) => (entry === undefined ? Effect.void : closeEntry(entry)),
        ),
      closeWhere: (matches) =>
        Effect.forEach(
          [...entries.values()].filter((entry) => matches(viewOf(entry))),
          closeEntry,
          { concurrency: "unbounded", discard: true },
        ),
      isOpenIn: (folder) =>
        Effect.sync(() =>
          [...entries.values()].some((entry) => isInsideFolder(entry.input.folder, folder)),
        ),
      watch: (sessionId) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(changes)
            const current = Effect.sync(() => terminalsOf(sessionId))
            return Stream.concat(
              Stream.fromEffect(current),
              Stream.fromSubscription(subscription).pipe(
                Stream.filter((changedSession) => changedSession === sessionId),
                Stream.mapEffect(() => current),
              ),
            )
          }),
        ),
      output: (terminalId) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const entry = yield* entryOf(terminalId)
            const subscriber: Subscriber = {
              queue: yield* Queue.unbounded<Queued, Cause.Done>(),
              queued: 0,
            }
            Queue.offerUnsafe(subscriber.queue, {
              event: { _tag: "reset", data: entry.buffer.read() },
              size: 0,
            })
            entry.subscribers.add(subscriber)
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => entry.subscribers.delete(subscriber)),
            )
            return Stream.fromQueue(subscriber.queue).pipe(
              Stream.map(({ event, size }) => {
                subscriber.queued -= size
                return event
              }),
            )
          }),
        ),
    }
  }),
)
