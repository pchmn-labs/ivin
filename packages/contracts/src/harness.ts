import { Effect, Schema } from "effect"

export const Harness = Schema.Literals(["claude", "codex", "acp", "opencode", "agy", "scripted"])
export type Harness = typeof Harness.Type

// The harnesses the user can pick and set defaults for.
export const UserHarness = Schema.Literals(["claude", "opencode", "agy"])
export type UserHarness = typeof UserHarness.Type

export const userHarnessNames: Record<UserHarness, string> = {
  claude: "Claude Code",
  opencode: "OpenCode",
  agy: "Antigravity",
}

// Its id for a harness the user cannot pick.
export const harnessName = (harness: Harness) =>
  Schema.is(UserHarness)(harness) ? userHarnessNames[harness] : harness

// Null leaves the choice to the next level: the settings, then the harness's own default.
export const RunDefaults = Schema.Struct({
  model: Schema.NullOr(Schema.String),
  effort: Schema.NullOr(Schema.String),
  permissionMode: Schema.NullOr(Schema.String),
})
export type RunDefaults = typeof RunDefaults.Type

export const noRunDefaults: RunDefaults = { model: null, effort: null, permissionMode: null }

export const ProjectDefaults = Schema.Struct({
  // The id of the theme its diagrams are drawn in; null takes the window's.
  diagramTheme: Schema.NullOr(Schema.String).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed(null)),
  ),
  harness: Schema.NullOr(UserHarness),
  runOptions: Schema.Struct({
    claude: RunDefaults,
    opencode: RunDefaults,
    // Databases saved before Antigravity existed omit this key.
    agy: RunDefaults.pipe(Schema.withDecodingDefaultKey(Effect.succeed(noRunDefaults))),
  }),
})
export type ProjectDefaults = typeof ProjectDefaults.Type

export const noProjectDefaults: ProjectDefaults = {
  diagramTheme: null,
  harness: null,
  runOptions: { claude: noRunDefaults, opencode: noRunDefaults, agy: noRunDefaults },
}
