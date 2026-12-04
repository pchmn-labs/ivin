import { tabKey, type SubView, type Tab } from "@ivin/contracts/tab"

export type TabRef =
  | { readonly kind: "session"; readonly sessionId: string }
  | { readonly kind: "page"; readonly page: SubView }

export const refOf = (tab: Tab): TabRef =>
  tab.kind === "session"
    ? { kind: "session", sessionId: tab.sessionId }
    : { kind: "page", page: tab.page }

export const refOfKey = (tabs: readonly Tab[], key: string | null): TabRef | null => {
  const tab = tabs.find((each) => tabKey(each) === key)
  return tab === undefined ? null : refOf(tab)
}
