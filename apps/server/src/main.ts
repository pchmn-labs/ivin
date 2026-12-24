import { ProjectIconFolder } from "./modules/project/usecases/project-icon-files.ts"
import {
  Harnesses,
  demoApprovalScript,
  demoPrScript,
  demoQuestionScript,
  demoScript,
  demoAgentCommands,
  demoShotScript,
  demoShotTurnFor,
  layerAgy,
  layerClaude,
  layerHarnesses,
  layerOpenCode,
  layerScripted,
} from "@ivin/harness"
import { WorktreeCleanup } from "./modules/session/usecases/worktree-cleanup.ts"
import { Cause, Context, Deferred, Effect, Fiber, Layer, Option, Stream } from "effect"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { parseArgs } from "node:util"
import type { WebPageDriverReply, WebPageDriverRequest } from "@ivin/contracts/web-page"
import { defaultSettingsFor } from "@ivin/contracts/setting"
import { PluginCallFailed } from "./modules/plugin/usecases/plugin-services.ts"
import { WebPageDriver } from "./modules/plugin/usecases/web-page-driver.ts"
import { layerSessionRuns } from "./modules/session/usecases/session-runs.ts"
import pkg from "../package.json" with { type: "json" }
import {
  LOGIN_SHELL_TIMEOUT_MS,
  layerFsShellCommand,
  readLoginShellPath,
} from "./modules/cli/adapters/fs-shell-command.ts"
import { agentPath } from "./modules/cli/rules/agent-path.ts"
import { layerErrorLogFile } from "./modules/log/adapters/error-log-file.ts"
import { BundledTsgoFolder } from "./modules/language-server/adapters/fs-tsgo-finder.ts"
import { layerFsKeybindingsFile } from "./modules/keybinding/adapters/fs-keybindings-file.ts"
import { layerChildPluginHost } from "./modules/plugin/adapters/child-plugin-host.ts"
import { hasWorkerStillStopping } from "./modules/plugin/adapters/plugin-workers.ts"
import { watchPluginFolders } from "./modules/plugin/usecases/watch-plugin-folders.ts"
import { layerPluginHostAfterLoginShellPath } from "./modules/plugin/usecases/plugin-host.ts"
import { runPluginHost } from "./modules/plugin/usecases/run-plugin-host.ts"
import { layerFsBuiltinPlugins } from "./modules/plugin/adapters/fs-builtin-plugins.ts"
import { layerFsUserPlugins } from "./modules/plugin/adapters/fs-user-plugins.ts"
import { layerChildMiniAppLauncher } from "./modules/mini-app/adapters/child-mini-app-launcher.ts"
import { layerFsMiniAppFiles } from "./modules/mini-app/adapters/fs-mini-app-files.ts"
import { layerUnixMiniAppSockets } from "./modules/mini-app/adapters/unix-mini-app-sockets.ts"
import { type DrawingPicture, DrawingPainter } from "./modules/session/usecases/drawing-painter.ts"
import { layerFsThemeFiles } from "./modules/theme/adapters/fs-theme-files.ts"
import { layerFsSettingsFile } from "./modules/setting/adapters/fs-settings-file.ts"
import {
  HarnessVariableChanges,
  layerUserHarnessVariables,
} from "./modules/setting/usecases/user-harness-variables.ts"
import { SettingDefaults } from "./modules/setting/usecases/setting-defaults.ts"
import { HarnessVersions } from "./modules/server/usecases/harness-versions.ts"
import type { SkillInstall } from "@ivin/contracts/server"
import { installSkills, skillsFolders } from "./modules/skill/adapters/fs-skill-install.ts"
import { SkillInstallation } from "./modules/skill/usecases/skill-installation.ts"
import { layerServicesWith } from "./rpc/handlers/services.ts"
import { finishOnboarding } from "./modules/onboarding/usecases/finish-onboarding.ts"
import { serveOverClosingPort, serveOverSocket } from "./rpc/serve.ts"
import {
  layerHarnessAfterLoginShellPath,
  LoginShellPath,
} from "./shared/usecases/login-shell-path.ts"
import { layerDatabase } from "./shared/adapters/database.ts"
import { WorkingFolderRoot } from "./modules/project/usecases/working-folder-root.ts"
import { layerFsSessionRecordings } from "./modules/session/adapters/fs-session-recordings.ts"
import { ImageFolder } from "./modules/transcript/usecases/image-folder.ts"
import { ImageStore } from "./modules/transcript/usecases/image-store.ts"
import { FileFolder } from "./modules/transcript/usecases/file-folder.ts"

