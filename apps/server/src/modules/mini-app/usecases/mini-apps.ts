import {
  type InvalidMiniApp,
  type MiniApp,
  MiniAppNotFound,
  MiniAppNotTrusted,
  type MiniAppOutput,
  type MiniApps as MiniAppsSnapshot,
  MiniAppRunNotFound,
  type MiniAppRun,
  type MiniAppRunState,
} from "@ivin/contracts/mini-app"
import { SessionNotFound, WorkingFolderDeleted } from "@ivin/contracts/session"
import {
  type Cause,
  Clock,
  Context,
  Effect,
  Fiber,
  Layer,
  PubSub,
  Queue,
  Semaphore,
  Stream,
} from "effect"
import { decideTrust } from "../../plugin/rules/project-plugin-trust.ts"
import { ProjectPluginTrustStore } from "../../plugin/usecases/project-plugin-trust-store.ts"
import { ProjectTrust } from "../../project/usecases/project-trust.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { appendScrollback } from "../../terminal/rules/scrollback.ts"
import {
  type Checkout,
  checkoutOf,
  isInside,
  isRunFolderOf,
  projectAppDir,
  projectAppsRoot,
} from "../rules/app-folders.ts"
import { type MiniAppManifest, permissionList, readMiniAppManifest } from "../rules/manifest.ts"
import { hasGivenUp } from "../rules/restart-limit.ts"
import { MiniAppFiles } from "./mini-app-files.ts"
import { MiniAppLauncher } from "./mini-app-launcher.ts"
import { MiniAppTrustStore } from "./mini-app-trust-store.ts"

const OUTPUT_LIMIT = 256 * 1024
const READY_TIMEOUT = "60 seconds"
const READY_POLL = "200 millis"
const RESTART_DELAY = "1 second"
const DETACH_GRACE = "5 seconds"
const MAX_RESTARTS = 3

interface Run {
  readonly appId: string
  readonly folder: string
  // The folder name the trust is stored under; null for a user mini-app.
  readonly project: string | null
  readonly dir: string
  sessionId: string | null
  edit: boolean
  state: MiniAppRunState
  restarts: number
  exits: number[]
  output: string
  holders: number
  pinned: boolean
  driver: Fiber.Fiber<void> | null
  grace: Fiber.Fiber<void> | null
  editWatch: Fiber.Fiber<void> | null
  readonly subscribers: Set<Queue.Queue<MiniAppOutput, Cause.Done>>
}

interface Target {
  readonly id: string
  readonly project: string | null
  readonly dir: string
}

type Attempt =
  | { readonly _tag: "exited"; readonly code: number | null }
  | { readonly _tag: "failed"; readonly reason: string }

export class MiniApps extends Context.Service<
  MiniApps,
  {
    readonly watch: (projectPath: string | null) => Stream.Stream<MiniAppsSnapshot>
    readonly list: (folder: string) => Effect.Effect<MiniAppsSnapshot>
    readonly start: (
      appId: string,
      folder?: string,
    ) => Effect.Effect<MiniAppRun, MiniAppNotFound | MiniAppNotTrusted | MiniAppRunNotFound>
    readonly stop: (appId: string, folder?: string) => Effect.Effect<void, MiniAppNotFound>
    readonly restart: (
      appId: string,
      folder?: string,
    ) => Effect.Effect<MiniAppRun, MiniAppNotFound | MiniAppNotTrusted | MiniAppRunNotFound>
    readonly attach: (
      appId: string,
      folder?: string,
    ) => Stream.Stream<MiniAppRun, MiniAppNotFound | MiniAppNotTrusted | MiniAppRunNotFound>
    readonly output: (
      appId: string,
      folder?: string,
    ) => Stream.Stream<MiniAppOutput, MiniAppNotFound | MiniAppRunNotFound>
    readonly trust: (appId: string, hash: string) => Effect.Effect<void, MiniAppNotFound>
    readonly startEdit: (
      appId: string,
      sessionId: string,
    ) => Effect.Effect<
      MiniAppRun,
      MiniAppNotFound | MiniAppRunNotFound | SessionNotFound | WorkingFolderDeleted
    >
  }
