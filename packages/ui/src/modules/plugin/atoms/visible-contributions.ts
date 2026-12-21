import { Atom } from "effect/reactivity"
import { selectedProjectAtom } from "../../project/atoms/selected-project.ts"
import { isOpenSlot, visibleContributions } from "../rules/visible-contributions.ts"
import { contributionsAtom, declaredSlotsAtom, type Contribution } from "./contributions.ts"
import { isPluginOnInAtom } from "./plugins-only-in.ts"

const sameContributions = (a: ReadonlyArray<Contribution>, b: ReadonlyArray<Contribution>) =>
  a.length === b.length && a.every((each, i) => each === b[i])

const declaredSlotNamesAtom = Atom.readable(
  (get): ReadonlySet<string> => new Set(get(declaredSlotsAtom).map((each) => each.slot)),
)

// Filtered before `replaces` applies, so a contribution a plugin off here replaces shows again.
// Keyed "" for the selected project.
const projectContributionsFamily = Atom.family((project: string) =>
  Atom.readable((get) => {
    const isOn = get(isPluginOnInAtom)
    const shownIn = project === "" ? (get(selectedProjectAtom)?.path ?? null) : project
    return get(contributionsAtom).filter(({ pluginId }) => isOn(pluginId, shownIn))
  }).pipe(Atom.withEquality(sameContributions)),
)

export const projectContributionsOf = (project: string | null) =>
  projectContributionsFamily(project ?? "")

const visibleFamily = Atom.family((key: string) => {
  const [project = "", slot = "", tool] = key.split("\n")
  return Atom.readable((get) => {
    const contributions = get(projectContributionsFamily(project))
    return isOpenSlot(slot, get(declaredSlotNamesAtom))
      ? visibleContributions(contributions, slot, tool === "" ? undefined : tool)
      : []
  }).pipe(Atom.withEquality(sameContributions))
})

// The slot's contributions that show, after `order` and `replaces`; none while the plugin that declares the slot is away.
export const visibleContributionsOf = (
  slot: string,
  tool?: string,
  project: string | null = null,
) => visibleFamily(`${project ?? ""}\n${slot}\n${tool ?? ""}`)
