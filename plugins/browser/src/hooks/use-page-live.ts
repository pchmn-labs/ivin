import { useKeepWebPage, type ViewLive, type ViewProps } from "@ivin/plugin-api/ui"
import { useMemo } from "react"
import { pageKeyOf } from "../rules/page-key.ts"
import { hostTitle } from "../rules/page-title.ts"
import { usePageRecord } from "./use-page-record.ts"

// Mounted for every open page view, so a page keeps its history while another view is on screen.
export function usePageLive({ sessionId, params }: Pick<ViewProps, "sessionId" | "params">) {
  const url = typeof params["url"] === "string" ? params["url"] : ""
  const key = pageKeyOf(sessionId, url)
  useKeepWebPage(key)
  const record = usePageRecord(key)
  const title = record?.title || hostTitle(record?.address ?? url)
  return useMemo<ViewLive>(() => ({ title }), [title])
}
