import { RegistryContext } from "@effect/atom-react"
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { UiHostProvider, type UiHost } from "@ivin/plugin-api/ui"
import { hostComponents } from "./host-components.ts"
import { showSidebarTab } from "./sidebar.ts"
import { activatePlugin, type UiPluginEntry } from "../modules/plugin/atoms/activate-plugin.ts"
import { reportPluginActivity, reportSettled } from "../modules/plugin/adapters/desktop-plugin.ts"
import { useBuiltinPlugins } from "../modules/plugin/hooks/use-builtin-plugins.ts"
import { importPluginBundle, type ImportBundle } from "../modules/plugin/adapters/plugin-bundle.ts"
import { useUserPlugins } from "../modules/plugin/hooks/use-user-plugins.ts"
import { usePluginStyles } from "../modules/plugin/hooks/use-plugin-styles.ts"
import { useReportUndeclaredSlots } from "../modules/plugin/hooks/use-report-undeclared-slots.ts"
import { useKeyboardHandler } from "../modules/keybinding/hooks/use-keyboard-handler.ts"
import { sessionHost } from "./plugin-host/session-host.ts"
import { tabHost } from "./plugin-host/tab-host.ts"
import { fileHost } from "./plugin-host/file-host.ts"
import { entryHost } from "./plugin-host/entry-host.ts"
import { changesHost } from "./plugin-host/changes-host.ts"
import { transcriptHost } from "./plugin-host/transcript-host.ts"
import { terminalHost } from "./plugin-host/terminal-host.ts"
import { miniAppHost } from "./plugin-host/mini-app-host.ts"
import { appHost } from "./plugin-host/app-host.ts"
import { frameHost } from "./plugin-host/frame-host.ts"

const host: UiHost = {
  ...sessionHost,
  ...tabHost,
  ...fileHost,
  ...entryHost,
  ...changesHost,
  ...transcriptHost,
  ...terminalHost,
  ...miniAppHost,
  ...appHost,
  ...frameHost,
  components: hostComponents,
}

// Only a plugin the user can disable is reported: a freeze never turns off a built-in plugin.
const activateReported = (reported: boolean, ...args: Parameters<typeof activatePlugin>) => {
  if (!reported) return activatePlugin(...args)
  const id = args[1].manifest.id
  reportPluginActivity(id, "activating")
  try {
    return activatePlugin(...args)
  } finally {
    reportPluginActivity(id, "activated")
  }
}

// A freeze keeps this timer from firing, so a launch whose plugins hang never counts as settled.
const SETTLE_AFTER_MS = 3000

export function PluginsProvider({
  plugins: given,
  importBundle = importPluginBundle,
  fallback = null,
  settleAfterMs = SETTLE_AFTER_MS,
  children,
}: {
  // The built-in plugins, when the window holds them itself rather than importing those the server lists.
  plugins?: ReadonlyArray<UiPluginEntry>
  importBundle?: ImportBundle
  // Shown until the built-in plugins are active, as when the server cannot start.
  fallback?: ReactNode
  settleAfterMs?: number
  children: ReactNode
}) {
  const registry = useContext(RegistryContext)
  useKeyboardHandler()
  const builtins = useBuiltinPlugins(importBundle, given === undefined)
  const plugins = given ?? builtins.plugins
  const userPlugins = useUserPlugins(importBundle)
  // A user plugin replaces the built-in plugin with its id.
  const all = useMemo(() => {
    const userIds = new Set(userPlugins.plugins.map((plugin) => plugin.manifest.id))
    return [...plugins.filter((plugin) => !userIds.has(plugin.manifest.id)), ...userPlugins.plugins]
  }, [plugins, userPlugins.plugins])
  const { dropFailedPlugin } = userPlugins
  const deactivations = useRef(new Map<UiPluginEntry, () => void>())
  // Children wait for activation so a virtual list never measures rows that have no contributions yet.
  const [active, setActive] = useState(false)
  useEffect(() => {
    const current = deactivations.current
    for (const [plugin, deactivate] of current) {
      if (all.includes(plugin)) continue
      deactivate()
      current.delete(plugin)
    }
    for (const plugin of all) {
      if (current.has(plugin)) continue
      const showPanel = (tab: string) => showSidebarTab(registry, tab, { focus: true })
      let failed = false
      const onFailure = userPlugins.plugins.includes(plugin)
        ? (error: unknown) => {
            failed = true
            dropFailedPlugin(plugin, error)
            // Back in the same pass, so the replaced built-in plugin never leaves the screen.
            const builtIn = plugins.find((p) => p.manifest.id === plugin.manifest.id)
            if (builtIn !== undefined && !current.has(builtIn))
              current.set(builtIn, activateReported(false, registry, builtIn, showPanel))
          }
        : undefined
      const deactivate = activateReported(
        userPlugins.plugins.includes(plugin),
        registry,
        plugin,
        showPanel,
        onFailure,
      )
      // Deactivating a failed plugin would remove its replaced built-in plugin's contributions, which share its id.
      if (!failed) current.set(plugin, deactivate)
    }
    if (builtins.ready) setActive(true)
  }, [registry, all, plugins, userPlugins.plugins, dropFailedPlugin, builtins.ready])
  // The server streams user plugins with no end marker, so the window is settled once the plugins have stayed quiet for a while.
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(reportSettled, settleAfterMs)
    return () => clearTimeout(timer)
  }, [active, all, settleAfterMs])
  useEffect(
    () => () => {
      deactivations.current.forEach((deactivate) => deactivate())
      deactivations.current.clear()
      setActive(false)
    },
    [registry],
  )
  return (
    <>
      <PluginEffects plugins={all} />
      {active ? <UiHostProvider host={host}>{children}</UiHostProvider> : fallback}
    </>
  )
}

// Apart from the provider, so a plugin's contributions and stylesheet do not re-render the whole window.
function PluginEffects({ plugins }: { plugins: ReadonlyArray<UiPluginEntry> }) {
  usePluginStyles()
  useReportUndeclaredSlots(useMemo(() => plugins.map((plugin) => plugin.manifest.id), [plugins]))
  return null
}
