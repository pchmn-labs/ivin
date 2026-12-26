import type { DatabaseFailure } from "@ivin/contracts/server"
import type { UpdateState } from "@ivin/contracts/update"

export type ServerState =
  | { readonly kind: "running" }
  | { readonly kind: "restarting" }
  | {
      readonly kind: "gave-up"
      readonly logPath: string
      readonly database?: DatabaseFailure
    }

// A page of the browser view, as the desktop app reports it.
export interface DesktopWebPageState {
  readonly url: string
  readonly title: string
  readonly canGoBack: boolean
  readonly canGoForward: boolean
  readonly loading: boolean
  // Chromium's name for why the page did not load, such as `ERR_NAME_NOT_RESOLVED`.
  readonly failure: string | null
  // Loading again after sleeping: the page's view stays hidden, and `capture` gives its last look.
  readonly waking: boolean
  // What the agent does on the page, until a moment after its last call; null when it does nothing.
  readonly agent: string | null
  // The turn of the agent's last call on the page.
  readonly agentTurn: { readonly sessionId: string; readonly turn: number } | null
}

export interface DesktopWebPageBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

// A mini-app's window of its own; `key` names its run, so a reloaded window holds it again.
export interface DesktopMiniAppWindow {
  readonly key: string
  readonly appId: string
  readonly folder: string | null
  readonly project: string | null
}

// What a mini-app's window shows: the page at `url` once the mini-app answers, else `status`.
export interface DesktopMiniAppWindowContent {
  readonly url?: string
  readonly status: {
    readonly name: string
    readonly letter: string
    readonly line: string
    readonly tone: "muted" | "danger"
    readonly busy: boolean
    readonly colors: {
      readonly background: string
      readonly text: string
      readonly muted: string
      readonly danger: string
      readonly tile: string
      readonly tileText: string
    }
    readonly font: string
  }
}

declare global {
  interface Window {
    // Exposed by apps/desktop/src/preload.ts.
    readonly ivin: {
      readonly pickFolder: () => Promise<string | null>
      // Where a dropped or pasted file is on disk, or "" when it has no file there.
      readonly pathForFile: (file: File) => string
      // The path of the PNG, JPEG, WebP or SVG file the user picked, or null if they cancelled.
      readonly pickImage: () => Promise<string | null>
      // Null once opened, else why the system could not open the file.
      readonly openSettingsFile: () => Promise<string | null>
      readonly openKeybindingsFile: () => Promise<string | null>
      // Node's `process.platform`.
      readonly platform: string
      // True in a build that is not packaged.
      readonly devBuild: boolean
      // Opens the system's file manager on the folder of the file or folder at `path`, with it selected.
      // Null once opened, else why the system could not.
      readonly showInFolder: (path: string) => Promise<string | null>
      // Opens the file at `path` with its type's default app. Null once opened, else why not.
      readonly openPath: (path: string) => Promise<string | null>
      // Opens the folder at `path` in the system's file manager. True once opened, false when `path`
      // is not an existing folder, else why the system could not.
      readonly openFolder: (path: string) => Promise<boolean | string>
      // Moves the file or folder at `path` to the system trash. Null once moved, else why not.
      readonly trashPath: (path: string) => Promise<string | null>
      readonly getServerState: () => Promise<ServerState>
      readonly restartServer: () => Promise<void>
      // Null once done, else why not.
      readonly moveDatabaseAside: () => Promise<string | null>
      // Returns the function that stops listening.
      readonly onServerState: (listener: (state: ServerState) => void) => () => void
      readonly getUpdateState: () => Promise<UpdateState>
      // Runs a check now, and resolves with the state it ends in.
      readonly checkForUpdates: () => Promise<UpdateState>
      readonly restartToUpdate: () => Promise<void>
      readonly onUpdateState: (listener: (state: UpdateState) => void) => () => void
      // A `StartupNotice` from @ivin/contracts/plugin, or null when the window started as usual.
      readonly getStartupNotice: () => Promise<unknown>
      // Lets the desktop app name the plugin a window that stops answering was running.
      readonly reportPluginActivity: (activity: {
        readonly id: string
        readonly phase: "activating" | "activated"
      }) => void
      // The window rendered with every initial plugin active.
      readonly reportSettled: () => void
      // Moves the macOS traffic lights onto the layout's top row.
      readonly setWindowLayout: (layout: "panels" | "plane") => void
      // Sets the light or dark appearance every page of the app follows through `prefers-color-scheme`.
      readonly setColorScheme: (scheme: "system" | "light" | "dark") => void
      // Whether the OS window has the focus, a web page view inside it included.
      readonly getWindowFocused: () => Promise<boolean>
      readonly onWindowFocus: (listener: (focused: boolean) => void) => () => void
      // Opens an http or https address in the system's default browser. Null once opened, else why not.
      readonly openExternal: (url: string) => Promise<string | null>
      // A web link the window did not route itself, such as a plugin's `window.open`; `otherPlace` when ⌘ was held.
      readonly onWebLink: (
        listener: (link: { readonly url: string; readonly otherPlace: boolean }) => void,
      ) => () => void
      // Web pages the desktop app lays over the window, each held by a key the window picks.
      readonly webPages: {
        // Creates the page at `url` unless one has the key, and reports its state either way.
        // With `project`, a page it creates uses that project's own storage.
        readonly open: (key: string, url: string, project?: string) => void
        // In the window's CSS pixels; null hides the page.
        readonly setBounds: (key: string, bounds: DesktopWebPageBounds | null) => void
        readonly navigate: (key: string, url: string) => void
        readonly act: (
          key: string,
          action: "back" | "forward" | "reload" | "stop" | "focus",
        ) => void
        // A PNG data URL of what the page shows, or null.
        readonly capture: (key: string) => Promise<string | null>
        readonly close: (key: string) => void
        // The window's tokens the agent's cues over a page draw with.
        readonly setLook?: (look: Record<string, string>) => void
        readonly onState: (
          listener: (key: string, state: DesktopWebPageState) => void,
        ) => () => void
        // A link the page opens in a new window, which the window loads in that page or sends out.
        readonly onNewWindow: (listener: (key: string, url: string) => void) => () => void
      }
      // Mini-app windows the desktop app opens beside the window, each with no access to ivin.
      readonly miniAppWindows: {
        // Brings the window with this key forward, or opens one.
        readonly open: (window: DesktopMiniAppWindow) => void
        readonly show: (key: string, content: DesktopMiniAppWindowContent) => void
        readonly close: (key: string) => void
        readonly list: () => Promise<ReadonlyArray<DesktopMiniAppWindow>>
        // The open windows, after each one opens or closes.
        readonly onChange: (
          listener: (windows: ReadonlyArray<DesktopMiniAppWindow>) => void,
        ) => () => void
      }
    }
  }
}
