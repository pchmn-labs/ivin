import { useAtomSet } from "@effect/atom-react"
import { useState } from "react"
import { writeErrorAtom } from "../../log/atoms/write-error.ts"
import { errorReport } from "../../log/rules/error-report.ts"
import { openKeybindingsFile } from "../adapters/open-keybindings-file.ts"
import { KEYBINDINGS_FILE } from "../rules/problem-message.ts"

export function useOpenKeybindingsFile() {
  const [failure, setFailure] = useState<string | null>(null)
  const writeError = useAtomSet(writeErrorAtom)
  const open = async () => {
    setFailure(null)
    const reason = await openKeybindingsFile()
    if (reason === null) return
    writeError(errorReport("keybindings.openFile", reason))
    setFailure(`${KEYBINDINGS_FILE} did not open.`)
  }
  return { open, failure }
}