interface MainPort {
  on(event: "message", listener: (event: { data: unknown }) => void): void
  on(event: "close", listener: () => void): void
  postMessage(data: string): void
  start(): void
}

// Electron adds `parentPort` to `process` inside a utilityProcess.
const { parentPort } = process as unknown as {
  parentPort: {
    on(event: "message", listener: (event: { data: unknown; ports: MainPort[] }) => void): void
    postMessage(message: unknown): void
  }
}

const {
  values: {
    database: databasePath,
    log: logPath,
    home: homePath,
    images: imagesPath,
    files: filesPath,
    skills: skillsPath,
    pnpm: pnpmPath,
    "plugin-tools": pluginToolsPath,
    tsgo: tsgoPath,
    "cli-command": cliCommandPath,
    "plugin-host": pluginHostPath,
    "plugin-host-runtime": pluginHostRuntime,
    "builtin-plugins": builtinPluginsPath,
    safe: safeMode,
  },
} = parseArgs({
  options: {
    database: { type: "string" },
    log: { type: "string" },
    home: { type: "string" },
    images: { type: "string" },
    files: { type: "string" },
    skills: { type: "string" },
    pnpm: { type: "string" },
    "plugin-tools": { type: "string" },
    tsgo: { type: "string" },
    "cli-command": { type: "string" },
    "plugin-host": { type: "string" },
    "plugin-host-runtime": { type: "string" },
    "builtin-plugins": { type: "string" },
    safe: { type: "boolean" },
  },
  strict: false,
})

const fail = (message: string): never => {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}
if (typeof databasePath !== "string") fail("Missing --database <path>")
if (typeof logPath !== "string") fail("Missing --log <path>")
const path = databasePath as string
const layerLogger = layerErrorLogFile(logPath as string)
if (typeof homePath !== "string") fail("Missing --home <path>, the folder of the user's files")
const ivinHome = homePath as string
if (typeof imagesPath !== "string") fail("Missing --images <path>, the folder of the sent images")
const imageFolder = imagesPath as string
if (typeof filesPath !== "string") fail("Missing --files <path>, the folder of the attached files")
const fileFolder = filesPath as string
if (typeof skillsPath !== "string") fail("Missing --skills <path>, the folder of ivin's skills")
const skillsSource = skillsPath as string
if (typeof pnpmPath !== "string") fail("Missing --pnpm <path>, the folder of the pnpm ivin ships")
const pnpmFolder = pnpmPath as string
const serverInfo = { version: pkg.version, homeFolder: homedir() }
const loginShell = process.env["SHELL"] || "/bin/zsh"
const loginShellFolders = Effect.runSync(Deferred.make<ReadonlyArray<string> | null>())
const loginShellPath = { ready: Deferred.await(loginShellFolders) }
// Provided to each layer that waits for it: a sibling in `Layer.mergeAll` would only see the default.
const layerLoginShellPath = Layer.succeed(LoginShellPath)(loginShellPath)
const layerShellCommand =
  typeof cliCommandPath === "string"
    ? layerFsShellCommand({
        command: cliCommandPath,
        home: homedir(),
        folders: ["/usr/local/bin", join(homedir(), ".local", "bin")],
        shellPath: loginShellPath.ready,
      })
    : Layer.empty
