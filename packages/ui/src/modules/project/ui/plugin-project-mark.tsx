import { useAtomValue } from "@effect/atom-react"
import type { ProjectMarkProps } from "@ivin/plugin-api/ui"
import { projectsAtom } from "../atoms/list-projects.ts"
import { ProjectMark } from "./project-mark.tsx"

// A plugin names its project by `path`, or by `name` when it only has that; a name no open project
// has draws the name's creature.
export function PluginProjectMark({ name, path, size }: ProjectMarkProps) {
  const { projects } = useAtomValue(projectsAtom.value)
  const project =
    projects.find((each) => (path === undefined ? each.name === name : each.path === path)) ??
    ({ name, path: path ?? "" } as const)
  return <ProjectMark project={project} {...(size !== undefined && { size })} />
}
