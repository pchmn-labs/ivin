// Worded as the plugin trust sheet's warning, for mini-apps too.
export const FULL_TRUST_WARNING =
  "Every change to this project's plugins and mini-apps runs at once, including one that arrives with a git pull. Only for a project you control."

export const trustTitle = (name: string, trust: "new" | "changed"): string =>
  trust === "changed" ? `“${name}” changed in this project` : `Run “${name}” from this project?`
