import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  MessageChannelMain,
  nativeTheme,
  net,
  protocol,
  shell,
  utilityProcess,
  type UtilityProcess,
} from "electron"
import { randomBytes } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { access, lstat, mkdir, stat, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { delimiter, dirname, isAbsolute, join } from "node:path"
import { pathToFileURL } from "node:url"
import { appMenuTemplate } from "./app-menu.ts"
import {
  CHECK_FOR_UPDATES,
  DEV_BUILD_ARGUMENT,
  GET_SERVER_STATE,
  GET_STARTUP_NOTICE,
  GET_UPDATE_STATE,
  MOVE_DATABASE_ASIDE,
  LAUNCH_SETTLED,
  OPEN_SETTINGS_FILE,
  OPEN_KEYBINDINGS_FILE,
  PICK_FOLDER,
  PICK_IMAGE,
  PLUGIN_ACTIVITY,
  RESTART_SERVER,
  RESTART_TO_UPDATE,
  RPC_PORT_REPLY,
  RPC_PORT_REQUEST,
  SERVER_STATE,
  OPEN_FOLDER,
  OPEN_PATH,
  SHOW_IN_FOLDER,
  TRASH_PATH,
  UPDATE_STATE,
  WINDOW_LAYOUT,
  COLOR_SCHEME,
  WINDOW_FOCUS,
  GET_WINDOW_FOCUS,
  OPEN_EXTERNAL,
  WEB_LINK,
  WEB_PAGE_ACT,
  WEB_PAGE_BOUNDS,
  WEB_PAGE_CAPTURE,
  WEB_PAGE_CLOSE,
  WEB_PAGE_LOOK,
  WEB_PAGE_NAVIGATE,
  WEB_PAGE_OPEN,
  MINI_APP_WINDOW_OPEN,
  MINI_APP_WINDOW_SHOW,
  MINI_APP_WINDOW_CLOSE,
  MINI_APP_WINDOWS_GET,
  MINI_APP_WINDOWS,
} from "./channels.ts"
import { writeCliCommand } from "./cli-command.ts"
import {
  launchModeFrom,
  parseLaunchRecord,
  SAFE_ARGUMENT,
  type LaunchMode,
  type LaunchRecord,
} from "./launch-mode.ts"
import type { DatabaseFailure } from "@ivin/contracts/server"
import { moveDatabaseAside } from "./move-database-aside.ts"
import { openRefusal } from "./open-refusal.ts"
import { isAppSender } from "./app-sender.ts"
import { isWebUrl, linkTarget } from "./link-target.ts"
import type { ThemeScheme } from "@ivin/contracts/theme"
import { takeDrawingPicture } from "./drawing-picture.ts"
import type { WebPageDriverRequest } from "@ivin/contracts/web-page"
import { createWebPages, type WebPages } from "./web-pages.ts"
import { createMiniAppWindows, type MiniAppWindows } from "./mini-app-windows.ts"
import { agentCursorMsFrom, maxLoadedPagesFrom } from "./web-page-settings.ts"
import { IMAGE_SCHEME, imageRequest } from "./image-protocol.ts"
import { FILE_SCHEME, signedFilePath } from "@ivin/contracts/file-url"
import { createRealpathCache, PLUGIN_SCHEME, pluginFile } from "./plugin-protocol.ts"
import { PLUGIN_BUNDLE_SCHEME, pluginBundleFile } from "./plugin-bundle-protocol.ts"
import { mergeDisabledPlugins, pluginsToBlame, type PluginActivity } from "./plugin-blame.ts"
import { createRestartPolicy } from "./restart-policy.ts"
import { automaticCheckFrom, betaFrom } from "./update-settings.ts"
import { TRAFFIC_LIGHTS, isWindowLayout, windowLayoutFrom } from "./window-layout.ts"
import { colorSchemeFrom, isColorScheme } from "./color-scheme.ts"
import { createUpdater, startSwap } from "./updater.ts"
import type { UpdateState } from "@ivin/contracts/update"

// A dev build keeps its own data, so it never shares a database with the installed app.
const devBuild = !app.isPackaged
if (devBuild && !app.commandLine.hasSwitch("user-data-dir")) {
  app.setPath("userData", join(app.getPath("appData"), "ivin-dev"))
}
if (devBuild) app.setName("ivin Dev")
// The lock is per userData folder, so it comes after the folder is set.
const isFirstInstance = app.requestSingleInstanceLock()
if (!isFirstInstance) app.quit()

const devUrl = process.env["IVIN_DEV_URL"]
const openInBackground = process.env["IVIN_BACKGROUND"] === "1"
// Set before ready: after it, macOS has already activated the app and shown its Dock icon.
if (openInBackground && process.platform === "darwin") app.setActivationPolicy("accessory")

// The server bundle sits at the same place inside the app (asar included) as in the repo.
const serverEntry = app.isPackaged
  ? join(app.getAppPath(), "server/main.js")
  : join(import.meta.dirname, "../../server/dist/main.js")
const pluginHostEntry = app.isPackaged
  ? join(process.resourcesPath, "plugin-host/plugin-host.js")
  : join(import.meta.dirname, "../../server/dist/plugin-host.js")
const cliEntry = app.isPackaged
  ? join(process.resourcesPath, "cli/ivin.js")
  : join(import.meta.dirname, "../../cli/dist/ivin.js")
const builtinPluginsFolder = app.isPackaged
  ? join(process.resourcesPath, "builtin-plugins")
  : join(import.meta.dirname, "../../server/dist/builtin-plugins")
const pnpmFolder = app.isPackaged
  ? join(process.resourcesPath, "pnpm")
  : join(import.meta.dirname, "../../server/dist/pnpm")
const pluginToolsFolder = app.isPackaged
  ? join(process.resourcesPath, "plugin-tools")
  : join(import.meta.dirname, "../../server/dist/plugin-tools")
const tsgoFolder = app.isPackaged
  ? join(process.resourcesPath, "tsgo")
  : join(import.meta.dirname, "../../server/dist/tsgo")
const skillsFolder = app.isPackaged
  ? join(process.resourcesPath, "skills")
  : join(import.meta.dirname, "../../server/skills")
const rendererEntry = app.isPackaged
  ? join(app.getAppPath(), "renderer/index.html")
  : join(import.meta.dirname, "../../../packages/ui/dist/index.html")
const pluginsFolder = app.isPackaged
  ? join(app.getAppPath(), "plugins")
  : join(import.meta.dirname, "../../../plugins")
const appPage = devUrl ?? pathToFileURL(rendererEntry).toString()

process.on("uncaughtException", (error) => {
  console.error(error)
  process.exit(1)
})

type ServerMessage =
  | ({ readonly type: "database-failed" } & DatabaseFailure)
  | { readonly type: "thumbnail-made"; readonly id: number; readonly made: boolean }
  | {
      readonly type: "web-page-request"
      readonly id: number
      readonly action: WebPageDriverRequest
    }
  | {
      readonly type: "drawing-request"
      readonly id: number
      readonly pages: Readonly<Record<ThemeScheme, string>>
    }
  | { readonly type: "ready" }

type ServerState =
  | { readonly kind: "running" }
  | { readonly kind: "restarting" }
  | {
      readonly kind: "gave-up"
      readonly logPath: string
      readonly database?: DatabaseFailure
    }

let server: UtilityProcess | null = null
// The server signs the paths of the files the window may show with it (`file-url.ts`).
const fileUrlKey = randomBytes(32).toString("hex")

const THUMBNAIL_WAIT_MS = 10_000
let nextThumbnailRequest = 0
const thumbnailRequests = new Map<number, (made: boolean) => void>()

// False when the server is not running, takes too long, or the image has no thumbnail.
const askThumbnail = (sessionId: string, imageId: string) =>
  new Promise<boolean>((resolve) => {
    if (!server) return resolve(false)
    const id = nextThumbnailRequest++
    const timer = setTimeout(() => answer(false), THUMBNAIL_WAIT_MS)
    const answer = (made: boolean) => {
      clearTimeout(timer)
      thumbnailRequests.delete(id)
      resolve(made)
    }
    thumbnailRequests.set(id, answer)
    server.postMessage({ type: "make-thumbnail", id, sessionId, imageId })
  })

const IMMUTABLE = "public, max-age=31536000, immutable"

const servedFile = async (file: string, cached = true) => {
  const response = await net.fetch(pathToFileURL(file).toString())
  return new Response(response.body, {
    status: response.status,
    headers: {
      "content-type": response.headers.get("content-type") ?? "",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
      ...(!cached && { "cache-control": "no-store" }),
    },
  })
}
let serverState: ServerState = { kind: "running" }
let databaseFailure: DatabaseFailure | null = null
let startServer: (options?: { readonly manual: boolean }) => void = () => {}

// Registered before ready: the window loads sent images and plugins' files straight from disk.
protocol.registerSchemesAsPrivileged([
  // The composer reads unread messages' images with fetch, from the window's own origin.
  {
    scheme: IMAGE_SCHEME,
    privileges: { standard: true, secure: true, corsEnabled: true, supportFetchAPI: true },
  },
  // Corsed, so the image's context menu can read its pixels to copy it.
  {
    scheme: FILE_SCHEME,
    privileges: { standard: true, secure: true, corsEnabled: true },
  },
  { scheme: PLUGIN_SCHEME, privileges: { standard: true, secure: true } },
  // A module script is fetched with CORS, from the window's own origin.
  {
    scheme: PLUGIN_BUNDLE_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      corsEnabled: true,
      supportFetchAPI: true,
      codeCache: true,
    },
  },
])

