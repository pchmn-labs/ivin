import type { MiniApp } from "@ivin/plugin-api/ui"
import { createContext, useContext } from "react"

// Without `where`, the mini-app opens where its `display` says.
export type OpenApp = (
  app: MiniApp,
  project: string,
  options?: { readonly folder?: string; readonly where?: "tab" | "window" },
) => void

// Opening a view outside a session is only in the plugin's `ctx`, which `ui.tsx` hands the views through this.
export const OpenAppContext = createContext<OpenApp>(() => {})

export const useOpenApp = () => useContext(OpenAppContext)
