import { useAtomValue } from "@effect/atom-react"
import { useEffect, useRef } from "react"
import { notifyUntilClosed } from "../../../core/components/notification/notification-manager.ts"
import { updateStateAtom } from "../atoms/update-state.ts"
import { useRestartToUpdate } from "../hooks/use-restart-to-update.ts"
import { RestartDialog } from "./restart-dialog.tsx"

export function UpdateReadyNotice() {
  const state = useAtomValue(updateStateAtom)
  const restart = useRestartToUpdate()
  // The click comes after the agents may have changed: it must read the latest count.
  const latestRestart = useRef(restart)
  latestRestart.current = restart
  const notified = useRef<string | null>(null)
  const readyVersion = state?.kind === "ready" ? state.version : null

  useEffect(() => {
    if (readyVersion === null || notified.current === readyVersion) return
    notified.current = readyVersion
    notifyUntilClosed({
      kind: "info",
      message: `ivin ${readyVersion} is ready to install.`,
      action: { label: "Restart", onClick: () => latestRestart.current.request() },
    })
  }, [readyVersion])

  return <RestartDialog restart={restart} />
}
