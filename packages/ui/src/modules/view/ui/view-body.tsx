import { useAtomValue } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import type { ViewPlacement, ViewProps } from "@ivin/plugin-api/ui"
import { Suspense, type ComponentType } from "react"
import { LoadingRows } from "@ivin/kit"
import {
  ContributionBoundary,
  PluginFailureMessage,
  PluginScope,
  useReportPluginError,
} from "../../../app/slot-renderer.tsx"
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
