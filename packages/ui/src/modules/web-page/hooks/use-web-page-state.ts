import { useSyncExternalStore } from "react"
import { subscribeWebPage, webPageState } from "../adapters/web-pages.ts"

export function useWebPageState(key: string) {
  return useSyncExternalStore(
    (listener) => subscribeWebPage(key, listener),
    () => webPageState(key),
  )
}
