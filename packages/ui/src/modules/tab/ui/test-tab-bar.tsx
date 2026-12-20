import { builtinPlugins } from "../../../core/test-builtin-plugins.ts"
import { PluginsProvider } from "../../../app/plugin-host.tsx"
import { TabBar } from "./tab-bar.tsx"

const defaultTabBar = builtinPlugins.filter((plugin) => plugin.manifest.id === "default-tab-bar")

// The tab bar with the plugin that draws its tabs, which also handles the keys.
export function TestTabBar({ projectPath }: { projectPath: string }) {
  return (
    <PluginsProvider plugins={defaultTabBar}>
      <TabBar projectPath={projectPath} />
    </PluginsProvider>
  )
}
