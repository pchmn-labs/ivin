import { tabKey, type Tab } from "@ivin/contracts/tab"
import type { TabRef } from "./tab-store.ts"

export const refOf = (tab: Tab): TabRef =>
  tab.kind === "session"
    ? { kind: "session", sessionId: tab.sessionId }
    : { kind: "page", page: tab.page }

// The tab of `tabs` that `key` names, or null.
export const refOfKey = (tabs: readonly Tab[], key: string | null): TabRef | null => {
  const tab = tabs.find((each) => tabKey(each) === key)
  return tab === undefined ? null : refOf(tab)
}