const openInSystem = (url: string) => void shell.openExternal(url)

// The window decides where a web link opens, by the user's setting and the session it was clicked in.
const openOutside = (window: BrowserWindow, url: string, otherPlace: boolean) => {
  const target = linkTarget(url, appPage)
  if (target === "web") window.webContents.send(WEB_LINK, { url, otherPlace })
  else if (target === "system") openInSystem(url)
}

let webPages: WebPages | null = null
let miniAppWindows: MiniAppWindows | null = null
let appContents: Electron.WebContents | null = null

type StartupNotice =
  | { readonly _tag: "safeForced" }
  | { readonly _tag: "safeAfterCrash" }
  | { readonly _tag: "reloadedWithout"; readonly plugins: readonly string[] }

let launchMode: LaunchMode = { kind: "normal" }
let launchRecord: LaunchRecord = { startedAt: 0, settled: false, quit: false }
// Safe mode lasts the whole launch, so its notice shows on every load; a reload's shows once.
let nextLoadNotice: StartupNotice | null = null
let currentNotice: StartupNotice | null = null
let activity: PluginActivity[] = []
const unresponsiveReloads = createRestartPolicy()
const crashReloads = createRestartPolicy()

const launchFile = () => join(ivinHome, "launch.json")
const disabledPluginsFile = () => join(ivinHome, "disabled-plugins.json")
const miniAppWindowsFile = () => join(ivinHome, "mini-app-windows.json")

