import { ivinInstructions } from "@ivin/contracts/agent-tool"

// Claude Code cuts an MCP server's instructions at about 4,100 characters.
export const MAX_INSTRUCTIONS = 4000

export interface PluginInstructions {
  readonly id: string
  readonly name: string
  readonly builtin: boolean
  readonly text: string
}

const MAX_HEADING = 60

// A manifest's name has no limit, and the review does not show it as text for agents.
const headingOf = ({ id, name }: PluginInstructions) =>
  name
    .replaceAll(/[\s\p{C}\p{Default_Ignorable_Code_Point}]+/gu, " ")
    .trim()
    .slice(0, MAX_HEADING) || id

export const composeInstructions = (
  plugins: ReadonlyArray<PluginInstructions>,
): { readonly text: string; readonly leftOut: ReadonlyArray<string> } => {
  const sorted = plugins.toSorted(
    (a, b) => Number(b.builtin) - Number(a.builtin) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  const leftOut: string[] = []
  let text = ivinInstructions
  for (const plugin of sorted) {
    const next = `${text}\n\n## ${headingOf(plugin)}\n\n${plugin.text}`
    if (next.length > MAX_INSTRUCTIONS) leftOut.push(plugin.id)
    else text = next
  }
  return { text, leftOut }
}
