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

// The names of the skills the agent reads from the project's folders and from the user's home.
export interface SkillNames {
  readonly project: ReadonlySet<string>
  readonly user: ReadonlySet<string>
}

// A name listed twice is the agent's own command shadowing a skill: the agent runs its own, listed first.
export const labelCommands = (
  commands: readonly AgentCommand[],
  skills: SkillNames,
): AgentCommand[] => {
  const counts = new Map<string, number>()
  for (const { name } of commands) counts.set(name, (counts.get(name) ?? 0) + 1)
  const seen = new Set<string>()
  return commands.flatMap((command) => {
    if (seen.has(command.name)) return []
    seen.add(command.name)
    if (counts.get(command.name)! > 1) return [command]
    if (skills.project.has(command.name)) return [{ ...command, kind: "skill", source: "project" }]
    if (skills.user.has(command.name)) return [{ ...command, kind: "skill", source: "user" }]
    return [command]
  })
}
