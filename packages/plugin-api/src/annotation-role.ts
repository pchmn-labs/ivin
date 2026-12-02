import type { AnnotationRole } from "./types.ts"

export type { AnnotationRole }

export const roleOf = (data: {
  readonly relation: string
  readonly role?: AnnotationRole | undefined
}): AnnotationRole => data.role ?? (data.relation === "referenced" ? "related" : "subject")
