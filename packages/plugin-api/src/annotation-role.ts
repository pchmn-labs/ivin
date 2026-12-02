export type AnnotationRole = "subject" | "related"

// A missing role follows the relation: only `referenced` is merely related.
export const roleOf = (data: {
  readonly relation: string
  readonly role?: AnnotationRole | undefined
}): AnnotationRole => data.role ?? (data.relation === "referenced" ? "related" : "subject")
