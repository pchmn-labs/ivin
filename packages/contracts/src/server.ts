import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { KeybindingsFileProblem } from "./keybinding.ts"
import { Harness, HarnessRunOptions } from "./session.ts"
import { SettingsFileProblem } from "./setting.ts"

export const ServerVersion = Schema.Struct({ version: Schema.String })
export type ServerVersion = typeof ServerVersion.Type

export const HomeFolder = Schema.Struct({ path: Schema.String })
export type HomeFolder = typeof HomeFolder.Type

export const HarnessProgram = Schema.Struct({
  name: Schema.String,
  // Null when the program is not on the PATH the server spawns agents with.
  path: Schema.NullOr(Schema.String),
  // A shell command that installs it.
  install: Schema.String,
})
export type HarnessProgram = typeof HarnessProgram.Type

export const HarnessCheck = Schema.Struct({
  id: Harness,
  // Null for a harness that runs no program.
  program: Schema.NullOr(HarnessProgram),
})
export type HarnessCheck = typeof HarnessCheck.Type

// `default`: the harness a new session takes in no project with its own default.
export const Harnesses = Schema.Struct({ harnesses: Schema.Array(HarnessCheck), default: Harness })
export type Harnesses = typeof Harnesses.Type

// Both versions are null for a harness that is not installed, runs no program or did not tell its version.
export const HarnessVersion = Schema.Struct({
  harness: Harness,
  installed: Schema.NullOr(Schema.String),
  // A version newer than `installed`, found by the last check.
  available: Schema.NullOr(Schema.String),
  updating: Schema.Boolean,
  // Of what the user last asked for. `read`: the program did not tell its version. `unchanged`: the update ended well and installed nothing newer.
  failure: Schema.NullOr(Schema.Literals(["read", "check", "update", "unchanged"])),
})
export type HarnessVersion = typeof HarnessVersion.Type

export const SkillInstall = Schema.Struct({
  name: Schema.String,
  path: Schema.String,
  status: Schema.Literals(["installed", "updated", "upToDate", "notOurs", "failed"]),
})
export type SkillInstall = typeof SkillInstall.Type

export const Diagnosis = Schema.Struct({
  version: Schema.String,
  settings: Schema.Struct({ path: Schema.String, problem: Schema.NullOr(SettingsFileProblem) }),
  keybindings: Schema.Struct({
    path: Schema.String,
    problem: Schema.NullOr(KeybindingsFileProblem),
  }),
  harnesses: Schema.Array(HarnessCheck),
  versions: Schema.Array(HarnessVersion),
  // Empty when no harness takes skills.
  skills: Schema.Array(SkillInstall),
})
export type Diagnosis = typeof Diagnosis.Type

export const ServerRpcs = RpcGroup.make(
  Rpc.make("server.getVersion", { success: ServerVersion }),
  // Every harness the server runs, installed or not, each looked up on the PATH again.
  Rpc.make("server.listHarnesses", { success: Harnesses }),
  // Apart from the list, so a slow harness does not hold up the others' menus. Null when the
  // harness is not installed or not run by this server.
  Rpc.make("server.getRunOptions", {
    payload: { harness: Harness },
    success: Schema.NullOr(HarnessRunOptions),
  }),
  // The versions known now, then at each change.
  Rpc.make("server.watchHarnessVersions", {
    success: Schema.Array(HarnessVersion),
    stream: true,
  }),
  // Reads the installed versions again and sends no request.
  Rpc.make("server.readHarnessVersions", { success: Schema.Array(HarnessVersion) }),
  // Asks for each harness's latest version now, and answers once all are known or failed.
  Rpc.make("server.checkHarnessUpdates", { success: Schema.Array(HarnessVersion) }),
  // Answers once the update started: `server.watchHarnessVersions` tells how it ends.
  Rpc.make("server.updateHarness", { payload: { harness: Harness } }),
  Rpc.make("server.doctor", { success: Diagnosis }),
  // The folder `~` stands for in a path the agent writes.
  Rpc.make("server.getHomeFolder", { success: HomeFolder }),
)

// What stopped the server at startup, as main reports it to the window.
export interface DatabaseFailure {
  readonly kind: "unreadable" | "cannot-open" | "migration-failed" | "too-new"
  readonly detail: string
}
