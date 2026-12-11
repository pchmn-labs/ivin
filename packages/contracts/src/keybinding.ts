import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"

// `when` names the area of the window the keybinding is limited to; null applies everywhere.
export const Keybinding = Schema.Struct({
  key: Schema.String,
  command: Schema.String,
  when: Schema.NullOr(Schema.String),
})
export type Keybinding = typeof Keybinding.Type

export const KeybindingsFileProblem = Schema.Struct({
  reason: Schema.Literals(["notJson", "notAList", "invalidEntry"]),
  // Position of the invalid entry in the list, from 1.
  entry: Schema.NullOr(Schema.Number),
})
export type KeybindingsFileProblem = typeof KeybindingsFileProblem.Type

// While the file is invalid, `keybindings` stays its last valid content.
export const UserKeybindings = Schema.Struct({
  keybindings: Schema.Array(Keybinding),
  problem: Schema.NullOr(KeybindingsFileProblem),
})
export type UserKeybindings = typeof UserKeybindings.Type

// An entry is found by its key, command and area as the file spells them; one already gone is left alone.
export const KeybindingEdit = Schema.Union([
  Schema.TaggedStruct("add", { keybinding: Keybinding }),
  Schema.TaggedStruct("remove", { keybinding: Keybinding }),
  Schema.TaggedStruct("replace", { keybinding: Keybinding, with: Keybinding }),
  // Removes every entry of the command, its `-command` entries included.
  Schema.TaggedStruct("reset", { command: Schema.String }),
])
export type KeybindingEdit = typeof KeybindingEdit.Type

export class KeybindingsFileInvalid extends Schema.TaggedError<KeybindingsFileInvalid>()(
  "KeybindingsFileInvalid",
  {
    path: Schema.String,
    reason: KeybindingsFileProblem.fields.reason,
    entry: KeybindingsFileProblem.fields.entry,
  },
) {}

export class KeybindingsFileUnavailable extends Schema.TaggedError<KeybindingsFileUnavailable>()(
  "KeybindingsFileUnavailable",
  { path: Schema.String, action: Schema.Literals(["read", "write"]) },
) {}

export const KeybindingRpcs = RpcGroup.make(
  Rpc.make("keybinding.watch", { success: UserKeybindings, stream: true }),
  // Applies every edit, in order, or none.
  Rpc.make("keybinding.edit", {
    payload: { edits: Schema.Array(KeybindingEdit) },
    error: Schema.Union([KeybindingsFileInvalid, KeybindingsFileUnavailable]),
  }),
)
