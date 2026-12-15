// Must match the [data-hue] rules in ../ui/project-creature.css.
export const HUE_COUNT = 6
// Must match the parts drawn in ../ui/project-creature.tsx.
export const BODY_COUNT = 4
export const TOP_COUNT = 4
export const EYES_COUNT = 4

export interface Creature {
  readonly hue: number
  readonly body: number
  readonly top: number
  readonly eyes: number
}

export const nameSeed = (name: string) => {
  let h = 2166136261
  for (const char of name) {
    h ^= char.codePointAt(0)!
    h = Math.imul(h, 16777619)
  }
  return h
}

export const drawCreature = (seed: number): Creature => {
  let h = seed
  const random = (count: number) => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    h ^= h >>> 16
    return Math.floor(((h >>> 0) / 4294967296) * count)
  }
  // The hue is drawn first, so a project keeps the hue its seed gave the earlier pixel creatures.
  const hue = random(HUE_COUNT)
  return { hue, body: random(BODY_COUNT), top: random(TOP_COUNT), eyes: random(EYES_COUNT) }
}

export const creature = (name: string): Creature => drawCreature(nameSeed(name))

// The creature a project shows: the chosen seed (else the name's), in the chosen hue (else the seed's).
export const shownCreature = (
  name: string,
  icon?: { readonly seed?: number; readonly hue?: number },
): Creature => {
  const drawn = drawCreature(icon?.seed ?? nameSeed(name))
  return icon?.hue === undefined ? drawn : { ...drawn, hue: icon.hue }
}
