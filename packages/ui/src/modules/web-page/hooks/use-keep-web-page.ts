import { useEffect } from "react"
import { holdWebPage } from "../adapters/web-pages.ts"

export function useKeepWebPage(pageKey: string) {
  useEffect(() => holdWebPage(pageKey, true), [pageKey])
}
