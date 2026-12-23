import { Schema } from "effect"
import { Rpc, RpcGroup } from "effect/rpc"
import { EnvironmentVariables } from "./environment-variable.ts"
import { DEFAULT_THEME_ID, type ThemeScheme } from "./theme.ts"
import { RunDefaults, UserHarness, noRunDefaults, userHarnessNames } from "./harness.ts"

export const Settings = Schema.Struct({
  tabs: Schema.Struct({
    stopAgentOnClose: Schema.Boolean,
    newTabPosition: Schema.Literals(["end", "afterCurrent"]),
  }),
  worktrees: Schema.Struct({
    removeOnTabClose: Schema.Boolean,
    newSessionFolder: Schema.Literals(["checkout", "newWorktree"]),
  }),
  files: Schema.Struct({ folderIcons: Schema.Boolean }),
  window: Schema.Struct({
    layout: Schema.Literals(["plane", "panels"]),
    surface: Schema.Literals(["flat", "relief"]),
    colorScheme: Schema.Literals(["system", "light", "dark"]),
    // A theme's id; one that names no usable theme gives forest and leaves the file valid.
    darkTheme: Schema.String,
    lightTheme: Schema.String,
    historyButtons: Schema.Boolean,
  }),
  sidebar: Schema.Struct({ layout: Schema.Literals(["rail", "strip"]) }),
  transcript: Schema.Struct({
    stepLine: Schema.Literals(["onHover", "always"]),
    messageActions: Schema.Literals(["inline", "floating"]),
  }),
  agents: Schema.Struct({
    stopWhenIdleMinutes: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
    promptSuggestions: Schema.Boolean,
    defaultHarness: UserHarness,
    sessionMessages: Schema.Literals(["ask", "allow"]),
    sessionCreation: Schema.Literals(["ask", "allow"]),
    sessionMessageDepth: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  }),
  claude: Schema.Struct({
    ...RunDefaults.fields,
    showThinking: Schema.Boolean,
    env: EnvironmentVariables,
  }),
  opencode: Schema.Struct({ ...RunDefaults.fields, env: EnvironmentVariables }),
  agy: Schema.Struct({ ...RunDefaults.fields, env: EnvironmentVariables }),
  updates: Schema.Struct({ automaticCheck: Schema.Boolean, beta: Schema.Boolean }),
  webPages: Schema.Struct({
    maxLoaded: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
    agentCursorMs: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  }),
})
export type Settings = typeof Settings.Type

export const defaultSettings: Settings = {
  tabs: { stopAgentOnClose: true, newTabPosition: "end" },
  worktrees: { removeOnTabClose: true, newSessionFolder: "checkout" },
  files: { folderIcons: true },
  window: {
    layout: "plane",
    surface: "flat",
    colorScheme: "system",
    darkTheme: DEFAULT_THEME_ID,
    lightTheme: DEFAULT_THEME_ID,
    historyButtons: true,
  },
  sidebar: { layout: "strip" },
  transcript: { stepLine: "onHover", messageActions: "inline" },
  agents: {
    stopWhenIdleMinutes: 10,
    promptSuggestions: true,
    defaultHarness: "claude",
    sessionMessages: "ask",
    sessionCreation: "ask",
    sessionMessageDepth: 0,
  },
  claude: { ...noRunDefaults, showThinking: true, env: {} },
  opencode: { ...noRunDefaults, env: {} },
  agy: { ...noRunDefaults, env: {} },
  updates: { automaticCheck: true, beta: false },
  webPages: { maxLoaded: 4, agentCursorMs: 500 },
}

export const defaultSettingsFor = (version: string): Settings => ({
  ...defaultSettings,
  updates: { ...defaultSettings.updates, beta: /^\d+\.\d+\.\d+-/.test(version) },
})

const choicesOf = <Value extends string>(
  schema: { readonly literals: ReadonlyArray<Value> },
  labels: Record<Value, string>,
) => schema.literals.map((value) => ({ value, label: labels[value] }))

