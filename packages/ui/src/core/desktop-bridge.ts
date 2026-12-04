import type { UpdateState } from "@ivin/contracts/update"

export type ServerState =
  | { readonly kind: "running" }
  | { readonly kind: "restarting" }
  | {
      readonly kind: "gave-up"
      readonly logPath: string
      // Why the database stopped the server, when it did.
      readonly database?: { readonly message: string; readonly canMoveAside: boolean }
    }

declare global {
  interface Window {
    // Exposed by apps/desktop/src/preload.ts.
    readonly ivin: {
      readonly pickFolder: () => Promise<string | null>
      // The path of the PNG, JPEG, WebP or SVG file the user picked, or null if they cancelled.
      readonly pickImage: () => Promise<string | null>
      // Null once opened, else why the system could not open the file.
      readonly openSettingsFile: () => Promise<string | null>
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
      // Renames the unreadable database to `ivin.db.corrupt-<date>` and starts the server on a new
      // one. Null once done, else why not.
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
    }
  }
}
