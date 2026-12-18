import { useAtomMount } from "@effect/atom-react"
import { pushedTabsAtom } from "../atoms/pushed-tabs.ts"

// Called once, by the window: a plugin or a mini-app opens tabs without the window asking.
export function usePushedTabs() {
  useAtomMount(pushedTabsAtom)
}
