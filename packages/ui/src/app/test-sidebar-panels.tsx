import { Panels } from "../../../../plugins/default-sidebar/src/ui/sidebar-body.tsx"
import { PluginScope } from "./slot-renderer.tsx"

// The sidebar's tabs and the shown panel alone, as `default-sidebar` draws them, for a test of what a panel shows.
export function SidebarPanels() {
  return (
    <PluginScope pluginId="default-sidebar">
      <Panels />
    </PluginScope>
  )
}
