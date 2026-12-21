import { contextBridge, ipcRenderer, webUtils } from "electron"
import {
  CHECK_FOR_UPDATES,
  DEV_BUILD_ARGUMENT,
  GET_SERVER_STATE,
  GET_STARTUP_NOTICE,
  GET_UPDATE_STATE,
  LAUNCH_SETTLED,
  OPEN_SETTINGS_FILE,
  OPEN_KEYBINDINGS_FILE,
  PICK_FOLDER,
  PICK_IMAGE,
  PLUGIN_ACTIVITY,
  MOVE_DATABASE_ASIDE,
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
  OPEN_EXTERNAL,
  WEB_LINK,
  WEB_PAGE_NEW_WINDOW,
  WEB_PAGE_ACT,
  WEB_PAGE_BOUNDS,
  WEB_PAGE_CAPTURE,
  WEB_PAGE_CLOSE,
  WEB_PAGE_LOOK,
  WEB_PAGE_NAVIGATE,
  WEB_PAGE_OPEN,
  WEB_PAGE_STATE,
  MINI_APP_WINDOW_OPEN,
  MINI_APP_WINDOW_SHOW,
  MINI_APP_WINDOW_CLOSE,
  MINI_APP_WINDOWS_GET,
  MINI_APP_WINDOWS,
  WINDOW_FOCUS,
  GET_WINDOW_FOCUS,
} from "./channels.ts"

// The page cannot reach ipcRenderer, and a MessagePort cannot cross contextBridge: relay by window messages.
window.addEventListener("message", (event) => {
  const data = event.data as { type?: unknown; id?: unknown } | null
  if (event.source === window && data?.type === "ivin:request-rpc-port") {
    ipcRenderer.send(RPC_PORT_REQUEST, data.id)
  }
})

ipcRenderer.on(RPC_PORT_REPLY, (event, id: unknown) => {
  window.postMessage({ type: "ivin:rpc-port", id }, "*", [...event.ports])
})

