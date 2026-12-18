export type CallKind = "read" | "search" | "agent" | "command" | "edit"

export type WorkItem =
  | { type: "thought"; id: string; text: string }
  | { type: "call"; id: string; kind: CallKind; name: string; arg: string; failed?: boolean }
  | { type: "text"; id: string; text: string }

export interface DemoTurn {
  id: string
  harness: string
  prompt: string
  duration: string
  items: WorkItem[]
  answer: string
}

let next = 0
const id = () => `i${next++}`
const thought = (text: string): WorkItem => ({ type: "thought", id: id(), text })
const call = (kind: CallKind, name: string, arg: string, failed = false): WorkItem => ({
  type: "call",
  id: id(),
  kind,
  name,
  arg,
  ...(failed && { failed }),
})
const text = (value: string): WorkItem => ({ type: "text", id: id(), text: value })

export const GEMINI_TURN: DemoTurn = {
  id: "gemini",
  harness: "OpenCode · Gemini 4 Neon",
  prompt: "cherche des leviers d'amélioration niveau perf/conso ram dans ivin",
  duration: "1m 46s",
  items: [
    thought(
      "**Analyzing IVIN performance metrics**\n\nI am translating the French request and recognizing that I need to investigate performance and RAM optimization vectors for IVIN, treating this as an exploratory, read-only analysis of resource efficiency and execution speed.",
    ),
    call("read", "read", "."),
    call("read", "read", "package.json"),
    call("read", "read", "docs/architecture"),
    call("read", "read", "apps/desktop/package.json"),
    call("read", "read", "apps/server/package.json"),
    call("read", "read", "packages/harness/package.json"),
    thought(
      "**Analyzing modern desktop application architecture**\n\nI am examining this stack, noting how the Electron desktop client pairs with a Node and Effect server. I am paying close attention to the use of Rolldown, node-pty and @jsquash, alongside a React renderer that keeps its state in atoms.",
    ),
    call("search", "glob", "apps/desktop/src/**/*"),
    call("search", "glob", "apps/server/src/**/*"),
    call("search", "glob", "packages/state/src/**/*"),
    call("search", "glob", "packages/ui/src/**/*"),
    thought(
      "**Launching parallel subsystem investigations**\n\nI am deploying subagents to examine the core subsystems concurrently. While they dive into these areas, I am directly reviewing the state package and the primary desktop and server files.",
    ),
    call("agent", "subagent", "Audit server perf and RAM"),
    call("agent", "subagent", "Audit UI renderer perf and RAM"),
    call("agent", "subagent", "Audit plugins and harness perf/RAM"),
  ],
  answer:
    "J'ai lancé trois analyses en parallèle pour couvrir tout le dépôt : le serveur (`apps/server`), le renderer (`packages/ui`) et les plugins avec les harnesses. Je recoupe et vérifie les pistes dès qu'elles reviennent.",
}

export const CLAUDE_TURN: DemoTurn = {
  id: "claude",
  harness: "Claude Code · Opus 5.5",
  prompt: "bah on fait pareil côté ivin alors on affiche que le titre",
  duration: "4m 8s",
  items: [
    thought(
      "The user wants the folded row to show only the title. `thinkingPreview` in turns.ts builds the folded text, so the change lives there; I should check its callers and the DESIGN.md rule before touching it.",
    ),
    text(
      "Je le fais directement. Je regarde d'abord le rendu actuel et les PR ouvertes qui touchent au même fichier.",
    ),
    call("command", "Bash", "git log --oneline ab9d68689..origin/main | head"),
    call("command", "Bash", "gh pr list --state open --json number,title,files"),
    call("read", "Read", "packages/ui/src/modules/transcript/rules/turns.ts"),
    call("edit", "Edit", "packages/ui/src/modules/transcript/rules/turns.ts"),
    text("Je formate, puis je relance les vérifications et les tests du transcript."),
    call("command", "Bash", "pnpm check"),
    thought(
      "Format failed on the test file only. Running the formatter on that file and checking again should be enough; no reason to touch the rest.",
    ),
    call("command", "Bash", "pnpm vp fmt packages/ui/src/modules/transcript/rules/turns.test.ts"),
  ],
  answer: "J'ai ouvert la PR : un thought replié n'affiche plus que son titre quand il en a un.",
}

const TITLE = /^\s*(?:\*\*([^*\n]+)\*\*|#+[ \t]+([^\n]+?))[ \t\r]*(?:\n|$)/

export const thoughtTitle = (value: string): string | null => {
  const match = TITLE.exec(value)
  return match ? (match[1] ?? match[2] ?? "").trim() || null : null
}

export const thoughtBody = (value: string): string => value.replace(TITLE, "").trim()

export const flatten = (value: string) =>
  value
    .replace(/^#+\s*|\*\*|`/gm, "")
    .replace(/\s+/g, " ")
    .trim()

const PHRASES: Record<CallKind, [string, string]> = {
  read: ["Read a file", "Read {n} files"],
  search: ["searched once", "searched {n} times"],
  agent: ["ran an agent", "ran {n} agents"],
  command: ["Ran a command", "Ran {n} commands"],
  edit: ["edited a file", "edited {n} files"],
}

export const callPhrase = (calls: ReadonlyArray<Extract<WorkItem, { type: "call" }>>) => {
  const counts = new Map<CallKind, number>()
  for (const c of calls) counts.set(c.kind, (counts.get(c.kind) ?? 0) + 1)
  const parts = [...counts].map(([kind, n]) => {
    const [one, many] = PHRASES[kind]
    return n === 1 ? one : many.replace("{n}", String(n))
  })
  return parts
    .map((part, i) => (i === 0 ? part[0]!.toUpperCase() + part.slice(1) : part.toLowerCase()))
    .join(" · ")
}