const readFileOrNull = (file: string) => {
  try {
    return readFileSync(file, "utf8")
  } catch {
    return null
  }
}

const writeAtomically = (file: string, text: string) => {
  try {
    mkdirSync(ivinHome, { recursive: true, mode: 0o700 })
    const temporary = `${file}.${process.pid}.tmp`
    writeFileSync(temporary, text)
    renameSync(temporary, file)
  } catch (error) {
    console.error(`could not write ${file}`, error)
  }
}

const saveLaunchRecord = (patch: Partial<LaunchRecord>) => {
  launchRecord = { ...launchRecord, ...patch }
  writeAtomically(launchFile(), `${JSON.stringify(launchRecord)}\n`)
}

const safeNotice = (mode: LaunchMode): StartupNotice | null =>
  mode.kind === "normal"
    ? null
    : mode.reason === "forced"
      ? { _tag: "safeForced" }
      : { _tag: "safeAfterCrash" }

const reloadWithout = (window: BrowserWindow) => {
  if (launchMode.kind === "safe") return
  const blamed = pluginsToBlame(activity, Date.now())
  if (unresponsiveReloads(Date.now(), true) === "give-up") return
  if (blamed.length > 0) {
    writeAtomically(
      disabledPluginsFile(),
      `${JSON.stringify(mergeDisabledPlugins(readFileOrNull(disabledPluginsFile()), blamed))}\n`,
    )
    nextLoadNotice = { _tag: "reloadedWithout", plugins: blamed }
  }
  window.webContents.reload()
}

