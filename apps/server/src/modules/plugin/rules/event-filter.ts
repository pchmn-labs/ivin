const FILTER_FIELDS = new Map<string, "type" | "kind">([
  ["transcript.event", "type"],
  ["annotation.changed", "kind"],
  ["annotation.removed", "kind"],
])

// The value a subscription filters `name` on, null for every event.
export const readEventFilter = (
  name: string,
  params: Readonly<Record<string, unknown>>,
): { readonly value: string | null } | { readonly refusal: string } => {
  const given = (["type", "kind"] as const).filter((field) => (params[field] ?? null) !== null)
  if (given.length === 0) return { value: null }
  const field = FILTER_FIELDS.get(name)
  const value = field === undefined ? undefined : params[field]
  return given.length === 1 && typeof value === "string"
    ? { value }
    : {
        refusal: `${name} takes no such filter: only transcript.event takes { type }, and annotation.changed and annotation.removed { kind }.`,
      }
}

// What a filter on `event` compares with; null for an event that takes none.
export const filterValueOf = (event: object): string | null => {
  if ("annotation" in event) return (event.annotation as { readonly kind: string }).kind
  if ("event" in event) return (event.event as { readonly type: string }).type
  return null
}
