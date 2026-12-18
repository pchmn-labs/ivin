import { RegistryProvider } from "@effect/atom-react"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@ivin/kit/theme/tokens.css"
import "@ivin/kit/theme/lit-edge.css"
import "@ivin/kit/theme/base.css"
import { trackWindowHidden } from "../core/window/window-hidden.ts"
import { syncLoops } from "../core/theme/sync-loops.ts"
import { TooltipProvider } from "@ivin/kit"
import { useUpdateStateBridge } from "../modules/update/hooks/use-update-state-bridge.ts"
import { useServerStateBridge } from "../modules/server/hooks/use-server-state-bridge.ts"
import { useStartupNoticeBridge } from "../modules/plugin/hooks/use-startup-notice-bridge.ts"
import { App } from "./app.tsx"
import { WindowFailureBoundary } from "./failure-boundary.tsx"

function DesktopApp() {
  useServerStateBridge()
  useUpdateStateBridge()
  useStartupNoticeBridge()
  return (
    <WindowFailureBoundary>
      <TooltipProvider>
        <App />
      </TooltipProvider>
    </WindowFailureBoundary>
  )
}

trackWindowHidden()
syncLoops()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RegistryProvider>
      <DesktopApp />
    </RegistryProvider>
  </StrictMode>,
)
