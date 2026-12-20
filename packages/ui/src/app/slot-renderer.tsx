import { RegistryContext, useAtomValue } from "@effect/atom-react"
import { Component, Suspense, useContext, type ComponentType, type ReactNode } from "react"
import type { SlotComponentProps, SlotName, SlotProps } from "@ivin/plugin-api/ui"
import { LoadingRows } from "@ivin/kit"
import { contributionsAtom, type Contribution } from "../modules/plugin/atoms/contributions.ts"
import { isPluginOnInAtom } from "../modules/plugin/atoms/plugins-only-in.ts"
import { selectedProjectAtom } from "../modules/project/atoms/selected-project.ts"
import { reportPluginFailureAtom } from "../modules/plugin/atoms/report-plugin-failure.ts"
import { visibleContributions } from "../modules/plugin/rules/visible-contributions.ts"

export class ContributionBoundary extends Component<
  {
    pluginId: string
    children: ReactNode
    quiet?: boolean
    fallback?: ReactNode
    onError: (error: unknown) => void
  },
  { failed: boolean }
> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override componentDidCatch(error: unknown) {
    console.error(`plugin ${this.props.pluginId} failed`, error)
    this.props.onError(error)
  }

  override render() {
    if (!this.state.failed) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback
    if (this.props.quiet) return null
    return <PluginFailureMessage pluginId={this.props.pluginId} />
  }
}

export function PluginFailureMessage({ pluginId }: { pluginId: string }) {
  return (
    <p role="alert">
      plugin <code>{pluginId}</code> failed — see <code>ivin plugin logs {pluginId}</code>
    </p>
  )
}

export function useReportPluginError(pluginId: string, what = "slot") {
  const registry = useContext(RegistryContext)
  return (error: unknown) =>
    registry.set(reportPluginFailureAtom, {
      id: pluginId,
      reason: `Its ${what} failed while rendering: ${error instanceof Error ? error.message : String(error)}`,
    })
}

const silentWhileLoading = new Set<string>(["window.overlay", "session.header"])

export function SlotContribution<S extends SlotName>({
  contribution,
  props,
}: {
  contribution: Contribution
  props: SlotProps[S]
}) {
  const Component = contribution.component as ComponentType<SlotProps[S]>
  const onError = useReportPluginError(contribution.pluginId)
  return (
    <ContributionBoundary
      pluginId={contribution.pluginId}
      // The failure message does not fit the header's one line; the failure still reaches the plugin's logs.
      quiet={contribution.slot === "session.header"}
      onError={onError}
    >
      {/* A popup or a header part shows nothing while its code loads; any other slot shows rows. */}
      <Suspense
        fallback={
          silentWhileLoading.has(contribution.slot) ? null : <LoadingRows label="Loading" />
        }
      >
        <Component {...props} />
      </Suspense>
    </ContributionBoundary>
  )
}

// A contribution's badge renders nothing when it fails; its slot shows the failure.
export function ContributionBadge({ contribution }: { contribution: Contribution }) {
  const Badge = contribution.badge as ComponentType | undefined
  const onError = useReportPluginError(contribution.pluginId)
  if (Badge === undefined) return undefined
  return (
    <ContributionBoundary pluginId={contribution.pluginId} quiet onError={onError}>
      <Badge />
    </ContributionBoundary>
  )
}

// A slot given a session renders for its project; any other for the selected project.
const projectOfProps = (props: unknown): string | null => {
  const session = (props as { session?: { projectPath?: unknown } } | null)?.session
  return typeof session?.projectPath === "string" ? session.projectPath : null
}

// Filtered before `replaces` applies, so a contribution a plugin off here replaces shows again.
export function useProjectContributions(project: string | null = null) {
  const contributions = useAtomValue(contributionsAtom)
  const isOn = useAtomValue(isPluginOnInAtom)
  const selected = useAtomValue(selectedProjectAtom)?.path ?? null
  const shownIn = project ?? selected
  return contributions.filter(({ pluginId }) => isOn(pluginId, shownIn))
}

export function Slot<S extends SlotName>({
  slot,
  props,
  tool,
}: {
  slot: S
  props: SlotProps[S]
  tool?: string
}) {
  const contributions = useProjectContributions(projectOfProps(props))
  return visibleContributions(contributions, slot, tool).map((c) => (
    <SlotContribution key={c.id} contribution={c} props={props} />
  ))
}

// A plugin names the slot as a string, which the plugin API's `Slot` keeps typed.
export function HostSlot({ slot, props, tool }: SlotComponentProps) {
  return (
    <Slot
      slot={slot as SlotName}
      props={props as SlotProps[SlotName]}
      {...(tool !== undefined && { tool })}
    />
  )
}
