import type { Change, CommittedBaseProps } from "@ivin/plugin-api/ui"
import { inRepository } from "./repository-filter.ts"

type Listing = CommittedBaseProps["listing"]

interface Entry {
  readonly name?: string
  readonly branch?: string | null
  readonly listing: Listing | null
}

export interface CommittedBlock {
  readonly repository?: { readonly name: string; readonly branch: string | null }
  readonly listing: Listing
  readonly changes: ReadonlyArray<Change>
}

// The committed groups to show: one per repository with commits, or one for a working folder that
// is one repository, also shown beside uncommitted changes. A base that needs a word shows anyway.
export const committedBlocksOf = (
  entries: ReadonlyArray<Entry>,
  picked: string,
  hasUncommitted: boolean,
): ReadonlyArray<CommittedBlock> =>
  entries.flatMap(({ name, branch, listing }): ReadonlyArray<CommittedBlock> => {
    if (listing === null) return []
    const repository = name === undefined ? undefined : { name, branch: branch ?? null }
    if (listing.kind !== "listed")
      return [{ ...(repository && { repository }), listing, changes: [] }]
    const changes =
      repository === undefined ? inRepository(listing.changes, picked) : listing.changes
    const shown =
      changes.length > 0 ||
      (repository === undefined && hasUncommitted) ||
      listing.replaced !== undefined ||
      listing.base !== listing.automatic.base
    return shown ? [{ ...(repository && { repository }), listing, changes }] : []
  })
