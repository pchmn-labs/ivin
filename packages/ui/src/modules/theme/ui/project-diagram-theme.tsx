import { useAtomSet, useAtomValue } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { ErrorMessage, Icon, Select } from "@ivin/kit"
import { AsyncResult } from "effect/reactivity"
import { useState, type ReactNode } from "react"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { projectDefaultsOf, setProjectDefaultsOf } from "../../project/atoms/project-defaults.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { SettingRow } from "../../setting/ui/setting-row.tsx"
import { themeChoicesAtom } from "../atoms/themes.ts"
import "./project-diagram-theme.css"

const WINDOW_THEME = ""

function ProjectRow({ project, picker }: { project: Project; picker: ReactNode }) {
  const themes = useAtomValue(themeChoicesAtom).any
  const defaults = useAtomValue(projectDefaultsOf(project.path))
  const setDefaults = useAtomSet(setProjectDefaultsOf(project.path))
  const failed = AsyncResult.isFailure(useAtomValue(setProjectDefaultsOf(project.path)))
  const [picked, setPicked] = useState<string | null>(null)
  const saved = defaults?.diagramTheme ?? WINDOW_THEME
  // A choice that was not saved stays shown, for Retry.
  const shown = failed && picked !== null ? picked : saved
  const known = shown === WINDOW_THEME || themes.some(({ value }) => value === shown)
  const save = (theme: string) => {
    if (defaults === null) return
    setPicked(theme)
    setDefaults({ ...defaults, diagramTheme: theme === WINDOW_THEME ? null : theme })
  }
  return (
    <SettingRow
      title="Diagram theme of a project"
      description="The theme of the diagrams agents draw in the project's sessions, and of the files exported from them. ivin stores it, not the settings file."
      below={
        failed &&
        picked !== null && (
          <ErrorMessage
            message={`${project.name}'s diagram theme was not saved.`}
            onRetry={() => save(picked)}
          />
        )
      }
      control={
        <div className="iv-project-diagram-theme">
          {picker}
          <Select
            label="Diagram theme"
            value={shown}
            disabled={defaults === null}
            options={[
              { value: WINDOW_THEME, label: "Same as the window" },
              ...themes,
              ...(known ? [] : [{ value: shown, label: `${shown} (not found)` }]),
            ]}
            onChange={save}
          />
        </div>
      }
    />
  )
}

export function ProjectDiagramTheme() {
  const { projects } = useAtomValue(projectsAtom.value)
  const selected = useAtomValue(selectedProjectAtom)
  const [picked, setPicked] = useState<string | null>(null)
  const project = projects.find(({ path }) => path === picked) ?? selected ?? projects[0]
  if (project === undefined) return null
  return (
    <ProjectRow
      key={project.path}
      project={project}
      picker={
        <Select
          label="Project"
          value={project.path}
          options={projects.map(({ path, name }) => ({
            value: path,
            label: name,
            icon: <Icon name="folder" size={14} />,
          }))}
          onChange={setPicked}
        />
      }
    />
  )
}
