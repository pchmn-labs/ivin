import { Popover } from "@base-ui/react/popover"
import { useAtomSet } from "@effect/atom-react"
import type { Project, ProjectIconChange } from "@ivin/contracts/project"
import { Cause, Exit } from "effect"
import { useRef, useState, type KeyboardEvent } from "react"
import { Button } from "../../../core/components/button/button.tsx"
import { ErrorMessage } from "../../../core/components/error-message/error-message.tsx"
import { Segmented } from "../../../core/components/segmented/segmented.tsx"
import { pickImage } from "../adapters/pick-image.ts"
import { setProjectIconAtom } from "../atoms/set-project-icon.ts"
import { HUE_COUNT, nameSeed, shownCreature } from "../rules/creature.ts"
import { projectIconFailure } from "../rules/failure-message.ts"
import { ProjectCreature } from "./project-creature.tsx"
import { ProjectLetter, ProjectMark } from "./project-mark.tsx"
import "./project-icon-picker.css"

const HUE_NAMES = ["Sage", "Slate blue", "Ochre", "Lilac", "Clay", "Teal"]
const GRID_COLUMNS = 4
const CREATURES = 12

// Signed 32-bit, as the hash a name gives.
const newSeeds = (count: number) =>
  Array.from({ length: count }, () => Math.floor(Math.random() * 2 ** 32) | 0)

function moveFocus(event: KeyboardEvent<HTMLElement>, columns: number) {
  const steps: Record<string, number> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowDown: columns,
    ArrowUp: -columns,
  }
  const step = steps[event.key]
  if (step === undefined) return
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-roving]")]
  const next = items[items.indexOf(document.activeElement as HTMLElement) + step]
  if (next === undefined) return
  event.preventDefault()
  next.focus()
}

export type PickerSide = "bottom" | "right"

export function ProjectIconPicker({
  project,
  anchor,
  side,
  onClose,
}: {
  project: Project
  anchor: HTMLElement
  side: PickerSide
  onClose: () => void
}) {
  const setIcon = useAtomSet(setProjectIconAtom, { mode: "promiseExit" })
  const hasImage = project.icon?.image !== undefined
  const currentSeed = project.icon?.seed ?? nameSeed(project.name)
  const currentHue = shownCreature(project.name, project.icon).hue
  const letter = project.icon?.letter === true
  // The current creature leads, selected, unless an image replaces it.
  const [seeds, setSeeds] = useState(() => [currentSeed, ...newSeeds(CREATURES - 1)])
  const [failure, setFailure] = useState<string | null>(null)
  const label = useRef(anchor.getAttribute("aria-label"))
  // A lazy trigger is replaced by a new node once its menu loads, which leaves `anchor` detached.
  const returnFocus = () =>
    anchor.isConnected
      ? (anchor.querySelector("button") ?? anchor)
      : label.current === null
        ? undefined
        : (document.querySelector<HTMLElement>(`[aria-label="${CSS.escape(label.current)}"]`) ??
          undefined)

  const apply = async (change: ProjectIconChange) => {
    const exit = await setIcon({ path: project.path, change })
    if (Exit.isSuccess(exit)) return setFailure(null)
    if (!Cause.hasInterruptsOnly(exit.cause))
      setFailure(projectIconFailure(Cause.squash(exit.cause)))
  }

  const chooseImage = async () => {
    const file = await pickImage().catch(() => undefined)
    if (file === undefined) return setFailure(projectIconFailure(undefined))
    if (file !== null) await apply({ kind: "image", file })
  }

  const creatureCells = hasImage ? seeds.slice(0, CREATURES - 1) : seeds

  return (
    <Popover.Root open onOpenChange={(open) => !open && onClose()}>
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchor}
          side={side}
          align={side === "bottom" ? "end" : "start"}
          sideOffset={4}
          collisionPadding={8}
        >
          <Popover.Popup
            className="iv-project-icon-picker"
            aria-label={`Icon of ${project.name}`}
            finalFocus={returnFocus}
          >
            <Segmented
              label="Icon"
              options={[
                { value: "creature", label: "Creature" },
                { value: "letter", label: "Letter" },
              ]}
              value={letter ? "letter" : "creature"}
              onChange={(kind) => void apply({ kind })}
            />
            {letter ? (
              <div className="iv-project-icon-picker__letter">
                <ProjectLetter project={project} size={24} />
                <span>The first letter of {project.name}</span>
              </div>
            ) : (
              <>
                <div className="iv-project-icon-picker__caption">
                  <span>Creature</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="restart"
                    onClick={() => setSeeds([currentSeed, ...newSeeds(CREATURES - 1)])}
                  >
                    Shuffle
                  </Button>
                </div>
                <div
                  className="iv-project-icon-picker__grid"
                  role="radiogroup"
                  aria-label="Creature"
                  onKeyDown={(event) => moveFocus(event, GRID_COLUMNS)}
                >
                  {hasImage && (
                    <button
                      type="button"
                      role="radio"
                      data-roving
                      className="iv-project-icon-picker__cell"
                      aria-checked
                      aria-label="Your image"
                      tabIndex={0}
                    >
                      <ProjectMark project={project} size={24} />
                    </button>
                  )}
                  {creatureCells.map((seed, index) => {
                    const selected = !hasImage && index === 0
                    return (
                      <button
                        key={seed}
                        type="button"
                        role="radio"
                        data-roving
                        className="iv-project-icon-picker__cell"
                        aria-checked={selected}
                        aria-label={`Creature ${index + 1}`}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => void apply({ kind: "creature", seed, hue: currentHue })}
                      >
                        <ProjectCreature
                          name={project.name}
                          icon={{ seed, hue: currentHue }}
                          size={24}
                        />
                      </button>
                    )
                  })}
                </div>
              </>
            )}
            <div className="iv-project-icon-picker__caption">
              <span>Hue</span>
            </div>
            <div
              className="iv-project-icon-picker__swatches"
              role="radiogroup"
              aria-label="Hue"
              onKeyDown={(event) => moveFocus(event, 1)}
            >
              {Array.from({ length: HUE_COUNT }, (_, hue) => (
                <button
                  key={hue}
                  type="button"
                  role="radio"
                  data-roving
                  className="iv-project-icon-picker__swatch"
                  data-hue={hue}
                  aria-checked={hue === currentHue}
                  aria-label={HUE_NAMES[hue]}
                  tabIndex={hue === currentHue ? 0 : -1}
                  onClick={() => void apply({ kind: letter ? "letter" : "creature", hue })}
                />
              ))}
            </div>
            {failure !== null && <ErrorMessage message={failure} />}
            <div className="iv-project-icon-picker__footer">
              <Button variant="ghost" size="sm" icon="image" onClick={() => void chooseImage()}>
                Choose image…
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon="undo"
                disabled={project.icon === undefined}
                onClick={() => void apply({ kind: "reset" })}
              >
                Reset
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
