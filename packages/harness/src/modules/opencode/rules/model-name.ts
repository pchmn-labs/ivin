import type { ModelName } from "../../acp/rules/config-options.ts"

// OpenCode names a model "provider/Name", as in "openrouter/GPT-6.3 Astra".
export const openCodeModelName: ModelName = (name) => {
  const slash = name.indexOf("/")
  return slash <= 0
    ? { group: null, name }
    : { group: name.slice(0, slash), name: name.slice(slash + 1) }
}
