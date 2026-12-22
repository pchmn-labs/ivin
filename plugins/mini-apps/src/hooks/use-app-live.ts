import { useKeepWebPage, type ViewLive, type ViewParams } from "@ivin/plugin-api/ui"
import { useMemo } from "react"
import { pageKeyOf } from "../rules/app-params.ts"
import { useAppView } from "./use-app-view.ts"

// Mounted for every open tab of a mini-app, so the run is held and its page kept while another tab is on screen.
export function useAppLive({ params }: { readonly params: ViewParams }) {
  const { app, runFolder, appId, project } = useAppView(params)
  useKeepWebPage(pageKeyOf(appId, runFolder, project))
  const title = app?.name ?? "Mini-app"
  return useMemo<ViewLive>(() => ({ title }), [title])
}