// Without them the server runs no plugin's server half.
const layerPluginHost =
  typeof pluginHostPath === "string"
    ? layerPluginHostAfterLoginShellPath(
        layerChildPluginHost(
          typeof pluginHostRuntime === "string" ? pluginHostRuntime : process.execPath,
          pluginHostPath,
        ),
      ).pipe(Layer.provide(layerLoginShellPath))
    : Layer.empty
const socketPath = process.env["IVIN_SOCKET"]
if (socketPath === undefined) fail("Missing IVIN_SOCKET, the path of the CLI socket")

const layerHarnessesById = {
  claude: layerClaude,
  opencode: layerOpenCode,
  agy: layerAgy,
  scripted: layerScripted(demoScript, { cycle: true }),
  "scripted-approval": layerScripted(demoApprovalScript),
  "scripted-question": layerScripted(demoQuestionScript),
  "scripted-pr": layerScripted(demoPrScript),
  "scripted-shot": layerScripted(demoShotScript, {
    turnFor: demoShotTurnFor,
    reportSession: true,
    listCommands: () => Effect.succeed(demoAgentCommands),
  }),
} as const
// Tests and screenshots name one harness, and the server then runs that one alone.
const harnessId = process.env["IVIN_HARNESS"]
if (harnessId !== undefined && !(harnessId in layerHarnessesById)) {
  fail(
    `Unknown IVIN_HARNESS "${harnessId}": expected ${Object.keys(layerHarnessesById)
      .map((id) => `"${id}"`)
      .join(" or ")}.`,
  )
}
const harnessLayers =
  harnessId === undefined
    ? [layerClaude, layerOpenCode, layerAgy]
    : [layerHarnessesById[harnessId as keyof typeof layerHarnessesById]]
// The harnesses that run a program the user installed, found on their login shell's PATH.
const onLoginShellPath =
  harnessId === undefined ||
  harnessId === "claude" ||
  harnessId === "opencode" ||
  harnessId === "agy"

const adoptLoginShellPath = Effect.gen(function* () {
  const shellFolders = yield* readLoginShellPath(loginShell, LOGIN_SHELL_TIMEOUT_MS)
  if (shellFolders === null) {
    yield* Effect.logWarning(`could not read the PATH of ${loginShell}; agents keep the app's`)
  } else {
    yield* Effect.sync(() => {
      process.env["PATH"] = agentPath(process.env["PATH"] ?? "", shellFolders)
    })
  }
  yield* Deferred.succeed(loginShellFolders, shellFolders)
})

// Ports main posts before the database is ready wait here.
let serve: ((port: MainPort) => void) | undefined
let makeThumbnail: ((sessionId: string, imageId: string) => Promise<boolean>) | undefined
const waiting: MainPort[] = []
const launched = new Set<Fiber.Fiber<unknown, unknown>>()

// The desktop app asks for the thumbnail of an image sent before thumbnails were made.
const isThumbnailRequest = (
  data: unknown,
): data is { type: "make-thumbnail"; id: number; sessionId: string; imageId: string } =>
  (data as { type?: unknown } | null)?.type === "make-thumbnail"

const isWebPageReply = (data: unknown): data is WebPageDriverReply =>
  (data as { type?: unknown } | null)?.type === "web-page-reply"

let nextWebPageRequest = 0
const webPageRequests = new Map<
  number,
  { readonly resolve: (value: unknown) => void; readonly reject: (error: PluginCallFailed) => void }
>()

const WEB_PAGE_TIMEOUT_MS = 45_000

const layerDesktopWebPageDriver = Layer.succeed(WebPageDriver)({
  drive: (action: WebPageDriverRequest) =>
    Effect.callback<unknown, PluginCallFailed>((resume) => {
      const id = nextWebPageRequest++
      const timer = setTimeout(() => {
        webPageRequests.delete(id)
        resume(
          Effect.fail(new PluginCallFailed({ reason: "The web page did not answer in time." })),
        )
      }, WEB_PAGE_TIMEOUT_MS)
      webPageRequests.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resume(Effect.succeed(value))
        },
        reject: (error) => {
          clearTimeout(timer)
          resume(Effect.fail(error))
        },
      })
      parentPort.postMessage({ type: "web-page-request", id, action })
      return Effect.sync(() => {
        clearTimeout(timer)
        webPageRequests.delete(id)
      })
    }),
})

