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
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  PubSub,
  Queue,
  Scope,
  Semaphore,
  Stream,
} from "effect"
import { decideTrust } from "../../plugin/rules/project-plugin-trust.ts"
import { PluginSwitches } from "../../plugin/usecases/plugin-switches.ts"
import { ProjectPluginUpdates } from "../../plugin/usecases/project-plugin-updates.ts"
import { ProjectPluginTrustStore } from "../../plugin/usecases/project-plugin-trust-store.ts"
import { folderHoldingProject, isWorkspaceFile } from "../../project/rules/workspace-file.ts"
import { projectTrusted } from "../../project/usecases/project-trusted.ts"
import { ProjectStore } from "../../project/usecases/project-store.ts"
import { ProjectTrust } from "../../project/usecases/project-trust.ts"
import { SessionMiniApps } from "../../session/usecases/session-mini-apps.ts"
import { SessionStore } from "../../session/usecases/session-store.ts"
import { type Scrollback, scrollback } from "../../terminal/rules/scrollback.ts"
import {
  type Checkout,
  checkoutOf,
  isInside,
  isRunFolderOf,
  projectAppDir,
  projectAppsRoot,
  parentFolderOf,
  sessionAppsRoot,
} from "../rules/app-folders.ts"
import { type MiniAppManifest, permissionList, readMiniAppManifest } from "../rules/manifest.ts"
import { hasGivenUp, recentExits } from "../rules/restart-limit.ts"
import { type Channel, MiniAppChannels, layerMiniAppChannels } from "./mini-app-channels.ts"
import { MiniAppFiles } from "./mini-app-files.ts"
import { MiniAppLauncher } from "./mini-app-launcher.ts"
import { MiniAppTrustStore } from "./mini-app-trust-store.ts"

const OUTPUT_LIMIT = 256 * 1024
const READY_TIMEOUT = "60 seconds"
const READY_POLL = "200 millis"
const RESTART_DELAY = "1 second"
const DETACH_GRACE = "5 seconds"
const MAX_RESTARTS = 3
const OUTPUT_BEHIND_LIMIT = 1024 * 1024
const OUTPUT_BATCH_MS = 16
const GONE_SWEEP_EVERY = "1 hour"

interface Run {
  readonly appId: string
  readonly folder: string
  // The folder name the trust is stored under; null for a user mini-app.
  readonly project: string | null
  // The project a user mini-app's run acts in; null for a project or a `background` mini-app.
  readonly actsIn: string | null
  readonly dir: string
  sessionId: string | null
  edit: boolean
  state: MiniAppRunState
  restarts: number
  exits: number[]
  readonly output: Scrollback
  // Output not yet sent to readers: sent once per OUTPUT_BATCH_MS.
  size: number
  unsent: string
  droppedSinceSent: boolean
  flush: NodeJS.Timeout | null
  pinned: boolean
  driver: Fiber.Fiber<void> | null
  grace: Fiber.Fiber<void> | null
  editWatch: Fiber.Fiber<void> | null
  permissionsChanged: boolean
  // One socket and token for the run, kept across its process's restarts.
  channel: Channel | null
  channelScope: Scope.Closeable | null
  // The port of its process, claimed from the moment it is picked.
  port: number | null
  // The permissions the user accepted by starting edit mode; null until its first launch.
  editPermissions: ReadonlyArray<string> | null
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
    // The `.ivin/apps` folder a new mini-app made from `folder` goes in; null outside every project.
    readonly appsFolder: (folder: string) => Effect.Effect<string | null>
    // `projectPath` is the project of the tab that holds a user mini-app (see `RunRef`).
    readonly start: (
      appId: string,
      folder?: string,
      projectPath?: string,
    ) => Effect.Effect<MiniAppRun, MiniAppNotFound | MiniAppNotTrusted | MiniAppRunNotFound>
    readonly stop: (
      appId: string,
      folder?: string,
      projectPath?: string,
    ) => Effect.Effect<void, MiniAppNotFound>
    readonly restart: (
      appId: string,
      folder?: string,
      projectPath?: string,
    ) => Effect.Effect<MiniAppRun, MiniAppNotFound | MiniAppNotTrusted | MiniAppRunNotFound>
    readonly attach: (
      appId: string,
      folder?: string,
      projectPath?: string,
    ) => Stream.Stream<MiniAppRun, MiniAppNotFound | MiniAppNotTrusted | MiniAppRunNotFound>
    readonly output: (
      appId: string,
      folder?: string,
      projectPath?: string,
    ) => Stream.Stream<MiniAppOutput, MiniAppNotFound | MiniAppRunNotFound>
    readonly trust: (appId: string, hash: string) => Effect.Effect<void, MiniAppNotFound>
    // Stops the edit-mode runs of a session, or only those outside `outside` when given.
    readonly stopEdits: (sessionId: string, outside?: string) => Effect.Effect<void>
    readonly startEdit: (
      appId: string,
      sessionId: string,
    ) => Effect.Effect<
      MiniAppRun,
      MiniAppNotFound | MiniAppRunNotFound | SessionNotFound | WorkingFolderDeleted
    >
  }
