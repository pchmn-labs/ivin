import { useAtom, useAtomValue } from "@effect/atom-react"
import type { TabClick } from "@ivin/plugin-api/ui"
import { useEffect } from "react"
import { useCommandHandler } from "../../command/hooks/use-command-handler.ts"
import { addWindowArea } from "../../keybinding/adapters/focus-areas.ts"
import { isMac } from "../../keybinding/adapters/platform.ts"
import { tabsOf } from "../atoms/list-tabs.ts"
import { tabSelectionAtom } from "../atoms/tab-selection.ts"
import { extendSelection, keysSelectedTogether } from "../rules/tab-selection.ts"

export function useTabSelection(projectPath: string) {
  const bar = useAtomValue(tabsOf(projectPath).value)
  const [selection, setSelection] = useAtom(tabSelectionAtom)
  const end = () => setSelection(null)
  return {
    keys: keysSelectedTogether(bar, selection),
    end,
    // False for a plain click, which ends the selection. `drawn` are the tabs a range may take.
    click: (key: string, event: TabClick, drawn: ReadonlyArray<string>): boolean => {
      // Ctrl-click is a right click on macOS.
      const toggle = isMac() ? event.metaKey : event.ctrlKey
      const next =
        event.shiftKey || toggle
          ? extendSelection(bar, selection, key, event.shiftKey ? "range" : "toggle", drawn)
          : null
      setSelection(next)
      return next !== null
    },
  }
}

// Mounted once per window, with the tab bar.
export function useTabSelectionEnd(projectPath: string) {
  const { keys, end } = useTabSelection(projectPath)
  const [selection] = useAtom(tabSelectionAtom)
  const over = selection !== null && keys.length === 0
  // Forgotten, or it would come back with the tab it started from.
  useEffect(() => {
    if (over) end()
  })
  const several = keys.length > 0
  useEffect(() => (several ? addWindowArea("tabSelection") : undefined), [several])
  useCommandHandler("tab.endSelection", end, several)
}