const createWindow = async () => {
  const settings = readSettings()
  nativeTheme.themeSource = colorSchemeFrom(settings)
  const window = new BrowserWindow({
    width: 960,
    height: 640,
    show: false,
    ...(process.platform === "darwin" && {
      titleBarStyle: "hiddenInset" as const,
      trafficLightPosition: TRAFFIC_LIGHTS[windowLayoutFrom(settings)],
    }),
    webPreferences: {
      preload: join(import.meta.dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: devBuild ? [DEV_BUILD_ARGUMENT] : [],
      // A window never shown must still render for e2e and `shot`.
      backgroundThrottling: !openInBackground,
    },
  })
  // A link the window did not route itself, such as a plugin's `window.open`; ⌘-click opens a background tab.
  window.webContents.setWindowOpenHandler(({ url, disposition }) => {
    openOutside(window, url, disposition === "background-tab")
    return { action: "deny" }
  })
  webPages = createWebPages({
    window,
    appPage,
    openInSystem,
    maxLoaded: () => maxLoadedPagesFrom(readSettings()),
    agentCursorMs: () => agentCursorMsFrom(readSettings()),
  })
  appContents = window.webContents
  miniAppWindows ??= createMiniAppWindows({
    appPage,
    openInSystem,
    background: openInBackground,
    readBounds: () => readFileOrNull(miniAppWindowsFile()),
    writeBounds: (text) => writeAtomically(miniAppWindowsFile(), text),
    onChange: (entries) => {
      if (appContents !== null && !appContents.isDestroyed())
        appContents.send(MINI_APP_WINDOWS, entries)
    },
  })
  // A mini-app's window lives on the runs the window holds.
  window.on("closed", () => miniAppWindows?.closeAll())
  window.webContents.on("did-start-navigation", (details) => {
    if (!details.isMainFrame || details.isSameDocument) return
    webPages?.closeAll()
    currentNotice = nextLoadNotice ?? safeNotice(launchMode)
    nextLoadNotice = null
    activity = []
  })
  window.on("unresponsive", () => reloadWithout(window))
  window.webContents.on("render-process-gone", (_event, { reason, exitCode }) => {
    console.error(`the window's renderer is gone: ${reason} (exit code ${exitCode})`)
    if (reason === "clean-exit" || crashReloads(Date.now(), true) === "give-up") return
    window.webContents.reload()
  })
  window.on("focus", () => window.webContents.send(WINDOW_FOCUS, true))
  window.on("blur", () => window.webContents.send(WINDOW_FOCUS, false))
  window.webContents.on("will-navigate", (event) => {
    if (linkTarget(event.url, appPage) === "app") return
    event.preventDefault()
    openOutside(window, event.url, false)
  })
  // A drawing's frame shows only the page the window gave it.
  window.webContents.on("will-frame-navigate", (event) => {
    if (!event.isMainFrame) event.preventDefault()
  })
  // Any show call, even showInactive, raises the window above other apps.
  if (!openInBackground) window.once("ready-to-show", () => window.show())
  if (devUrl) {
    // The Vite dev server may start after the window opens.
    window.webContents.on("did-fail-load", () => setTimeout(() => void window.loadURL(devUrl), 500))
    await window.loadURL(devUrl).catch(() => undefined)
  } else {
    await window.loadFile(rendererEntry)
  }
}

type Sender = Electron.IpcMainEvent | Electron.IpcMainInvokeEvent
const fromApp = (event: Sender) => isAppSender(event, appContents, appPage)
const onFromApp = (
  channel: string,
  listener: (event: Electron.IpcMainEvent, ...args: any[]) => void,
) =>
  ipcMain.on(channel, (event, ...args) => {
    if (fromApp(event)) listener(event, ...args)
  })
const handleFromApp = (
  channel: string,
  listener: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown,
) =>
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromApp(event)) throw new Error(`${channel} is served to the app's own page only`)
    return listener(event, ...args)
  })

// One channel per request: the renderer asks again after each reload.
onFromApp(RPC_PORT_REQUEST, (event, id: unknown) => {
  // The window asks again once the restarted server is back.
  if (!server) return
  const { port1, port2 } = new MessageChannelMain()
  server.postMessage({}, [port1])
  event.sender.postMessage(RPC_PORT_REPLY, id, [port2])
})