const isDrawingReply = (
  data: unknown,
): data is { type: "drawing-reply"; id: number; picture: DrawingPicture } =>
  (data as { type?: unknown } | null)?.type === "drawing-reply"

const DRAWING_PICTURE_WAIT = "15 seconds"
let nextDrawingRequest = 0
const drawingRequests = new Map<number, (picture: DrawingPicture) => void>()

const layerDesktopDrawingPainter = Layer.succeed(DrawingPainter)({
  paint: (pages) =>
    Effect.callback<DrawingPicture>((resume) => {
      const id = nextDrawingRequest++
      drawingRequests.set(id, (picture) => resume(Effect.succeed(picture)))
      parentPort.postMessage({ type: "drawing-request", id, pages })
      return Effect.sync(() => drawingRequests.delete(id))
    }).pipe(
      Effect.timeoutOption(DRAWING_PICTURE_WAIT),
      Effect.map(Option.getOrElse(() => ({ type: "failed" as const }))),
    ),
})

// Each port main hands over is one client; a window reload brings a new one.
parentPort.on("message", ({ data, ports: [port] }) => {
  if ((data as { type?: unknown } | null)?.type === "shutdown") return shutdown()
  if (isWebPageReply(data)) {
    const pending = webPageRequests.get(data.id)
    if (pending === undefined) return
    webPageRequests.delete(data.id)
    if ("error" in data) pending.reject(new PluginCallFailed({ reason: data.error }))
    else pending.resolve(data.result)
    return
  }
  if (isDrawingReply(data)) {
    drawingRequests.get(data.id)?.(data.picture)
    drawingRequests.delete(data.id)
    return
  }
  if (isThumbnailRequest(data)) {
    const { id, sessionId, imageId } = data
    const made = makeThumbnail ? makeThumbnail(sessionId, imageId) : Promise.resolve(false)
    void made.then((done) => parentPort.postMessage({ type: "thumbnail-made", id, made: done }))
    return
  }
  if (!port) return
  if (serve) serve(port)
  else waiting.push(port)
})

const RUN_OPTIONS_WARM_DELAY = "5 seconds"

