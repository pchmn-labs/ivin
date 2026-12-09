import { useAtomValue } from "@effect/atom-react"
import { useState } from "react"
import { isAgentBusy } from "../../session/rules/is-running.ts"
import { openSessionsAtom } from "../../session/atoms/open-sessions.ts"
import { restartToUpdate } from "../adapters/desktop-update.ts"
import { restartPrompt } from "../rules/update-message.ts"

export function useRestartToUpdate(version: string | null) {
  const sessions = useAtomValue(openSessionsAtom)
  const [confirming, setConfirming] = useState(false)
  const running = sessions.filter((session) => isAgentBusy(session.status))
  const prompt = version === null ? null : restartPrompt(version, running.length)
  const request = () => {
    if (prompt === null) return void restartToUpdate()
    setConfirming(true)
  }
  const confirm = () => {
    setConfirming(false)
    void restartToUpdate()
  }
  return {
    request,
    confirm,
    confirming: confirming && prompt !== null,
    setConfirming,
    prompt,
    running,
  }
}