handleFromApp(GET_STARTUP_NOTICE, () => currentNotice)
onFromApp(PLUGIN_ACTIVITY, (_event, value: { id?: unknown; phase?: unknown }) => {
  if (typeof value?.id !== "string") return
  if (value.phase !== "activating" && value.phase !== "activated") return
  activity.push({ at: Date.now(), id: value.id, phase: value.phase })
  if (activity.length > 500) activity.splice(0, activity.length - 500)
})
onFromApp(WINDOW_LAYOUT, (event, layout: unknown) => {
  if (process.platform !== "darwin" || !isWindowLayout(layout)) return
  BrowserWindow.fromWebContents(event.sender)?.setWindowButtonPosition(TRAFFIC_LIGHTS[layout])
})
onFromApp(COLOR_SCHEME, (_event, scheme: unknown) => {
  if (isColorScheme(scheme)) nativeTheme.themeSource = scheme
})
handleFromApp(
  GET_WINDOW_FOCUS,
  (event) => BrowserWindow.fromWebContents(event.sender)?.isFocused() ?? false,
)
onFromApp(LAUNCH_SETTLED, () => {
  if (!launchRecord.settled) saveLaunchRecord({ settled: true })
  startUpdates()
})

onFromApp(WEB_PAGE_OPEN, (event, key: unknown, url: unknown, project: unknown) => {
  webPages?.open(key, url, project)
})
onFromApp(WEB_PAGE_BOUNDS, (event, key: string, bounds: unknown) => {
  webPages?.setBounds(key, bounds)
})
onFromApp(WEB_PAGE_NAVIGATE, (event, key: string, url: unknown) => {
  webPages?.navigate(key, url)
})
onFromApp(WEB_PAGE_ACT, (event, key: string, action: unknown) => {
  webPages?.act(key, action)
})
onFromApp(WEB_PAGE_CLOSE, (event, key: string) => {
  webPages?.close(key)
})
onFromApp(WEB_PAGE_LOOK, (event, look: unknown) => {
  webPages?.setLook(look)
})
handleFromApp(WEB_PAGE_CAPTURE, (event, key: string) => webPages?.capture(key) ?? null)
onFromApp(MINI_APP_WINDOW_OPEN, (event, entry: unknown) => {
  miniAppWindows?.open(entry)
})
onFromApp(MINI_APP_WINDOW_SHOW, (event, key: unknown, content: unknown) => {
  miniAppWindows?.show(key, content)
})
onFromApp(MINI_APP_WINDOW_CLOSE, (event, key: unknown) => {
  miniAppWindows?.close(key)
})
handleFromApp(MINI_APP_WINDOWS_GET, () => miniAppWindows?.list() ?? [])
handleFromApp(OPEN_EXTERNAL, async (event, url: unknown) => {
  if (!isWebUrl(url)) return "Only a web address opens in the default browser."
  return shell.openExternal(url).then(
    () => null,
    (error: unknown) => String(error),
  )
})

handleFromApp(PICK_FOLDER, async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender)
  // Only macOS picks a folder or a file in one dialog; elsewhere it would lose the folders.
  const options =
    process.platform === "darwin"
      ? {
          properties: ["openDirectory" as const, "openFile" as const],
          filters: [{ name: "Workspace", extensions: ["code-workspace"] }],
        }
      : { properties: ["openDirectory" as const] }
  const result = await (window
    ? dialog.showOpenDialog(window, options)
    : dialog.showOpenDialog(options))
  return result.canceled ? null : (result.filePaths[0] ?? null)
})

handleFromApp(PICK_IMAGE, async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender)
  const options = {
    properties: ["openFile" as const],
    filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "svg"] }],
  }
  const result = await (window
    ? dialog.showOpenDialog(window, options)
    : dialog.showOpenDialog(options))
  return result.canceled ? null : (result.filePaths[0] ?? null)
})

app.on("window-all-closed", () => app.quit())
const SERVER_STOP_TIMEOUT_MS = 5_000
let serverStopped = false
let quitting = false
app.on("before-quit", () => {
  quitting = true
  // A second instance quits at once and must not overwrite the first one's record.
  if (launchRecord.startedAt > 0) saveLaunchRecord({ quit: true })
})
app.on("will-quit", (event) => {
  const stopping = server
  if (serverStopped || !stopping) return
  event.preventDefault()
  serverStopped = true
  const timer = setTimeout(() => {
    stopping.kill()
    app.quit()
  }, SERVER_STOP_TIMEOUT_MS)
  stopping.once("exit", () => {
    clearTimeout(timer)
    app.quit()
  })
  stopping.postMessage({ type: "shutdown" })
})

