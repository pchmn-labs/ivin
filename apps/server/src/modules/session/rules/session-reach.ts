import type { Session } from "@ivin/contracts/session"

export type OutOfReach = "otherProject" | "archived" | "itself"

// One place for the scope of ADR-0045, so widening it to other projects is one change.
export const outOfReach = (from: Session, to: Session): OutOfReach | null =>
  to.id === from.id
    ? "itself"
    : to.projectPath !== from.projectPath
      ? "otherProject"
      : to.archivedAt !== null
        ? "archived"
        : null
