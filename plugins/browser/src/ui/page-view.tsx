import { WebPage, type ViewProps, type WebPageState } from "@ivin/plugin-api/ui"
import { useState } from "react"
import { pageRecord, recordPage } from "../hooks/use-page-record.ts"
import { pageKeyOf } from "../rules/page-key.ts"

export function PageView({ sessionId, params }: ViewProps) {
  const url = typeof params["url"] === "string" ? params["url"] : ""
  const key = pageKeyOf(sessionId, url)
  // Where the page was last; a later change of this prop would load it again.
  const [start] = useState(() => pageRecord(key)?.address ?? url)
  const record = (state: WebPageState) => {
    if (state.url !== "") recordPage(key, { address: state.url, title: state.title })
  }
  return <WebPage url={start} pageKey={key} bar onStateChange={record} />
}
