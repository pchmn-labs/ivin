const NOT_A_QUERY = "github.query runs queries only: the document holds"
const UNREADABLE = "github.query cannot read the document: its brackets or strings do not close."

const CLOSES: Readonly<Record<string, string>> = { ")": "(", "]": "[", "}": "{" }

// A string left open matches as one `"`, which no other token gives.
const TOKEN = /#[^\n]*|"""(?:\\"""|[^])*?"""|"(?:\\.|[^"\\\n\r])*"|[A-Za-z_]\w*|[^\s,\uFEFF]/g

// GitHub ends a comment at a line feed only: read otherwise, a lone carriage return could hide a mutation.
const LONE_RETURN = /\r(?!\n)/

// Why a GraphQL document cannot run, null when it holds only queries and fragments.
export const queryRefusal = (document: string): string | null => {
  if (LONE_RETURN.test(document)) {
    return "github.query cannot read the document: it holds a carriage return with no line feed."
  }
  const open: string[] = []
  let betweenDefinitions = true
  let queries = 0
  for (const [token] of document.matchAll(TOKEN)) {
    if (token.startsWith("#")) continue
    if (token === '"') return UNREADABLE
    if (betweenDefinitions) {
      if (token !== "{" && token !== "query" && token !== "fragment") {
        return `${NOT_A_QUERY} ${JSON.stringify(token.slice(0, 40))}.`
      }
      if (token !== "fragment") queries += 1
      betweenDefinitions = false
    }
    if (token === "(" || token === "[" || token === "{") open.push(token)
    const opening = CLOSES[token]
    if (opening === undefined) continue
    if (open.pop() !== opening) return UNREADABLE
    // A definition ends with its selection set; a variable's default value closes inside parentheses.
    if (token === "}" && open.length === 0) betweenDefinitions = true
  }
  if (!betweenDefinitions || open.length > 0) return UNREADABLE
  return queries === 0 ? `${NOT_A_QUERY} none.` : null
}
