import { useAtomValue } from "@effect/atom-react"
import type { PluginStatus } from "@ivin/contracts/plugin"
import { lazy, useState } from "react"
import { Icon, LazyPopup } from "@ivin/kit"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { pluginsOnlyInAtom } from "../atoms/plugins-only-in.ts"
import type { PluginSwitch } from "../atoms/set-plugin-enabled.ts"
import type { ProjectRow } from "./plugin-projects-popup.tsx"
import "./plugin-projects-cell.css"

const loadPopup = () => import("./plugin-projects-popup.tsx")
const PluginProjectsPopup = lazy(loadPopup)

const baseName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path

const cellText = (names: ReadonlyArray<string> | null) =>
  names === null
    ? "All projects"
    : names.length === 0
      ? "No open project"
      : names.length <= 2
        ? names.join(", ")
        : `${names.length} projects`

// The projects a plugin that is on runs in, and the checklist that changes them.
export function PluginProjectsCell({
  status,
  set,
}: {
  status: PluginStatus
  set: (change: PluginSwitch) => void
}) {
  const open = useAtomValue(projectsAtom.value).projects
  const onlyIn = useAtomValue(pluginsOnlyInAtom)
  const [shown, setShown] = useState(false)
  const pick = onlyIn.find(({ id }) => id === status.id)?.projects ?? null
  const projectOf = (path: string) =>
    open.find((project) => project.path === path) ?? { path, name: baseName(path) }
  const names = pick?.map((path) => projectOf(path).name) ?? null

  let title: string
  let head: ProjectRow | null = null
  let rows: ReadonlyArray<ProjectRow>
  if (status.source === "project") {
    const owners = (pick ?? []).map(projectOf)
    const joined = owners.map(({ name }) => name).join(", ")
    title =
      owners.length > 1
        ? `Plugin owned by the ${joined} projects. Only available in them.`
        : `Plugin owned by the ${joined} project. Only available in it.`
    rows = owners.map((project) => ({ project, checked: true, disabled: true }))
  } else {
    title = `Where ${status.name} runs`
    head = {
      label: "All projects",
      checked: pick === null,
      onToggle: () => set({ enabled: pick !== null }),
    }
    // A picked project that is closed now stays listed, so it can be unchecked.
    const closed = (pick ?? []).filter((path) => !open.some((project) => project.path === path))
    const listed = [...open, ...closed.map(projectOf)]
    const sameName = (name: string) => listed.filter((project) => project.name === name).length > 1
    rows = listed.map((project) => {
      const on = pick === null || pick.includes(project.path)
      return {
        project,
        // Two projects with one name are told apart by their path.
        ...(sameName(project.name) && { label: project.path }),
        checked: on,
        dimmed: pick === null,
        onToggle: () => set({ enabled: !on, project: project.path }),
      }
    })
  }

  const text = cellText(names)
  const trigger = (
    <button
      type="button"
      className="iv-plugin-projects__trigger"
      aria-label={`Projects of ${status.name}: ${text}`}
    >
      <span className="iv-plugin-projects__text">{text}</span>
      <Icon name="chevron-down" size={12} />
    </button>
  )
  return (
    <LazyPopup
      trigger={trigger}
      open={shown}
      onOpenChange={setShown}
      preload={loadPopup}
      haspopup="dialog"
    >
      {() => (
        <PluginProjectsPopup
          trigger={trigger}
          open={shown}
          onOpenChange={setShown}
          title={title}
          head={head}
          rows={rows}
        />
      )}
    </LazyPopup>
  )
}