contextBridge.exposeInMainWorld("ivin", {
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke(PICK_FOLDER),
  pathForFile: (file: File): string => webUtils.getPathForFile(file),
  pickImage: (): Promise<string | null> => ipcRenderer.invoke(PICK_IMAGE),
  openSettingsFile: (): Promise<string | null> => ipcRenderer.invoke(OPEN_SETTINGS_FILE),
  openKeybindingsFile: (): Promise<string | null> => ipcRenderer.invoke(OPEN_KEYBINDINGS_FILE),
  platform: process.platform,
  devBuild: process.argv.includes(DEV_BUILD_ARGUMENT),
  showInFolder: (path: string): Promise<string | null> => ipcRenderer.invoke(SHOW_IN_FOLDER, path),
  openPath: (path: string): Promise<string | null> => ipcRenderer.invoke(OPEN_PATH, path),
  openFolder: (path: string): Promise<boolean | string> => ipcRenderer.invoke(OPEN_FOLDER, path),
  trashPath: (path: string): Promise<string | null> => ipcRenderer.invoke(TRASH_PATH, path),
  getServerState: (): Promise<unknown> => ipcRenderer.invoke(GET_SERVER_STATE),
  restartServer: (): Promise<void> => ipcRenderer.invoke(RESTART_SERVER),
  moveDatabaseAside: (): Promise<string | null> => ipcRenderer.invoke(MOVE_DATABASE_ASIDE),
  onServerState: (listener: (state: unknown) => void): (() => void) => {
    const relay = (_event: unknown, state: unknown) => listener(state)
    ipcRenderer.on(SERVER_STATE, relay)
    return () => ipcRenderer.removeListener(SERVER_STATE, relay)
  },
  getStartupNotice: (): Promise<unknown> => ipcRenderer.invoke(GET_STARTUP_NOTICE),
  reportPluginActivity: (event: { id: string; phase: "activating" | "activated" }): void =>
    ipcRenderer.send(PLUGIN_ACTIVITY, event),
  reportSettled: (): void => ipcRenderer.send(LAUNCH_SETTLED),
  setWindowLayout: (layout: "panels" | "plane"): void => ipcRenderer.send(WINDOW_LAYOUT, layout),
  setColorScheme: (scheme: "system" | "light" | "dark"): void =>
    ipcRenderer.send(COLOR_SCHEME, scheme),
  getWindowFocused: (): Promise<boolean> => ipcRenderer.invoke(GET_WINDOW_FOCUS),
  onWindowFocus: (listener: (focused: boolean) => void): (() => void) => {
    const relay = (_event: unknown, focused: boolean) => listener(focused)
    ipcRenderer.on(WINDOW_FOCUS, relay)
    return () => ipcRenderer.removeListener(WINDOW_FOCUS, relay)
  },
  getUpdateState: (): Promise<unknown> => ipcRenderer.invoke(GET_UPDATE_STATE),
  checkForUpdates: (): Promise<unknown> => ipcRenderer.invoke(CHECK_FOR_UPDATES),
  restartToUpdate: (): Promise<void> => ipcRenderer.invoke(RESTART_TO_UPDATE),
  onUpdateState: (listener: (state: unknown) => void): (() => void) => {
    const relay = (_event: unknown, state: unknown) => listener(state)
    ipcRenderer.on(UPDATE_STATE, relay)
    return () => ipcRenderer.removeListener(UPDATE_STATE, relay)
  },
  openExternal: (url: string): Promise<string | null> => ipcRenderer.invoke(OPEN_EXTERNAL, url),
  onWebLink: (listener: (link: unknown) => void): (() => void) => {
    const relay = (_event: unknown, link: unknown) => listener(link)
    ipcRenderer.on(WEB_LINK, relay)
    return () => ipcRenderer.removeListener(WEB_LINK, relay)
  },
  webPages: {
    open: (key: string, url: string, project?: string): void =>
      ipcRenderer.send(WEB_PAGE_OPEN, key, url, project),
    setBounds: (key: string, bounds: unknown): void =>
      ipcRenderer.send(WEB_PAGE_BOUNDS, key, bounds),
    navigate: (key: string, url: string): void => ipcRenderer.send(WEB_PAGE_NAVIGATE, key, url),
    act: (key: string, action: string): void => ipcRenderer.send(WEB_PAGE_ACT, key, action),
    capture: (key: string): Promise<string | null> => ipcRenderer.invoke(WEB_PAGE_CAPTURE, key),
    close: (key: string): void => ipcRenderer.send(WEB_PAGE_CLOSE, key),
    setLook: (look: Record<string, string>): void => ipcRenderer.send(WEB_PAGE_LOOK, look),
    onState: (listener: (key: string, state: unknown) => void): (() => void) => {
      const relay = (_event: unknown, key: string, state: unknown) => listener(key, state)
      ipcRenderer.on(WEB_PAGE_STATE, relay)
      return () => ipcRenderer.removeListener(WEB_PAGE_STATE, relay)
    },
    onNewWindow: (listener: (key: string, url: string) => void): (() => void) => {
      const relay = (_event: unknown, key: string, url: string) => listener(key, url)
      ipcRenderer.on(WEB_PAGE_NEW_WINDOW, relay)
      return () => ipcRenderer.removeListener(WEB_PAGE_NEW_WINDOW, relay)
    },
  },
  miniAppWindows: {
    open: (entry: unknown): void => ipcRenderer.send(MINI_APP_WINDOW_OPEN, entry),
    show: (key: string, content: unknown): void =>
      ipcRenderer.send(MINI_APP_WINDOW_SHOW, key, content),
    close: (key: string): void => ipcRenderer.send(MINI_APP_WINDOW_CLOSE, key),
    list: (): Promise<unknown> => ipcRenderer.invoke(MINI_APP_WINDOWS_GET),
    onChange: (listener: (entries: unknown) => void): (() => void) => {
      const relay = (_event: unknown, entries: unknown) => listener(entries)
      ipcRenderer.on(MINI_APP_WINDOWS, relay)
      return () => ipcRenderer.removeListener(MINI_APP_WINDOWS, relay)
    },
  },
})
