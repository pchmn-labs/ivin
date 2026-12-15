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
  const image = project.icon?.image
  const shown = project.icon?.shown ?? "creature"
  const currentSeed = project.icon?.seed ?? nameSeed(project.name)
  const currentHue = shownCreature(project.name, project.icon).hue
  // The current creature leads; the list stays put while the user picks in it.
  const [seeds, setSeeds] = useState(() => [currentSeed, ...newSeeds(CREATURES - 1)])
  // After a Reset the name's creature may not be among the seeds: the first one then takes the Tab.
  const anySelected = shown === "creature" && seeds.includes(currentSeed)
  // A tab only shows its choices; a click on one of them changes the icon.
  const [tab, setTab] = useState(shown)
  // On the tab of what is shown a hue applies at once; on another it only tints the choices.
  const [hue, setHue] = useState(currentHue)
  const preview = { ...project, icon: { ...project.icon, hue } }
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
                { value: "image", label: "Image" },
              ]}
              value={tab}
              onChange={setTab}
            />
            {tab === "creature" && (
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
                  {seeds.map((seed, index) => {
                    const selected = shown === "creature" && seed === currentSeed
                    return (
                      <button
                        key={seed}
                        type="button"
                        role="radio"
                        data-roving
                        className="iv-project-icon-picker__cell"
                        aria-checked={selected}
                        aria-label={`Creature ${index + 1}`}
                        tabIndex={selected || (!anySelected && index === 0) ? 0 : -1}
                        onClick={() => void apply({ kind: "creature", seed, hue })}
                      >
                        <ProjectCreature name={project.name} icon={{ seed, hue }} size={24} />
                      </button>
                    )
                  })}
                </div>
              </>
            )}
            {tab === "letter" && (
              <div className="iv-project-icon-picker__grid" role="radiogroup" aria-label="Letter">
                <button
                  type="button"
                  role="radio"
                  className="iv-project-icon-picker__cell"
                  aria-checked={shown === "letter"}
                  aria-label={`The first letter of ${project.name}`}
                  onClick={() => void apply({ kind: "letter", hue })}
                >
                  <ProjectLetter project={preview} size={24} />
                </button>
              </div>
            )}
            {tab === "image" && (
              <>
                {image !== undefined && (
                  <div
                    className="iv-project-icon-picker__grid"
                    role="radiogroup"
                    aria-label="Image"
                  >
                    <button
                      type="button"
                      role="radio"
                      className="iv-project-icon-picker__cell"
                      aria-checked={shown === "image"}
                      aria-label="Your image"
                      onClick={() => void apply({ kind: "image" })}
                    >
                      <ProjectMark
                        project={{ ...project, icon: { ...project.icon, shown: "image" } }}
                        size={24}
                      />
                    </button>
                  </div>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  icon="image"
                  onClick={() => void chooseImage()}
                >
                  {image === undefined ? "Choose image…" : "Choose another image…"}
                </Button>
              </>
            )}
            {tab !== "image" && (
              <>
                <div className="iv-project-icon-picker__caption">
                  <span>Hue</span>
                </div>
                <div
                  className="iv-project-icon-picker__swatches"
                  role="radiogroup"
                  aria-label="Hue"
                  onKeyDown={(event) => moveFocus(event, 1)}
                >
                  {Array.from({ length: HUE_COUNT }, (_, each) => (
                    <button
                      key={each}
                      type="button"
                      role="radio"
                      data-roving
                      className="iv-project-icon-picker__swatch"
                      data-hue={each}
                      aria-checked={each === hue}
                      aria-label={HUE_NAMES[each]}
                      tabIndex={each === hue ? 0 : -1}
                      onClick={() => {
                        setHue(each)
                        if (tab === shown) void apply({ kind: tab, hue: each })
                      }}
                    />
                  ))}
                </div>
              </>
            )}
            {failure !== null && <ErrorMessage message={failure} />}
            <div className="iv-project-icon-picker__footer">
              <Button
                variant="ghost"
                size="sm"
                icon="undo"
                disabled={project.icon === undefined}
                onClick={() => {
                  setTab("creature")
                  setHue(shownCreature(project.name).hue)
                  void apply({ kind: "reset" })
                }}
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