app.on("second-instance", () => {
  if (openInBackground) return
  // Not the window a drawing's picture is taken in.
  const window = BrowserWindow.getAllWindows().find((one) => !one.webContents.isOffscreen())
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
})

const ivinHome = process.env["IVIN_HOME"] ?? join(homedir(), app.isPackaged ? ".ivin" : ".ivin-dev")
const databaseFile = join(app.getPath("userData"), "ivin.db")
const logPath = join(ivinHome, "logs", "ivin.log")

const setServerState = (state: ServerState) => {
  serverState = state
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send(SERVER_STATE, state)
}
handleFromApp(GET_SERVER_STATE, () => serverState)
handleFromApp(RESTART_SERVER, () => {
  if (serverState.kind !== "gave-up") return
  setServerState({ kind: "restarting" })
  startServer({ manual: true })
})

handleFromApp(MOVE_DATABASE_ASIDE, () => {
  if (serverState.kind !== "gave-up" || serverState.database?.kind !== "unreadable") {
    return "The database cannot be moved aside now."
  }
  try {
    moveDatabaseAside(databaseFile, new Date())
  } catch {
    return "Could not move the database aside. Quit ivin and rename ivin.db yourself."
  }
  setServerState({ kind: "restarting" })
  startServer({ manual: true })
  return null
})

// Only a packaged macOS arm64 build ships a zip an update can replace itself with.
const updatesEnabled = app.isPackaged && process.platform === "darwin" && process.arch === "arm64"
const settingsFile = join(ivinHome, "settings.json")
// Contents/MacOS/ivin sits two folders inside ivin.app.
const appBundle = dirname(dirname(dirname(app.getPath("exe"))))
const readSettings = () => {
  try {
    return readFileSync(settingsFile, "utf8")
  } catch {
    return null
  }
}
// Off the launch's path: the first check starts once the window has settled, or after this at the latest.
const UPDATE_START_LIMIT_MS = 60_000
let updatesStarted = false
const startUpdates = () => {
  if (!updatesEnabled || updatesStarted) return
  updatesStarted = true
  updater.start()
}
let relaunchToUpdate = false
const updater = createUpdater({
  releasesUrl:
    process.env["IVIN_UPDATE_URL"] ?? "https://api.github.com/repos/pchmn-labs/ivin/releases",
  current: app.getVersion(),
  bundle: appBundle,
  folder: join(app.getPath("userData"), "updates"),
  autoCheck: () => automaticCheckFrom(readSettings()),
  beta: () => betaFrom(readSettings(), app.getVersion()),
  onState: (state) => {
    for (const window of BrowserWindow.getAllWindows()) window.webContents.send(UPDATE_STATE, state)
  },
})
const shownUpdateState = (): UpdateState =>
  updatesEnabled ? updater.state() : { kind: "unavailable", current: app.getVersion() }
handleFromApp(GET_UPDATE_STATE, shownUpdateState)
handleFromApp(CHECK_FOR_UPDATES, async () => {
  if (updatesEnabled) await updater.check({ manual: true })
  return shownUpdateState()
})
handleFromApp(RESTART_TO_UPDATE, () => {
  if (updater.state().kind !== "ready") return
  relaunchToUpdate = true
  app.quit()
})
app.on("quit", () => {
  const staged = updater.staged()
  if (!staged) return
  startSwap({
    pid: process.pid,
    target: appBundle,
    staged: staged.bundle,
    relaunch: relaunchToUpdate,
    args: process.argv.slice(1),
  })
})

// Null once opened, else why not.
const openIvinFile = async (name: string, empty: string): Promise<string | null> => {
  const file = join(ivinHome, name)
  try {
    await mkdir(ivinHome, { recursive: true, mode: 0o700 })
    // The system has nothing to open until the file is first changed.
    await writeFile(file, empty, { flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error
    })
  } catch (error) {
    return String(error)
  }
  const failure = await shell.openPath(file)
  return failure === "" ? null : `could not open ${file}: ${failure}`
}

handleFromApp(OPEN_SETTINGS_FILE, () => openIvinFile("settings.json", "{}\n"))
handleFromApp(OPEN_KEYBINDINGS_FILE, () => openIvinFile("keybindings.json", "[]\n"))

