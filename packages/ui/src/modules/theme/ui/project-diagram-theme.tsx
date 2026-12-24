import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { ErrorMessage, Icon, Select } from "@ivin/kit"
import { AsyncResult } from "effect/reactivity"
import { useState } from "react"
import { projectsAtom } from "../../project/atoms/list-projects.ts"
import { projectDefaultsOf, setProjectDefaultsOf } from "../../project/atoms/project-defaults.ts"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { SettingRow } from "../../setting/ui/setting-row.tsx"
import { themeChoicesAtom } from "../atoms/themes.ts"
import "./project-diagram-theme.css"

const WINDOW_THEME = ""

function ThemeSelect({ path }: { path: string }) {
  const themes = useAtomValue(themeChoicesAtom).any
  const defaults = useAtomValue(projectDefaultsOf(path))
  const save = useAtomSet(setProjectDefaultsOf(path))
  const chosen = defaults?.diagramTheme ?? null
  const missing = chosen !== null && themes.every(({ value }) => value !== chosen)
  return (
    <Select
      label="Diagram theme"
      value={chosen ?? WINDOW_THEME}
      disabled={defaults === null}
      options={[
        { value: WINDOW_THEME, label: "Same as the window" },
        ...themes,
        ...(missing ? [{ value: chosen, label: `${chosen} (not found)` }] : []),
      ]}
      onChange={(theme) =>
        defaults !== null &&
        save({ ...defaults, diagramTheme: theme === WINDOW_THEME ? null : theme })
      }
    />
  )
}

function SaveFailure({ path, name }: { path: string; name: string }) {
  const failed = AsyncResult.isFailure(useAtomValue(setProjectDefaultsOf(path)))
  return failed && <ErrorMessage message={`${name}'s diagram theme was not saved.`} />
}

export function ProjectDiagramTheme() {
  const { projects } = useAtomValue(projectsAtom.value)
  const selected = useAtomValue(selectedProjectAtom)
  const [picked, setPicked] = useState<string | null>(null)
  const project = projects.find(({ path }) => path === picked) ?? selected ?? projects[0]
  if (project === undefined) return null
  return (
    <SettingRow
      title="Diagram theme of a project"
      description="The theme of the diagrams agents draw in the project's sessions, and of the files exported from them. ivin stores it, not the settings file."
      below={<SaveFailure path={project.path} name={project.name} />}
      control={
        <div className="iv-project-diagram-theme">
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
          <ThemeSelect path={project.path} />
        </div>
      }
    />
  )
}