// Stores, feeds and runs are built once here: every port, and so every window reload, shares them.
const startup = Effect.gen(function* () {
  // Read in the background: only git and agents wait for it, through `LoginShellPath`.
  if (onLoginShellPath) yield* Effect.forkScoped(adoptLoginShellPath)
  else yield* Deferred.succeed(loginShellFolders, null)
  const firstSkillInstall = yield* Deferred.make<void>()
  let skillInstalls: ReadonlyArray<SkillInstall> = []
  const layerSettingsFile = Layer.merge(
    layerFsSettingsFile(ivinHome),
    Layer.succeed(SettingDefaults)(defaultSettingsFor(pkg.version)),
  )
  const harnessVariables = yield* Layer.build(
    layerUserHarnessVariables.pipe(Layer.provide(layerSettingsFile)),
  )
  const context = yield* Layer.build(
    Layer.mergeAll(
      layerServicesWith(layerSessionRuns, layerDesktopWebPageDriver),
      Layer.succeed(SkillInstallation)(
        Effect.map(Deferred.await(firstSkillInstall), () => skillInstalls),
      ),
    ).pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          layerDatabase(path),
          Layer.succeed(ImageFolder)({ path: imageFolder }),
          Layer.succeed(FileFolder)({ path: fileFolder }),
          Layer.succeed(ProjectIconFolder)({ path: join(ivinHome, "project-icons") }),
          Layer.succeed(WorkingFolderRoot)({ path: join(ivinHome, "worktrees") }),
          layerFsSessionRecordings(join(dirname(logPath as string), "sessions")),
          layerHarnesses(
            harnessLayers.map((layer) =>
              layerHarnessAfterLoginShellPath(layer).pipe(
                Layer.provide(layerLoginShellPath),
                Layer.provide(Layer.succeedContext(harnessVariables)),
              ),
            ),
          ),
          layerLoginShellPath,
          layerLogger,
          layerFsKeybindingsFile(ivinHome),
          layerSettingsFile,
          layerFsThemeFiles(ivinHome),
          layerDesktopDrawingPainter,
          layerFsUserPlugins(
            ivinHome,
            pnpmFolder,
            typeof pluginToolsPath === "string" ? pluginToolsPath : undefined,
            {
              safe: safeMode === true,
              ...(typeof tsgoPath === "string" ? { tsgoFolder: tsgoPath } : {}),
            },
          ),
          typeof builtinPluginsPath === "string"
            ? layerFsBuiltinPlugins(builtinPluginsPath)
            : Layer.empty,
          Layer.succeed(BundledTsgoFolder)(typeof tsgoPath === "string" ? tsgoPath : null),
          layerShellCommand,
          layerPluginHost,
          layerFsMiniAppFiles(ivinHome),
          layerChildMiniAppLauncher(ivinHome, pnpmFolder),
          layerUnixMiniAppSockets(ivinHome),
        ),
      ),
    ),
  )
  // The packaged-app tests start on an empty database and must not land on the onboarding.
  if (process.env["IVIN_SKIP_ONBOARDING"] === "1")
    yield* finishOnboarding.pipe(Effect.provide(context))
  yield* Effect.forkScoped(
    runPluginHost().pipe(
      Effect.provide(context),
      Effect.catchCause((cause) => Effect.logError("the plugin host runner stopped", cause)),
    ),
  )
  yield* Effect.forkScoped(
    watchPluginFolders.pipe(
      Effect.provide(context),
      Effect.catchCause((cause) => Effect.logError("the plugin folders watcher stopped", cause)),
    ),
  )
  serve = (port) => {
    const fiber = Effect.runFork(
      serveOverClosingPort(
        {
          onMessage: (handler) => port.on("message", (event) => handler(event.data)),
          onClose: (handler) => port.on("close", handler),
          postMessage: (data) => port.postMessage(data),
        },
        serverInfo,
      ).pipe(Effect.provide(Layer.succeedContext(context))),
    )
    launched.add(fiber)
    fiber.addObserver(() => launched.delete(fiber))
    port.start()
  }
  waiting.splice(0).forEach(serve)
  makeThumbnail = (sessionId, imageId) =>
    Effect.runPromise(
      Effect.flatMap(ImageStore, (store) => store.thumbnail(sessionId, imageId)).pipe(
        Effect.catchCause((cause) =>
          Effect.as(Effect.logWarning("could not make a thumbnail", cause), false),
        ),
        Effect.provide(context),
      ),
    )
  // Main restarts a server that stops, and waits for this before it says the window may connect.
  parentPort.postMessage({ type: "ready" })
  yield* Effect.forkScoped(
    // Again when a variable moves the folder a harness reads its skills from.
    Context.get(harnessVariables, HarnessVariableChanges).pipe(
      Stream.mapEffect(() => skillsFolders),
      Stream.changesWith((a, b) => [...a].join("\n") === [...b].join("\n")),
      Stream.runForEach((folders) =>
        installSkills(skillsSource, folders).pipe(
          Effect.catchCause((cause) =>
            Effect.as(Effect.logError("the skill install stopped", cause), []),
          ),
          Effect.flatMap((installs) => {
            skillInstalls = installs
            return Deferred.succeed(firstSkillInstall, undefined)
          }),
        ),
      ),
      Effect.provide(context),
    ),
  )
  // Listing an agent's models starts its CLI: one at a time, after the launch; the window's own ask lists its harness at once.
  yield* Effect.forkScoped(
    Effect.gen(function* () {
      yield* Effect.sleep(RUN_OPTIONS_WARM_DELAY)
      const harnesses = yield* Harnesses
      yield* Effect.forEach(
        harnesses.providers,
        (provider) =>
          Effect.gen(function* () {
            if (yield* harnesses.installed(provider)) yield* provider.runOptions
          }).pipe(Effect.ignore),
        { concurrency: 1 },
      )
    }).pipe(Effect.provide(context)),
  )
  // After the agents' models are listed, so their programs do not all start at once.
  yield* Effect.forkScoped(
    Effect.flatMap(HarnessVersions, (versions) =>
      versions.checkRegularly({ firstAfter: "30 seconds", every: "3 hours" }),
    ).pipe(
      Effect.provide(context),
      Effect.catchCause((cause) => Effect.logError("the harness update check stopped", cause)),
    ),
  )
  // Fetching origin for every project is slow, so it starts once the window has had time to show.
  yield* Effect.forkScoped(
    Effect.flatMap(WorktreeCleanup, (cleanup) =>
      cleanup.checkRegularly({ firstAfter: "1 minute", every: "6 hours" }),
    ).pipe(
      Effect.provide(context),
      Effect.catchCause((cause) => Effect.logError("the worktree cleanup stopped", cause)),
    ),
  )
  // Without the socket the window still works; only `ivin` commands fail.
  yield* serveOverSocket(socketPath as string, serverInfo).pipe(
    Effect.provide(context),
    Effect.catch((error) =>
      Effect.logError("could not serve the CLI socket", error).pipe(
        // Empty tells this app's agents it serves no socket, rather than sending them to another app.
        Effect.andThen(Effect.sync(() => (process.env["IVIN_SOCKET"] = ""))),
      ),
    ),
  )
  return yield* Effect.never
}).pipe(Effect.scoped)

