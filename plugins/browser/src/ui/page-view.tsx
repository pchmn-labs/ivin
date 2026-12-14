import {
  WebPage,
  useSession,
  useSettings,
  type ViewProps,
  type WebPageState,
} from "@ivin/plugin-api/ui"
import { useState } from "react"
import { usePageRecord, useRecordPage } from "../hooks/use-page-record.ts"
import { pageKeyOfParams } from "../rules/page-key.ts"

export function PageView({ sessionId, params }: ViewProps) {
  const { key, url } = pageKeyOfParams(sessionId, params)
  const last = usePageRecord(key)
  // Where the page was last; a later change of this prop would load it again.
  const [start] = useState(() => last?.address ?? url)
  const recordPage = useRecordPage(key)
  const browserSettings = useSettings().plugins["browser"]
  const perProject = browserSettings?.["storagePerProject"] === true
  const session = useSession(sessionId)
  const record = (state: WebPageState) => {
    if (state.url !== "") recordPage({ address: state.url, title: state.title })
  }
  // Until the settings and the session are known, the page would be created in the shared storage.
  if (browserSettings === undefined || (perProject && session === undefined)) return null
  return (
    <WebPage
      url={start}
      pageKey={key}
      project={perProject ? session?.projectPath : undefined}
      bar
      onStateChange={record}
    />
  )
}
