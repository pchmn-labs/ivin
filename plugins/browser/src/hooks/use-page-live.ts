import { useKeepWebPage, useWebPageAgent, type ViewLive, type ViewProps } from "@ivin/plugin-api/ui"
import { useMemo } from "react"
import { pageKeyOfParams } from "../rules/page-key.ts"
import { hostTitle } from "../rules/page-title.ts"
import { usePageRecord } from "./use-page-record.ts"

// Mounted for every open page view, so a page keeps its history while another view is on screen.
export function usePageLive({ sessionId, params }: Pick<ViewProps, "sessionId" | "params">) {
  const { key, url } = pageKeyOfParams(sessionId, params)
  useKeepWebPage(key)
  const agent = useWebPageAgent(key)
  const activity =
    agent === null ? null : agent.action === null ? "Agent" : `Agent: ${agent.action}`
  const record = usePageRecord(key)
  const address = record?.address ?? url
  const title = record?.title || hostTitle(address)
  return useMemo<ViewLive>(
    () => ({
      title,
      url: address,
      ...(activity !== null && { activity: { icon: "robot", label: activity } }),
    }),
    [title, address, activity],
  )
}
