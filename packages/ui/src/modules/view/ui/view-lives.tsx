import { RegistryContext, useAtomValue } from "@effect/atom-react"
import type { SubView } from "@ivin/contracts/tab"
import type { ViewLive, ViewParams } from "@ivin/plugin-api/ui"
import { useContext, useEffect } from "react"
import { QuietFailureBoundary } from "../../../app/failure-boundary.tsx"
import { sideColumnOf } from "../../tab/atoms/get-side-column.ts"
import { subViewsOf } from "../../tab/atoms/list-sub-views.ts"
import { subViewKey } from "../../tab/rules/sub-views.ts"
import { dialogViewOf, sheetViewsOf } from "../atoms/overlay-views.ts"
import { registeredViewsAtom } from "../atoms/registered-views.ts"
import { liveKey, viewAddressesAtom, viewLivesAtom } from "../atoms/view-lives.ts"
import { registeredViewOf } from "../rules/view-title.ts"
import type { RegisteredView } from "../rules/view-types.ts"

function PublishLive({
  owner,
  sessionId,
  view,
  useLive,
}: {
  owner: string
  sessionId: string | null
  view: SubView
  useLive: NonNullable<RegisteredView["useLive"]>
}) {
  const registry = useContext(RegistryContext)
  // A view outside any session gets no `sessionId`.
  const live = (useLive as (props: { sessionId?: string; params: ViewParams }) => ViewLive)(
    sessionId === null ? { params: view.params } : { sessionId, params: view.params },
  )
  const key = liveKey(owner, subViewKey(view))
  useEffect(() => {
    registry.set(viewLivesAtom, new Map(registry.get(viewLivesAtom)).set(key, { owner, live }))
    const addresses = registry.get(viewAddressesAtom)
    if (live.url !== undefined && addresses.get(key) !== live.url)
      registry.set(viewAddressesAtom, new Map(addresses).set(key, live.url))
  }, [registry, key, owner, live])
  useEffect(
    () => () => {
      const next = new Map(registry.get(viewLivesAtom))
      next.delete(key)
      registry.set(viewLivesAtom, next)
      const addresses = new Map(registry.get(viewAddressesAtom))
      if (addresses.delete(key)) registry.set(viewAddressesAtom, addresses)
    },
    [registry, key],
  )
  return null
}

// Calls each open view's `useLive` hook, since a view that is not on screen is not mounted.
// `sessionId` is null for the views that open outside any session.
export function OwnedViewLives({
  owner,
  sessionId,
  views,
}: {
  owner: string
  sessionId: string | null
  views: ReadonlyArray<SubView>
}) {
  const registered = useAtomValue(registeredViewsAtom)
  return views.map((view) => {
    const useLive = registeredViewOf(registered, view)?.useLive
    // A plugin's `useLive` that throws loses its own view's live, not the window's or its siblings'.
    return useLive === undefined ? null : (
      <QuietFailureBoundary key={subViewKey(view)}>
        <PublishLive owner={owner} sessionId={sessionId} view={view} useLive={useLive} />
      </QuietFailureBoundary>
    )
  })
}

export function ViewLives({
  sessionId,
  workingFolder,
}: {
  sessionId: string
  workingFolder: string
}) {
  const { subViews } = useAtomValue(subViewsOf(sessionId, workingFolder).value)
  const { views: side } = useAtomValue(sideColumnOf(sessionId, workingFolder).value)
  const { views: sheet } = useAtomValue(sheetViewsOf(sessionId, workingFolder))
  const dialog = useAtomValue(dialogViewOf(sessionId, workingFolder))
  return (
    <OwnedViewLives
      owner={sessionId}
      sessionId={sessionId}
      views={[
        ...subViews,
        ...side.map((open) => open.view),
        ...sheet,
        ...(dialog === null ? [] : [dialog]),
      ]}
    />
  )
}
