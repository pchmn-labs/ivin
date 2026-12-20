import { useAtomValue } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import type { ViewPlacement, ViewProps } from "@ivin/plugin-api/ui"
import { Suspense, useEffect, useRef, type ComponentType } from "react"
import { LoadingRows } from "@ivin/kit"
import {
  ContributionBoundary,
  PluginFailureMessage,
  PluginScope,
  useReportPluginError,
} from "../../../app/slot-renderer.tsx"
import { isPluginOnInAtom } from "../../plugin/atoms/plugins-only-in.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { openSessionOf } from "../../session/atoms/open-sessions.ts"
import { registeredViewsAtom } from "../atoms/registered-views.ts"
import { registeredViewOf } from "../rules/view-title.ts"

// `sessionId` is null for a `page` or `window` view, which gets none in its props.
export function ViewBody({
  sessionId,
  view,
  placement,
  close,
}: {
  sessionId: string | null
  view: SubView
  placement: ViewPlacement
  close: () => void
}) {
  const registration = registeredViewOf(useAtomValue(registeredViewsAtom), view)
  const pluginId = registration?.pluginId ?? view.view.slice(0, view.view.indexOf("/"))
  const onError = useReportPluginError(pluginId, "view")
  const sessionProject = useAtomValue(openSessionOf(sessionId ?? ""))?.projectPath ?? null
  const selected = useAtomValue(selectedProjectAtom)?.path ?? null
  const on = useAtomValue(isPluginOnInAtom)(
    pluginId,
    sessionId === null ? selected : sessionProject,
  )
  const closed = useRef(false)
  useEffect(() => {
    // Turned on again, a page the user kept open closes again the next time it is turned off.
    if (on) closed.current = false
    if (on || closed.current) return
    closed.current = true
    close()
  }, [on, close])
  if (!on) return null
  if (registration === undefined) return <PluginFailureMessage pluginId={pluginId} />
  const Component = registration.component as ComponentType<Partial<ViewProps>>
  return (
    <PluginScope pluginId={pluginId}>
      <ContributionBoundary pluginId={pluginId} onError={onError}>
        <Suspense fallback={<LoadingRows label="Loading" />}>
          <Component
            {...(sessionId !== null && { sessionId })}
            params={view.params}
            placement={placement}
            close={close}
          />
        </Suspense>
      </ContributionBoundary>
    </PluginScope>
  )
}