// Null when `path` is an absolute path to an existing file, or to a folder when `folders` is set.
const fileProblem = async (path: unknown, folders = false): Promise<string | null> => {
  if (typeof path !== "string" || !isAbsolute(path))
    return "Could not open the file: its path is not absolute."
  const found = await stat(path).then(
    (entry) => entry.isFile() || (folders && entry.isDirectory()),
    () => false,
  )
  return found
    ? null
    : `Could not open ${path}: it is not a ${folders ? "file or folder" : "file"} that exists.`
}

handleFromApp(SHOW_IN_FOLDER, async (_event, path: string) => {
  const problem = await fileProblem(path, true)
  if (problem === null) shell.showItemInFolder(path)
  return problem
})

handleFromApp(OPEN_PATH, async (_event, path: string) => {
  const problem = await fileProblem(path)
  if (problem !== null) return problem
  const refusal = await openRefusal(path)
  if (refusal !== null) return refusal
  const failure = await shell.openPath(path)
  return failure === "" ? null : `could not open ${path}: ${failure}`
})

handleFromApp(OPEN_FOLDER, async (_event, path: unknown): Promise<boolean | string> => {
  if (typeof path !== "string" || !isAbsolute(path)) return false
  const isFolder = await stat(path).then(
    (entry) => entry.isDirectory(),
    () => false,
  )
  // A macOS bundle is a folder that `shell.openPath` would run (ADR-0015).
  if (!isFolder || path.toLowerCase().replace(/\/+$/, "").endsWith(".app")) return false
  const failure = await shell.openPath(path)
  return failure === "" ? true : `Could not open ${path}: ${failure}`
})

handleFromApp(TRASH_PATH, async (_event, path: unknown) => {
  if (typeof path !== "string" || !isAbsolute(path))
    return "Could not move to the trash: the path is not absolute."
  // lstat, so a symlink is trashed itself and a dangling one still counts.
  const found = await lstat(path).then(
    () => true,
    () => false,
  )
  if (!found) return `Could not move ${path} to the trash: it does not exist.`
  return shell.trashItem(path).then(
    () => null,
    (error: unknown) => String(error),
  )
})

