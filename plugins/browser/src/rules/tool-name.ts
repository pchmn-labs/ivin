import type { PluginMethods } from "@ivin/plugin-api/server"

type BrowserMethod = Extract<keyof PluginMethods, `browser.${string}`>

// The plugin's methods are all agent tools.
export type ToolName = BrowserMethod extends `browser.${infer Name}` ? Name : never
