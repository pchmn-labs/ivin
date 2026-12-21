# The agent drives its session's web pages through ivin's MCP server, after the user allows each site

ivin gives every agent one MCP server, `ivin mcp`, whose tools are ivin's own `link` and `rename_session` and the commands a plugin's server half marks as agent tools. The `browser` plugin's agent tools let the agent open, read and act on its session's web pages, in the storage where the user signed in to sites, so it works as the user would, and the user sees each page in the session's views and can take it over.

The agent acts on a page only on a site the user allowed: the exact host name, allowed for the session or always. Each action on a host not allowed yet, reading included, and each navigation to one, waits for an approval the `browser` plugin's server half asks for in the session's transcript. ivin allows its own MCP server's tools in the harness, so the site approval is the only question the user answers. Reading a page where the user is signed in is already sensitive, so reading asks too. Running JavaScript in the page is one of the tools: on an allowed host it reaches nothing that clicking and typing cannot.

## Considered options

- **A CLI command, like the rest of ivin's agent-facing features**: rejected because an MCP tool hands a screenshot to the model, and every harness takes an MCP server without code of its own. The commands stay reachable through `ivin run`.
- **An MCP server for the browser, built into ivin**: rejected because ivin's features are plugins, and other plugins will give the agent tools too.
- **The harness's own approval for each tool call**: rejected because it names a tool, not the site the tool acts on, and a harness in a mode that skips approvals would let the agent act on any site.
- **A storage for agents, apart from the user's**: rejected because the agent would have none of the user's sign-ins.
- **Reading without asking**: rejected because a page where the user is signed in, such as a mailbox, holds what the user would not hand over.

## Consequences

- An approval no longer comes only from the agent: a plugin's server half can ask for one in a session.
- An agent tool takes an input described by a JSON schema, since the MCP server shows it to the model.
- A web page still has no access to ivin; the agent reaches a page, not the reverse.
