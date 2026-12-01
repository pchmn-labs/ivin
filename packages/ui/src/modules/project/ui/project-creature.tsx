import type { ProjectIcon } from "@ivin/contracts/project"
import { shownCreature } from "../rules/creature.ts"
import "./project-creature.css"

export function ProjectCreature({
  name,
  icon,
  size = 20,
}: {
  name: string
  icon?: ProjectIcon | undefined
  size?: 10 | 12 | 16 | 20 | 24
}) {
  const { hue, cells } = shownCreature(name, icon)
  return (
    <svg
      className="iv-project-creature"
      data-hue={hue}
      width={size}
      height={size}
      viewBox="0 0 8 8"
      aria-hidden="true"
    >
      {cells.map(({ x, y }) => (
        <rect key={`${x},${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />
      ))}
    </svg>
  )
}