export type SettingPath = {
  [Section in keyof Settings]: `${Section}.${keyof Settings[Section] & string}`
}[keyof Settings]

export const settingsSectionKeys = [
  "sessions",
  "harnesses",
  "appearance",
  "files",
  "views",
  "storage",
  "updates",
  "commandLine",
] as const
export type SettingsSectionKey = (typeof settingsSectionKeys)[number]

export const isSettingsSectionKey = (name: string | undefined): name is SettingsSectionKey =>
  (settingsSectionKeys as ReadonlyArray<string>).includes(name ?? "")

export interface SettingSection {
  readonly key: SettingsSectionKey
  readonly title: string
  readonly description: string
  readonly settings: ReadonlyArray<{
    readonly path: SettingPath
    readonly label: string
    readonly description: string
    // A setting with fixed values, in the schema's order.
    readonly choices?: ReadonlyArray<{ readonly value: string; readonly label: string }>
    // A setting that takes the id of a theme with this variant, among those present.
    readonly themeFor?: ThemeScheme
    // A whole number of `unit` at least `min`, typed rather than picked.
    readonly count?: { readonly min: number; readonly unit: string }
  }>
}

export const settingSections: ReadonlyArray<SettingSection> = [
  {
    key: "sessions",
    title: "Sessions",
    description: "How session tabs open and close, and how long a session's agent keeps running.",
    settings: [
      {
        path: "tabs.stopAgentOnClose",
        label: "Stop the agent when its tab closes",
        description:
          "Closing the tab of a working session asks first, then stops its agent. Off, the agent keeps working with no tab open.",
      },
      {
        path: "tabs.newTabPosition",
        label: "New tab opens",
        description:
          "Where the New tab key, which starts a new session, puts its tab. At the end of the tab bar, or right after the selected tab.",
        choices: choicesOf(Settings.fields.tabs.fields.newTabPosition, {
          end: "At the end",
          afterCurrent: "Next to the selected tab",
        }),
      },
      {
        path: "agents.stopWhenIdleMinutes",
        label: "Stop an idle agent after",
        description:
          "An agent whose session has had no turn for this long is stopped, which ends the background commands it started; an agent that still runs background tasks is left alone. The session stays as it was, and your next message starts the agent again. 0 keeps agents running until their tab closes.",
        count: { min: 0, unit: "minutes" },
      },
      {
        path: "agents.promptSuggestions",
        label: "Suggest your next message",
        description:
          "Once a turn ends, the composer offers the message the agent predicts you will send next, which Tab or → takes. Off, the composer shows none, and the agent is not asked for one.",
      },
      {
        path: "agents.sessionMessages",
        label: "An agent sends a message to another session",
        description:
          "An agent can list the other sessions of its project, read their messages and send them one, which starts a turn there. Asking shows each first message toward a session in the sending session, to allow for that session or always.",
        choices: choicesOf(Settings.fields.agents.fields.sessionMessages, {
          ask: "After asking",
          allow: "Without asking",
        }),
      },
      {
        path: "agents.sessionCreation",
        label: "An agent creates a child session",
        description:
          "An agent can create a session in its project, on any installed agent, model and permission mode, to hand it work. Asking shows each choice and the first message in the session that creates it. A session that is itself a child always asks.",
        choices: choicesOf(Settings.fields.agents.fields.sessionCreation, {
          ask: "After asking",
          allow: "Without asking",
        }),
      },
      {
        path: "agents.sessionMessageDepth",
        label: "Ask after messages between agents",
        description:
          "When agents have answered each other this many times without your message in between, the next one asks first, even without asking otherwise. 0 never asks.",
        count: { min: 0, unit: "messages" },
      },
      {
        path: "worktrees.newSessionFolder",
        label: "A new session starts in",
        description:
          "The working folder a new session's picker selects until you pick another. A new worktree is created on a new branch when the first message is sent. In a workspace, the default is still new worktrees of all its projects.",
        choices: choicesOf(Settings.fields.worktrees.fields.newSessionFolder, {
          checkout: "Current checkout",
          newWorktree: "New worktree",
        }),
      },
      {
        path: "worktrees.removeOnTabClose",
        label: "Remove merged worktrees",
        description:
          "Deletes a worktree and its local branch once that branch is merged and nothing in it is left uncommitted: when its session's tab closes, and in the background after ivin starts and every 6 hours while it is open. A worktree with an open tab, a running agent or an open terminal stays. Off, worktrees stay until you remove them.",
      },
    ],
  },
  {
    key: "harnesses",
    title: "Agents",
    description:
      "The agent a new session runs on, the model, effort and permission mode it starts with, whether Claude Code sends its thinking, and each agent's environment variables and version.",
    settings: [
      {
        path: "agents.defaultHarness",
        label: "New sessions run on",
        description:
          "The agent a new session runs on, until you pick another before its first message. A project's own default wins over it. When this agent is not installed, a new session takes the first one that is.",
        choices: choicesOf(Settings.fields.agents.fields.defaultHarness, userHarnessNames),
      },
      {
        path: "claude.model",
        label: "Claude Code model",
        description:
          "The model a new Claude Code session starts with. A project's own default wins over it. Empty, or a model Claude Code no longer offers, takes Claude Code's own default.",
      },
      {
        path: "claude.effort",
        label: "Claude Code effort",
        description:
          "The effort a new Claude Code session starts with. A project's own default wins over it. Empty, or an effort Claude Code no longer offers, takes Claude Code's own default.",
      },
      {
        path: "claude.permissionMode",
        label: "Claude Code permission mode",
        description:
          "The permission mode a new Claude Code session starts with. A project's own default wins over it. Empty, or a mode Claude Code no longer offers, takes Claude Code's own default.",
      },
      {
        path: "claude.showThinking",
        label: "Show thinking",
        description:
          "Claude Code sends the text of its thinking, which shows folded among a turn's steps. Off, Claude Code is not asked for it, so its thinking does not show. A change applies to the Claude Code sessions started or relaunched after it.",
      },
      {
        path: "claude.env",
        label: "Environment variables",
        description:
          "Values are saved as plain text that agents can read. Do not put secrets here.",
      },
      {
        path: "opencode.model",
        label: "OpenCode model",
        description:
          "The model a new OpenCode session starts with. A project's own default wins over it. Empty, or a model OpenCode no longer offers, takes OpenCode's own default.",
      },
      {
        path: "opencode.effort",
        label: "OpenCode effort",
        description:
          "The effort a new OpenCode session starts with. A project's own default wins over it. Empty, or an effort OpenCode no longer offers, takes OpenCode's own default.",
      },
      {
        path: "opencode.permissionMode",
        label: "OpenCode permission mode",
        description:
          "The permission mode a new OpenCode session starts with. A project's own default wins over it. Empty, or a mode OpenCode no longer offers, takes OpenCode's own default.",
      },
      {
        path: "opencode.env",
        label: "Environment variables",
        description:
          "Values are saved as plain text that agents can read. Do not put secrets here.",
      },
      {
        path: "agy.model",
        label: "Antigravity model",
        description:
          "The model a new Antigravity session starts with. A project's own default wins over it. Empty, or a model Antigravity no longer offers, takes Antigravity's own default.",
      },
      {
        path: "agy.effort",
        label: "Antigravity effort",
        description:
          "The effort a new Antigravity session starts with. A project's own default wins over it. Empty, or an effort Antigravity no longer offers, takes Antigravity's own default.",
      },
      {
        path: "agy.permissionMode",
        label: "Antigravity permission mode",
        description:
          "The permission mode a new Antigravity session starts with. A project's own default wins over it. Empty, or a mode Antigravity no longer offers, takes Antigravity's own default.",
      },
      {
        path: "agy.env",
        label: "Environment variables",
        description:
          "Values are saved as plain text that agents can read. Do not put secrets here.",
      },
    ],
  },
  {
    key: "appearance",
    title: "Appearance",
    description:
      "Light or dark and the theme of each, how the window lays out the sidebar and the session area, and how its surfaces look.",
    settings: [
      {
        path: "window.colorScheme",
        label: "Light or dark",
        description:
          "System follows the light or dark appearance of your operating system, and changes with it. Light and Dark keep ivin in that one, web pages and the terminal included.",
        choices: choicesOf(Settings.fields.window.fields.colorScheme, {
          system: "System",
          light: "Light",
          dark: "Dark",
        }),
      },
      {
        path: "window.darkTheme",
        label: "Dark theme",
        description:
          "The colours ivin takes while it is dark. Your own themes are the files of ~/.ivin/themes, and one that has a dark variant is listed here.",
        themeFor: "dark",
      },
      {
        path: "window.lightTheme",
        label: "Light theme",
        description:
          "The colours ivin takes while it is light. Your own themes are the files of ~/.ivin/themes, and one that has a light variant is listed here.",
        themeFor: "light",
      },
      {
        path: "window.layout",
        label: "Layout",
        description:
          "Floating cards lays the session and its files card out as cards on a darker ground, with the sidebar and the tab bar on that ground. One plane joins the sidebar and the session area edge to edge, with the tab bar level with the sidebar's top row.",
        choices: choicesOf(Settings.fields.window.fields.layout, {
          plane: "One plane",
          panels: "Floating cards",
        }),
      },
      {
        path: "window.surface",
        label: "Surfaces",
        description:
          "Flat draws buttons, fields, the composer and cards level with their ground, apart only by tone and a hairline. Relief raises buttons slightly, sinks fields, and lifts the composer and cards a little above their ground.",
        choices: choicesOf(Settings.fields.window.fields.surface, {
          flat: "Flat",
          relief: "Relief",
        }),
      },
      {
        path: "window.historyButtons",
        label: "Show Back and Forward buttons",
        description:
          "Back and Forward, beside the sidebar toggle, return to the sessions of the project you opened before. Off, Cmd+[ and Cmd+] still work on macOS; elsewhere Ctrl+[ and Ctrl+] switch projects, so Back and Forward need keys of their own.",
      },
      {
        path: "sidebar.layout",
        label: "Projects",
        description:
          "Rail lists the projects in a column beside the sessions. Strip lines them up in a row at the sidebar's foot.",
        choices: choicesOf(Settings.fields.sidebar.fields.layout, {
          rail: "Rail",
          strip: "Strip",
        }),
      },
      {
        path: "transcript.stepLine",
        label: "Line of a running turn's steps",
        description:
          "While the agent works, a line in the margin joins the turn's steps, with a dot at each. On hover shows it only while the pointer or the keyboard focus is on the turn. A finished turn always shows it.",
        choices: choicesOf(Settings.fields.transcript.fields.stepLine, {
          onHover: "On hover",
          always: "Always",
        }),
      },
      {
        path: "transcript.messageActions",
        label: "Row of a message's actions",
        description:
          "Copy, pin, quote and the time, shown on hover. In the flow keeps a row of room under each message for it. Floating draws it over the bottom edge of the message, and marks the hovered answer with a line and a fill in its margin.",
        choices: choicesOf(Settings.fields.transcript.fields.messageActions, {
          inline: "In the flow",
          floating: "Floating",
        }),
      },
    ],
  },
  {
    key: "files",
    title: "Files",
    description: "The tree of the Files tab.",
    settings: [
      {
        path: "files.folderIcons",
        label: "Show folder icons",
        description:
          "Folders show the icon theme's icon for their name, open or closed. Off, a folder shows only its chevron and its name.",
      },
    ],
  },
  {
    key: "views",
    title: "Views",
    description:
      "Where the file view, the diff and the task view open, how many web pages stay loaded, and how fast the agent's cursor moves on them.",
    settings: [
      {
        path: "webPages.maxLoaded",
        label: "Web pages kept loaded",
        description:
          "A web page stays loaded while its session or tab is open, so switching back finds it as it was. Past this many, the page shown least recently is put to sleep and loads again, at the address it was on, when you return to it.",
        count: { min: 1, unit: "pages" },
      },
      {
        path: "webPages.agentCursorMs",
        label: "Agent's cursor on a web page",
        description:
          "How long the agent's cursor takes to reach an element of a page on screen, up to 5000 ms. The agent clicks or types once it is there, so a longer move is easier to follow and slows the agent down. At 0, the agent acts at once.",
        count: { min: 0, unit: "ms" },
      },
    ],
  },
  {
    key: "storage",
    title: "Storage",
    description: "The images you sent to agents. ivin keeps them until you delete them here.",
    settings: [],
  },
  {
    key: "updates",
    title: "Updates",
    description:
      "How ivin gets a new version of itself, and learns of new versions of your agents.",
    settings: [
      {
        path: "updates.automaticCheck",
        label: "Check for updates automatically",
        description:
          "ivin looks for a new release when it starts and every hour, downloads it in the background and replaces itself when you restart. It also looks for new versions of your agents every 3 hours, and installs one only when you click Update in Agents. Off, ivin sends no request until you run Check for updates.",
      },
      {
        path: "updates.beta",
        label: "Get beta versions",
        description:
          "ivin updates to the newest version, beta or not. Betas get new features first and may break. Off, ivin waits for the next stable version. On by default when the installed version is a beta.",
      },
    ],
  },
  {
    key: "commandLine",
    title: "Command line",
    description: "Run ivin from your own terminal.",
    settings: [],
  },
]

