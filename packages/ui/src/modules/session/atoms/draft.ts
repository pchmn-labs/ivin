import { makeKeyedValues } from "@ivin/state/keyed-values"
import type { Draft } from "@ivin/plugin-api/ui"
import { emptyDraft } from "../rules/draft.ts"

// Kept so a draft survives a session switch, which unmounts the composer.
export const drafts = makeKeyedValues<Draft>(emptyDraft)

export const draftOf = drafts.of
