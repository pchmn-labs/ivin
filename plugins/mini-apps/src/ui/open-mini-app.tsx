import {
  EmptyMessage,
  QuickPick,
  useCommandHandler,
  useMiniApps,
  useProjects,
} from "@ivin/plugin-api/ui"
import { useState } from "react"
import { useOpenApp } from "../hooks/use-open-app.ts"

function Picker({ onClose }: { onClose: () => void }) {
  const { selectedPath } = useProjects()
  const listing = useMiniApps(selectedPath)
  const openApp = useOpenApp()
  const [query, setQuery] = useState("")
  const needle = query.trim().toLowerCase()
  const items = (listing?.apps ?? [])
    .filter((app) => app.name.toLowerCase().includes(needle))
    .map((app) => ({
      id: app.id,
      label: app.name,
      detail: `${app.scope === "user" ? "~/.ivin/apps" : ".ivin/apps"}${app.display === "window" ? " · Opens in a window" : ""}`,
    }))
  return (
    <QuickPick
      open
      onOpenChange={(open) => open || onClose()}
      label="Open mini-app"
      placeholder="Open a mini-app…"
      query={query}
      onQueryChange={setQuery}
      items={items}
      onPick={(id) => {
        const app = listing?.apps.find((candidate) => candidate.id === id)
        if (app !== undefined) openApp(app, selectedPath ?? "")
        onClose()
      }}
      {...(items.length === 0 && {
        message: (
          <EmptyMessage>
            {listing === undefined ? "Looking for mini-apps…" : "No mini-app."}
          </EmptyMessage>
        ),
      })}
    />
  )
}

// Mounts the picker, and so the watch of the mini-apps, only while it is open.
export function OpenMiniAppCommand() {
  const [open, setOpen] = useState(false)
  useCommandHandler("mini-apps.open", () => setOpen(true))
  return open ? <Picker onClose={() => setOpen(false)} /> : null
}
