import { useAtomValue } from "@effect/atom-react"
import type { Project } from "@ivin/contracts/project"
import { AsyncResult } from "effect/reactivity"
import { projectIconImageOf } from "../atoms/project-icon-image.ts"
import { shownCreature } from "../rules/creature.ts"
import { ProjectCreature } from "./project-creature.tsx"
import "./project-mark.css"

type MarkProject = Pick<Project, "name" | "path" | "icon">
export type ProjectMarkSize = 10 | 12 | 16 | 20 | 24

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
    return <Drawn project={project} size={size} />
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

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" })

// A whole grapheme, so a name starting with a joined emoji or a combining accent stays whole.
const firstLetter = (name: string) =>
  graphemes.segment(name)[Symbol.iterator]().next().value?.segment.toLocaleUpperCase() ?? "?"

export function ProjectLetter({ project, size }: { project: MarkProject; size: ProjectMarkSize }) {
  return (
    <span
      className="iv-project-letter"
      data-hue={shownCreature(project.name, project.icon).hue}
      data-size={size}
      aria-hidden="true"
    >
      {firstLetter(project.name)}
    </span>
  )
}

function Drawn({ project, size }: { project: MarkProject; size: ProjectMarkSize }) {
  return project.icon?.shown === "letter" ? (
    <ProjectLetter project={project} size={size} />
  ) : (
    <ProjectCreature name={project.name} icon={project.icon} size={size} />
  )
}

export function ProjectMark({
  project,
  size = 20,
}: {
  project: MarkProject
  size?: ProjectMarkSize
}) {
  const image = project.icon?.shown === "image" ? project.icon.image : undefined
  return image === undefined ? (
    <Drawn project={project} size={size} />
  ) : (
    <ProjectImage project={project} version={image.version} size={size} />
  )
}
