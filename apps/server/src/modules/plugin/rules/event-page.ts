// `limit: null` leaves the size of the page to ivin.
export interface EventPageArgs {
  readonly type: string | null
  readonly after: number | null
  readonly limit: number | null
}

export const readEventPage = (
  params: Readonly<Record<string, unknown>>,
): { readonly value: EventPageArgs } | { readonly refusal: string } => {
  const type = params["type"] ?? null
  const after = params["after"] ?? null
  const limit = params["limit"] ?? null
  if (type !== null && typeof type !== "string") return { refusal: "type must be a string" }
  if (after !== null && !Number.isSafeInteger(after))
    return { refusal: "after must be the `next` of an earlier page" }
  if (limit !== null && !(Number.isSafeInteger(limit) && (limit as number) > 0))
    return { refusal: "limit must be a whole number above 0" }
  return { value: { type, after: after as number | null, limit: limit as number | null } }
}
