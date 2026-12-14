import type { AgentCommand } from "@ivin/contracts/session"
import * as Schema from "effect/Schema"

const CommandsUpdate = Schema.Struct({
  update: Schema.Struct({
    sessionUpdate: Schema.Literal("available_commands_update"),
    availableCommands: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        description: Schema.String,
        input: Schema.optional(Schema.NullOr(Schema.Struct({ hint: Schema.String }))),
      }),
    ),
  }),
})
const decode = Schema.decodeUnknownOption(CommandsUpdate)

// The commands a session/update lists; null for any other update.
export const commandsOfUpdate = (params: unknown): AgentCommand[] | null => {
  const decoded = decode(params)
  if (decoded._tag === "None") return null
  return decoded.value.update.availableCommands.map(({ name, description, input }) => ({
    name,
    description,
    argumentHint: input?.hint ?? null,
    kind: "command",
    source: null,
  }))
}