export const choicesText = (values: ReadonlyArray<string>): string => {
  const quoted = values.map((value) => JSON.stringify(value))
  return quoted.length < 2
    ? quoted.join("")
    : `${quoted.slice(0, -1).join(", ")} or ${quoted.at(-1)}`
}

const fieldText = ({ key, type, values }: PluginSettingField) =>
  `"${key}" (${values !== undefined ? choicesText(values) : type === "boolean" ? "true or false" : `a ${type}`})`

export const listItemsText = (items: ReadonlyArray<PluginSettingField>): string =>
  `a list of objects with ${items.length < 2 ? items.map(fieldText).join("") : `${items.slice(0, -1).map(fieldText).join(", ")} and ${fieldText(items.at(-1)!)}`}`

export const SettingsFileProblem = Schema.Struct({
  reason: Schema.Literals(["notJson", "notAnObject", "invalidSetting"]),
  // The dotted path of the invalid setting, such as "tabs.stopAgentOnClose", or of a variable, such as "claude.env.PATH".
  setting: Schema.NullOr(Schema.String),
})
export type SettingsFileProblem = typeof SettingsFileProblem.Type

export const PluginSettingScalar = Schema.Union([Schema.Boolean, Schema.Number, Schema.String])
export type PluginSettingScalar = typeof PluginSettingScalar.Type

