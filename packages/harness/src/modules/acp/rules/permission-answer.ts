import * as Schema from "effect/Schema"

const PermissionOptions = Schema.Struct({
  options: Schema.Array(Schema.Struct({ optionId: Schema.String, kind: Schema.String })),
})
const decode = Schema.decodeUnknownOption(PermissionOptions)

const ALLOW = ["allow_once", "allow_always"]
const REJECT = ["reject_once", "reject_always"]

// The outcome that answers a session/request_permission; a one-time choice wins, so the agent asks again next time.
export const permissionOutcome = (params: unknown, allow: boolean) => {
  const decoded = decode(params)
  const options = decoded._tag === "Some" ? decoded.value.options : []
  const kinds = allow ? ALLOW : REJECT
  const picked = kinds
    .map((kind) => options.find((option) => option.kind === kind))
    .find((option) => option !== undefined)
  return {
    outcome: picked
      ? { outcome: "selected", optionId: picked.optionId }
      : { outcome: "cancelled" as const },
  }
}

export const CANCELLED_OUTCOME = { outcome: { outcome: "cancelled" } }
