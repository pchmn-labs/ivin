import { createContext } from "react"

// The session whose composer is drawn, so any plugin's composer shows its background tasks.
export const ComposerSession = createContext<string | undefined>(undefined)
