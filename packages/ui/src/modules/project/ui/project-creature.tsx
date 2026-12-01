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
  // Sparse top or bottom rows leave the drawing off-center, so the viewBox is centered on the filled rows.
  const ys = cells.map(({ y }) => y)
  const top = (Math.min(...ys) + Math.max(...ys) + 1) / 2 - 4
  return (
    <svg
      className="iv-project-creature"
      data-hue={hue}
      width={size}
      height={size}
      viewBox={`0 ${top} 8 8`}
      aria-hidden="true"
    >
      {cells.map(({ x, y }) => (
        <rect key={`${x},${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />
      ))}
    </svg>
  )
}
