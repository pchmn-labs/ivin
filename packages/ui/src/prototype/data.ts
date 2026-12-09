export type Group =
  | "Session"
  | "Composer"
  | "Tabs"
  | "Files"
  | "App"
  | "Terminal"
  | "Browser"
  | "Changes"

export interface Choice {
  readonly id: string
  readonly label: string
  readonly detail?: string
  readonly current?: boolean
}

export interface PaletteCommand {
  readonly id: string
  readonly title: string
  readonly group: Group
  readonly key?: string
  readonly plugin?: string
  readonly choices?: { readonly placeholder: string; readonly items: ReadonlyArray<Choice> }
}

export const COMMANDS: ReadonlyArray<PaletteCommand> = [
  { id: "sidebar.toggle", title: "Toggle sidebar", group: "App", key: "⌘\\" },
  { id: "sidebar.showSessions", title: "Show sessions", group: "App", key: "⌘1" },
  { id: "project.next", title: "Next project", group: "App", key: "⌃⌘]" },
  { id: "project.previous", title: "Previous project", group: "App", key: "⌃⌘[" },
  { id: "settings.open", title: "Open settings", group: "App", key: "⌘," },
  { id: "update.check", title: "Check for updates", group: "App" },
  { id: "onboarding.show", title: "Show onboarding", group: "App" },
  { id: "cli.installInShell", title: "Install the ivin command in your shell", group: "App" },
  { id: "session.interrupt", title: "Interrupt", group: "Session", key: "Esc" },
  { id: "session.archive", title: "Archive session", group: "Session", key: "⇧⌘⌫" },
  { id: "session.showArchived", title: "Show archived sessions", group: "Session", key: "⇧⌘A" },
  { id: "session.goTo", title: "Go to session", group: "Session", key: "⌘K" },
  { id: "composer.send", title: "Send", group: "Composer", key: "↵" },
  {
    id: "composer.chooseModel",
    title: "Choose the model",
    group: "Composer",
    key: "⇧⌘M",
    choices: {
      placeholder: "Pick a model",
      items: [
        { id: "opus", label: "Opus 5.5", detail: "Most capable", current: true },
        { id: "sonnet", label: "Sonnet 5.5", detail: "Fast and capable" },
        { id: "haiku", label: "Haiku 5.5", detail: "Fastest" },
        { id: "fable", label: "Fable 5.2", detail: "Long tasks" },
      ],
    },
  },
  {
    id: "composer.chooseEffort",
    title: "Choose the effort",
    group: "Composer",
    key: "⇧⌘E",
    choices: {
      placeholder: "Pick an effort",
      items: [
        { id: "low", label: "Low" },
        { id: "medium", label: "Medium" },
        { id: "high", label: "High", current: true },
        { id: "max", label: "Max" },
      ],
    },
  },
  {
    id: "composer.choosePermissionMode",
    title: "Choose the permission mode",
    group: "Composer",
    key: "⌥⌘P",
    choices: {
      placeholder: "Pick a permission mode",
      items: [
        {
          id: "manual",
          label: "Manual",
          detail: "Asks before each edit and command",
          current: true,
        },
        { id: "acceptEdits", label: "Accept edits", detail: "Edits files without asking" },
        { id: "plan", label: "Plan", detail: "Reads and plans, changes nothing" },
        { id: "auto", label: "Auto", detail: "Runs everything without asking" },
      ],
    },
  },
  { id: "tab.new", title: "New tab", group: "Tabs", key: "⌘T" },
  { id: "tab.close", title: "Close tab", group: "Tabs", key: "⌘W" },
  { id: "tab.moveLeft", title: "Move tab left", group: "Tabs", key: "⌃⇧PgUp" },
  { id: "tab.moveRight", title: "Move tab right", group: "Tabs", key: "⌃⇧PgDn" },
  { id: "tab.toggleFullWidth", title: "Toggle full width", group: "Tabs", key: "⇧⌘↵" },
  {
    id: "view.moveTo",
    title: "Move view to…",
    group: "Tabs",
    key: "⇧⌘O",
    choices: {
      placeholder: "Move the files card to",
      items: [
        { id: "side", label: "Side panel", current: true },
        { id: "window", label: "Over the window" },
        { id: "bottom", label: "Bottom panel" },
      ],
    },
  },
  { id: "files.show", title: "Show files", group: "Files", key: "⌘2", plugin: "Files" },
  { id: "files.goToFile", title: "Go to file", group: "Files", key: "⌘P", plugin: "Files" },
  { id: "files.searchText", title: "Search in files", group: "Files", key: "⇧⌘F", plugin: "Files" },
  { id: "files.collapseAll", title: "Collapse all folders", group: "Files", plugin: "Files" },
  { id: "file.save", title: "Save file", group: "Files", key: "⌘S" },
  { id: "allChanges.open", title: "Open all changes", group: "Changes", plugin: "Changes" },
  { id: "changes.show", title: "Show changes", group: "Changes", key: "⌘3", plugin: "Changes" },
  { id: "changes.discardAll", title: "Discard all changes", group: "Changes", plugin: "Changes" },
  { id: "terminal.new", title: "New terminal", group: "Terminal", key: "⌃`", plugin: "Terminal" },
  { id: "terminal.find", title: "Find in terminal", group: "Terminal", plugin: "Terminal" },
  { id: "browser.newPage", title: "New web page", group: "Browser", plugin: "Browser" },
  { id: "pins.next", title: "Next pin", group: "Session", key: "⌥B", plugin: "Pins" },
  { id: "pins.previous", title: "Previous pin", group: "Session", key: "⌥⇧B", plugin: "Pins" },
]

export const RECENT_IDS = ["terminal.new", "composer.chooseModel", "session.archive"] as const

export const GROUP_ORDER: ReadonlyArray<Group> = [
  "Composer",
  "Session",
  "Tabs",
  "Files",
  "Changes",
  "Terminal",
  "Browser",
  "App",
]

export interface Match<T> {
  readonly item: T
  readonly indices: ReadonlyArray<number>
}

// Letters in order; tighter and earlier runs rank first, as Go to file ranks names.
export function fuzzy<T>(items: ReadonlyArray<T>, query: string, text: (item: T) => string) {
  const q = query.trim().toLowerCase()
  if (q === "") return items.map((item) => ({ item, indices: [] as number[] }))
  const scored: Array<Match<T> & { score: number }> = []
  for (const item of items) {
    const label = text(item).toLowerCase()
    const indices: number[] = []
    let from = 0
    for (const char of q) {
      if (char === " ") continue
      const at = label.indexOf(char, from)
      if (at === -1) break
      indices.push(at)
      from = at + 1
    }
    if (indices.length !== q.replaceAll(" ", "").length) continue
    const span = indices.at(-1)! - indices[0]!
    scored.push({ item, indices, score: span * 2 + indices[0]! })
  }
  return scored.sort((a, b) => a.score - b.score).map(({ item, indices }) => ({ item, indices }))
}
