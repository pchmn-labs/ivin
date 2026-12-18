import { useCloseMiniAppWindow, useMiniApps } from "@ivin/plugin-api/ui"
import { useEffect } from "react"
import {
  clearWindowTrust,
  useAskedWindowTrust,
  type AskedTrust,
} from "../hooks/use-window-trust.ts"
import { waitsForTrust } from "../rules/app-run.ts"
import { TrustDialog } from "./trust-sheet.tsx"

function Asked({ asked }: { asked: AskedTrust }) {
  const listing = useMiniApps(asked.project === "" ? null : asked.project)
  const app = listing?.apps.find((candidate) => candidate.id === asked.appId)
  const closeWindow = useCloseMiniAppWindow()
  const settled = listing !== undefined && (app === undefined || !waitsForTrust(app))
  // Once trusted, the window's run starts on its own.
  useEffect(() => {
    if (settled) clearWindowTrust(asked)
  }, [settled, asked])
  if (app === undefined || settled) return null
  return (
    <TrustDialog
      app={app}
      project={asked.project}
      onCancel={() => {
        closeWindow(app.id, asked.project === "" ? null : asked.project, asked.folder)
        clearWindowTrust(asked)
      }}
    />
  )
}

export function WindowTrust() {
  const asked = useAskedWindowTrust()
  return asked === null ? null : <Asked asked={asked} />
}