export const PluginSettingListItem = Schema.Record(Schema.String, PluginSettingScalar)
export type PluginSettingListItem = typeof PluginSettingListItem.Type

export const PluginSettingValue = Schema.Union([
  PluginSettingScalar,
  Schema.Array(PluginSettingListItem),
])
export type PluginSettingValue = typeof PluginSettingValue.Type

// A field of each item of a list setting.
export const PluginSettingField = Schema.Struct({
  key: Schema.String,
  type: Schema.Literals(["boolean", "number", "string"]),
  title: Schema.String,
  values: Schema.optional(Schema.Array(Schema.String)),
  // The settings page marks a string that is not a valid JavaScript regex.
  format: Schema.optional(Schema.Literal("regex")),
  // Of a regex field: the label of a field above the list that shows which item matches the text typed in it.
  tryLabel: Schema.optional(Schema.String),
})
export type PluginSettingField = typeof PluginSettingField.Type

// A setting a plugin's manifest declares, stored in settings.json as `<pluginId>.<key>`.
export const PluginSettingDeclaration = Schema.Struct({
  pluginId: Schema.String,
  pluginName: Schema.String,
  key: Schema.String,
  type: Schema.Literals(["boolean", "number", "string", "list"]),
  default: PluginSettingValue,
  title: Schema.String,
  description: Schema.String,
  // The allowed values of a string setting.
  values: Schema.optional(Schema.Array(Schema.String)),
  // The fields of a list setting's items, in the manifest's order.
  items: Schema.optional(Schema.Array(PluginSettingField)),
  // What one item of a list setting is called, in lowercase, such as "rule".
  itemName: Schema.optional(Schema.String),
})
export type PluginSettingDeclaration = typeof PluginSettingDeclaration.Type