>()("ivin/server/MiniApps") {}

const keyOf = (appId: string, folder: string, actsIn: string | null) =>
  `${appId}\0${folder}\0${actsIn ?? ""}`

const runKey = (run: Run) => keyOf(run.appId, run.folder, run.actsIn)

const installKey = (folder: string) => `install\0${folder}`

const snapshotRun = (run: Run): MiniAppRun => ({
  folder: run.folder,
  projectPath: run.actsIn,
  sessionId: run.sessionId,
  state: run.state,
})

const exitText = (code: number | null) => (code === null ? "a signal" : `code ${code}`)

const stoppedRun = (folder: string, projectPath: string | null): MiniAppRun => ({
  folder,
  projectPath,
  sessionId: null,
  state: { _tag: "stopped" },
})

interface OutputReader {
  readonly queue: Queue.Queue<MiniAppOutput, Cause.Done>
  queued: number
}

// A null project is a change every project's mini-apps show.
interface Update {
  readonly project: string | null
}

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
    const channels = yield* MiniAppChannels
    const switches = yield* PluginSwitches
    const safe = switches?.safe === true
    const scope = yield* Effect.scope
    const runs = new Map<string, Run>()
    const updates = yield* PubSub.sliding<Update>(16)
    const lock = Semaphore.makeUnsafe(1)
    const installLocks = new Map<string, Semaphore.Semaphore>()
    const outputs = new Map<string, Set<OutputReader>>()
    const userStopped = new Set<string>()
    const attached = new Map<string, number>()
    const pendingKills = new Map<string, Set<Deferred.Deferred<void>>>()
    const hashes = new Map<string, string | null>()
    const watchedRoots = new Map<string, Fiber.Fiber<void>>()
    const readyRoots = new Set<string>()
    let hashEpoch = 0

    const notifyIn = (project: string | null) =>
      Effect.sync(() => void PubSub.publishUnsafe(updates, { project }))
    const notify = notifyIn(null)
    const isAffected = (update: Update, project: string | null) =>
      update.project === null || update.project === project
    // Coalesced: triggers that arrive during a pass ask for one more pass.
    const backgroundRequests = yield* Queue.sliding<void>(1)
    const requestBackground = () => void Queue.offerUnsafe(backgroundRequests, undefined)

    const setState = (run: Run, state: MiniAppRunState) =>
      Effect.sync(() => {
        run.state = state
        PubSub.publishUnsafe(updates, { project: projectOfRun(run) })
      })

    const sendOutput = (run: Run) => {
      run.flush = null
      const data = run.unsent
      const dropped = run.droppedSinceSent
      if (data === "" && !dropped) return
      run.unsent = ""
      run.droppedSinceSent = false
      for (const reader of outputs.get(runKey(run)) ?? []) {
        if (dropped || reader.queued + data.length > OUTPUT_BEHIND_LIMIT) {
          Effect.runSync(Queue.clear(reader.queue))
          reader.queued = 0
          Queue.offerUnsafe(reader.queue, { _tag: "reset", data: run.output.read() })
        } else {
          reader.queued += data.length
          Queue.offerUnsafe(reader.queue, { _tag: "data", data })
        }
      }
    }

    const flushOutput = (run: Run) => {
      if (run.flush !== null) clearTimeout(run.flush)
      sendOutput(run)
    }

    const append = (run: Run, text: string) => {
      // A stopped run's process and install keep writing until their kill lands.
      if (text === "" || runs.get(runKey(run)) !== run) return
      run.output.append(text)
      run.size += text.length
      if (run.size > OUTPUT_LIMIT) {
        run.droppedSinceSent = true
        run.size = run.output.read().length
      }
      run.unsent += text
      run.flush ??= setTimeout(() => sendOutput(run), OUTPUT_BATCH_MS)
    }

    const note = (run: Run, text: string) => append(run, `[ivin] ${text}\n`)

    const checkouts = Effect.gen(function* () {
      const list: Checkout[] = []
      for (const { path } of (yield* projects.listOpen).projects) {
        list.push({ project: path, root: folderHoldingProject(path) })
      }
      for (const session of yield* sessions.listAll) {
        list.push({
          project: session.projectPath,
          root: folderHoldingProject(session.workingFolder),
        })
      }
      return list
    })

    const isProjectTrusted = (project: string) =>
      projectTrusted(project).pipe(
        Effect.provideService(ProjectTrust, projectTrust),
        Effect.provideService(ProjectStore, projects),
      )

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
          if (dir !== null && (yield* isProjectTrusted(project))) {
            return { id: appId, project, dir }
          }
        }
        return null
      })

    const targetOf = (appId: string) =>
      Effect.flatMap(resolveTarget(appId), (target) =>
        target === null ? Effect.fail(new MiniAppNotFound({ appId })) : Effect.succeed(target),
      )

    const removeGoneData = Effect.flatMap(Clock.currentTimeMillis, (now) =>
      files === null ? Effect.void : files.removeDataOfGoneFolders(now),
    )

    // The watcher hashes a changed folder itself, so the cache is filled without a second read.
    const watchRoot = (root: string) =>
      Effect.gen(function* () {
        if (watchedRoots.has(root)) return
        const watcher = yield* files!
          .changes(root, () => {
            readyRoots.add(root)
            requestBackground()
          })
          .pipe(
            Stream.runForEach(({ name, hash }) =>
              Effect.gen(function* () {
                hashEpoch++
                hashes.set(`${root}/${name}`, hash)
                yield* notifyIn(root === files!.userRoot ? null : yield* projectOfFolder(root))
                requestBackground()
              }),
            ),
            Effect.ignore,
            Effect.forkIn(scope),
          )
        watchedRoots.set(root, watcher)
      })

    // Drops what belongs to a root no open project or session reaches any more.
    const pruneRoots = Effect.gen(function* () {
      if (files === null) return
      const wanted = new Set<string>([files.userRoot])
      for (const { path } of (yield* projects.listOpen).projects) wanted.add(projectAppsRoot(path))
      for (const session of yield* sessions.listAll) wanted.add(sessionAppsRoot(session))
      for (const [root, watcher] of Array.from(watchedRoots)) {
        if (wanted.has(root)) continue
        watchedRoots.delete(root)
        readyRoots.delete(root)
        hashEpoch++
        yield* Fiber.interrupt(watcher)
        for (const folder of Array.from(hashes.keys()))
          if (folder.startsWith(`${root}/`)) hashes.delete(folder)
        for (const folder of Array.from(installLocks.keys())) {
          if (
            folder.startsWith(`${root}/`) &&
            !Array.from(runs.values()).some((run) => run.folder === folder)
          ) {
            installLocks.delete(folder)
          }
        }
      }
    })

    const hashOf = (folder: string) =>
      Effect.gen(function* () {
        yield* watchRoot(parentFolderOf(folder))
        const cached = hashes.get(folder)
        if (cached !== undefined) return cached
        const epoch = hashEpoch
        const watched = readyRoots.has(parentFolderOf(folder))
        const hash = yield* files!.hash(folder)
        if (watched && epoch === hashEpoch) hashes.set(folder, hash)
        return hash
      })

    const trustOf = (
      project: string,
      dir: string,
      hash: string,
      manifest: MiniAppManifest,
      editing = false,
    ) =>
      Effect.gen(function* () {
        const permissions = permissionList(manifest)
        const trusted = trustStore === null ? null : yield* trustStore.trusted(project, dir)
        const fullTrust =
          editing ||
          (!safe && fullTrustStore !== null && (yield* fullTrustStore.fullTrust(project)))
        const decision = decideTrust({ trusted, hash, permissions, fullTrust })
        if (decision.adopt && trustStore !== null) {
          yield* trustStore.trust(project, dir, { hash, permissions })
        }
        return decision
      })

    const snapshot = (project: string | null, withUser = true) =>
      Effect.gen(function* () {
        const apps: MiniApp[] = []
        const invalid: InvalidMiniApp[] = []
        if (files === null) return { apps, invalid } satisfies MiniAppsSnapshot
        const sources: { root: string; project: string | null }[] = []
        // A workspace file in the home folder would make the user's mini-apps its project's.
        if (
          project !== null &&
          projectAppsRoot(project) !== files.userRoot &&
          (yield* isProjectTrusted(project))
        ) {
          sources.push({ root: projectAppsRoot(project), project })
        }
        if (withUser) sources.push({ root: files.userRoot, project: null })
        for (const source of sources) {
          for (const folder of yield* files.appsIn(source.root)) {
            const reading = readMiniAppManifest(folder.manifest)
            if (reading.kind === "invalid") {
              invalid.push({ folder: folder.path, message: reading.message })
              continue
            }
            const { manifest } = reading
            const hash = (yield* hashOf(folder.path)) ?? ""
            const editing = [...runs.values()].some(
              (run) => run.appId === folder.path && run.edit && run.folder === folder.path,
            )
            const decision =
              source.project === null
                ? ({ state: "trusted", permissionsChanged: false } as const)
                : yield* trustOf(source.project, folder.dir, hash, manifest, editing)
            apps.push({
              id: folder.path,
              scope: source.project === null ? "user" : "project",
              projectPath: source.project,
              name: manifest.name,
              description: manifest.description,
              icon: manifest.icon,
              display: manifest.display,
              accent: manifest.accent,
              permissions: manifest.permissions,
              methods: manifest.methods,
              commands: manifest.commands,
              hasEdit: manifest.edit !== null,
              trust: decision.state,
              permissionsChanged: decision.permissionsChanged,
              hash,
              runs: [...runs.values()]
                .filter(
                  (run) =>
                    run.appId === folder.path && (run.actsIn === null || run.actsIn === project),
                )
                .map(snapshotRun),
            })
          }
        }
        return { apps, invalid } satisfies MiniAppsSnapshot
      })

    // A workspace owns its project folders and the folder of its file, not every folder under that one.
    const owners = Effect.gen(function* () {
      const list: Checkout[] = []
      for (const { path } of (yield* projects.listOpen).projects) {
        if (!isWorkspaceFile(path)) {
          list.push({ project: path, root: path })
          continue
        }
        list.push({ project: path, root: folderHoldingProject(path), exact: true })
        for (const folder of (yield* projects.folders(path)) ?? []) {
          list.push({ project: path, root: folder })
        }
      }
      for (const session of yield* sessions.listAll) {
        const root = folderHoldingProject(session.workingFolder)
        list.push({ project: session.projectPath, root, exact: root !== session.workingFolder })
      }
      return list
    })

    const projectOfFolder = (folder: string) =>
      Effect.map(owners, (list) => checkoutOf(folder, list)?.project ?? null)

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
        // Read fresh: a start must not rely on a hash the watcher has not yet refreshed.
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

    // The kill waits for its grace in the background, so a stop never holds the lock for it.
    const killInBackground = (key: string, process: { readonly kill: Effect.Effect<void> }) =>
      Effect.gen(function* () {
        const done = yield* Deferred.make<void>()
        const kills = pendingKills.get(key) ?? new Set()
        kills.add(done)
        pendingKills.set(key, kills)
        yield* process.kill.pipe(
          Effect.ensuring(
            Effect.suspend(() => {
              kills.delete(done)
              if (kills.size === 0 && pendingKills.get(key) === kills) pendingKills.delete(key)
              return Deferred.succeed(done, undefined)
            }),
          ),
          Effect.forkDetach({ startImmediately: true }),
        )
      })

    // A new process of a key never overlaps the previous one: it waits for the kills, off the lock.
    const previousKilled = (key: string) =>
      Effect.suspend(() =>
        Effect.forEach([...(pendingKills.get(key) ?? [])], Deferred.await, {
          discard: true,
        }),
      )

    const projectOfRun = (run: Run) => run.project ?? run.actsIn

    const installLockOf = (folder: string) => {
      const found = installLocks.get(folder)
      if (found !== undefined) return found
      const made = Semaphore.makeUnsafe(1)
      installLocks.set(folder, made)
      return made
    }

    // Runs of one folder for several projects share its node_modules: one install at a time.
    const ensureInstalled = (run: Run) =>
      Effect.gen(function* () {
        const state = yield* files!.installState(run.folder)
        if (state === null) return true
        // An install without a lockfile would write one, which changes the trusted hash.
        if (state.lock === null) {
          yield* fail(run, "pnpm-lock.yaml is missing: run pnpm install in the mini-app's folder.")
          return false
        }
        if (state.installed === state.lock) return true
        yield* setState(run, { _tag: "installing" })
        note(run, "pnpm install")
        yield* previousKilled(runKey(run))
        // A stopped install of this folder may still be dying when its lock frees.
        yield* previousKilled(installKey(run.folder))
        const ok = yield* Effect.gen(function* () {
          const install = yield* Effect.acquireRelease(
            launcher!.install(run.folder, (text) => append(run, text)),
            (started) => killInBackground(installKey(run.folder), started),
          )
          return yield* install.done
        }).pipe(Effect.scoped)
        if (!ok) {
          yield* fail(run, "pnpm install failed.")
          return false
        }
        yield* files!.markInstalled(run.folder, state.lock)
        return true
      }).pipe(installLockOf(run.folder).withPermits(1))

    // The port of the run's last start, so its page keeps its origin and with it its `localStorage`.
    const keptPort = (run: Run) =>
      Effect.gen(function* () {
        const last = yield* files!.lastPort(run.folder)
        const held = [...runs.values()].some((other) => other !== run && other.port === last)
        if (!held) run.port = last
        const port = yield* launcher!.freePort(held ? null : last)
        run.port = port
        if (port !== last) yield* files!.keepPort(run.folder, port)
        return port
      })

    const attempt = (run: Run, command: string) =>
      Effect.gen(function* () {
        const exits = yield* Queue.unbounded<number | null>()
        yield* previousKilled(runKey(run))
        const port = yield* keptPort(run)
        const spawned = yield* Effect.acquireRelease(
          launcher!
            .spawn(
              command,
              run.folder,
              port,
              {
                onData: (text) => append(run, text),
                onExit: (code) => void Queue.offerUnsafe(exits, code),
              },
              {
                ...run.channel?.env,
                IVIN_APP_DATA_DIR: yield* files!.dataFolder(run.folder),
                ...(projectOfRun(run) !== null && { IVIN_APP_PROJECT: projectOfRun(run)! }),
              },
            )
            .pipe(Effect.result),
          (result) =>
            result._tag === "Success" ? killInBackground(runKey(run), result.success) : Effect.void,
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
          run.exits = [...recentExits(run.exits, now), now]
          run.restarts = Math.min(run.exits.length, MAX_RESTARTS)
          if (hasGivenUp(run.exits, now)) {
            yield* fail(
              run,
              `Exited with ${exitText(result.code)} and was restarted ${MAX_RESTARTS} times in 5 minutes.`,
            )
            return
          }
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
            if (
              run.permissionsChanged ||
              reading.kind !== "valid" ||
              sameJson(permissionList(reading.manifest), declared)
            ) {
              return
            }
            run.permissionsChanged = true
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

    const openChannel = (run: Run, manifest: MiniAppManifest) =>
      Effect.gen(function* () {
        if (run.channel !== null) return yield* run.channel.update(manifest)
        const scope = yield* Scope.make()
        run.channelScope = scope
        const channel = yield* channels
          .open(
            {
              appId: run.appId,
              folder: run.folder,
              user: run.project === null,
              project: run.project ?? run.actsIn,
              dir: run.dir,
            },
            manifest,
          )
          .pipe(Scope.provide(scope))
        run.channel = channel
        if (channel === null) return
        // A new accent reaches the running page; every other field waits for the next launch.
        yield* files!.manifestChanges(run.folder).pipe(
          Stream.runForEach(() =>
            Effect.gen(function* () {
              const reading = yield* readManifest(run.folder)
              if (reading.kind === "valid") yield* channel.setAccent(reading.manifest.accent)
            }),
          ),
          Effect.ignore,
          Effect.forkIn(scope),
        )
      })

    const closeChannel = (run: Run) =>
      Effect.gen(function* () {
        const scope = run.channelScope
        run.channelScope = null
        run.channel = null
        if (scope !== null) yield* Scope.close(scope, Exit.void)
      })

    // Reads the command now, so a change to app.json between two starts is honoured.
    const launch = (run: Run) =>
      Effect.gen(function* () {
        const reading = yield* readManifest(run.folder)
        if (reading.kind === "invalid") {
          yield* fail(run, `app.json: ${reading.message}`)
          return
        }
        const { manifest } = reading
        if (run.edit) {
          const declared = permissionList(manifest)
          // A restart must not accept permissions the watcher had not yet seen change.
          if (run.editPermissions !== null && !sameJson(declared, run.editPermissions)) {
            run.permissionsChanged = true
            yield* fail(
              run,
              "Its declared permissions changed: start edit mode again to accept them.",
            )
            return
          }
          run.editPermissions = declared
        } else if (run.project !== null && trustStore !== null) {
          // app.json may have changed since the trust check: its permissions must be the trusted ones.
          const trusted = yield* trustStore.trusted(run.project, run.dir)
          if (trusted === null || !sameJson(permissionList(manifest), trusted.permissions)) {
            yield* fail(
              run,
              "Its declared permissions changed since you trusted it: trust it again.",
            )
            return
          }
        }
        yield* openChannel(run, manifest)
        run.permissionsChanged = false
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

    const create = (
      target: Target,
      folder: string,
      sessionId: string | null,
      edit: boolean,
      actsIn: string | null,
    ) => {
      const run: Run = {
        appId: target.id,
        folder,
        project: target.project,
        actsIn,
        dir: target.dir,
        sessionId,
        edit,
        state: { _tag: "starting", restarts: 0 },
        restarts: 0,
        exits: [],
        output: scrollback(OUTPUT_LIMIT),
        size: 0,
        unsent: "",
        droppedSinceSent: false,
        flush: null,
        pinned: false,
        driver: null,
        grace: null,
        editWatch: null,
        permissionsChanged: false,
        channel: null,
        channelScope: null,
        editPermissions: null,
        port: null,
      }
      runs.set(runKey(run), run)
      for (const reader of outputs.get(runKey(run)) ?? []) {
        reader.queued = 0
        Queue.offerUnsafe(reader.queue, { _tag: "reset", data: "" })
      }
      return run
    }

    const stopRun = (run: Run) =>
      Effect.gen(function* () {
        if (runs.get(runKey(run)) !== run) return
        note(run, "stopped")
        flushOutput(run)
        runs.delete(runKey(run))
        yield* halt(run)
        yield* closeChannel(run)
        yield* notifyIn(projectOfRun(run))
      })

    // Holders follow the key: a tab attached before a stop holds the run started after it.
    const holdersOf = (run: Run) => attached.get(runKey(run)) ?? 0

    const scheduleGrace = (run: Run) =>
      Effect.gen(function* () {
        if (holdersOf(run) > 0 || run.pinned || run.grace !== null) return
        if (runs.get(runKey(run)) !== run) return
        run.grace = yield* Effect.sleep(DETACH_GRACE).pipe(
          Effect.andThen(
            Effect.suspend(() => {
              run.grace = null
              return holdersOf(run) === 0 && !run.pinned ? stopRun(run) : Effect.void
            }),
          ),
          Effect.forkIn(scope),
        )
      })

    // A user mini-app runs once per project whose tab holds it, but a `background` one once.
    const actsInOf = (target: Target, manifest: MiniAppManifest, projectPath: string | undefined) =>
      target.project !== null || manifest.display === "background" ? null : (projectPath ?? null)

    const findRun = (appId: string, folder: string, projectPath: string | undefined) =>
      runs.get(keyOf(appId, folder, projectPath ?? null)) ?? runs.get(keyOf(appId, folder, null))

    // The run of `appId` in `folder`, started when none is there; `pin` keeps it until a stop.
    const acquire = (
      appId: string,
      folder: string | undefined,
      projectPath: string | undefined,
      mode: "start" | "attach",
    ) =>
      lock.withPermits(1)(
        Effect.gen(function* () {
          const target = yield* targetOf(appId)
          const found = yield* runFolder(target, folder)
          const actsIn = actsInOf(target, found.manifest, projectPath)
          const key = keyOf(appId, found.folder, actsIn)
          const existing = runs.get(key)
          if (existing?.edit === true) {
            if (existing.permissionsChanged) return yield* new MiniAppNotTrusted({ appId })
          } else {
            yield* requireTrusted(target, found.folder, found.manifest)
          }
          let run = existing
          if (run === undefined) {
            run = create(target, found.folder, null, false, actsIn)
            yield* launch(run)
          } else if (mode === "start" && run.state._tag === "failed") {
            yield* relaunch(run)
          }
          if (mode === "start") {
            run.pinned = true
            userStopped.delete(key)
          }
          yield* cancelGrace(run)
          yield* notifyIn(target.project ?? actsIn)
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
      if (files === null || launcher === null || safe) return
      const sources = [...(yield* openProjects), null]
      for (const project of sources) {
        // Watched even when empty, so an app created there later starts a pass.
        yield* watchRootsOf(project)
        // The user's folder is scanned with the `null` source alone.
        for (const app of (yield* snapshot(project, project === null)).apps) {
          if (app.display !== "background" || app.trust !== "trusted") continue
          const key = keyOf(app.id, app.id, null)
          if (runs.has(key) || userStopped.has(key)) continue
          yield* acquire(app.id, undefined, undefined, "start").pipe(
            Effect.catch((error) =>
              Effect.logWarning(`could not start the background mini-app ${app.id}`, error),
            ),
          )
        }
      }
    })

    if (files !== null && launcher !== null) {
      yield* Effect.addFinalizer(() =>
        Effect.forEach([...runs.values()], (run) => Effect.andThen(halt(run), closeChannel(run)), {
          concurrency: "unbounded",
          discard: true,
        }).pipe(
          Effect.andThen(
            Effect.suspend(() =>
              Effect.forEach(
                [...pendingKills.values()].flatMap((kills) => [...kills]),
                Deferred.await,
                { concurrency: "unbounded", discard: true },
              ),
            ),
          ),
        ),
      )
      yield* removeGoneData.pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("removing gone mini-app data failed", cause),
        ),
        Effect.andThen(Effect.sleep(GONE_SWEEP_EVERY)),
        Effect.forever,
        Effect.forkIn(scope),
      )
      yield* Stream.fromQueue(backgroundRequests).pipe(
        Stream.runForEach(() =>
          startBackground.pipe(
            Effect.catchCause((cause) => Effect.logWarning("background mini-apps stopped", cause)),
          ),
        ),
        Effect.forkIn(scope),
      )
      requestBackground()
      // Full trust turned on makes more mini-apps trusted.
      yield* (yield* ProjectPluginUpdates).subscribe.pipe(
        Effect.flatMap(
          Stream.runForEach(() => Effect.andThen(notify, Effect.sync(requestBackground))),
        ),
        Effect.forkIn(scope),
      )
      // Closing a project drops its watchers; opening or trusting one may start its background mini-apps.
      yield* projects.changes.pipe(
        Stream.runForEach(() =>
          pruneRoots.pipe(Effect.andThen(notify), Effect.andThen(Effect.sync(requestBackground))),
        ),
        Effect.forkIn(scope),
      )
    }

    const watchRootsOf = (project: string | null) =>
      Effect.gen(function* () {
        if (files === null) return
        yield* watchRoot(files.userRoot)
        if (project !== null && (yield* isProjectTrusted(project))) {
          yield* watchRoot(projectAppsRoot(project))
        }
      })

    return {
      watch: (projectPath) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(updates)
            yield* watchRootsOf(projectPath)
            return Stream.fromEffect(snapshot(projectPath)).pipe(
              Stream.concat(
                Stream.fromSubscription(subscription).pipe(
                  Stream.filter((update) => isAffected(update, projectPath)),
                  Stream.mapEffect(() => snapshot(projectPath)),
                ),
              ),
              Stream.changesWith(sameJson),
            )
          }),
        ),
      list: (folder) => Effect.flatMap(projectOfFolder(folder), snapshot),
      appsFolder: (folder) =>
        Effect.gen(function* () {
          const project = yield* projectOfFolder(folder)
          if (project === null) return null
          const session = (yield* sessions.listAll)
            .filter(
              (candidate) =>
                candidate.projectPath === project &&
                isInside(folder, folderHoldingProject(candidate.workingFolder)),
            )
            .toSorted((a, b) => b.workingFolder.length - a.workingFolder.length)[0]
          const root = session === undefined ? projectAppsRoot(project) : sessionAppsRoot(session)
          return root === files?.userRoot ? null : root
        }),
      start: (appId, folder, projectPath) =>
        Effect.map(acquire(appId, folder, projectPath, "start"), snapshotRun),
      stop: (appId, folder, projectPath) =>
        Effect.gen(function* () {
          const matching = [...runs.values()].filter(
            (run) =>
              run.appId === appId &&
              (folder === undefined || run.folder === folder) &&
              (projectPath === undefined || run.actsIn === null || run.actsIn === projectPath),
          )
          if (matching.length === 0) yield* targetOf(appId)
          userStopped.add(keyOf(appId, folder ?? appId, projectPath ?? null))
          // A `background` run acts in no project, whichever tab stops it.
          userStopped.add(keyOf(appId, folder ?? appId, null))
          for (const run of matching) userStopped.add(runKey(run))
          yield* Effect.forEach(matching, (run) => lock.withPermits(1)(stopRun(run)), {
            concurrency: "unbounded",
            discard: true,
          })
        }),
      restart: (appId, folder, projectPath) =>
        lock.withPermits(1)(
          Effect.gen(function* () {
            const target = yield* targetOf(appId)
            const at = folder ?? appId
            const run = findRun(appId, at, projectPath)
            if (run === undefined) return yield* new MiniAppRunNotFound({ appId, folder: at })
            if (run.edit) {
              if (run.permissionsChanged) return yield* new MiniAppNotTrusted({ appId })
            } else {
              const found = yield* runFolder(target, at)
              yield* requireTrusted(target, at, found.manifest)
            }
            yield* relaunch(run)
            return snapshotRun(run)
          }),
        ),
      attach: (appId, folder, projectPath) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const run = yield* acquire(appId, folder, projectPath, "attach")
            const key = runKey(run)
            attached.set(key, (attached.get(key) ?? 0) + 1)
            yield* Effect.addFinalizer(() =>
              Effect.suspend(() => {
                const left = (attached.get(key) ?? 1) - 1
                if (left === 0) attached.delete(key)
                else attached.set(key, left)
                const now = runs.get(key)
                return now === undefined ? Effect.void : scheduleGrace(now)
              }),
            )
            const subscription = yield* PubSub.subscribe(updates)
            const current = Effect.sync(() => {
              const now = runs.get(key)
              return now === undefined ? stoppedRun(run.folder, run.actsIn) : snapshotRun(now)
            })
            return Stream.fromEffect(current).pipe(
              Stream.concat(
                Stream.fromSubscription(subscription).pipe(
                  Stream.filter((update) => isAffected(update, projectOfRun(run))),
                  Stream.mapEffect(() => current),
                ),
              ),
              Stream.changesWith(sameJson),
            )
          }),
        ),
      output: (appId, folder, projectPath) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const at = folder ?? appId
            const run = findRun(appId, at, projectPath)
            if (run === undefined) {
              yield* targetOf(appId)
              return yield* new MiniAppRunNotFound({ appId, folder: at })
            }
            const key = runKey(run)
            const reader: OutputReader = {
              queue: yield* Queue.unbounded<MiniAppOutput, Cause.Done>(),
              queued: 0,
            }
            if (run.flush !== null) {
              clearTimeout(run.flush)
              sendOutput(run)
            }
            Queue.offerUnsafe(reader.queue, { _tag: "reset", data: run.output.read() })
            const readers = outputs.get(key) ?? new Set()
            readers.add(reader)
            outputs.set(key, readers)
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                readers.delete(reader)
                if (readers.size === 0 && outputs.get(key) === readers) outputs.delete(key)
              }),
            )
            return Stream.fromQueue(reader.queue).pipe(
              Stream.map((event) => {
                reader.queued = Math.max(
                  0,
                  reader.queued - (event._tag === "data" ? event.data.length : 0),
                )
                return event
              }),
            )
          }),
        ),
      stopEdits: (sessionId, outside) =>
        Effect.forEach(
          [...runs.values()].filter(
            (run) =>
              run.edit &&
              run.sessionId === sessionId &&
              (outside === undefined || !isInside(run.folder, outside)),
          ),
          (run) => lock.withPermits(1)(stopRun(run)),
          { discard: true },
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
          yield* notifyIn(target.project)
          requestBackground()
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
            const root = sessionAppsRoot(session)
            const folder = `${root}/${dir}`
            if (!isInside(folder, root)) {
              return yield* new MiniAppRunNotFound({ appId, folder })
            }
            const reading = yield* readManifest(folder)
            if (reading.kind !== "valid") return yield* new MiniAppRunNotFound({ appId, folder })
            const existing = runs.get(keyOf(appId, folder, null))
            if (folder === appId && trustStore !== null) {
              const hash = yield* files!.hash(folder)
              if (hash !== null) {
                yield* trustStore.trust(target.project, dir, {
                  hash,
                  permissions: permissionList(reading.manifest),
                })
              }
            }
            userStopped.delete(keyOf(appId, folder, null))
            const run = existing ?? create(target, folder, sessionId, true, null)
            run.edit = true
            run.editPermissions = null
            run.sessionId = sessionId
            run.pinned = true
            if (existing === undefined) yield* launch(run)
            else yield* relaunch(run)
            yield* notifyIn(target.project)
            return snapshotRun(run)
          }),
        ),
    }
  }),
)

export const layerSessionMiniApps = Layer.effect(SessionMiniApps)(
  MiniApps.useSync((apps) => ({
    stopEdits: (sessionId: string) => apps.stopEdits(sessionId),
    stopEditsOutside: (sessionId: string, folder: string) => apps.stopEdits(sessionId, folder),
  })),
)

export const layerMiniAppsWithSessionPort = layerSessionMiniApps.pipe(
  Layer.provideMerge(layerMiniApps),
  Layer.provideMerge(layerMiniAppChannels),
)
