import { useAtomValue } from "@effect/atom-react"
import { IconButton } from "@ivin/kit"
import { useCommandHandler } from "../modules/command/hooks/use-command-handler.ts"
import { useKeyHint } from "../modules/keybinding/hooks/use-key-hint.ts"
import { useSessionHistory } from "../modules/session/hooks/use-session-history.ts"
import { settingsAtom } from "../modules/setting/atoms/settings.ts"
import "./history-buttons.css"

// `keys` is off while a page covers the window, so the keys do not change a hidden session.
export function useHistoryKeys(projectPath: string, keys: boolean) {
  const history = useSessionHistory(projectPath)
  useCommandHandler("session.back", history.goBack, keys && history.canGoBack)
  useCommandHandler("session.forward", history.goForward, keys && history.canGoForward)
  return history
}

export function HistoryButtons({ projectPath, keys }: { projectPath: string; keys: boolean }) {
  const history = useHistoryKeys(projectPath, keys)
  const shown = useAtomValue(settingsAtom).window.historyButtons
  const backHint = useKeyHint("Back", "session.back")
  const forwardHint = useKeyHint("Forward", "session.forward")
  if (!shown) return null
  return (
    <div className="iv-history-buttons">
      <IconButton
        icon="arrow-left"
        label="Back"
        tooltip={backHint}
        size="sm"
        disabled={!history.canGoBack}
        onClick={history.goBack}
      />
      <IconButton
        icon="arrow-right"
        label="Forward"
        tooltip={forwardHint}
        size="sm"
        disabled={!history.canGoForward}
        onClick={history.goForward}
      />
    </div>
  )
}