const acceptsScalar = (
  { type, values }: { readonly type: string; readonly values?: ReadonlyArray<string> | undefined },
  value: unknown,
) =>
  typeof value === type &&
  (type !== "number" || Number.isFinite(value)) &&
  (values === undefined || values.includes(value as string))

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

// A list item holds every declared field and no other.
export const acceptsPluginSetting = (
  declaration: Pick<PluginSettingDeclaration, "type" | "values" | "items">,
  value: unknown,
): value is PluginSettingValue => {
  if (declaration.type !== "list") return acceptsScalar(declaration, value)
  const fields = declaration.items ?? []
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isPlainObject(item) &&
        Object.keys(item).length === fields.length &&
        fields.every((field) => acceptsScalar(field, item[field.key])),
    )
  )
}

export const PluginSetting = Schema.Struct({
  ...PluginSettingDeclaration.fields,
  value: PluginSettingValue,
  // The file holds a value of the wrong type or outside `values`, so `value` is the default.
  ignored: Schema.Boolean,
})
export type PluginSetting = typeof PluginSetting.Type

// While the file is invalid, `settings` stays its last valid content.
export const UserSettings = Schema.Struct({
  settings: Settings,
  // Left out by a server without plugin settings.
  pluginSettings: Schema.optionalKey(Schema.Array(PluginSetting)),
  problem: Schema.NullOr(SettingsFileProblem),
})
export type UserSettings = typeof UserSettings.Type

