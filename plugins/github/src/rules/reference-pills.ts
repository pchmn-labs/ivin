import { prStatusPills, type StatusPill } from "@ivin/plugin-api/ui"
import type { Reference } from "./references.ts"

// The UI half's alone: the server half cannot import `@ivin/plugin-api/ui` at run time.
export const referencePills = (reference: Reference): ReadonlyArray<StatusPill> =>
  reference.kind === "pr" ? prStatusPills({ ...reference.status, state: prState(reference) }) : []

const prState = (reference: Reference) =>
  reference.state === "open" && reference.draft ? "draft" : reference.state