// The log is where the window's message tells the user to look.
type DatabaseFailureKind = "unreadable" | "cannot-open" | "migration-failed" | "too-new"

const failAfterLogging = (
  message: string,
  database?: { kind: DatabaseFailureKind; detail: string },
) =>
  Effect.logError(message).pipe(
    Effect.andThen(
      Effect.sync(() => {
        if (database === undefined) return fail(message)
        parentPort.postMessage({ type: "database-failed", ...database })
        process.stderr.write(`${message}\n`)
        // Gives the message time to reach main before the process ends.
        setTimeout(() => process.exit(1), 300)
      }),
    ),
  )

const startupFiber = Effect.runFork(
  startup.pipe(
    Effect.catchTags({
      DatabaseSchemaTooNew: (error) =>
        failAfterLogging(error.message, {
          kind: "too-new",
          detail: `schema version ${error.databaseVersion}, this ivin knows up to ${error.knownVersion}`,
        }),
      DatabaseMigrationFailed: (error) =>
        failAfterLogging(error.message, { kind: "migration-failed", detail: error.message }),
      DatabaseUnreadable: (error) =>
        failAfterLogging(error.message, {
          kind: error.damaged ? "unreadable" : "cannot-open",
          detail: error.detail,
        }),
    }),
    Effect.catchCause((cause) => failAfterLogging(Cause.pretty(cause))),
    Effect.provide(layerLogger),
  ),
)

// Closing the scopes runs the finalizers that kill the agent processes; exiting directly would orphan them.
let stopping = false
const shutdown = () => {
  if (stopping) return
  stopping = true
  void Effect.runPromise(
    Fiber.interruptAll([...launched, startupFiber]).pipe(
      // Must exceed the harness kill grace (2 s) and stay under the desktop's 5 s quit timeout.
      Effect.timeout("3 seconds"),
      Effect.ignore,
    ),
  ).finally(() =>
    // A plugin worker stuck in a synchronous native call would hold `process.exit` until it returns.
    hasWorkerStillStopping() ? process.kill(process.pid, "SIGKILL") : process.exit(0),
  )
}
process.on("SIGTERM", shutdown)