export class SettingPathUnknown extends Schema.TaggedError<SettingPathUnknown>()(
  "SettingPathUnknown",
  { path: Schema.String, knownPaths: Schema.Array(Schema.String) },
) {}

export class SettingValueInvalid extends Schema.TaggedError<SettingValueInvalid>()(
  "SettingValueInvalid",
  {
    path: Schema.String,
    expected: Schema.Literals([
      "boolean",
      "number",
      "wholeNumber",
      "string",
      "stringOrNull",
      "oneOf",
      "list",
      "variables",
    ]),
    allowed: Schema.optional(Schema.Array(Schema.String)),
    // The first variable refused, with the reason to show.
    variable: Schema.optional(Schema.Struct({ name: Schema.String, problem: Schema.String })),
    items: Schema.optional(Schema.Array(PluginSettingField)),
  },
) {}

export class SettingsFileInvalid extends Schema.TaggedError<SettingsFileInvalid>()(
  "SettingsFileInvalid",
  {
    path: Schema.String,
    reason: Schema.Literals(["notJson", "notAnObject"]),
    // The first parse error, such as "CommaExpected"; lines and columns start at 1.
    parseError: Schema.NullOr(
      Schema.Struct({ code: Schema.String, line: Schema.Number, column: Schema.Number }),
    ),
  },
) {}

export class SettingsFileUnavailable extends Schema.TaggedError<SettingsFileUnavailable>()(
  "SettingsFileUnavailable",
  { path: Schema.String, action: Schema.Literals(["read", "write"]) },
) {}

export const SettingRpcs = RpcGroup.make(
  Rpc.make("setting.watch", { success: UserSettings, stream: true }),
  Rpc.make("setting.get", {
    payload: { path: Schema.NullOr(Schema.String) },
    success: Schema.Json,
    error: SettingPathUnknown,
  }),
  Rpc.make("setting.set", {
    payload: { path: Schema.String, value: Schema.Json },
    error: Schema.Union([
      SettingPathUnknown,
      SettingValueInvalid,
      SettingsFileInvalid,
      SettingsFileUnavailable,
    ]),
  }),
)
