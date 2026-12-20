import { RegistryContext, useAtomValue } from "@effect/atom-react"
import {
  Component,
  Suspense,
  createElement,
  useContext,
  useMemo,
  type ComponentType,
  type ReactNode,
} from "react"
import type { ContributionInfo, SlotComponentProps, SlotName, SlotProps } from "@ivin/plugin-api/ui"
import { LoadingRows } from "@ivin/kit"
import {
  contributionsAtom,
  declaredSlotsAtom,
  type Contribution,
} from "../modules/plugin/atoms/contributions.ts"
import { isPluginOnInAtom } from "../modules/plugin/atoms/plugins-only-in.ts"
import { selectedProjectAtom } from "../modules/project/atoms/selected-project.ts"
import { reportPluginFailureAtom } from "../modules/plugin/atoms/report-plugin-failure.ts"
import { isOpenSlot, visibleContributions } from "../modules/plugin/rules/visible-contributions.ts"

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

const silentWhileLoading = new Set<string>([
  "window.overlay",
  "session.header",
  "sidebar.body",
  "tabBar.body",
  "transcript.left",
  "transcript.right",
])

// What a plugin draws sits under this element, which its stylesheet's `@scope` starts from.
// A custom element with `display: contents`, so no parent's layout or HTML nesting sees it.
export function PluginScope({ pluginId, children }: { pluginId: string; children: ReactNode }) {
  return createElement(
    "iv-plugin",
    { "data-plugin": pluginId, style: { display: "contents" } },
    children,
  )
}

export function SlotContribution<S extends SlotName>({
  contribution,
  props,
  fallback,
}: {
  contribution: Contribution
  props: SlotProps[S]
  // Drawn in place of a contribution that fails.
  fallback?: ReactNode
}) {
  const Component = contribution.component as ComponentType<SlotProps[S]>
  const onError = useReportPluginError(contribution.pluginId)
  return (
    <PluginScope pluginId={contribution.pluginId}>
      <ContributionBoundary
        pluginId={contribution.pluginId}
        // The failure message does not fit the header's one line; the failure still reaches the plugin's logs.
        quiet={contribution.slot === "session.header"}
        {...(fallback !== undefined && { fallback })}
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
    </PluginScope>
  )
}

// A contribution's badge renders nothing when it fails; its slot shows the failure.
export function ContributionBadge({ contribution }: { contribution: Contribution }) {
  const Badge = contribution.badge as ComponentType | undefined
  const onError = useReportPluginError(contribution.pluginId)
  if (Badge === undefined) return undefined
  return (
    <PluginScope pluginId={contribution.pluginId}>
      <ContributionBoundary pluginId={contribution.pluginId} quiet onError={onError}>
        <Badge />
      </ContributionBoundary>
    </PluginScope>
  )
}

// The slot's contributions that show, after `order` and `replaces`; none while the plugin that declares the slot is away.
export function useVisibleContributions(
  slot: string,
  tool?: string,
  project: string | null = null,
) {
  const contributions = useProjectContributions(project)
  const declared = useAtomValue(declaredSlotsAtom)
  return useMemo(() => {
    const open = isOpenSlot(slot, new Set(declared.map((each) => each.slot)))
    return open ? visibleContributions(contributions, slot, tool) : []
  }, [contributions, declared, slot, tool])
}

export function useContributions(slot: string): ReadonlyArray<ContributionInfo> {
  const visible = useVisibleContributions(slot)
  return useMemo(
    () =>
      visible.map((c) => ({
        id: c.id,
        pluginId: c.pluginId,
        title: c.title,
        icon: c.icon,
        badge: c.badge === undefined ? undefined : <ContributionBadge contribution={c} />,
        command: c.command,
      })),
    [visible],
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
  return useMemo(
    () => contributions.filter(({ pluginId }) => isOn(pluginId, shownIn)),
    [contributions, isOn, shownIn],
  )
}

export function Slot<S extends SlotName>({
  slot,
  props,
  tool,
  only,
}: {
  slot: S
  props: SlotProps[S]
  tool?: string
  // The id of the one contribution to draw.
  only?: string
}) {
  const visible = useVisibleContributions(slot, tool, projectOfProps(props))
  return visible
    .filter((c) => only === undefined || c.id === only)
    .map((c) => <SlotContribution key={c.id} contribution={c} props={props} />)
}

// The slot's first contribution only; when one fails, the contribution it replaces shows in its place.
export function FirstContribution({ slot }: { slot: "sidebar.body" | "tabBar.body" }) {
  const contributions = useProjectContributions()
  const [first] = useVisibleContributions(slot)
  if (first === undefined) return null
  const withReplaced = (c: Contribution, seen: ReadonlySet<string>): ReactNode => {
    const replaced = contributions.find((each) => each.slot === slot && each.id === c.replaces)
    const fallback =
      replaced === undefined || seen.has(replaced.id)
        ? undefined
        : withReplaced(replaced, new Set([...seen, replaced.id]))
    return (
      <SlotContribution
        key={c.id}
        contribution={c}
        props={{}}
        {...(fallback !== undefined && { fallback })}
      />
    )
  }
  return withReplaced(first, new Set([first.id]))
}

// A plugin names the slot as a string, which the plugin API's `Slot` keeps typed.
export function HostSlot({ slot, props, tool, only }: SlotComponentProps) {
  return (
    <Slot
      slot={slot as SlotName}
      props={props as SlotProps[SlotName]}
      {...(tool !== undefined && { tool })}
      {...(only !== undefined && { only })}
    />
  )
}
