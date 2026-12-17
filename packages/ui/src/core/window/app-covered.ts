import { createContext, useContext } from "react"

// True while settings, a window view or onboarding hides the app behind them.
export const AppCovered = createContext(false)

export const useAppCovered = () => useContext(AppCovered)
