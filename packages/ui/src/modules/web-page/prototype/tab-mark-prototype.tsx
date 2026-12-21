// PROTOTYPE for #925, throwaway: four marks on a web page's tab while the agent acts on it,
// switchable from the floating bar (← / →); "simulate" lights every page tab without an agent.
import type { SubView } from "@ivin/contracts/tab"
import { Icon } from "@ivin/kit"
import { type ReactNode, useSyncExternalStore } from "react"
import { useWebPageState } from "../hooks/use-web-page-state.ts"
import "./tab-mark-prototype.css"

export const TAB_MARK_PROTOTYPE = true

const VARIANTS = [
  { key: "A", name: "Ring around the globe" },
  { key: "B", name: "Robot in place of the globe" },
  { key: "C", name: "Robot, and the action as the title" },
  { key: "D", name: "Dot on the globe's corner" },
] as const
type VariantKey = (typeof VARIANTS)[number]["key"]

const STORAGE_KEY = "ivin-prototype-925-tab"
const SIMULATED = "Clicking “Compose”"

interface State {
  readonly variant: VariantKey
  readonly simulate: boolean
}

const read = (): State => {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<State>
    return { variant: parsed.variant ?? "A", simulate: parsed.simulate ?? true }
  } catch {
    return { variant: "A", simulate: true }
  }
}
let state = read()
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => {
  state = { ...state, ...next }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  for (const listener of listeners) listener()
}
const useProto = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )

const cycle = (step: number) => {
  const index = VARIANTS.findIndex((v) => v.key === state.variant)
  set({ variant: VARIANTS[(index + step + VARIANTS.length) % VARIANTS.length]!.key })
}

// The browser plugin's page key, copied: the window cannot import a plugin.
const pageKeyOf = (sessionId: string, params: Readonly<Record<string, unknown>>) => {
  const url = typeof params["url"] === "string" ? params["url"] : ""
  const pageId = params["pageId"] ?? params["blankId"]
  const id = typeof pageId === "string" ? `\n${pageId}` : ""
  return `browser:${sessionId}\n${url}${id}`
}

export function useTabMarkPrototype(
  sessionId: string,
  view: SubView,
  look: { readonly icon: ReactNode; readonly title: string },
) {
  const proto = useProto()
  const isPage = view.view === "browser/page"
  const live = useWebPageState(isPage ? pageKeyOf(sessionId, view.params) : "")?.agent ?? null
  const agent = !isPage ? null : (live ?? (proto.simulate ? SIMULATED : null))
  if (agent === null) return look
  switch (proto.variant) {
    case "A":
      return {
        icon: (
          <span className="proto-tm-ring" role="img" aria-label="The agent is acting">
            <Icon name="globe" size={12} />
          </span>
        ),
        title: look.title,
      }
    case "B":
      return {
        icon: (
          <span className="proto-tm-robot">
            <Icon name="robot" size={14} label="The agent is acting" />
          </span>
        ),
        title: look.title,
      }
    case "C":
      return {
        icon: (
          <span className="proto-tm-robot">
            <Icon name="robot" size={14} label="Agent" />
          </span>
        ),
        title: agent,
      }
    case "D":
      return {
        icon: (
          <span className="proto-tm-dot" role="img" aria-label="The agent is acting">
            <Icon name="globe" size={14} />
          </span>
        ),
        title: look.title,
      }
  }
}

export function TabMarkSwitcher() {
  const proto = useProto()
  const name = VARIANTS.find((v) => v.key === proto.variant)!.name
  return (
    <div className="proto-tm-switcher">
      <button type="button" onClick={() => cycle(-1)}>
        ←
      </button>
      <span>
        {proto.variant} ({name})
      </span>
      <button type="button" onClick={() => cycle(1)}>
        →
      </button>
      <label>
        <input
          type="checkbox"
          checked={proto.simulate}
          onChange={(event) => set({ simulate: event.target.checked })}
        />
        simulate the agent
      </label>
    </div>
  )
}