>()("ivin/server/MiniApps") {}

const keyOf = (appId: string, folder: string) => `${appId}\0${folder}`

const snapshotRun = (run: Run): MiniAppRun => ({
  folder: run.folder,
  sessionId: run.sessionId,
  state: run.state,
})

const exitText = (code: number | null) => (code === null ? "a signal" : `code ${code}`)

const sameJson = <A>(a: A, b: A) => JSON.stringify(a) === JSON.stringify(b)

export const layerMiniApps = Layer.effect(MiniApps)(
  Effect.gen(function* () {
    const files = yield* MiniAppFiles
    const launcher = yield* MiniAppLauncher
    const trustStore = yield* MiniAppTrustStore
    const fullTrustStore = yield* ProjectPluginTrustStore
    const projects = yield* ProjectStore
    const projectTrust = yield* ProjectTrust
    const sessions = yield* SessionStore
    const scope = yield* Effect.scope
    const runs = new Map<string, Run>()
    const updates = yield* PubSub.sliding<void>(16)
    const lock = Semaphore.makeUnsafe(1)

    const notify = Effect.sync(() => void PubSub.publishUnsafe(updates, undefined))

    const setState = (run: Run, state: MiniAppRunState) =>
      Effect.sync(() => {
        run.state = state
        PubSub.publishUnsafe(updates, undefined)
      })

    const append = (run: Run, text: string) => {
      if (text === "") return
      const joined = run.output + text
      run.output = appendScrollback(run.output, text, OUTPUT_LIMIT)
      const event: MiniAppOutput =
        run.output.length === joined.length
          ? { _tag: "data", data: text }
          : { _tag: "reset", data: run.output }
      for (const queue of run.subscribers) Queue.offerUnsafe(queue, event)
    }

    const note = (run: Run, text: string) => append(run, `[ivin] ${text}\n`)

    const checkouts = Effect.gen(function* () {
      const list: Checkout[] = []
      for (const { path } of (yield* projects.listOpen).projects) {
        list.push({ project: path, root: path })
      }
      for (const session of yield* sessions.listAll) {
        list.push({ project: session.projectPath, root: session.workingFolder })
      }
      return list
    })

    const openProjects = Effect.map(projects.listOpen, ({ projects: open }) =>
      open.map(({ path }) => path),
    )

    const resolveTarget = (appId: string): Effect.Effect<Target | null> =>
      Effect.gen(function* () {
        if (files === null) return null
        const user = files.userRoot
        if (appId.startsWith(`${user}/`) && !appId.slice(user.length + 1).includes("/")) {
          return { id: appId, project: null, dir: appId.slice(user.length + 1) }
        }
        for (const project of yield* openProjects) {
          const dir = projectAppDir(project, appId)
          if (dir !== null && (yield* projectTrust.isTrusted(project))) {
            return { id: appId, project, dir }
          }
        }
        return null
      })

    const targetOf = (appId: string) =>
      Effect.flatMap(resolveTarget(appId), (target) =>
        target === null ? Effect.fail(new MiniAppNotFound({ appId })) : Effect.succeed(target),
      )

    const trustOf = (project: string, dir: string, hash: string, manifest: MiniAppManifest) =>
      Effect.gen(function* () {
        const permissions = permissionList(manifest)
        const trusted = trustStore === null ? null : yield* trustStore.trusted(project, dir)
        const fullTrust = fullTrustStore === null ? false : yield* fullTrustStore.fullTrust(project)
        const decision = decideTrust({ trusted, hash, permissions, fullTrust })
        if (decision.adopt && trustStore !== null) {
          yield* trustStore.trust(project, dir, { hash, permissions })
        }
        return decision
      })

    const snapshot = (project: string | null) =>
      Effect.gen(function* () {
        const apps: MiniApp[] = []
        const invalid: InvalidMiniApp[] = []
        if (files === null) return { apps, invalid } satisfies MiniAppsSnapshot
        const sources: { root: string; project: string | null }[] = []
        if (project !== null && (yield* projectTrust.isTrusted(project))) {
          sources.push({ root: projectAppsRoot(project), project })
        }
        sources.push({ root: files.userRoot, project: null })
        for (const source of sources) {
          for (const folder of yield* files.appsIn(source.root)) {
            const reading = readMiniAppManifest(folder.manifest)
            if (reading.kind === "invalid") {
              invalid.push({ folder: folder.path, message: reading.message })
              continue
            }
            const { manifest } = reading
            const hash = (yield* files.hash(folder.path)) ?? ""
            const decision =
              source.project === null
                ? ({ state: "trusted", permissionsChanged: false } as const)
                : yield* trustOf(source.project, folder.dir, hash, manifest)
            apps.push({
              id: folder.path,
              scope: source.project === null ? "user" : "project",
              projectPath: source.project,
              name: manifest.name,
              description: manifest.description,
              icon: manifest.icon,
              display: manifest.display,
              permissions: manifest.permissions,
              commands: manifest.commands,
              hasEdit: manifest.edit !== null,
              trust: decision.state,
              permissionsChanged: decision.permissionsChanged,
              hash,
              runs: [...runs.values()].filter((run) => run.appId === folder.path).map(snapshotRun),
            })
          }
        }
        return { apps, invalid } satisfies MiniAppsSnapshot
      })

    const projectOfFolder = (folder: string) =>
      Effect.map(checkouts, (list) => checkoutOf(folder, list)?.project ?? null)

    const readManifest = (folder: string) =>
      Effect.map(files!.manifestOf(folder), readMiniAppManifest)

    // The folder a run of `target` is asked for, when it holds a mini-app.
    const runFolder = (target: Target, folder: string | undefined) =>
      Effect.gen(function* () {
        const at = folder ?? target.id
        const allowed =
          target.project === null
            ? at === target.id
            : at === target.id || isRunFolderOf(target.project, target.id, at, yield* checkouts)
        const reading = allowed ? yield* readManifest(at) : null
        if (reading?.kind !== "valid") {
          return yield* new MiniAppRunNotFound({ appId: target.id, folder: at })
        }
        return { folder: at, manifest: reading.manifest }
      })

    const requireTrusted = (target: Target, folder: string, manifest: MiniAppManifest) =>
      Effect.gen(function* () {
        if (target.project === null) return
        const hash = yield* files!.hash(folder)
        const decision =
          hash === null ? null : yield* trustOf(target.project, target.dir, hash, manifest)
        if (decision?.state !== "trusted") return yield* new MiniAppNotTrusted({ appId: target.id })
      })

    const fail = (run: Run, reason: string) =>
      Effect.gen(function* () {
        note(run, reason)
        yield* setState(run, { _tag: "failed", reason, restarts: run.restarts })
      })

    const ensureInstalled = (run: Run) =>
      Effect.gen(function* () {
        const state = yield* files!.installState(run.folder)
        if (state === null || state.installed === state.lock) return true
        yield* setState(run, { _tag: "installing" })
        note(run, "pnpm install")
        const ok = yield* launcher!.install(run.folder, (text) => append(run, text))
        if (!ok) {
          yield* fail(run, "pnpm install failed.")
          return false
        }
        yield* files!.markInstalled(run.folder, state.lock)
        return true
      })

    const attempt = (run: Run, command: string) =>
      Effect.gen(function* () {
        const exits = yield* Queue.unbounded<number | null>()
        const port = yield* launcher!.freePort
        const spawned = yield* Effect.acquireRelease(
          launcher!
            .spawn(command, run.folder, port, {
              onData: (text) => append(run, text),
              onExit: (code) => void Queue.offerUnsafe(exits, code),
            })
            .pipe(Effect.result),
          (result) => (result._tag === "Success" ? result.success.kill : Effect.void),
        )
        if (spawned._tag === "Failure") {
          return { _tag: "failed", reason: spawned.failure.message } satisfies Attempt
        }
        yield* setState(run, { _tag: "starting", restarts: run.restarts })
        const ready = Effect.gen(function* () {
          while (!(yield* launcher!.portAccepts(port))) yield* Effect.sleep(READY_POLL)
          return { _tag: "ready" } as const
        })
        const timedOut = Effect.sleep(READY_TIMEOUT).pipe(Effect.as({ _tag: "timeout" } as const))
        const exited = Queue.take(exits).pipe(
          Effect.map((code) => ({ _tag: "exited", code }) as const),
        )
        const first = yield* Effect.raceFirst(Effect.raceFirst(ready, timedOut), exited)
        if (first._tag === "exited") return first satisfies Attempt
        if (first._tag === "timeout") {
          return {
            _tag: "failed",
            reason: "did not open its port in 60 s",
          } satisfies Attempt
        }
        yield* setState(run, { _tag: "running", port })
        return { _tag: "exited", code: yield* Queue.take(exits) } satisfies Attempt
      }).pipe(Effect.scoped)

    const drive = (run: Run, command: string) =>
      Effect.gen(function* () {
        if (!(yield* ensureInstalled(run))) return
        for (;;) {
          const result = yield* attempt(run, command)
          if (result._tag === "failed") {
            yield* fail(run, result.reason)
            return
          }
          const now = yield* Clock.currentTimeMillis
          run.exits.push(now)
          if (hasGivenUp(run.exits, now)) {
            yield* fail(
              run,
              `Exited with ${exitText(result.code)} and was restarted ${MAX_RESTARTS} times in 5 minutes.`,
            )
            return
          }
          run.restarts++
          note(run, `exited with ${exitText(result.code)}, restarting`)
          yield* setState(run, { _tag: "starting", restarts: run.restarts })
          yield* Effect.sleep(RESTART_DELAY)
        }
      })

    const cancelGrace = (run: Run) =>
      Effect.gen(function* () {
        const grace = run.grace
        run.grace = null
        if (grace !== null) yield* Fiber.interrupt(grace)
      })

    const halt = (run: Run) =>
      Effect.gen(function* () {
        yield* cancelGrace(run)
        const { driver, editWatch } = run
        run.driver = null
        run.editWatch = null
        if (editWatch !== null) yield* Fiber.interrupt(editWatch)
        if (driver !== null) yield* Fiber.interrupt(driver)
      })

    const watchEditPermissions = (run: Run, declared: ReadonlyArray<string>) =>
      files!.manifestChanges(run.folder).pipe(
        Stream.runForEach(() =>
          Effect.gen(function* () {
            const reading = yield* readManifest(run.folder)
            if (reading.kind !== "valid" || sameJson(permissionList(reading.manifest), declared)) {
              return
            }
            const { driver } = run
            run.driver = null
            if (driver !== null) yield* Fiber.interrupt(driver)
            yield* fail(
              run,
              "Its declared permissions changed: start edit mode again to accept them.",
            )
          }),
        ),
        Effect.ignore,
        Effect.forkIn(scope),
      )

    // Reads the command now, so a change to app.json between two starts is honoured.
    const launch = (run: Run) =>
      Effect.gen(function* () {
        const reading = yield* readManifest(run.folder)
        if (reading.kind === "invalid") {
          yield* fail(run, `app.json: ${reading.message}`)
          return
        }
        const { manifest } = reading
        yield* setState(run, { _tag: "starting", restarts: run.restarts })
        if (run.edit && run.editWatch === null) {
          run.editWatch = yield* watchEditPermissions(run, permissionList(manifest))
        }
        const command = run.edit ? (manifest.edit ?? manifest.start) : manifest.start
        run.driver = yield* drive(run, command).pipe(Effect.forkIn(scope))
      })

    const relaunch = (run: Run) =>
      Effect.gen(function* () {
        yield* halt(run)
        run.restarts = 0
        run.exits = []
        note(run, "restarting")
        yield* launch(run)
      })

    const create = (target: Target, folder: string, sessionId: string | null, edit: boolean) => {
      const run: Run = {
        appId: target.id,
        folder,
        project: target.project,
        dir: target.dir,
        sessionId,
        edit,
        state: { _tag: "starting", restarts: 0 },
        restarts: 0,
        exits: [],
        output: "",
        holders: 0,
        pinned: false,
        driver: null,
        grace: null,
        editWatch: null,
        subscribers: new Set(),
      }
      runs.set(keyOf(target.id, folder), run)
      return run
    }

    const stopRun = (run: Run) =>
      Effect.gen(function* () {
        if (runs.get(keyOf(run.appId, run.folder)) !== run) return
        runs.delete(keyOf(run.appId, run.folder))
        yield* halt(run)
        note(run, "stopped")
        for (const queue of run.subscribers) yield* Queue.end(queue)
        run.subscribers.clear()
        yield* notify
      })

    const scheduleGrace = (run: Run) =>
      Effect.gen(function* () {
        if (run.holders > 0 || run.pinned || run.grace !== null) return
        if (runs.get(keyOf(run.appId, run.folder)) !== run) return
        run.grace = yield* Effect.sleep(DETACH_GRACE).pipe(
          Effect.andThen(
            Effect.suspend(() => {
              run.grace = null
              return run.holders === 0 && !run.pinned ? stopRun(run) : Effect.void
            }),
          ),
          Effect.forkIn(scope),
        )
      })

    // The run of `appId` in `folder`, started when none is there; `pin` keeps it until a stop.
    const acquire = (appId: string, folder: string | undefined, mode: "start" | "attach") =>
      lock.withPermits(1)(
        Effect.gen(function* () {
          const target = yield* targetOf(appId)
          const found = yield* runFolder(target, folder)
          const key = keyOf(appId, found.folder)
          const existing = runs.get(key)
          if (!(existing?.edit ?? false)) {
            yield* requireTrusted(target, found.folder, found.manifest)
          }
          let run = existing
          if (run === undefined) {
            run = create(target, found.folder, null, false)
            yield* launch(run)
          } else if (mode === "start" && run.state._tag === "failed") {
            yield* relaunch(run)
          }
          if (mode === "start") run.pinned = true
          yield* cancelGrace(run)
          yield* notify
          return run
        }),
      )

    const sessionFolder = (sessionId: string) =>
      Effect.gen(function* () {
        const session = yield* sessions.findById(sessionId)
        if (session === null) return yield* new SessionNotFound({ sessionId })
        if (session.workingFolderDeleted || !(yield* files!.isFolder(session.workingFolder))) {
          return yield* new WorkingFolderDeleted({ sessionId })
        }
        return session
      })

    const startBackground = Effect.gen(function* () {
      if (files === null || launcher === null) return
      const sources = [...(yield* openProjects), null]
      for (const project of sources) {
        for (const app of (yield* snapshot(project)).apps) {
          if (app.display !== "background" || app.trust !== "trusted") continue
          // The user's mini-apps come with the `null` source alone.
          if (app.scope === "user" && project !== null) continue
          yield* acquire(app.id, undefined, "start").pipe(
            Effect.catch((error) =>
              Effect.logWarning(`could not start the background mini-app ${app.id}`, error),
            ),
          )
        }
      }
    })

    if (files !== null && launcher !== null) {
      yield* Effect.addFinalizer(() =>
        Effect.forEach([...runs.values()], halt, { concurrency: "unbounded", discard: true }),
      )
      yield* startBackground.pipe(
        Effect.catchCause((cause) => Effect.logWarning("background mini-apps stopped", cause)),
        Effect.forkIn(scope),
      )
    }

    const changesOf = (project: string | null) => {
      if (files === null) return Stream.empty
      const roots = [files.userRoot, ...(project === null ? [] : [projectAppsRoot(project)])]
      return Stream.mergeAll(
        roots.map((root) => files.changes(root)),
        { concurrency: "unbounded" },
      )
    }

    return {
      watch: (projectPath) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(updates)
            const triggers = Stream.merge(
              Stream.fromSubscription(subscription),
              changesOf(projectPath),
            )
            return Stream.fromEffect(snapshot(projectPath)).pipe(
              Stream.concat(triggers.pipe(Stream.mapEffect(() => snapshot(projectPath)))),
              Stream.changesWith(sameJson),
            )
          }),
        ),
      list: (folder) => Effect.flatMap(projectOfFolder(folder), snapshot),
      start: (appId, folder) => Effect.map(acquire(appId, folder, "start"), snapshotRun),
      stop: (appId, folder) =>
        Effect.gen(function* () {
          const matching = [...runs.values()].filter(
            (run) => run.appId === appId && (folder === undefined || run.folder === folder),
          )
          if (matching.length === 0) yield* targetOf(appId)
          yield* Effect.forEach(matching, (run) => lock.withPermits(1)(stopRun(run)), {
            concurrency: "unbounded",
            discard: true,
          })
        }),
      restart: (appId, folder) =>
        lock.withPermits(1)(
          Effect.gen(function* () {
            const target = yield* targetOf(appId)
            const at = folder ?? appId
            const run = runs.get(keyOf(appId, at))
            if (run === undefined) return yield* new MiniAppRunNotFound({ appId, folder: at })
            if (!run.edit) {
              const found = yield* runFolder(target, at)
              yield* requireTrusted(target, at, found.manifest)
            }
            yield* relaunch(run)
            return snapshotRun(run)
          }),
        ),
      attach: (appId, folder) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const run = yield* acquire(appId, folder, "attach")
            run.holders++
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => void run.holders--).pipe(Effect.andThen(scheduleGrace(run))),
            )
            const subscription = yield* PubSub.subscribe(updates)
            const current = Effect.sync(() =>
              runs.get(keyOf(run.appId, run.folder)) === run ? snapshotRun(run) : null,
            )
            return Stream.fromEffect(current).pipe(
              Stream.concat(
                Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => current)),
              ),
              Stream.takeWhile((value): value is MiniAppRun => value !== null),
              Stream.changesWith(sameJson),
            )
          }),
        ),
      output: (appId, folder) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const at = folder ?? appId
            const run = runs.get(keyOf(appId, at))
            if (run === undefined) {
              yield* targetOf(appId)
              return yield* new MiniAppRunNotFound({ appId, folder: at })
            }
            const queue = yield* Queue.unbounded<MiniAppOutput, Cause.Done>()
            Queue.offerUnsafe(queue, { _tag: "reset", data: run.output })
            run.subscribers.add(queue)
            yield* Effect.addFinalizer(() => Effect.sync(() => void run.subscribers.delete(queue)))
            return Stream.fromQueue(queue)
          }),
        ),
      trust: (appId, hash) =>
        Effect.gen(function* () {
          const target = yield* targetOf(appId)
          if (target.project === null || trustStore === null) return
          const reading = yield* readManifest(appId)
          // A version that changed since the user saw it asks again; nothing else is trusted.
          if (reading.kind !== "valid" || (yield* files!.hash(appId)) !== hash) return
          yield* trustStore.trust(target.project, target.dir, {
            hash,
            permissions: permissionList(reading.manifest),
          })
          yield* notify
        }),
      startEdit: (appId, sessionId) =>
        lock.withPermits(1)(
          Effect.gen(function* () {
            const target = yield* targetOf(appId)
            const session = yield* sessionFolder(sessionId)
            const dir = target.project === null ? null : projectAppDir(target.project, appId)
            if (target.project === null || dir === null || session.projectPath !== target.project) {
              return yield* new MiniAppRunNotFound({ appId, folder: session.workingFolder })
            }
            const folder = `${projectAppsRoot(session.workingFolder)}/${dir}`
            if (!isInside(folder, session.workingFolder)) {
              return yield* new MiniAppRunNotFound({ appId, folder })
            }
            const reading = yield* readManifest(folder)
            if (reading.kind !== "valid") return yield* new MiniAppRunNotFound({ appId, folder })
            const existing = runs.get(keyOf(appId, folder))
            const run = existing ?? create(target, folder, sessionId, true)
            run.edit = true
            run.sessionId = sessionId
            run.pinned = true
            if (existing === undefined) yield* launch(run)
            else yield* relaunch(run)
            yield* notify
            return snapshotRun(run)
          }),
        ),
    }
  }),
)
