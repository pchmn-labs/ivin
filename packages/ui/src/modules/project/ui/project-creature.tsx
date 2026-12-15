import type { ProjectIcon } from "@ivin/contracts/project"
import { useId } from "react"
import type { ProjectMarkSize } from "./project-mark.tsx"
import { shownCreature } from "../rules/creature.ts"
import "./project-creature.css"

const BODIES = [
  <circle key="round" cx="12" cy="14" r="8" />,
  <rect key="square" x="4" y="7" width="16" height="15" rx="6" />,
  <path key="ghost" d="M4 14a8 8 0 0 1 16 0v8l-2.7-2-2.6 2-2.7-2-2.7 2-2.6-2L4 22Z" />,
  <ellipse key="bean" cx="12" cy="15" rx="9.5" ry="7" />,
]

const TOPS = [
  null,
  <path key="ears" d="M5 10 6 2l6 6ZM19 10 18 2l-6 6Z" />,
  <g key="round-ears">
    <circle cx="6.5" cy="7.5" r="3.5" />
    <circle cx="17.5" cy="7.5" r="3.5" />
  </g>,
  <g key="antenna">
    <rect x="11" y="3" width="2" height="5" />
    <circle cx="12" cy="3" r="2.2" />
  </g>,
]

const EYES = [
  <g key="dots">
    <circle cx="8.5" cy="14" r="1.9" />
    <circle cx="15.5" cy="14" r="1.9" />
  </g>,
  <g key="tall">
    <rect x="7.5" y="11.5" width="2.4" height="5" rx="1.2" />
    <rect x="14.1" y="11.5" width="2.4" height="5" rx="1.2" />
  </g>,
  <circle key="one" cx="12" cy="14" r="2.8" />,
  <path
    key="happy"
    d="M7 15.2a2 2 0 0 1 3.4 0M13.6 15.2a2 2 0 0 1 3.4 0"
    fill="none"
    stroke="#000"
    strokeWidth="1.8"
    strokeLinecap="round"
  />,
]

export function ProjectCreature({
  name,
  icon,
  size = 20,
}: {
  name: string
  icon?: ProjectIcon | undefined
  size?: ProjectMarkSize
}) {
  const { hue, body, top, eyes } = shownCreature(name, icon)
  // The eyes are holes, so whatever is behind the creature shows through them.
  const mask = useId()
  return (
    <svg
      className="iv-project-creature"
      data-hue={hue}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <mask id={mask}>
        <g fill="#fff">
          {BODIES[body]}
          {TOPS[top]}
        </g>
        <g fill="#000">{EYES[eyes]}</g>
      </mask>
      <rect width="24" height="24" fill="currentColor" mask={`url(#${mask})`} />
    </svg>
  )
}