void app.whenReady().then(() => {
  if (!isFirstInstance) return
  if (devBuild) {
    app.dock?.setIcon(join(import.meta.dirname, "../build/icon.png"))
    app.dock?.setBadge("DEV")
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(appMenuTemplate(process.platform)))
  const imageFolder = join(app.getPath("userData"), "images")
  const fileFolder = join(app.getPath("userData"), "files")
  protocol.handle(IMAGE_SCHEME, async (request) => {
    const image = imageRequest(imageFolder, request.url)
    if (!image) return new Response(null, { status: 404 })
    const { thumbnail } = image
    if (thumbnail === null) return servedFile(image.file)
    const exists = await access(thumbnail).then(
      () => true,
      () => false,
    )
    // An image sent before thumbnails were made shows whole until the server makes one.
    if (exists || (await askThumbnail(image.sessionId, image.imageId))) return servedFile(thumbnail)
    // Not kept under the thumbnail's URL, so the thumbnail shows once it is made.
    return servedFile(image.file, false)
  })
  protocol.handle(FILE_SCHEME, (request) => {
    const path = signedFilePath(fileUrlKey, request.url)
    return path === null ? new Response(null, { status: 404 }) : servedFile(path)
  })
  // A packaged app's plugin assets change only with the app, which an update installs in a new process.
  const pluginFolders = app.isPackaged ? createRealpathCache() : undefined
  protocol.handle(PLUGIN_SCHEME, async (request) => {
    const file = await pluginFile(pluginsFolder, request.url, pluginFolders)
    if (!file) return new Response(null, { status: 404 })
    const response = await net.fetch(pathToFileURL(file).toString())
    if (!app.isPackaged) return response
    return new Response(response.body, {
      status: response.status,
      headers: { ...Object.fromEntries(response.headers), "cache-control": IMMUTABLE },
    })
  })
  const bundleFolder = join(ivinHome, "cache", "plugins")
  protocol.handle(PLUGIN_BUNDLE_SCHEME, async (request) => {
    const file = pluginBundleFile(bundleFolder, builtinPluginsFolder, request.url)
    if (!file) return new Response(null, { status: 404 })
    const response = await net.fetch(pathToFileURL(file).toString())
    return new Response(response.body, {
      status: response.status,
      headers: {
        "content-type": "text/javascript",
        "access-control-allow-origin": "*",
        // A bundle's file name is the hash of its content.
        "cache-control": IMMUTABLE,
      },
    })
  })
  const cliFolder = join(app.getPath("userData"), "bin")
  const compileCache = join(app.getPath("userData"), "node-compile-cache")
  const cliCommand = writeCliCommand(cliFolder, process.execPath, cliEntry, compileCache)
  launchMode = launchModeFrom(
    parseLaunchRecord(readFileOrNull(launchFile())),
    process.argv.slice(1),
  )
  saveLaunchRecord({ startedAt: Date.now(), settled: false, quit: false })
  const serverArgs = [
    ...(launchMode.kind === "safe" ? [SAFE_ARGUMENT] : []),
    "--database",
    databaseFile,
    "--log",
    logPath,
    "--home",
    ivinHome,
    "--images",
    imageFolder,
    "--files",
    fileFolder,
    "--skills",
    skillsFolder,
    "--pnpm",
    pnpmFolder,
    "--plugin-tools",
    pluginToolsFolder,
    "--tsgo",
    tsgoFolder,
    "--cli-command",
    cliCommand,
    "--builtin-plugins",
    builtinPluginsFolder,
    "--plugin-host",
    pluginHostEntry,
    "--plugin-host-runtime",
    process.execPath,
  ]
  let nextRestart = createRestartPolicy()
  startServer = (options) => {
    if (options?.manual) nextRestart = createRestartPolicy()
    databaseFailure = null
    const started = utilityProcess.fork(serverEntry, serverArgs, {
      serviceName: "ivin-server",
      stdio: "inherit",
      env: {
        ...process.env,
        IVIN_SOCKET: join(ivinHome, "run", "ivin.sock"),
        // Not NODE_COMPILE_CACHE, which every agent and shell the server starts would inherit.
        IVIN_COMPILE_CACHE: compileCache,
        IVIN_FILE_URL_KEY: fileUrlKey,
        PATH: [cliFolder, process.env["PATH"]].filter(Boolean).join(delimiter),
      },
    })
    server = started
    let answered = false
    started.on("message", (message: ServerMessage) => {
      if (message.type === "thumbnail-made") {
        thumbnailRequests.get(message.id)?.(message.made)
        return
      }
      if (message.type === "web-page-request") {
        const { id, action } = message
        const reply = (payload: { result: unknown } | { error: string }) => {
          if (server === started) started.postMessage({ type: "web-page-reply", id, ...payload })
        }
        if (webPages === null) {
          reply({ error: "No desktop window is open." })
          return
        }
        void webPages.drive(action).then(
          (result) => reply({ result }),
          (error) => reply({ error: error instanceof Error ? error.message : String(error) }),
        )
        return
      }
      if (message.type === "drawing-request") {
        const { id, pages } = message
        const scheme: ThemeScheme = nativeTheme.shouldUseDarkColors ? "dark" : "light"
        void takeDrawingPicture(pages[scheme])
          .then((data) => (data === null ? { type: "empty" } : { type: "taken", scheme, data }))
          .catch((error: unknown) => {
            console.error("could not take a drawing's picture", error)
            return { type: "failed" }
          })
          .then((picture) => {
            if (server === started) started.postMessage({ type: "drawing-reply", id, picture })
          })
        return
      }
      if (message.type === "database-failed") {
        databaseFailure = { kind: message.kind, detail: String(message.detail) }
        return
      }
      if (message.type !== "ready") return
      answered = true
      if (serverState.kind !== "running") setServerState({ kind: "running" })
    })
    started.once("exit", () => {
      if (server === started) server = null
      if (quitting || serverStopped) return
      if (nextRestart(Date.now(), answered) === "give-up") {
        setServerState({
          kind: "gave-up",
          logPath,
          ...(databaseFailure && { database: databaseFailure }),
        })
        return
      }
      setServerState({ kind: "restarting" })
      startServer()
    })
  }
  startServer()
  setTimeout(startUpdates, UPDATE_START_LIMIT_MS)
  return createWindow()
})
