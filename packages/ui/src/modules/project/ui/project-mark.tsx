import { useAtomValue } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { AsyncResult } from "effect/reactivity"
import { projectIconImageOf } from "../atoms/project-icon-image.ts"
import { ProjectCreature } from "./project-creature.tsx"
import "./project-mark.css"

type MarkProject = Pick<Project, "name" | "path" | "icon">
export type ProjectMarkSize = 10 | 12 | 16 | 20

function ProjectImage({
  project,
  version,
  size,
}: {
  project: MarkProject
  version: number
  size: ProjectMarkSize
}) {
  const result = useAtomValue(projectIconImageOf(project.path, version))
  // The creature shows until the image arrives, so the mark never blinks empty.
  if (!AsyncResult.isSuccess(result)) {
    return <ProjectCreature name={project.name} icon={project.icon} size={size} />
  }
  return (
    <img
      className="iv-project-image"
      src={result.value}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
    />
  )
}

// The project's chosen image, or its creature.
export function ProjectMark({
  project,
  size = 20,
}: {
  project: MarkProject
  size?: ProjectMarkSize
}) {
  const image = project.icon?.image
  return image === undefined ? (
    <ProjectCreature name={project.name} icon={project.icon} size={size} />
  ) : (
    <ProjectImage project={project} version={image.version} size={size} />
  )
}
