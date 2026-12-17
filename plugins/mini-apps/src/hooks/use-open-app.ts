import { createContext, useContext } from "react"

export type OpenApp = (appId: string, project: string, folder?: string) => void

// Opening a view outside a session is only in the plugin's `ctx`, which `ui.tsx` hands the views through this.
export const OpenAppContext = createContext<OpenApp>(() => {})

export const useOpenApp = () => useContext(OpenAppContext)
